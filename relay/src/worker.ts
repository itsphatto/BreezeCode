// Breeze collaborative-session relay: a Cloudflare Worker with one Durable Object per session.
// It passes messages between the host and guests and stores nothing (no file text, no tokens).
//   GET /s/<sessionId>?role=host|guest  → WebSocket; its first message is { t: 'hello', provider, token }
//   GET /j/<sessionId>                                                     → "Open in Breeze" page
import { ICON } from './icon.ts';
import { Room, unframe, type Role, type User } from './room.ts';

interface Env { SESSION: DurableObjectNamespace }
interface Attachment { peer: string; role: Role; user: User; admitted: boolean }
// A socket that hasn't signed in yet (its first message does that).
interface Pending { pending: true; role: Role; since: number }

const SESSION_ID = /^[0-9a-f]{32}$/;
const MAX_PEERS = 8;
const RATE_PER_SEC = 200;
const MAX_FRAME = 1 << 20;   // 1 MiB
const HOST_GRACE_MS = 60_000;
const SESSION_ENDED = 4000;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const [, kind, id] = url.pathname.split('/');
    if (!id || !SESSION_ID.test(id)) return new Response('Not found', { status: 404 });
    if (kind === 'j') return joinPage(id);
    if (kind !== 's') return new Response('Not found', { status: 404 });
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    return env.SESSION.get(env.SESSION.idFromName(id)).fetch(req);
  },
};

