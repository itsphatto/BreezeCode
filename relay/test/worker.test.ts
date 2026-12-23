// The Durable Object (src/worker.ts) with stand-ins for the Cloudflare runtime: who may connect, and for how long.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Session } from '../src/worker.ts';

class Sock {
  readyState = 1; sent: string[] = []; closed: number | null = null; private att: unknown = null;
  send(d: string) { this.sent.push(d); }
  close(code: number) { this.readyState = 3; this.closed = code; }
  serializeAttachment(a: unknown) { this.att = structuredClone(a); }
  deserializeAttachment() { return structuredClone(this.att); }
}
function object() {
  const sockets: Sock[] = [], store = new Map<string, unknown>();
  const o = { alarm: null as number | null, store };
  const state = {
    getWebSockets: () => sockets, acceptWebSocket: (w: Sock) => { sockets.push(w); },
    blockConcurrencyWhile: (f: () => Promise<void>) => f(),
    storage: {
      get: async (k: string) => store.get(k), put: async (k: string, v: unknown) => { store.set(k, v); },
      delete: async (k: string) => store.delete(k), deleteAll: async () => { store.clear(); },
      setAlarm: async (t: number) => { o.alarm = t; }, deleteAlarm: async () => { o.alarm = null; },
    },
  };
  const s = new Session(state as never);
  const connect = async (role: string) => {
    const r = await s.fetch(new Request(`https://r/s/x?role=${role}`));
    return { status: r.status, ws: sockets.at(-1)! };
  };
  const hello = (ws: Sock, token: string) => s.webSocketMessage(ws as never, JSON.stringify({ t: 'hello', provider: 'github', token }));
  return { s, o, connect, hello };
}
const g = globalThis as unknown as Record<string, unknown>;
g.WebSocketPair = class { 0 = new Sock(); 1 = new Sock(); };
const NodeResponse = globalThis.Response;
// Node's Response refuses status 101; Cloudflare's takes it.
g.Response = class extends NodeResponse { constructor(b: BodyInit | null, i?: ResponseInit) { const up = i?.status === 101; super(b, up ? { status: 200 } : i); if (up) Object.defineProperty(this, 'status', { value: 101 }); } };
let checks = 0;
g.fetch = async (u: string, init: { headers: { Authorization: string } }) => {
  checks++;
  await new Promise(r => setImmediate(r));
  if (u.includes('googleapis')) return NodeResponse.json({ sub: init.headers.Authorization.slice(7), email: 'someone@example.com' });
  return NodeResponse.json({ login: init.headers.Authorization.slice(7) });
};

test('a socket that never signs in is dropped', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const { s, o, connect } = object();
  const { ws } = await connect('guest');
  assert.equal(o.alarm, 11_000);
  t.mock.timers.setTime(11_000);
  await s.alarm();
  assert.equal(ws.closed, 4001);
  assert.equal(o.alarm, null);
});

test('an invite can be looked up without joining: 404 before the session starts and after it ends', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1000 });
  const { s, connect, hello } = object();
  const look = () => s.fetch(new Request('https://r/s/x?look=1'));
  assert.equal((await look()).status, 404);
  const { ws } = await connect('host');
  await hello(ws, 'ploy');
  const sent = ws.sent.length;
  assert.deepEqual(await (await look()).json(), { host: { name: 'ploy', avatar: '' } });
  assert.equal(ws.sent.length, sent); // the host isn't told
  ws.close(1000);
  await s.webSocketClose(ws as never);
  assert.deepEqual(await (await look()).json(), { host: null }); // it may be back within a minute
  t.mock.timers.setTime(70_000);
  await s.alarm();
  s['room'].hostKey = null; // the object is dropped once its storage is empty
  assert.equal((await look()).status, 404);
});

test('only so many sockets may wait to sign in', async () => {
  const { connect } = object();
  for (let i = 0; i < 16; i++) assert.equal((await connect('guest')).status, 101);
  assert.equal((await connect('guest')).status, 503);
});

test('two sign-ins on one socket never join twice', async () => {
  const { connect, hello } = object();
  const host = (await connect('host')).ws;
  await hello(host, 'host');
  const { ws } = await connect('guest');
  checks = 0;
  await Promise.all([hello(ws, 'a'), hello(ws, 'a')]);
  assert.equal(checks, 1);
  assert.equal(ws.closed, 4001);
  assert.equal(host.sent.filter(m => m.includes('peer-joined')).length, 0);
});

test('a Google account joins under a steady id, never its email', async () => {
  const { s, connect, hello } = object();
  const host = (await connect('host')).ws;
  await hello(host, 'host');
  for (const token of ['111', '111', '222']) {
    const { ws } = await connect('guest');
    await s.webSocketMessage(ws as never, JSON.stringify({ t: 'hello', provider: 'google', token }));
  }
  const users = host.sent.filter(m => m.includes('peer-joined')).map(m => JSON.parse(m).user);
  assert.equal(users.length, 3);
  assert.ok(!host.sent.join().includes('example.com'));
  assert.equal(users[0].name, 'Google user');
  assert.equal(users[0].login, users[1].login);
  assert.notEqual(users[0].login, users[2].login);
});

test('someone who leaves while their sign-in is checked does not join', async () => {
  const { connect, hello } = object();
  const host = (await connect('host')).ws;
  await hello(host, 'host');
  const { ws } = await connect('guest');
  const p = hello(ws, 'a');
  ws.readyState = 3;
  await p;
  assert.equal(host.sent.filter(m => m.includes('peer-joined')).length, 0);
});

test('the session ends a minute after the host leaves, not when a stray socket times out', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const { s, o, connect, hello } = object();
  const host = (await connect('host')).ws, guest = (await connect('guest')).ws;
  await hello(host, 'host');
  await hello(guest, 'a');
  host.readyState = 3;
  await s.webSocketClose(host as never);
  assert.equal(o.alarm, 60_000);
  const stray = (await connect('guest')).ws;
  assert.equal(o.alarm, 10_000);
  t.mock.timers.setTime(10_000);
  await s.alarm();
  assert.equal(stray.closed, 4001);
  assert.equal(guest.closed, null);
  t.mock.timers.setTime(60_000);
  await s.alarm();
  assert.equal(guest.closed, 4000);
  assert.equal(o.store.size, 0);
});
