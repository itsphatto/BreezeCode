// src/renderer/breeze/collabcore.ts: caret shifting, edit application and the guest's tree (loaded like breeze.html does).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = f => stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/' + f), 'utf8'));
// Values made inside the vm context have its own Array/Object, which deepStrictEqual tells apart: compare copies.
const plain = v => JSON.parse(JSON.stringify(v));
const ctx = vm.createContext({});
for (const f of ['editcore.ts', 'breeze/collabcore.ts']) vm.runInContext(src(f), ctx, { filename: f });
const { shiftOffset, applyTextEdits, collabTree, collabRelOf, collabBufferPath, applyEdit, EditChannel } = vm.runInContext(
  '({ shiftOffset, applyTextEdits, collabTree, collabRelOf, collabBufferPath, applyEdit, EditChannel })', ctx);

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
  assert.deepEqual(plain(t.get('').map(e => e.path)), ['src', 'a.txt', 'README.md']);
  assert.deepEqual(plain(t.get('src').map(e => [e.path, e.dir])), [['src/lib', true], ['src/b.ts', false]]);
});

// The page (first = false) and main (first = true) each apply their own edit at once and cross on the way.
function cross(text, pageEdits, mainEdits) {
  const page = new EditChannel(false), main = new EditChannel(true);
  let p = applyTextEdits(text, pageEdits), m = applyTextEdits(text, mainEdits);
  const seen = page.send(pageEdits), ack = main.send(mainEdits);
  m = applyTextEdits(m, main.receive(pageEdits, seen));
  p = applyTextEdits(p, page.receive(mainEdits, ack));
  return [p, m];
}

test('crossing edits converge', () => {
  for (const [page, main] of [
    [[{ start: 5, end: 5, text: 'a' }], [{ start: 3, end: 3, text: 'b' }]],   // the reviewer's case
    [[{ start: 3, end: 3, text: 'P' }], [{ start: 3, end: 3, text: 'M' }]],   // same spot
    [[{ start: 2, end: 6, text: '' }], [{ start: 4, end: 4, text: 'x' }]],    // insert inside a delete
    [[{ start: 0, end: 10, text: 'all' }], [{ start: 9, end: 10, text: 'Z' }]],
  ]) {
    const [p, m] = cross('0123456789', page, main);
    assert.equal(p, m, JSON.stringify({ page, main }));
  }
});

test('same-spot inserts: main goes first on both sides', () => {
  const [p] = cross('0123456789', [{ start: 3, end: 3, text: 'P' }], [{ start: 3, end: 3, text: 'M' }]);
  assert.equal(p, '012MP3456789');
});

test('several page edits in flight against one from main', () => {
  const page = new EditChannel(false), main = new EditChannel(true);
  const base = 'hello world';
  let p = base, m = base;
  const e1 = [{ start: 5, end: 5, text: ',' }], e2 = [{ start: 12, end: 12, text: '!' }];
  p = applyTextEdits(p, e1); const s1 = page.send(e1);
  p = applyTextEdits(p, e2); const s2 = page.send(e2);
  const r = [{ start: 0, end: 0, text: '> ' }];
  m = applyTextEdits(m, r); const a = main.send(r);
  m = applyTextEdits(m, main.receive(e1, s1));
  m = applyTextEdits(m, main.receive(e2, s2));
  p = applyTextEdits(p, page.receive(r, a));
  assert.equal(p, m);
  assert.equal(m, '> hello, world!');
});
