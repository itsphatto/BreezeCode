// The relay's routing rules (src/room.ts), with no Cloudflare runtime. Run: cd relay && node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, frame, unframe, type Out, type User } from '../src/room.ts';

const user = (login: string): User => ({ provider: 'github', login, name: login, avatar: '' });
const room = (opts: Partial<{ maxPeers: number; ratePerSec: number; now: () => number }> = {}) =>
  new Room({ maxPeers: 8, ratePerSec: 200, now: () => 0, ...opts });
const json = (o: Out) => JSON.parse(o.data as string);
// A host with admitted guests g1..gn.
function session(n: number, opts = {}) {
  const r = room(opts);
  r.join('h', 'host', user('h'));
  for (let i = 1; i <= n; i++) { r.join('g' + i, 'guest', user('g' + i)); r.text('h', { t: 'admit', to: 'g' + i }); }
  return r;
}

test('room full', () => {
  const r = room();
  assert.equal(r.join('h', 'host', user('h')).ok, true);
  for (let i = 1; i < 8; i++) assert.equal(r.join('g' + i, 'guest', user('g' + i)).ok, true);
  assert.deepEqual(r.join('g9', 'guest', user('g9')), { ok: false, reason: 'full' });
});

test('another account cannot take over as host', () => {
  const r = room();
  r.join('a', 'host', user('a'));
  assert.deepEqual(r.join('b', 'host', user('b')), { ok: false, reason: 'host-exists' });
  r.leave('a');
  assert.deepEqual(r.join('b2', 'host', user('b')), { ok: false, reason: 'host-exists' });
});

test('the same host account replaces its stale connection', () => {
  const r = room();
  r.join('a', 'host', user('a'));
  const again = r.join('a2', 'host', user('a'));
  assert.ok(again.ok);
  assert.deepEqual(again.close, ['a']);
  assert.equal(r.roleOf('a2'), 'host');
});

test('guest before any host', () => {
  assert.deepEqual(room().join('g', 'guest', user('g')), { ok: false, reason: 'no-host' });
});

test('one waiting connection per account', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('x1', 'guest', user('x'));
  const second = r.join('x2', 'guest', user('x'));
  assert.ok(second.ok);
  assert.deepEqual(second.close, ['x1']);
  assert.equal(r.size, 2);
});

test('peer-joined goes to the host only', () => {
  const r = session(1);
  const j = r.join('g2', 'guest', user('g2'));
  assert.ok(j.ok);
  assert.deepEqual(j.out.map(o => o.to), ['h']);
  assert.deepEqual(json(j.out[0]), { t: 'peer-joined', peer: 'g2', user: user('g2') });
});

test('guest text goes to host only', () => {
  const r = session(2);
  const out = r.text('g1', { t: 'join-request', to: 'g2', from: 'spoof' });
  assert.equal(out.length, 1);
  assert.equal(out[0].to, 'h');
  assert.equal(json(out[0]).from, 'g1');
});

test('host broadcast reaches admitted guests only; unicast reaches a waiting one', () => {
  const r = session(1);
  r.join('w', 'guest', user('w'));
  assert.deepEqual(r.text('h', { t: 'participants' }).map(o => o.to), ['g1']);
  assert.deepEqual(r.text('h', { t: 'accept', to: 'w' }).map(o => o.to), ['w']);
});

test('relay-only messages from clients are dropped', () => {
  const r = session(1);
  assert.deepEqual([...r.text('g1', { t: 'host-gone' })], []);
  assert.deepEqual([...r.text('h', { t: 'peer-joined' })], []);
});

test('evict asks the relay to close that socket', () => {
  const r = session(1);
  const out = r.text('h', { t: 'evict', to: 'g1' });
  assert.deepEqual(out.close, ['g1']);
  assert.equal(out.length, 0);
});

test('binary: host to admitted guests, guest to host, nothing from or to a waiting guest', () => {
  const r = session(2);
  r.join('w', 'guest', user('w'));
  const pay = new Uint8Array([7, 8]);
  const all = r.binary('h', '', pay);
  assert.deepEqual(all.map(o => o.to).sort(), ['g1', 'g2']);
  assert.deepEqual(unframe(all[0].data as Uint8Array), { peer: 'h', payload: pay });
  assert.deepEqual(r.binary('h', 'w', pay), []);
  assert.deepEqual(r.binary('w', '', pay), []);
  const fromGuest = r.binary('g1', 'g2', pay);
  assert.deepEqual(fromGuest.map(o => o.to), ['h']);
  assert.equal(unframe(fromGuest[0].data as Uint8Array)?.peer, 'g1');
});

test('frame round trip', () => {
  const f = frame('abc', new Uint8Array([1, 2, 3]));
  assert.deepEqual(unframe(f), { peer: 'abc', payload: new Uint8Array([1, 2, 3]) });
  assert.equal(unframe(new Uint8Array([9])), null);
});

test('rate limit closes a guest', () => {
  const r = session(1, { ratePerSec: 50 });
  for (let i = 0; i < 50; i++) assert.equal(r.allow('g1'), true);
  assert.equal(r.allow('g1'), false);
});

test('the host gets maxPeers times the allowance', () => {
  const r = session(1, { ratePerSec: 50 });
  for (let i = 0; i < 400; i++) assert.equal(r.allow('h'), true);
  assert.equal(r.allow('h'), false);
});

test('rate limit refills over time', () => {
  let t = 0;
  const r = session(1, { ratePerSec: 50, now: () => t });
  for (let i = 0; i < 50; i++) r.allow('g1');
  t = 1000;
  assert.equal(r.allow('g1'), true);
});

test('host leave tells admitted guests, guest leave tells the host', () => {
  const r = session(2);
  const gl = r.leave('g1');
  assert.deepEqual(gl.map(o => [o.to, json(o).t]), [['h', 'peer-left']]);
  const hl = r.leave('h');
  assert.deepEqual(hl.map(o => [o.to, json(o).t]), [['g2', 'host-gone']]);
  assert.equal(r.hasHost, false);
});

test('a guest may wait while the host is away, and the host coming back tells guests', () => {
  const r = session(1);
  r.leave('h');
  assert.equal(r.join('late', 'guest', user('late')).ok, true);
  const back = r.join('h2', 'host', user('h'));
  assert.ok(back.ok);
  assert.deepEqual(back.out.map(o => [o.to, json(o).t]), [['g1', 'host-back']]);
  assert.deepEqual(r.waiting().map(w => w.peer), ['late']);
});

test('restore puts peers back without checks', () => {
  const r = room({ maxPeers: 8 });
  r.restore('g1', 'guest', user('g1'), true);
  assert.equal(r.isAdmitted('g1'), true);
  assert.equal(r.hasHost, false);
});
