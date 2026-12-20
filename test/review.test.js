// src/renderer/breeze/review.ts: which of an agent's files are still to review.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const ctx = vm.createContext({ document: { addEventListener() {} } });
vm.runInContext(stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/breeze/review.ts'), 'utf8')), ctx);

test('each file the agent edited gets what git says about it now', () => {
  const files = vm.runInContext('reviewFiles', ctx)(
    ['src\\a.ts', 'src/a.ts', 'new.ts', 'kept.ts', 'both.ts', 'back.ts', 'C:/Users/x/y.ts', '../up.ts', '/etc/hosts'],
    [{ path: 'src/a.ts', x: ' ', y: 'M' }, { path: 'new.ts', x: '?', y: '?' }, { path: 'kept.ts', x: 'A', y: ' ' }, { path: 'both.ts', x: 'M', y: 'M' }, { path: 'mine.ts', x: ' ', y: 'M' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(files.map(f => [f.path, f.state]))), [
    ['src/a.ts', 'changed'], ['new.ts', 'new'], ['kept.ts', 'staged'], ['both.ts', 'changed'], ['back.ts', 'same'],
    ['C:/Users/x/y.ts', 'outside'], ['../up.ts', 'outside'], ['/etc/hosts', 'outside']]); // the user's own mine.ts is left out
});
