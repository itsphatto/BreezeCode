// src/main/collabsession.ts: host and guests through an in-memory relay that routes like relay/src/room.ts
// (guests reach only the host; the host reaches one guest or all; the relay stamps the sender).
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const awarenessProtocol = require('y-protocols/awareness');
const Y = require('yjs');
const { HostSession, GuestSession } = require('../src/main/collabsession.js');
const { packPayload, KIND_SYNC, KIND_AWARENESS } = require('../src/main/collabwire.js');
const encoding = require('lib0/encoding');
const syncProtocol = require('y-protocols/sync');

const tick = () => new Promise(r => setImmediate(r));
const settle = async (n = 20) => { for (let i = 0; i < n; i++) await tick(); };
const user = login => ({ provider: 'github', login, name: login.toUpperCase(), avatar: '' });
// Every session made here: ended after the tests, so their awareness timers let the process exit.
const live = [];
test.after(() => { for (const s of live) { if (s.end) s.end(); else s.leave(); } });

function hub({ max = 8 } = {}) {
  const peers = new Map();
  let host = null, n = 0;
  const deliver = (to, ev, ...args) => { const l = peers.get(to); if (l) setImmediate(() => l.emit(ev, ...args)); };
  const targets = (from, to) => from === host ? (to ? [to] : [...peers.keys()].filter(p => p !== host)) : (host ? [host] : []);
  function connect(role, u) {
    const id = 'p' + (++n);
    const link = new EventEmitter();
    link.id = id;
    link.user = u;
    link.send = msg => { if (peers.has(id)) for (const t of targets(id, msg.to)) deliver(t, 'text', { ...msg, from: id }); };
    link.sendBin = (to, payload) => { if (peers.has(id)) for (const t of targets(id, to)) deliver(t, 'bin', id, payload); };
    link.close = () => {
      if (!peers.delete(id)) return;
      if (id === host) { host = null; for (const p of peers.keys()) deliver(p, 'text', { t: 'host-gone' }); }
      else for (const p of peers.keys()) deliver(p, 'text', { t: 'peer-left', peer: id });
    };
    if (peers.size >= max) { setImmediate(() => link.emit('closed', { code: 4002, reason: 'full' })); return link; }
    peers.set(id, link);
    if (role === 'host') host = id;
    setImmediate(() => {
      link.emit('text', { t: 'welcome', peer: id, user: u });
      if (role === 'guest') deliver(host, 'text', { t: 'peer-joined', peer: id, user: u });
    });
    return link;
  }
  // The host's connection drops and comes back. Like the real relay, this greets the host again and then reports the
  // guests still waiting (use it only while no guest is let in).
  let away = null;
  const hostDrop = () => { away = host; host = null; };
  const hostReturn = () => {
    host = away;
    deliver(host, 'text', { t: 'welcome', peer: host, user: peers.get(host).user });
    for (const [id, l] of peers) if (id !== host) deliver(host, 'text', { t: 'peer-joined', peer: id, user: l.user });
  };
  return { connect, hostDrop, hostReturn };
}

function setup({ files = { 'a.ts': 'hello world' }, max } = {}) {
  const h = hub({ max });
  const saved = [];
  const list = Object.keys(files).map(p => ({ path: p, size: files[p].length, openable: true }));
  const host = new HostSession({
    link: h.connect('host', user('host')), root: process.cwd(), user: user('host'), list,
    readText: async rel => files[rel] ?? null,
    save: async (rel, text) => { saved.push([rel, text]); },
  });
  live.push(host);
  const requests = [];
  host.on('join-request', r => requests.push(r));
  const guest = (login = 'g') => {
    const g = new GuestSession({ link: h.connect('guest', user(login)) });
    live.push(g);
    g.statuses = [];
    g.on('status', s => g.statuses.push(s));
    g.on('tree', t => { g.tree = t; });
    return g;
  };
  return { host, guest, requests, saved, relay: h };
}

async function joined(s, login = 'g', role = 'edit') {
  const g = s.guest(login);
  await settle();
  const r = s.requests.find(q => q.user.login === login);
  s.host.approve(r.peer, role);
  await settle();
  g.peer = r.peer;
  return g;
}

test('join needs approval', async () => {
  const s = setup();
  const g = s.guest();
  await settle();
  assert.equal(s.requests.length, 1);
  assert.equal(g.tree, undefined);
  assert.deepEqual(g.statuses, ['waiting']);
});

test("guests aren't told a Google user's email", async () => {
  const s = setup();
  const g = s.guest();
  await settle();
  s.host.approve(s.requests[0].peer, 'edit');
  const ada = { provider: 'google', login: 'ada@example.com', name: 'ada@example.com', avatar: '' };
  live.push(new GuestSession({ link: s.relay.connect('guest', ada) }));
  await settle();
  let seen;
  g.on('participants', p => { seen = p; });
  s.host.approve(s.requests.find(r => r.user.login === ada.login).peer, 'read');
  await settle();
  assert.equal(seen.length, 3);
  assert.ok(!JSON.stringify(seen).includes('@'));
  assert.equal(seen[2].name, 'Google user');
  assert.equal(seen[1].login, 'g');
});

