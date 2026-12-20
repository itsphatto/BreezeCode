// Collaborative sessions: the main-process wiring (source text, since main.ts needs Electron) and collabmain's helpers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const { inviteId, inviteFrom, relaySocketUrl, cleanEdits, registerCollab } = require('../src/main/collabmain.js');

const ID = '0123456789abcdef0123456789abcdef';

test('main registers collab IPC channels', () => {
  const src = read('src/main/collabmain.ts');
  for (const ch of ['share', 'approve', 'kick', 'end', 'join', 'leave', 'open', 'close', 'save', 'edit', 'cursor', 'state', 'pendingInvite', 'reply']) {
    assert.match(src, new RegExp(`deps\\.handle\\('collab:${ch}'`), ch);
  }
  assert.match(read('src/main/main.ts'), /const collab = registerCollab\(\{/);
});

test('preload exposes collab', () => {
  const pre = read('src/main/preload.ts');
  assert.match(pre, /collab: \{/);
  assert.match(pre, /on: \(cb: Listener\) => listen\('collab:event', cb\)/);
});

test('breeze protocol registered', () => {
  assert.match(read('src/main/main.ts'), /setAsDefaultProtocolClient\('breeze'/);
  const pkg = JSON.parse(read('package.json'));
  assert.deepEqual(pkg.build.protocols, [{ name: 'Breeze Code', schemes: ['breeze'] }]);
});

test('launchTarget ignores breeze urls', () => {
  assert.match(read('src/main/main.ts'), /if \(arg\.startsWith\('-'\) \|\| arg\.startsWith\('breeze:'\)\) continue;/);
  assert.match(read('src/main/main.ts'), /const invite = inviteFrom\(argv\);\s+if \(invite\) \{ collab\.invite\(invite\); return; \}/);
});

test('invite links', () => {
  assert.equal(inviteId(`breeze://join/${ID}`), ID);
  assert.equal(inviteId(`breeze://join/${ID}/`), ID);
  assert.equal(inviteId(ID), ID);
  assert.equal(inviteId(`https://relay.example.workers.dev/j/${ID}`), ID);
  assert.equal(inviteId(` http://localhost:8787/j/${ID}/?utm=chat `), ID);
  assert.equal(inviteId(`https://relay.example/s/${ID}`), null);
  assert.equal(inviteId(`https://relay.example/j/${ID}/more`), null);
  assert.equal(inviteId('breeze://join/../../x'), null);
  assert.equal(inviteId(42), null);
  assert.equal(inviteFrom(['Breeze.exe', '--flag', `breeze://join/${ID}`]), ID);
  assert.equal(inviteFrom(['Breeze.exe', 'C:\\proj']), null);
});

test('relay socket url carries no token', () => {
  assert.equal(relaySocketUrl('https://r.example.dev/', ID, 'guest'), `wss://r.example.dev/s/${ID}?role=guest`);
});

test('saves from guests: the page decides for open files; disk changes are not overwritten', () => {
  const src = read('src/main/collabmain.ts');
  assert.match(src, /if \(await askPage\('collab:saveRequest', \{ rel \}\) !== 'not-open'\) return;/);
  assert.match(src, /if \(await mtimeOf\(abs\) !== diskSeen\.get\(rel\)\)/);
  assert.match(read('src/renderer/breeze/collab.ts'), /void api\.collab\.reply\(id, 'not-open'\)/);
});

test('a session keeps to one folder: changing it ends or leaves the session', () => {
  const handlers = {}, events = [];
  const collab = registerCollab({
    handle: (ch, fn) => { handlers[ch] = fn; },
    win: () => ({ webContents: { send: (_ch, ev) => events.push(ev) } }),
    root: () => 'C:/proj', relayUrl: () => 'http://127.0.0.1:9', ignoredDirs: new Set(),
    signIn: async () => ({ provider: 'github', token: 't', user: { provider: 'github', login: 'a', name: 'A', avatar: '' } }),
  });
  collab.folderChanged();
  assert.deepEqual(events, []); // no session: nothing to say
  return handlers['collab:join'](null, ID).then(r => {
    assert.equal(r.sessionId, ID);
    collab.folderChanged();
    assert.equal(handlers['collab:state']().mode, null);
    assert.equal(events.at(-1).status, 'ended');
    assert.match(events.at(-1).detail, /you left the session/);
    const src = read('src/main/main.ts');
    // The host is asked before the folder changes (and so before the session ends).
    assert.match(src, /if \(!asked && !\(await mayLeaveFolder\(dir\)\)\) throw new Error\(STAYED\);[^]*?collab\.folderChanged\(\);/);
    assert.match(src, /if \(folderRestored && \(!root \|\| !samePath\(root, dir\)\)\) collab\.folderChanged\(\);/);
    assert.match(src, /handle\('fs:closeFolder', async \(\) => \{\s+if \(!\(await mayLeaveFolder\(null\)\)\) return false;\s+collab\.folderChanged\(\);/);
  });
});

test('edits from the page are checked', () => {
  assert.deepEqual(cleanEdits([{ start: 0, end: 1, text: 'a' }, { start: 3, end: 3, text: '' }]), [{ start: 0, end: 1, text: 'a' }, { start: 3, end: 3, text: '' }]);
  assert.equal(cleanEdits([{ start: 2, end: 1, text: '' }]), null);
  assert.equal(cleanEdits([{ start: 3, end: 4, text: '' }, { start: 1, end: 1, text: '' }]), null);
  assert.equal(cleanEdits([{ start: 0, end: 0, text: 5 }]), null);
  assert.equal(cleanEdits('nope'), null);
});
