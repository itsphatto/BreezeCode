const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// git.js is a browser script, so only commitNow is cut out of the build and run against stubs.
const src = fs.readFileSync(path.join(__dirname, '../src/renderer/breeze/git.js'), 'utf8');
const fn = /async function commitNow\(\) \{[\s\S]*?\r?\n\}/.exec(src)[0];

async function commit(files, { answer = null, unsaved = false } = {}) {
  const calls = [];
  const ctx = {
    gitState: { files, hasRemote: false },
    buffers: new Map(unsaved ? [['a', {}]] : []),
    isDirty: () => true,
    scmDraft: () => 'msg', setScmDraft() {}, renderScm() {}, toast() {}, toastError() {}, sfx: { play() {} },
    saveAll: async () => {}, refreshGit: async () => {},
    askCommitScope: async () => answer,
    gitOp: async op => { await op(); return true; },
    api: { git: { commit: async (_m, all) => { calls.push(all); return 'abc'; } } },
  };
  await vm.runInNewContext(`(${fn})()`, ctx);
  return calls;
}

const staged = { x: 'M', y: ' ' }, edited = { x: ' ', y: 'M' }, both = { x: 'M', y: 'M' };

test('commit never leaves changes out without asking', async () => {
  assert.deepStrictEqual(await commit([edited]), [true]);
  assert.deepStrictEqual(await commit([staged]), [false]);
  assert.deepStrictEqual(await commit([staged, edited], { answer: true }), [true]);
  assert.deepStrictEqual(await commit([both], { answer: false }), [false]);
  assert.deepStrictEqual(await commit([both]), []); // cancelled
  assert.deepStrictEqual(await commit([edited], { unsaved: true }), []);
});
