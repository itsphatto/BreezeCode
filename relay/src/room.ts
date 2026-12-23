// The relay's routing rules, kept free of Cloudflare APIs so they can be tested on plain Node.
// The host is the hub: guests talk only to the host (so the host can refuse a read-only guest's edits), and the
// host talks to one guest or every admitted guest. A guest is admitted only once the host lets it in ('admit'), so
// file text never reaches someone still waiting; 'evict' drops a guest's socket. The relay adds who sent each
// message, so a client can't claim to be another. The first host's account is pinned: nobody else can take over.

export interface User { provider: string; login: string; name: string; avatar: string }
export type Role = 'host' | 'guest';
export interface Out { to: string; data: string | Uint8Array }
export type JoinResult = { ok: true; out: Out[]; close: string[] } | { ok: false; reason: 'full' | 'host-exists' | 'no-host' };
/** A host's message the relay acts on itself: who to let through, and who to disconnect. */
export interface Control { close: string[] }

interface Peer { role: Role; user: User; admitted: boolean; tokens: number; at: number }

// Messages only the relay may send, and ones the relay handles itself (from the host).
const RELAY_ONLY = new Set(['welcome', 'peer-joined', 'peer-left', 'host-gone', 'host-back']);

const enc = new TextEncoder();
const dec = new TextDecoder();
export const userKey = (u: User) => `${u.provider}:${u.login}`;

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
  /** The account that hosts this session (set by the first host; kept by the Durable Object across hibernation). */
  hostKey: string | null;

  constructor(opts: { maxPeers: number; ratePerSec: number; now: () => number; hostKey?: string | null }) {
    this.opts = opts;
    this.hostKey = opts.hostKey ?? null;
  }

  get hasHost(): boolean { return this.host !== null; }
  /** Who is hosting right now (null while the host is away). */
  get hostUser(): User | null { return this.host ? this.peers.get(this.host)?.user ?? null : null; }
  get size(): number { return this.peers.size; }
  roleOf(peer: string): Role | undefined { return this.peers.get(peer)?.role; }
  isAdmitted(peer: string): boolean { return !!this.peers.get(peer)?.admitted; }

  join(peer: string, role: Role, user: User): JoinResult {
    const key = userKey(user);
    const close: string[] = [];
    if (role === 'host') {
      if (this.hostKey && this.hostKey !== key) return { ok: false, reason: 'host-exists' };
      // The same account again (a new connection while the old one hasn't timed out yet): the new one takes over.
      if (this.host) { close.push(this.host); this.peers.delete(this.host); this.host = null; }
    } else {
      if (!this.host && !this.hostKey) return { ok: false, reason: 'no-host' };
      // One waiting connection per account, so a stranger can't fill the room with sockets that were never let in.
      for (const [id, p] of this.peers) if (p.role === 'guest' && !p.admitted && userKey(p.user) === key) { close.push(id); this.peers.delete(id); }
    }
    if (this.peers.size >= this.opts.maxPeers) return { ok: false, reason: 'full' };
    this.peers.set(peer, { role, user, admitted: false, tokens: this.budget(role), at: this.opts.now() });
    if (role === 'host') {
      this.host = peer;
      this.hostKey = key;
      return { ok: true, close, out: this.admitted().map(to => ({ to, data: JSON.stringify({ t: 'host-back', peer }) })) };
    }
    // A guest arriving while the host is away waits; the host hears about it when it's back (the host asks on 'welcome').
    return { ok: true, close, out: this.host ? [{ to: this.host, data: JSON.stringify({ t: 'peer-joined', peer, user }) }] : [] };
  }

  /** Puts back a peer from a socket that survived hibernation, without the join checks. */
  restore(peer: string, role: Role, user: User, admitted: boolean): void {
    this.peers.set(peer, { role, user, admitted, tokens: this.budget(role), at: this.opts.now() });
    if (role === 'host') { this.host = peer; this.hostKey ??= userKey(user); }
  }

  /** The guests waiting to be let in (sent to a host when it connects, so none is forgotten). */
  waiting(): { peer: string; user: User }[] {
    return [...this.peers].filter(([, p]) => p.role === 'guest' && !p.admitted).map(([peer, p]) => ({ peer, user: p.user }));
  }

  leave(peer: string): Out[] {
    const p = this.peers.get(peer);
    if (!p) return [];
    this.peers.delete(peer);
    if (p.role === 'host') {
      this.host = null;
      return this.admitted().map(to => ({ to, data: JSON.stringify({ t: 'host-gone' }) }));
    }
    return this.host ? [{ to: this.host, data: JSON.stringify({ t: 'peer-left', peer }) }] : [];
  }

  /** A text message: forwarded, or (from the host) 'admit' / 'evict' acted on here. */
  text(from: string, msg: Record<string, unknown>): Out[] & Partial<Control> {
    const p = this.peers.get(from);
    if (!p || typeof msg.t !== 'string' || RELAY_ONLY.has(msg.t)) return [];
    const to = typeof msg.to === 'string' ? msg.to : '';
    if (p.role === 'host' && (msg.t === 'admit' || msg.t === 'evict')) {
      const g = this.peers.get(to);
      if (!g || g.role !== 'guest') return [];
      if (msg.t === 'admit') { g.admitted = true; return []; }
      const out: Out[] & Partial<Control> = [];
      out.close = [to];
      return out;
    }
    const data = JSON.stringify({ ...msg, from });
    // The host may answer a guest that is still waiting (accept, deny), but only by name.
    const targets = p.role === 'guest' ? (this.host ? [this.host] : [])
      : to ? (this.peers.get(to)?.role === 'guest' ? [to] : []) : this.admitted();
    return targets.map(t => ({ to: t, data }));
  }

  binary(from: string, to: string, payload: Uint8Array): Out[] {
    const p = this.peers.get(from);
    if (!p) return [];
    // File text and cursors only travel between the host and admitted guests.
    if (p.role === 'guest' && !p.admitted) return [];
    const data = frame(from, payload);
    const targets = p.role === 'guest' ? (this.host ? [this.host] : [])
      : to ? (this.peers.get(to)?.admitted ? [to] : []) : this.admitted();
    return targets.map(t => ({ to: t, data }));
  }

  /** Spends one message from the peer's allowance (refilled per second; the host, which sends for everyone, gets
   *  maxPeers times a guest's). False: over the limit. */
  allow(peer: string): boolean {
    const p = this.peers.get(peer);
    if (!p) return false;
    const now = this.opts.now(), cap = this.budget(p.role);
    p.tokens = Math.min(cap, p.tokens + (now - p.at) * cap / 1000);
    p.at = now;
    if (p.tokens < 1) return false;
    p.tokens -= 1;
    return true;
  }

  private budget(role: Role): number { return role === 'host' ? this.opts.ratePerSec * this.opts.maxPeers : this.opts.ratePerSec; }
  private admitted(): string[] { return [...this.peers].filter(([, p]) => p.role === 'guest' && p.admitted).map(([id]) => id); }
}
