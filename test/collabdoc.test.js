// src/main/collabdoc.ts: the Yjs text that follows the editor in a collaborative session.
const test = require('node:test');
const assert = require('node:assert/strict');
const Y = require('yjs');
const { SharedText, deltaToEdits, EditChannel } = require('../src/main/collabdoc.js');

const applyEdits = (t, edits) => { for (let i = edits.length - 1; i >= 0; i--) { const e = edits[i]; t = t.slice(0, e.start) + e.text + t.slice(e.end); } return t; };
const sync = (a, b) => {
  Y.applyUpdate(b.doc, Y.encodeStateAsUpdate(a.doc, Y.encodeStateVector(b.doc)));
  Y.applyUpdate(a.doc, Y.encodeStateAsUpdate(b.doc, Y.encodeStateVector(a.doc)));
};

test('seed then text', () => {
  const s = new SharedText();
  s.seed('hello\nworld');
  assert.equal(s.text, 'hello\nworld');
  s.seed('again');
  assert.equal(s.text, 'hello\nworld');
});

test('applyLocal multi-edit', () => {
  const s = new SharedText();
  s.seed('abcdef');
  const edits = [{ start: 1, end: 2, text: 'XY' }, { start: 4, end: 4, text: '!' }];
  s.applyLocal(edits);
  assert.equal(s.text, applyEdits('abcdef', edits));
});

test('remote edits reported in before-offsets', () => {
  const a = new SharedText(), b = new SharedText();
  a.seed('one two three');
  sync(a, b);
  let seen = null;
  b.onRemote(e => { seen = e; });
  const before = b.text;
  a.applyLocal([{ start: 0, end: 3, text: 'ONE' }, { start: 8, end: 13, text: '3' }]);
  sync(a, b);
  assert.ok(seen);
  assert.equal(applyEdits(before, seen), a.text);
});

test('local edits not echoed', () => {
  const s = new SharedText();
  let calls = 0;
  s.onRemote(() => calls++);
  s.seed('x');
  s.applyLocal([{ start: 1, end: 1, text: 'y' }]);
  assert.equal(calls, 0);
});

test('concurrent inserts converge', () => {
  const a = new SharedText(), b = new SharedText();
  a.seed('abcdef');
  sync(a, b);
  a.applyLocal([{ start: 3, end: 3, text: 'AAA' }]);
  b.applyLocal([{ start: 3, end: 3, text: 'BBB' }]);
  sync(a, b);
  assert.equal(a.text, b.text);
  assert.ok(a.text.includes('AAA') && a.text.includes('BBB'));
});

test('cursor survives remote insert before it', () => {
  const a = new SharedText(), b = new SharedText();
  a.seed('hello world');
  sync(a, b);
  const rel = b.encodeCursor(6);
  a.applyLocal([{ start: 0, end: 0, text: '>> ' }]);
  sync(a, b);
  assert.equal(b.decodeCursor(rel), 9);
});

test('deltaToEdits joins delete and insert at one spot', () => {
  assert.deepEqual(deltaToEdits([{ retain: 2 }, { delete: 3 }, { insert: 'z' }, { retain: 1 }, { insert: 'q' }]),
    [{ start: 2, end: 5, text: 'z' }, { start: 6, end: 6, text: 'q' }]);
});

// Main's EditChannel (first = true) against the page's (first = false): crossing edits end the same on both sides.
test('page and main stay the same when their edits cross', () => {
  const cases = [
    [[{ start: 5, end: 5, text: 'a' }], [{ start: 3, end: 3, text: 'b' }]],
    [[{ start: 3, end: 3, text: 'P' }], [{ start: 3, end: 3, text: 'M' }]],
    [[{ start: 2, end: 6, text: '' }], [{ start: 4, end: 4, text: 'x' }]],
    [[{ start: 0, end: 10, text: 'all' }], [{ start: 9, end: 10, text: 'Z' }]],
    [[{ start: 0, end: 5, text: 'Q' }], [{ start: 0, end: 10, text: 'all' }]],
  ];
  for (const [pageEdits, mainEdits] of cases) {
    const page = new EditChannel(false), main = new EditChannel(true);
    let p = applyEdits('0123456789', pageEdits), m = applyEdits('0123456789', mainEdits);
    const seen = page.send(pageEdits), ack = main.send(mainEdits);
    m = applyEdits(m, main.receive(pageEdits, seen));
    p = applyEdits(p, page.receive(mainEdits, ack));
    assert.equal(p, m, JSON.stringify({ pageEdits, mainEdits }));
  }
});

test('diffEdit is one edit that never cuts a surrogate pair', () => {
  const { diffEdit } = require('../src/main/collabdoc.js');
  for (const [a, b] of [['hello', 'help'], ['', 'x'], ['abc', ''], ['aaa', 'aa'], ['x\u{1F600}y', 'x\u{1F601}y'], ['\u{1F600}', '\u{1F400}'], ['same', 'same']]) {
    const e = diffEdit(a, b);
    assert.equal(a.slice(0, e.start) + e.text + a.slice(e.end), b);
    assert.doesNotMatch(e.text, /^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
  }
});