test('deny sends denied', async () => {
  const s = setup();
  const g = s.guest();
  await settle();
  s.host.approve(s.requests[0].peer, null);
  await settle();
  assert.deepEqual(g.statuses, ['waiting', 'denied']);
});

test('guest open gets host text', async () => {
  const s = setup();
  const g = await joined(s);
  assert.deepEqual(g.tree.map(e => e.path), ['a.ts']);
  assert.equal(await g.open('a.ts'), 'hello world');
});

test('guest edit reaches host as remote-edit', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  const seen = [];
  s.host.on('remote-edit', e => seen.push(e));
  g.localEdit('a.ts', [{ start: 5, end: 5, text: ',' }]);
  await settle();
  assert.equal(s.host.docText('a.ts'), 'hello, world');
  assert.deepEqual(seen, [{ rel: 'a.ts', edits: [{ start: 5, end: 5, text: ',' }] }]);
});

test('host edit reaches guest', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  const seen = [];
  g.on('remote-edit', e => seen.push(e));
  s.host.localEdit('a.ts', [{ start: 0, end: 5, text: 'HELLO' }]);
  await settle();
  assert.deepEqual(seen, [{ rel: 'a.ts', edits: [{ start: 0, end: 5, text: 'HELLO' }] }]);
});

test('edits from one guest reach another', async () => {
  const s = setup();
  const g1 = await joined(s, 'one');
  const g2 = await joined(s, 'two');
  await g1.open('a.ts');
  await g2.open('a.ts');
  const seen = [];
  g2.on('remote-edit', e => seen.push(e));
  g1.localEdit('a.ts', [{ start: 11, end: 11, text: '!' }]);
  await settle();
  assert.deepEqual(seen.map(e => e.edits), [[{ start: 11, end: 11, text: '!' }]]);
});

test('read-only update is dropped', async () => {
  const s = setup();
  const g = await joined(s, 'g', 'read');
  await g.open('a.ts');
  // A modified client sends an update anyway.
  const other = new Y.Doc();
  other.getText('t').insert(0, 'EVIL ');
  const e = encoding.createEncoder();
  syncProtocol.writeUpdate(e, Y.encodeStateAsUpdate(other));
  g.link.sendBin('', packPayload(KIND_SYNC, 'a.ts', encoding.toUint8Array(e)));
  g.localEdit('a.ts', [{ start: 0, end: 0, text: 'x' }]);
  await settle();
  assert.equal(s.host.docText('a.ts'), 'hello world');
});

test('open outside list refused', async () => {
  const s = setup();
  const g = await joined(s);
  await assert.rejects(g.open('../secret.txt'), /can't share/);
  await assert.rejects(g.open('.env'), /can't share/);
});

test('kick stops edits', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  s.host.kick(g.peer);
  await settle();
  assert.ok(g.statuses.includes('kicked'));
  g.localEdit('a.ts', [{ start: 0, end: 0, text: 'x' }]);
  await settle();
  assert.equal(s.host.docText('a.ts'), 'hello world');
});

test('kicked account is turned away when it comes back', async () => {
  const s = setup();
  const g = await joined(s);
  s.host.kick(g.peer);
  await settle();
  const again = s.guest('g');
  await settle();
  assert.ok(again.statuses.includes('denied'));
});

test('cursor awareness reaches other side with name and color', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  const seen = [];
  s.host.on('cursors', c => seen.push(c));
  g.localCursor('a.ts', 6, 11);
  await settle();
  const last = seen.filter(c => c.rel === 'a.ts').pop();
  assert.equal(last.list.length, 1);
  assert.deepEqual({ ...last.list[0], peer: undefined }, { peer: undefined, name: 'G', color: s.host.participants[1].color, anchor: 6, head: 11 });
});

test('a guest cannot speak for someone else in awareness', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  const fake = new awarenessProtocol.Awareness(new Y.Doc());
  fake.setLocalState({ peer: 'someone-else', rel: 'a.ts' });
  g.link.sendBin('', packPayload(KIND_AWARENESS, '', awarenessProtocol.encodeAwarenessUpdate(fake, [fake.clientID])));
  await settle();
  const peers = [...s.host.awareness.getStates().values()].map(st => st.peer);
  assert.ok(!peers.includes('someone-else'));
  fake.destroy();
});

test('guest save asks host to save', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  g.localEdit('a.ts', [{ start: 0, end: 0, text: '// ' }]);
  g.save('a.ts');
  await settle();
  assert.deepEqual(s.saved, [['a.ts', '// hello world']]);
});

test('ninth join refused', async () => {
  const s = setup();
  const gs = [];
  for (let i = 1; i <= 7; i++) gs.push(await joined(s, 'g' + i));
  const ninth = s.guest('g9');
  await settle();
  assert.ok(ninth.statuses.includes('failed'));
});

test('host leaving makes guests host-gone', async () => {
  const s = setup();
  const g = await joined(s);
  s.host.end();
  await settle();
  assert.ok(g.statuses.includes('ended') || g.statuses.includes('host-gone'));
});

