// src/renderer/breeze/collabcore.ts: caret shifting, edit application and the guest's tree (loaded like breeze.html does).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = f => stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/' + f), 'utf8'));
const ctx = vm.createContext({});
for (const f of ['editcore.ts', 'breeze/collabcore.ts']) vm.runInContext(src(f), ctx, { filename: f });
const { shiftOffset, applyTextEdits, collabTree, collabRelOf, collabBufferPath, applyEdit } = vm.runInContext(
  '({ shiftOffset, applyTextEdits, collabTree, collabRelOf, collabBufferPath, applyEdit })', ctx);

test('shiftOffset before/inside/after edits', () => {
  const edits = [{ start: 2, end: 4, text: 'XYZ' }, { start: 10, end: 10, text: '!!' }];
  assert.equal(shiftOffset(1, edits), 1);      // before both
  assert.equal(shiftOffset(3, edits), 5);      // inside the replaced span: end of its new text
  assert.equal(shiftOffset(6, edits), 7);      // after the first (+1)
  assert.equal(shiftOffset(12, edits), 15);    // after both (+1 +2)
});

test('insert at caret keeps caret', () => {
  assert.equal(shiftOffset(5, [{ start: 5, end: 5, text: 'abc' }]), 5);
  assert.equal(shiftOffset(5, [{ start: 5, end: 5, text: 'abc' }], true), 8);
  assert.equal(shiftOffset(5, [{ start: 3, end: 5, text: '' }]), 3);
});

test('applyTextEdits matches sequential applyEdit', () => {
  const text = 'the quick brown fox';
  const edits = [{ start: 0, end: 3, text: 'A' }, { start: 10, end: 15, text: 'red' }];
  let seq = text;
  for (let i = edits.length - 1; i >= 0; i--) seq = applyEdit(seq, edits[i]);
  assert.equal(applyTextEdits(text, edits), seq);
});

test('guest buffer paths', () => {
  assert.equal(collabBufferPath('src/a.ts'), 'collab:src/a.ts');
  assert.equal(collabRelOf('collab:src/a.ts'), 'src/a.ts');
  assert.equal(collabRelOf('src/a.ts'), null);
});

test('collabTree groups folders first', () => {
  const t = collabTree(['src/b.ts', 'README.md', 'src/lib/c.ts', 'a.txt']);
  assert.deepEqual(t.get('').map(e => e.path), ['src', 'a.txt', 'README.md']);
  assert.deepEqual(t.get('src').map(e => [e.path, e.dir]), [['src/lib', true], ['src/b.ts', false]]);
});
