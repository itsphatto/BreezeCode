// src/main/jsonfile.ts: Breeze's own JSON files survive a lock, a crash halfway and a broken file.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readJson, writeAtomic } = require('../src/main/jsonfile.js');
const main = fs.readFileSync(path.join(__dirname, '../src/main/main.ts'), 'utf8');
const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jsonfile-')), 'a.json');

test('writes and reads back, leaving no temporary file', () => {
  const f = file();
  writeAtomic(f, '{"a":1}');
  writeAtomic(f, '{"a":2}', 0o600);
  assert.deepEqual(readJson(f), { a: 2 });
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['a.json']);
});
test('no file reads as undefined; a broken one is kept as .bad', () => {
  const f = file();
  assert.equal(readJson(f), undefined);
  fs.writeFileSync(f, '{"a":');
  assert.equal(readJson(f), undefined);
  assert.equal(fs.readFileSync(`${f}.bad`, 'utf8'), '{"a":');
});
test('a file that cannot be read throws instead of looking empty', t => {
  const f = file();
  const held = Object.assign(new Error('held'), { code: 'EBUSY' });
  const m = t.mock.method(fs, 'readFileSync', () => { throw held; });
  assert.throws(() => readJson(f), /held/);
  assert.equal(m.mock.callCount(), 5);
});
test('a failed write leaves the old file whole', t => {
  const f = file();
  writeAtomic(f, '{"a":1}');
  t.mock.method(fs, 'renameSync', () => { throw Object.assign(new Error('full'), { code: 'ENOSPC' }); });
  assert.throws(() => writeAtomic(f, '{"a":2}'), /full/);
  assert.deepEqual(readJson(f), { a: 1 });
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ['a.json']);
});
test('settings and agent tasks go through the safe read and write', () => {
  assert.match(main, /try \{ read = readJson\(statePath\(\)\); \} catch \{ return/);
  assert.match(main, /if \(!stateCache\) \{ Object\.assign\(stateHeld, patch\); return/);
  assert.match(main, /writeAtomic\(statePath\(\)/);
  assert.match(main, /writeAtomic\(AGENT_TASKS_FILE\(\)/);
});
test('sign-ins are never saved over a file that could not be read', () => {
  assert.match(main, /function setSecret\([^]*?const all = readSecrets\(\);[^]*?writeAtomic\(secretsPath\(\)/);
  assert.match(main, /function getSecret\([^]*?try \{ enc = readSecrets\(\)\[name\]; \} catch/);
});
