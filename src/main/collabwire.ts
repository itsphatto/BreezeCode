// The socket to the collaborative-session relay (relay/src/worker.ts), and the binary message layout on top of it.
// Text frames are JSON control messages; binary frames are [u8 peer length][peer id][payload], where the payload is
// [u8 kind][u16 path length][path utf8][Yjs message].
import { EventEmitter } from 'node:events';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

// TEMPORARY debug log for the live-sync bug (2026-12-07): every relay frame and page edit, to %TEMP%\breeze-collab.log.
export const COLLAB_LOG = path.join(os.tmpdir(), 'breeze-collab.log');
export function clog(...parts: unknown[]): void {
  try { fs.appendFileSync(COLLAB_LOG, `${new Date().toISOString()} ${parts.map(p => typeof p === 'string' ? p : JSON.stringify(p)).join(' ')}\n`); } catch { /* best effort */ }
}
const kindName = (payload: Uint8Array) => { const m = unpackPayload(payload); return m ? `${m.kind === KIND_SYNC ? 'sync' : m.kind === KIND_AWARENESS ? 'aware' : 'k' + m.kind}:${m.rel}:type${m.msg[0]}:${m.msg.length}B` : `bad:${payload.length}B`; };

export const KIND_SYNC = 0;
export const KIND_AWARENESS = 1;

// Close codes from the relay that mean "don't try again".
export const CLOSE_ENDED = 4000;
export const CLOSE_SIGNIN = 4001;
export const CLOSE_REFUSED = 4002;
export const CLOSE_REMOVED = 4003;
const FINAL = new Set([CLOSE_ENDED, CLOSE_SIGNIN, CLOSE_REMOVED, 1008, 1009]);
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];
// The relay's frame cap is 1 MiB; anything bigger is dropped here (and reported) rather than closing the socket.
export const MAX_MESSAGE = (1 << 20) - 1024;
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

  /** hello is the first message on every connection: the sign-in the relay checks (kept out of the URL). */
  constructor(url: string, hello: object, socketFactory: SocketFactory = u => new WebSocket(u)) {
    super();
    this.url = url;
    this.hello = hello;
    this.make = socketFactory;
    this.connect();
  }

  send(msg: object): void {
    clog('send-text', (msg as { t?: string }).t, 'to', (msg as { to?: string }).to ?? '*', 'ready', this.ws?.readyState);
    if (this.ws?.readyState !== 1) return;
    const text = JSON.stringify(msg);
    if (text.length > MAX_MESSAGE) { this.emit('oversize', (msg as { to?: string }).to ?? '', 'text'); return; }
    this.ws.send(text);
  }
  sendBin(to: string, payload: Uint8Array): void {
    clog('send-bin', kindName(payload), 'to', to || '*', 'ready', this.ws?.readyState);
    if (this.ws?.readyState !== 1) return;
    if (payload.length > MAX_MESSAGE) { this.emit('oversize', to, 'bin', payload); return; }
    this.ws.send(packFrame(to, payload));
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
    ws.onopen = () => { ws.send(JSON.stringify(this.hello)); };
    ws.onmessage = ev => {
      if (typeof ev.data === 'string') {
        let msg: unknown;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (!msg || typeof msg !== 'object') return;
        clog('recv-text', (msg as { t?: string }).t, 'from', (msg as { from?: string }).from ?? '-');
        if ((msg as { t?: unknown }).t === 'welcome') { this.tries = 0; this.openedOnce = true; this.refusedSince = 0; this.emit('open'); }
        this.emit('text', msg);
        return;
      }
      clog('recv-raw', typeof ev.data, Object.prototype.toString.call(ev.data));
      const f = unpackFrame(new Uint8Array(ev.data as ArrayBuffer));
      clog('recv-bin', f ? `${kindName(f.payload)} from ${f.peer}` : 'unframe failed');
      if (f) this.emit('bin', f.peer, f.payload);
    };
    ws.onclose = ev => {
      clog('socket-close', ev.code, ev.reason);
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
