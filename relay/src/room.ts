// The relay's routing rules, kept free of Cloudflare APIs so they can be tested on plain Node.
// The host is the hub: guests talk only to the host (so the host can refuse a read-only guest's edits), and the
// host talks to one guest or all of them. The relay adds who sent each message; a client can't claim to be another.

export interface User { provider: string; login: string; name: string; avatar: string }
export type Role = 'host' | 'guest';
export interface Out { to: string; data: string | Uint8Array }
export type JoinResult = { ok: true; out: Out[] } | { ok: false; reason: 'full' | 'host-exists' | 'no-host' };

interface Peer { role: Role; user: User; tokens: number; at: number }

// Messages only the relay may send.
const RELAY_ONLY = new Set(['welcome', 'peer-joined', 'peer-left', 'host-gone', 'host-back']);

const enc = new TextEncoder();
const dec = new TextDecoder();

/** A binary frame: [u8 id length][id utf8][payload]. Going in, the id names the recipient (empty: everyone the sender
 *  may reach); coming out, the relay puts the sender's id there. */
export function frame(peer: string, payload: Uint8Array): Uint8Array {
  const id = enc.encode(peer);
  const out = new Uint8Array(1 + id.length + payload.length);
  out[0] = id.length;
  out.set(id, 1);
  out.set(payload, 1 + id.length);
  return out;
}
export function unframe(data: Uint8Array): { peer: string; payload: Uint8Array } | null {
  if (data.length < 1 || data.length < 1 + data[0]) return null;
  return { peer: dec.decode(data.subarray(1, 1 + data[0])), payload: data.slice(1 + data[0]) };
}

export class Room {
  private readonly peers = new Map<string, Peer>();
  private host: string | null = null;
  private readonly opts: { maxPeers: number; ratePerSec: number; now: () => number };

  constructor(opts: { maxPeers: number; ratePerSec: number; now: () => number }) { this.opts = opts; }

  get hasHost(): boolean { return this.host !== null; }
  get size(): number { return this.peers.size; }
  roleOf(peer: string): Role | undefined { return this.peers.get(peer)?.role; }

  join(peer: string, role: Role, user: User): JoinResult {
    if (this.peers.size >= this.opts.maxPeers) return { ok: false, reason: 'full' };
    if (role === 'host' && this.host) return { ok: false, reason: 'host-exists' };
    if (role === 'guest' && !this.host) return { ok: false, reason: 'no-host' };
    this.peers.set(peer, { role, user, tokens: this.opts.ratePerSec, at: this.opts.now() });
    if (role === 'host') {
      this.host = peer;
      return { ok: true, out: this.guests().map(to => ({ to, data: JSON.stringify({ t: 'host-back', peer }) })) };
    }
    return { ok: true, out: [{ to: this.host!, data: JSON.stringify({ t: 'peer-joined', peer, user }) }] };
  }

  leave(peer: string): Out[] {
    const p = this.peers.get(peer);
    if (!p) return [];
    this.peers.delete(peer);
    if (p.role === 'host') {
      this.host = null;
      return this.guests().map(to => ({ to, data: JSON.stringify({ t: 'host-gone' }) }));
    }
    const msg = JSON.stringify({ t: 'peer-left', peer });
    return [...this.peers.keys()].map(to => ({ to, data: msg }));
  }

  text(from: string, msg: Record<string, unknown>): Out[] {
    const p = this.peers.get(from);
    if (!p || typeof msg.t !== 'string' || RELAY_ONLY.has(msg.t)) return [];
    const data = JSON.stringify({ ...msg, from });
    return this.targets(p.role, typeof msg.to === 'string' ? msg.to : '').map(to => ({ to, data }));
  }

  binary(from: string, to: string, payload: Uint8Array): Out[] {
    const p = this.peers.get(from);
    if (!p) return [];
    const data = frame(from, payload);
    return this.targets(p.role, to).map(t => ({ to: t, data }));
  }

  /** Spends one message from the peer's allowance (refilled at ratePerSec). False: over the limit. */
  allow(peer: string): boolean {
    const p = this.peers.get(peer);
    if (!p) return false;
    const now = this.opts.now();
    p.tokens = Math.min(this.opts.ratePerSec, p.tokens + (now - p.at) * this.opts.ratePerSec / 1000);
    p.at = now;
    if (p.tokens < 1) return false;
    p.tokens -= 1;
    return true;
  }

  private guests(): string[] { return [...this.peers].filter(([, p]) => p.role === 'guest').map(([id]) => id); }

  // A guest reaches only the host; the host reaches the named guest, or every guest.
  private targets(role: Role, to: string): string[] {
    if (role === 'guest') return this.host ? [this.host] : [];
    if (to) return this.peers.get(to)?.role === 'guest' ? [to] : [];
    return this.guests();
  }
}