function joinPage(id: string): Response {
  const link = `breeze://join/${id}`;
  // Colours and fonts follow src/renderer/breeze.css.
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Join a Breeze session</title><link rel="icon" href="${ICON}">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400..600&family=Unbounded:wght@500&display=swap">
<style>
:root{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#1d1d1f;color:#f5f5f7;font:17px/1.55 "Instrument Sans",system-ui,sans-serif}
main{width:100%;max-width:560px;padding:56px 48px 40px;text-align:center;background:#232325;border:1px solid rgba(255,255,255,.12);border-radius:24px;box-shadow:0 24px 64px rgba(0,0,0,.4)}
img{display:block;width:88px;height:88px;margin:0 auto 28px}
h1{margin:0 0 14px;font:500 28px/1.4 Unbounded,"Instrument Sans",system-ui,sans-serif;text-wrap:balance}
p{margin:0;color:#aaa;text-wrap:balance}
a{color:#7b9bd5;white-space:nowrap}
.open{display:block;margin:36px 0 28px;padding:16px 24px;border-radius:12px;background:#0a6cd8;color:#f5f5f7;font-weight:600;text-decoration:none;transition:filter .15s}
.open:hover{filter:brightness(1.12)}
a:focus-visible{outline:2px solid #8fc3ff;outline-offset:3px}
.get{padding-top:24px;border-top:1px solid rgba(255,255,255,.12);font-size:15px}
</style>
<main><img src="${ICON}" alt="Breeze Code"><h1>You're invited to a Breeze session</h1><p>Code together, live, in Breeze Code.</p>
<a class="open" href="${link}">Open in Breeze</a>
<p class="get">Don't have it yet? <a href="https://github.com/itsphatto/BreezeCode/releases/latest">Download Breeze Code</a>, then open this link again.</p></main>
<script>location.href=${JSON.stringify(link)}</script>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

/** Checks a sign-in with its provider and keeps only the public profile. The token itself is not kept. */
async function verify(provider: string | null, token: string | null): Promise<User | null> {
  if (!token) return null;
  try {
    if (provider === 'github') {
      const r = await fetch('https://api.github.com/user', {
        headers: { Authorization: `Bearer ${token}`, 'User-Agent': 'breeze-relay', Accept: 'application/vnd.github+json' },
      });
      if (!r.ok) return null;
      const u = await r.json() as { login: string; name?: string; avatar_url?: string };
      return { provider, login: u.login, name: u.name || u.login, avatar: u.avatar_url || '' };
    }
    if (provider === 'google') {
      const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) return null;
      const u = await r.json() as { email?: string; name?: string; picture?: string };
      if (!u.email) return null;
      return { provider, login: u.email.toLowerCase(), name: u.name || u.email, avatar: u.picture || '' };
    }
  } catch { /* provider unreachable */ }
  return null;
}

const randomPeer = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');

export class Session implements DurableObject {
  private readonly state: DurableObjectState;
  private readonly room: Room;
  private readonly sockets = new Map<string, WebSocket>();
  private readonly ready: Promise<void>;

  constructor(state: DurableObjectState) {
    this.state = state;
    this.room = new Room({ maxPeers: MAX_PEERS, ratePerSec: RATE_PER_SEC, now: () => Date.now() });
    // Woken from hibernation: put back every peer whose socket is still open, with no join checks (the host may be
    // away during its grace period), and the pinned host account.
    for (const ws of state.getWebSockets()) {
      const a = ws.deserializeAttachment() as Attachment | Pending | null;
      if (a && 'peer' in a) { this.room.restore(a.peer, a.role, a.user, a.admitted); this.sockets.set(a.peer, ws); }
    }
    this.ready = state.blockConcurrencyWhile(async () => {
      const key = await state.storage.get<string>('hostKey');
      if (key) this.room.hostKey ??= key;
    });
  }

  // The socket is accepted at once; it signs in with its first message ({ t: 'hello', provider, token }), so the
  // token never appears in a URL (request logs).
  async fetch(req: Request): Promise<Response> {
    await this.ready;
    const role: Role = new URL(req.url).searchParams.get('role') === 'host' ? 'host' : 'guest';
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ pending: true, role, since: Date.now() } satisfies Pending);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    await this.ready;
    const a = ws.deserializeAttachment() as Attachment | Pending | null;
    if (!a) return;
    const size = typeof data === 'string' ? data.length : data.byteLength;
    if (size > MAX_FRAME) { ws.close(1009, 'message too big'); return; }
    if ('pending' in a) { await this.hello(ws, a, data); return; }
    if (!this.room.allow(a.peer)) { ws.close(1008, 'too many messages'); return; }
    if (typeof data === 'string') {
      let msg: unknown;
      try { msg = JSON.parse(data); } catch { return; }
      if (!msg || typeof msg !== 'object' || Array.isArray(msg)) return;
      const m = msg as Record<string, unknown>;
      const out = this.room.text(a.peer, m);
      this.deliver(out);
      if (m.t === 'admit' && typeof m.to === 'string') this.markAdmitted(m.to);
      for (const peer of out.close ?? []) this.sockets.get(peer)?.close(4003, 'removed by the host');
      return;
    }
    const f = unframe(new Uint8Array(data));
    if (f) this.deliver(this.room.binary(a.peer, f.peer, f.payload));
  }

  async webSocketClose(ws: WebSocket): Promise<void> { await this.gone(ws); }
  async webSocketError(ws: WebSocket): Promise<void> { await this.gone(ws); }

  // The host may come back within the grace period; after it, everyone still here is told the session ended.
  async alarm(): Promise<void> {
    if (this.room.hasHost) return;
    for (const ws of this.sockets.values()) ws.close(SESSION_ENDED, 'session ended');
    await this.state.storage.deleteAll();
  }

  private async hello(ws: WebSocket, p: Pending, data: string | ArrayBuffer): Promise<void> {
    let m: { t?: unknown; provider?: unknown; token?: unknown } = {};
    try { if (typeof data === 'string') m = JSON.parse(data); } catch { /* not JSON */ }
    if (m.t !== 'hello') { ws.close(4001, 'sign-in failed'); return; }
    const user = await verify(typeof m.provider === 'string' ? m.provider : null, typeof m.token === 'string' ? m.token : null);
    if (!user) { ws.close(4001, 'sign-in failed'); return; }
    const peer = randomPeer();
    const res = this.room.join(peer, p.role, user);
    if (!res.ok) { ws.close(4002, res.reason); return; }
    for (const old of res.close) { this.sockets.get(old)?.close(4003, 'replaced'); this.sockets.delete(old); }
    ws.serializeAttachment({ peer, role: p.role, user, admitted: false } satisfies Attachment);
    this.sockets.set(peer, ws);
    ws.send(JSON.stringify({ t: 'welcome', peer, user }));
    if (p.role === 'host') {
      // Guests who knocked while the host was away aren't forgotten.
      for (const w of this.room.waiting()) ws.send(JSON.stringify({ t: 'peer-joined', peer: w.peer, user: w.user }));
      await this.state.storage.put('hostKey', this.room.hostKey);
      await this.state.storage.deleteAlarm();
    }
    this.deliver(res.out);
  }

  private markAdmitted(peer: string): void {
    const ws = this.sockets.get(peer);
    const a = ws?.deserializeAttachment() as Attachment | null;
    if (ws && a && this.room.isAdmitted(peer)) ws.serializeAttachment({ ...a, admitted: true });
  }

  private async gone(ws: WebSocket): Promise<void> {
    const a = ws.deserializeAttachment() as Attachment | Pending | null;
    if (!a || !('peer' in a) || this.sockets.get(a.peer) !== ws) return;
    this.sockets.delete(a.peer);
    this.deliver(this.room.leave(a.peer));
    if (a.role === 'host') await this.state.storage.setAlarm(Date.now() + HOST_GRACE_MS);
  }

  private deliver(out: { to: string; data: string | Uint8Array }[]): void {
    for (const o of out) {
      try { this.sockets.get(o.to)?.send(o.data); } catch { /* closing */ }
    }
  }
}
