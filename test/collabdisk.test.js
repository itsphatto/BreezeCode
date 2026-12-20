// src/main/collabmain.ts with a real folder and a fake relay: shared files that change on disk during a session.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { GuestSession } = require('../src/main/collabsession.js');
const { unpackFrame, packFrame, splitPayload, PartJoiner } = require('../src/main/collabwire.js');
const { registerCollab } = require('../src/main/collabmain.js');

const user = login => ({ provider: 'github', login, name: login, avatar: '' });
const until = async (ok, what) => { for (let i = 0; i < 300; i++) { if (await ok()) return; await new Promise(r => setTimeout(r, 10)); } assert.fail(`never: ${what}`); };

// The host's RelayLink runs on this WebSocket; the guest's link is joined to it directly.
async function session(t, files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'collabdisk-'));
  for (const [f, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), text); }
  const link = new EventEmitter();
  const joiner = new PartJoiner();
  let sock;
  const real = globalThis.WebSocket;
  globalThis.WebSocket = class {
    readyState = 1;
    constructor() { sock = this; setImmediate(() => { this.onopen(); this.onmessage({ data: JSON.stringify({ t: 'welcome', peer: 'h' }) }); }); }
    send(d) {
      if (typeof d === 'string') { const m = JSON.parse(d); if (m.t !== 'hello' && m.t !== 'admit') setImmediate(() => link.emit('text', { ...m, from: 'h' })); return; }
      const f = unpackFrame(d);
      assert.ok(d.length <= 1 << 20); // the relay's cap
      const whole = joiner.add('h', f.payload);
      if (whole) setImmediate(() => link.emit('bin', 'h', whole));
    }
    close() {}
  };
  const handlers = {}, events = [], open = new Map(), saves = [];
  const call = (ch, ...a) => handlers[ch](null, ...a);
  const page = { send(ch, m) {
    if (ch === 'collab:event') { events.push(m); return; }
    if (ch === 'collab:moveRequest') { // what the host's page does: moveEntry, or to the bin
      if (m.moved === null) fs.rmSync(path.join(root, m.rel), { recursive: true }); else fs.renameSync(path.join(root, m.rel), path.join(root, m.moved));
    }
    setImmediate(() => call('collab:reply', m.id, ch === 'collab:bufferRequest' ? open.get(m.rel) ?? null : 'not-open'));
  } };
  const collab = registerCollab({
    handle: (ch, fn) => { handlers[ch] = fn; }, win: () => ({ webContents: page }), root: () => root,
    relayUrl: () => 'http://relay.test', ignoredDirs: new Set(), signIn: async () => ({ provider: 'github', token: 't', user: user('host') }),
  });
  const shared = await call('collab:share');
  assert.equal(shared.error, undefined);
  link.send = m => setImmediate(() => sock.onmessage({ data: JSON.stringify({ ...m, from: 'g' }) }));
  link.sendBin = (_to, p) => { for (const part of splitPayload(p)) setImmediate(() => sock.onmessage({ data: packFrame('g', part).buffer })); };
  link.close = () => {};
  const guest = new GuestSession({ link });
  t.after(() => { guest.leave(); call('collab:end'); globalThis.WebSocket = real; fs.rmSync(root, { recursive: true, force: true }); });
  link.emit('text', { t: 'welcome', peer: 'g' });
  sock.onmessage({ data: JSON.stringify({ t: 'peer-joined', peer: 'g', user: user('g') }) });
  await until(() => events.some(e => e.type === 'join-request'), 'join request');
  call('collab:approve', 'g', 'edit');
  await until(() => guest.currentStatus === 'joined', 'joined');
  const write = (f, text) => { fs.writeFileSync(path.join(root, f), text); collab.filesChanged([f]); };
  return { root, guest, call, open, events, saves, write, collab, read: f => fs.readFileSync(path.join(root, f), 'utf8') };
}

test('a guest sees a file change on disk that the host does not have open', async t => {
  const s = await session(t, { 'a.ts': 'one\ntwo\n' });
  assert.equal(await s.guest.open('a.ts'), 'one\ntwo\n');
  s.write('a.ts', 'one\nTWO\nthree\n');
  await until(() => s.guest.docText('a.ts') === 'one\nTWO\nthree\n', 'guest has the new text');
  s.guest.localEdit('a.ts', [{ start: 0, end: 0, text: '// ' }]);
  await until(async () => await s.call('collab:docText', 'a.ts') === '// one\nTWO\nthree\n', 'host has the edit');
  s.guest.save('a.ts');
  await until(() => s.read('a.ts') === '// one\nTWO\nthree\n', 'saved, not skipped');
});