test('a guest who knocked while the host was away is asked about when it returns', async () => {
  const s = setup();
  await settle();
  s.relay.hostDrop();
  const g = s.guest();
  await settle();
  assert.equal(s.requests.length, 0);
  s.relay.hostReturn();
  await settle();
  assert.equal(s.requests.length, 1);
  s.host.approve(s.requests[0].peer, 'edit');
  await settle();
  assert.deepEqual(g.statuses, ['waiting', 'joined']);
});

test('an account let in before gets back in when the host returns', async () => {
  const s = setup();
  const first = await joined(s);
  first.leave();
  await settle();
  s.relay.hostDrop();
  const again = s.guest('g');
  await settle();
  s.relay.hostReturn();
  await settle();
  assert.deepEqual(again.statuses, ['waiting', 'joined']);
  assert.equal(s.requests.length, 1);
});

test('a host that reconnects is not asked about the same guest twice', async () => {
  const s = setup();
  s.guest();
  await settle();
  s.relay.hostDrop();
  s.relay.hostReturn();
  await settle();
  assert.equal(s.requests.length, 1);
});

test('approving admits the guest at the relay; denying evicts it', async () => {
  const s = setup();
  const sent = [];
  const send = s.host.link.send.bind(s.host.link);
  s.host.link.send = m => { sent.push(m); send(m); };
  s.guest('a'); s.guest('b');
  await settle();
  s.host.approve(s.requests[0].peer, 'edit');
  s.host.approve(s.requests[1].peer, null);
  assert.ok(sent.some(m => m.t === 'admit' && m.to === s.requests[0].peer));
  assert.ok(sent.some(m => m.t === 'evict' && m.to === s.requests[1].peer));
});

test('the file list arrives in parts and is put together', async () => {
  const files = {};
  for (let i = 0; i < 4500; i++) files['f' + i + '.txt'] = 'x';
  const s = setup({ files });
  const g = await joined(s);
  assert.equal(g.tree.length, 4500);
});

test('a file too big for the relay closes for guests and cannot reopen', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  const gone = [];
  g.on('file-gone', f => gone.push(f.rel));
  s.host.link.emit('oversize', '', 'bin', packPayload(KIND_SYNC, 'a.ts', new Uint8Array([2])));
  await settle();
  assert.deepEqual(gone, ['a.ts']);
  await assert.rejects(g.open('a.ts'), /can't share/);
});

test('an editing guest keeps editing while the host is away', async () => {
  const s = setup();
  const g = await joined(s);
  await g.open('a.ts');
  g.link.emit('text', { t: 'host-gone' });
  g.localEdit('a.ts', [{ start: 0, end: 0, text: 'x' }]);
  assert.equal(g.docText('a.ts'), 'xhello world');
});

test('someone who gives up before an answer is no longer asked about', async () => {
  const s = setup();
  const gone = [];
  s.host.on('join-gone', p => gone.push(p));
  const g = s.guest('g');
  await settle();
  const { peer } = s.requests[0];
  g.leave();
  await settle();
  assert.deepEqual(gone, [peer]);
  s.guest('h2'); s.guest('h2'); // the same account on a newer connection: only the newest is asked about
  await settle();
  assert.equal(gone.length, 2);
  const g3 = await joined(s, 'g3');
  g3.leave();
  await settle();
  assert.equal(gone.length, 2); // already let in: nothing was being asked
});

test('the host changes a role without a new join', async () => {
  const s = setup();
  const g = await joined(s, 'g', 'read');
  await g.open('a.ts');
  const roles = [];
  g.on('role', r => roles.push(r));
  const before = g.statuses.length;
  s.host.setRole(g.peer, 'edit');
  await settle();
  assert.deepEqual(roles, ['edit']);
  assert.equal(g.statuses.length, before);
  g.localEdit('a.ts', [{ start: 0, end: 0, text: '!' }]);
  await settle();
  assert.equal(s.host.docText('a.ts'), '!hello world');
  s.host.setRole(g.peer, 'read');
  await settle();
  g.localEdit('a.ts', [{ start: 0, end: 0, text: '?' }]);
  await settle();
  assert.equal(s.host.docText('a.ts'), '!hello world');
  assert.equal(s.host.participants[1].role, 'read');
});

test('each side hears which file the others are in, also one nobody else has open', async () => {
  const s = setup({ files: { 'a.ts': 'hello world', 'b.ts': 'bee' } });
  const g = await joined(s);
  let where, carets;
  g.on('where', l => { where = l; });
  g.on('cursors', r => { if (r.rel === 'b.ts') carets = r.list; });
  s.host.localCursor('b.ts', 2, 2);
  await settle();
  assert.deepEqual(where, [{ peer: s.host.self, rel: 'b.ts' }]);
  await g.open('b.ts'); // following it there: the caret has its place now
  await settle();
  assert.equal(carets[0].head, 2);
  s.host.localCursor(null);
  await settle();
  assert.equal(where[0].rel, null);
});
