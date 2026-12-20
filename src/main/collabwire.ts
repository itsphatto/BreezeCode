// The socket to the collaborative-session relay (relay/src/worker.ts), and the binary message layout on top of it.
// Text frames are JSON control messages; binary frames are [u8 peer length][peer id][payload], where the payload is
// [u8 kind][u16 path length][path utf8][Yjs message]. A payload too big for one frame goes as several of kind
// KIND_PART, [u8 2][u16 part][u16 parts][bytes], put together again before anyone sees it.
import { EventEmitter } from 'node:events';

export const KIND_SYNC = 0;
export const KIND_AWARENESS = 1;
const KIND_PART = 2;

// Close codes from the relay that mean "don't try again".
export const CLOSE_ENDED = 4000;
export const CLOSE_SIGNIN = 4001;
export const CLOSE_REFUSED = 4002;
export const CLOSE_REMOVED = 4003;
const FINAL = new Set([CLOSE_ENDED, CLOSE_SIGNIN, CLOSE_REMOVED, 1008, 1009]);
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
// The relay's frame cap is 1 MiB; a bigger binary payload is sent in parts.
export const MAX_MESSAGE = (1 << 20) - 1024;
// Past this, a message is dropped (and reported) rather than sent: a 5 MB file with its edit history fits.
export const MAX_PAYLOAD = 16 * MAX_MESSAGE;
// A refused reconnect (the host is away, or the old connection hasn't timed out) is retried this long.
const REFUSED_RETRY_MS = 90_000;

const enc = new TextEncoder();
const dec = new TextDecoder();

export function packFrame(peer: string, payload: Uint8Array): Uint8Array<ArrayBuffer> {
  const id = enc.encode(peer);
  const out = new Uint8Array(1 + id.length + payload.length);
  out[0] = id.length;
  out.set(id, 1);
  out.set(payload, 1 + id.length);
  return out;
}
export function unpackFrame(data: Uint8Array): { peer: string; payload: Uint8Array } | null {
  if (data.length < 1 || data.length < 1 + data[0]) return null;
  return { peer: dec.decode(data.subarray(1, 1 + data[0])), payload: data.subarray(1 + data[0]) };
}
export function packPayload(kind: number, rel: string, msg: Uint8Array): Uint8Array {
  const p = enc.encode(rel);
  const out = new Uint8Array(3 + p.length + msg.length);
  out[0] = kind;
  out[1] = p.length >> 8;
  out[2] = p.length & 0xff;
  out.set(p, 3);
  out.set(msg, 3 + p.length);
  return out;
}
export function unpackPayload(data: Uint8Array): { kind: number; rel: string; msg: Uint8Array } | null {
  if (data.length < 3) return null;
  const n = (data[1] << 8) | data[2];
  if (data.length < 3 + n) return null;
  return { kind: data[0], rel: dec.decode(data.subarray(3, 3 + n)), msg: data.subarray(3 + n) };
}

/** What a session needs from the relay connection (tests pass a fake). Events: 'open', 'text' (msg),
 *  'bin' (from, payload), 'down' (lost, will retry), 'closed' ({ code, reason }: gone for good),
 *  'oversize' (to, kind): a message too big for the relay was dropped. */
export interface Link extends EventEmitter {
  send(msg: object): void;
  sendBin(to: string, payload: Uint8Array): void;
  close(): void;
}

/** A payload as the frames that carry it: itself, or its parts. */
export function splitPayload(payload: Uint8Array): Uint8Array[] {
  if (payload.length <= MAX_MESSAGE) return [payload];
  const size = MAX_MESSAGE - 5, n = Math.ceil(payload.length / size);
  return Array.from({ length: n }, (_, i) => {
    const body = payload.subarray(i * size, (i + 1) * size);
    const out = new Uint8Array(5 + body.length);
    out.set([KIND_PART, i >> 8, i & 0xff, n >> 8, n & 0xff]);
    out.set(body, 5);
    return out;
  });
}
/** Puts parts back together, per sender (frames from one sender arrive in order). */
export class PartJoiner {
  private readonly held = new Map<string, { n: number; parts: Uint8Array[] }>();
  /** The whole payload this frame completes, or null while parts are missing. */
  add(from: string, frame: Uint8Array): Uint8Array | null {
    if (frame[0] !== KIND_PART) return frame;
    if (frame.length < 5) return null;
    const i = (frame[1] << 8) | frame[2], n = (frame[3] << 8) | frame[4];
    if (i === 0) this.held.set(from, { n, parts: [] });
    const h = this.held.get(from);
    // A part out of turn (this side joined halfway), or more than anyone may send: forget the message.
    if (!h || h.n !== n || h.parts.length !== i || n * MAX_MESSAGE > MAX_PAYLOAD + MAX_MESSAGE) { this.held.delete(from); return null; }
    h.parts.push(frame.slice(5));
    if (h.parts.length < n) return null;
    this.held.delete(from);
    const out = new Uint8Array(h.parts.reduce((len, p) => len + p.length, 0));
    let at = 0;
    for (const p of h.parts) { out.set(p, at); at += p.length; }
    return out;
  }
  clear(): void { this.held.clear(); }
  drop(from: string): void { this.held.delete(from); }
}

