// The socket to the collaborative-session relay (relay/src/worker.ts), and the binary message layout on top of it.
// Text frames are JSON control messages; binary frames are [u8 peer length][peer id][payload], where the payload is
// [u8 kind][u16 path length][path utf8][Yjs message].
import { EventEmitter } from 'node:events';

export const KIND_SYNC = 0;
export const KIND_AWARENESS = 1;

// Close codes from the relay that mean "don't try again".
export const CLOSE_ENDED = 4000;
export const CLOSE_SIGNIN = 4001;
export const CLOSE_REFUSED = 4002;
const FINAL = new Set([CLOSE_ENDED, CLOSE_SIGNIN, CLOSE_REFUSED, 1008, 1009]);
const BACKOFF_MS = [500, 1000, 2000, 4000, 8000];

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
 *  'bin' (from, payload), 'down' (lost, will retry), 'closed' ({ code, reason }: gone for good). */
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

  constructor(url: string, socketFactory: SocketFactory = u => new WebSocket(u)) {
    super();
    this.url = url;
    this.make = socketFactory;
    this.connect();
  }

  send(msg: object): void {
    if (this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
  }
  sendBin(to: string, payload: Uint8Array): void {
    if (this.ws?.readyState === 1) this.ws.send(packFrame(to, payload));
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
    ws.onopen = () => { this.tries = 0; this.emit('open'); };
    ws.onmessage = ev => {
      if (typeof ev.data === 'string') {
        let msg: unknown;
        try { msg = JSON.parse(ev.data); } catch { return; }
        if (msg && typeof msg === 'object') this.emit('text', msg);
        return;
      }
      const f = unpackFrame(new Uint8Array(ev.data as ArrayBuffer));
      if (f) this.emit('bin', f.peer, f.payload);
    };
    ws.onclose = ev => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (this.stopped) return;
      if (FINAL.has(ev.code)) { this.stopped = true; this.emit('closed', { code: ev.code, reason: ev.reason }); return; }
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
