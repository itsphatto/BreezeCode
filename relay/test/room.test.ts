// The relay's routing rules (src/room.ts), with no Cloudflare runtime. Run: cd relay && node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';
import { Room, frame, unframe, type Out, type User } from '../src/room.ts';

const user = (login: string): User => ({ provider: 'github', login, name: login, avatar: '' });
const room = (opts: Partial<{ maxPeers: number; ratePerSec: number; now: () => number }> = {}) =>
  new Room({ maxPeers: 8, ratePerSec: 200, now: () => 0, ...opts });
const json = (o: Out) => JSON.parse(o.data as string);

test('room full', () => {
  const r = room();
  assert.deepEqual(r.join('h', 'host', user('h')).ok, true);
  for (let i = 1; i < 8; i++) assert.equal(r.join('g' + i, 'guest', user('g' + i)).ok, true);
  assert.deepEqual(r.join('g9', 'guest', user('g9')), { ok: false, reason: 'full' });
});

test('second host refused', () => {
  const r = room();
  r.join('a', 'host', user('a'));
  assert.deepEqual(r.join('b', 'host', user('b')), { ok: false, reason: 'host-exists' });
});

test('guest before host', () => {
  assert.deepEqual(room().join('g', 'guest', user('g')), { ok: false, reason: 'no-host' });
});

test('peer-joined goes to the host only', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  const j = r.join('g2', 'guest', user('g2'));
  assert.ok(j.ok);
  assert.deepEqual(j.out.map(o => o.to), ['h']);
  assert.deepEqual(json(j.out[0]), { t: 'peer-joined', peer: 'g2', user: user('g2') });
});

test('guest text goes to host only', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  r.join('g2', 'guest', user('g2'));
  const out = r.text('g1', { t: 'join-request', to: 'g2', from: 'spoof' });
  assert.equal(out.length, 1);
  assert.equal(out[0].to, 'h');
  assert.equal(json(out[0]).from, 'g1');
});

test('host text with to is unicast', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  r.join('g2', 'guest', user('g2'));
  const out = r.text('h', { t: 'accept', to: 'g2' });
  assert.deepEqual(out.map(o => o.to), ['g2']);
  assert.deepEqual(r.text('h', { t: 'tree' }).map(o => o.to).sort(), ['g1', 'g2']);
});

test('relay-only messages from clients are dropped', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  assert.deepEqual(r.text('g1', { t: 'host-gone' }), []);
  assert.deepEqual(r.text('h', { t: 'peer-joined' }), []);
});

test('host binary broadcast skips sender, guest binary goes to host only', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  r.join('g2', 'guest', user('g2'));
  const pay = new Uint8Array([7, 8]);
  const all = r.binary('h', '', pay);
  assert.deepEqual(all.map(o => o.to).sort(), ['g1', 'g2']);
  assert.deepEqual(unframe(all[0].data as Uint8Array), { peer: 'h', payload: pay });
  const fromGuest = r.binary('g1', 'g2', pay);
  assert.deepEqual(fromGuest.map(o => o.to), ['h']);
  assert.deepEqual(unframe(fromGuest[0].data as Uint8Array)?.peer, 'g1');
});

test('frame round trip', () => {
  const f = frame('abc', new Uint8Array([1, 2, 3]));
  assert.deepEqual(unframe(f), { peer: 'abc', payload: new Uint8Array([1, 2, 3]) });
  assert.equal(unframe(new Uint8Array([9])), null);
});

test('rate limit closes', () => {
  const r = room({ ratePerSec: 50 });
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  for (let i = 0; i < 50; i++) assert.equal(r.allow('g1'), true);
  assert.equal(r.allow('g1'), false);
});

test('rate limit refills over time', () => {
  let t = 0;
  const r = room({ ratePerSec: 50, now: () => t });
  r.join('h', 'host', user('h'));
  for (let i = 0; i < 50; i++) r.allow('h');
  t = 1000;
  assert.equal(r.allow('h'), true);
});

test('host leave tells guests, guest leave tells the rest', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  r.join('g2', 'guest', user('g2'));
  const gl = r.leave('g1');
  assert.deepEqual(gl.map(o => o.to).sort(), ['g2', 'h']);
  assert.deepEqual(json(gl[0]), { t: 'peer-left', peer: 'g1' });
  const hl = r.leave('h');
  assert.deepEqual(hl.map(o => [o.to, json(o).t]), [['g2', 'host-gone']]);
  assert.equal(r.hasHost, false);
});

test('host coming back tells guests', () => {
  const r = room();
  r.join('h', 'host', user('h'));
  r.join('g1', 'guest', user('g1'));
  r.leave('h');
  const back = r.join('h2', 'host', user('h'));
  assert.ok(back.ok);
  assert.deepEqual(back.out.map(o => [o.to, json(o).t]), [['g1', 'host-back']]);
});
