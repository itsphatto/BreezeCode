// src/main/collabshare.ts: what a collaborative session shares, and the path guard.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { listShared, sharedPath } = require('../src/main/collabshare.js');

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
