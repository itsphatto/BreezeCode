// src/main/collabshare.ts: what a collaborative session shares, and the path guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { listShared, sharedPath, pathIn } = require('../src/main/collabshare.js');

function project() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'collab-'));
  const put = (rel, text = 'x') => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  put('src/a.ts'); put('README.md'); put('.env'); put('.env.local'); put('sub/.env'); put('.claude/settings.local.json'); put('secret.log'); put('.gitignore', '*.log\n');
  execFileSync('git', ['init', '-q'], { cwd: root });
  return { root, put };
}

test('shares gitignored files too, but never .env, .env.local, sub/.env, .git, .claude', async () => {
  const { root } = project();
  const paths = (await listShared(root)).map(e => e.path);
  assert.deepEqual(paths, ['.gitignore', 'README.md', 'secret.log', 'src/a.ts']);
});

test('keys and logins are never shared, look-alikes are', async () => {
  const { root, put } = project();
  const secret = ['.npmrc', 'pkg/.npmrc', '.pypirc', '.netrc', '.git-credentials', 'certs/server.pem', 'certs/SERVER.KEY', 'sign.pfx', 'app.keystore', 'id_rsa', 'keys/id_ed25519', '.ssh/config', '.aws/credentials'];
  const fine = ['id_rsa.pub', 'src/key.ts', 'src/keys/index.ts', 'src/env.ts', 'docs/pem.md', '.gitattributes'];
  for (const f of [...secret, ...fine]) put(f);
  const paths = (await listShared(root)).map(e => e.path);
  for (const f of secret) { assert.ok(!paths.includes(f), f); assert.equal(pathIn(root, f), null, f); }
  for (const f of fine) { assert.ok(paths.includes(f), f); assert.ok(pathIn(root, f), f); }
});

test('other ways Windows writes a hidden name are refused too', () => {
  const root = path.resolve('/proj');
  for (const bad of ['.GIT/hooks/pre-commit', '.git./config', '.git /config', 'GIT~1/hooks/x', '.Claude/settings.json', '.env.', '.ENV', '.env::$DATA', '.npmrc ']) assert.equal(pathIn(root, bad), null, bad);
});

test('marks 51 MB file not openable', async () => {
  const { root } = project();
  fs.writeFileSync(path.join(root, 'big.txt'), Buffer.alloc(51 * 1024 * 1024, 97));
  const big = (await listShared(root)).find(e => e.path === 'big.txt');
  assert.equal(big.openable, false);
});

test('sharedPath rejects escapes', () => {
  const root = path.resolve('/proj');
  const list = new Set(['src/a.ts', '.env']);
  for (const bad of ['../x', 'C:\\x', '/etc/passwd', 'a/../../x', 'src/../src/a.ts', '.env', 'not/listed.ts', 42, null, '']) {
    assert.equal(sharedPath(root, bad, list), null, String(bad));
  }
});

test('sharedPath accepts listed file with forward or back slashes', () => {
  const root = path.resolve('/proj');
  const list = new Set(['src/a.ts']);
  assert.equal(sharedPath(root, 'src/a.ts', list), path.join(root, 'src', 'a.ts'));
  assert.equal(sharedPath(root, 'src\\a.ts', list), path.join(root, 'src', 'a.ts'));
});

test('pathIn allows a new path inside the root, never an escape or an excluded one', () => {
  const root = path.resolve('/proj');
  assert.equal(pathIn(root, 'src/new/b.ts'), path.join(root, 'src', 'new', 'b.ts'));
  for (const bad of ['../x', 'C:\\x', '/etc/passwd', 'a/../../x', '.env', '.git/config', '.claude/x', 'a//b', '', null]) {
    assert.equal(pathIn(root, bad), null, String(bad));
  }
});

test('lists an empty folder as a dir entry', async () => {
  const { root } = project();
  fs.mkdirSync(path.join(root, 'empty', 'inner'), { recursive: true });
  const dirs = (await listShared(root)).filter(e => e.dir).map(e => e.path);
  assert.deepEqual(dirs, ['empty/inner']);
});

test('a file of up to 5 MB can be opened, a bigger one is only listed', async () => {
  const { root } = project();
  fs.writeFileSync(path.join(root, 'ok.txt'), Buffer.alloc(5 * 1024 * 1024, 97));
  fs.writeFileSync(path.join(root, 'over.txt'), Buffer.alloc(5 * 1024 * 1024 + 1, 97));
  const list = await listShared(root);
  assert.equal(list.find(e => e.path === 'ok.txt').openable, true);
  assert.equal(list.find(e => e.path === 'over.txt').openable, false);
});