test('a file changed on disk after every guest closed it never comes back old', async t => {
  const s = await session(t, { 'a.ts': 'old' });
  await s.guest.open('a.ts');
  s.guest.close('a.ts');
  fs.writeFileSync(path.join(s.root, 'a.ts'), 'new from git'); // no watch event yet
  assert.equal(await s.call('collab:docText', 'a.ts'), 'new from git');
});

test('unsaved guest edits are kept, and their save does not overwrite the new file', async t => {
  const s = await session(t, { 'a.ts': 'old' });
  await s.guest.open('a.ts');
  s.guest.localEdit('a.ts', [{ start: 3, end: 3, text: ' edit' }]);
  await until(async () => await s.call('collab:docText', 'a.ts') === 'old edit', 'edit at host');
  s.write('a.ts', 'new');
  await new Promise(r => setTimeout(r, 100));
  assert.equal(s.guest.docText('a.ts'), 'old edit');
  s.guest.save('a.ts');
  await until(() => s.events.some(e => e.type === 'notice'), 'save skipped notice');
  assert.equal(s.read('a.ts'), 'new');
});

test('a file the host has open is left to its page', async t => {
  const s = await session(t, { 'a.ts': 'old' });
  s.open.set('a.ts', 'old');
  await s.guest.open('a.ts');
  s.write('a.ts', 'new');
  await new Promise(r => setTimeout(r, 100));
  assert.equal(s.guest.docText('a.ts'), 'old'); // the page's reload brings the edit, once
});

test('a 4 MB file reaches a guest, in frames the relay takes', async t => {
  const text = 'line of text\n'.repeat(330_000);
  const s = await session(t, { 'big.txt': text });
  assert.equal((await s.guest.open('big.txt')).length, text.length);
});

const has = (s, f) => fs.existsSync(path.join(s.root, f));
const pause = () => new Promise(r => setTimeout(r, 120));

test('an editing guest renames a file: unsaved edits go with it, and open tabs hear the new name', async t => {
  const s = await session(t, { 'src/a.ts': 'one', 'src/b.ts': 'two' });
  const gone = [];
  let tree;
  s.guest.on('file-gone', f => gone.push(f));
  s.guest.on('tree', l => { tree = l.map(e => e.path); });
  await s.guest.open('src/a.ts');
  s.guest.localEdit('src/a.ts', [{ start: 3, end: 3, text: '!' }]);
  s.guest.move('src/a.ts', 'src/c.ts');
  await until(() => has(s, 'src/c.ts') && gone.length, 'renamed');
  assert.equal(s.read('src/c.ts'), 'one!');
  assert.deepEqual(gone, [{ rel: 'src/a.ts', why: 'moved', moved: 'src/c.ts' }]);
  await until(() => tree?.includes('src/c.ts') && !tree.includes('src/a.ts'), 'list follows');
  assert.deepEqual(s.events.filter(e => e.type === 'shared').at(-1).list.sort(), ['src/b.ts', 'src/c.ts']);
});

test('a guest deletes a folder; one with hidden files is left alone', async t => {
  const s = await session(t, { 'old/a.ts': 'x', 'keep/a.ts': 'x', 'keep/.env': 'SECRET=1' });
  s.guest.move('old', null);
  await until(() => !has(s, 'old'), 'deleted');
  s.guest.move('keep', null);
  await until(() => s.events.some(e => e.type === 'notice'), 'host told');
  assert.ok(has(s, 'keep/.env'));
});

test('a guest cannot move files out, over others, into hidden names, or while read-only', async t => {
  const s = await session(t, { 'src/a.ts': 'a', 'src/b.ts': 'b', '.env': 'SECRET=1' });
  for (const [rel, to] of [['src/a.ts', 'src/b.ts'], ['src/a.ts', '../a.ts'], ['src/a.ts', 'a.ts'], ['src/a.ts', 'src/.env'], ['.env', 'env.txt'], ['.env', null], ['', null], ['src/..', null], ['nope.ts', null]]) s.guest.move(rel, to);
  await pause();
  await s.call('collab:setRole', 'g', 'read');
  await until(() => s.guest.currentRole === 'read', 'read-only');
  s.guest.link.send({ t: 'move', rel: 'src/a.ts', moved: null }); // a guest that ignores its role
  await pause();
  assert.equal(s.read('src/a.ts'), 'a');
  assert.equal(s.read('src/b.ts'), 'b');
  assert.ok(has(s, '.env'));
});

test('a file the host deletes closes for guests', async t => {
  const s = await session(t, { 'a.ts': 'x', 'b.ts': 'y' });
  const gone = [];
  s.guest.on('file-gone', f => gone.push(f));
  await s.guest.open('a.ts');
  fs.rmSync(path.join(s.root, 'a.ts'));
  s.collab.filesChanged(['a.ts']);
  await until(() => gone.length, 'told');
  assert.deepEqual(gone, [{ rel: 'a.ts', why: 'deleted', moved: null }]);
});