type SocketFactory = (url: string) => WebSocket;

export class RelayLink extends EventEmitter implements Link {
  private readonly url: string;
  private readonly make: SocketFactory;
  private ws: WebSocket | null = null;
  private tries = 0;
  private stopped = false;
  private timer: NodeJS.Timeout | null = null;
  private readonly hello: object;
  private openedOnce = false;
  private refusedSince = 0;
  private readonly joiner = new PartJoiner();

  /** hello is the first message on every connection: the sign-in the relay checks (kept out of the URL). */
  constructor(url: string, hello: object, socketFactory: SocketFactory = u => new WebSocket(u)) {
    super();
    this.url = url;
    this.hello = hello;
    this.make = socketFactory;
    this.connect();
  }

  send(msg: object): void {
    if (this.ws?.readyState !== 1) return;
    const text = JSON.stringify(msg);
    if (text.length > MAX_MESSAGE) { this.emit('oversize', (msg as { to?: string }).to ?? '', 'text'); return; }
    this.ws.send(text);
  }
  sendBin(to: string, payload: Uint8Array): void {
    if (this.ws?.readyState !== 1) return;
    if (payload.length > MAX_PAYLOAD) { this.emit('oversize', to, 'bin', payload); return; }
    for (const part of splitPayload(payload)) this.ws.send(packFrame(to, part));
  }
  close(): void {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    try { this.ws?.close(1000); } catch { /* already closed */ }
    this.ws = null;
  }

  private connect(): void {
    if (this.stopped) return;
    let ws: WebSocket;
    try { ws = this.make(this.url); } catch { this.retry(); return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.joiner.clear();
    ws.onopen = () => { ws.send(JSON.stringify(this.hello)); };
    ws.onmessage = ev => {
      if (typeof ev.data === 'string') {
        let msg: unknown;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (!msg || typeof msg !== 'object') return;
        if ((msg as { t?: unknown }).t === 'welcome') { this.tries = 0; this.openedOnce = true; this.refusedSince = 0; this.emit('open'); }
        const left = msg as { t?: unknown; peer?: unknown };
        if (left.t === 'peer-left' && typeof left.peer === 'string') this.joiner.drop(left.peer);
        this.emit('text', msg);
        return;
      }
      const f = unpackFrame(new Uint8Array(ev.data as ArrayBuffer));
      const whole = f && this.joiner.add(f.peer, f.payload);
      if (whole) this.emit('bin', f.peer, whole);
    };
    ws.onclose = ev => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.stopped) return;
      // Refused after having been in: the host is away or our old connection is still there. Try again for a while.
      const refusedLater = ev.code === CLOSE_REFUSED && this.openedOnce;
      if (refusedLater && !this.refusedSince) this.refusedSince = Date.now();
      const giveUp = FINAL.has(ev.code) || (ev.code === CLOSE_REFUSED && (!refusedLater || Date.now() - this.refusedSince > REFUSED_RETRY_MS));
      if (giveUp) { this.stopped = true; this.emit('closed', { code: ev.code, reason: ev.reason }); return; }
      this.emit('down');
      this.retry();
    };
    ws.onerror = () => { /* onclose follows */ };
  }

  private retry(): void {
    if (this.stopped) return;
    const wait = BACKOFF_MS[Math.min(this.tries++, BACKOFF_MS.length - 1)];
    this.timer = setTimeout(() => this.connect(), wait);
  }
}
