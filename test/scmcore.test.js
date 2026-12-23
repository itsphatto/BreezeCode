const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const ctx = vm.createContext({});
vm.runInContext(stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/breeze/scmcore.ts'), 'utf8')), ctx);
const { parsePatch, prStatus, prListState, prHasConflict, scmSyncFrame, fairDiff } = vm.runInContext('({ parsePatch, prStatus, prListState, prHasConflict, scmSyncFrame, fairDiff })', ctx);
const plain = (v) => JSON.parse(JSON.stringify(v));

test('parsePatch numbers lines from the hunk header', () => {
  const rows = plain(parsePatch('@@ -10,3 +10,4 @@ fn\n a\n-b\n+B\n+C\n c'));
  assert.deepEqual(rows, [
    { kind: 'hunk', text: '@@ -10,3 +10,4 @@ fn', old: null, new: null },
    { kind: 'ctx', text: 'a', old: 10, new: 10 },
    { kind: 'del', text: 'b', old: 11, new: null },
    { kind: 'add', text: 'B', old: null, new: 11 },
    { kind: 'add', text: 'C', old: null, new: 12 },
    { kind: 'ctx', text: 'c', old: 12, new: 13 },
  ]);
});

test('parsePatch handles "No newline" notes, empty patches, trailing newline and multiple hunks', () => {
  const rows = plain(parsePatch('@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file\n'));
  assert.deepEqual(rows.map((r) => r.kind), ['hunk', 'del', 'note', 'add', 'note']);
  assert.deepEqual(rows[2], { kind: 'note', text: '\\ No newline at end of file', old: null, new: null });
  assert.deepEqual(plain(parsePatch('')), []);
  const two = plain(parsePatch('@@ -1,1 +1,1 @@\n x\n@@ -20,1 +25,1 @@\n y'));
  assert.deepEqual([two[1].old, two[1].new, two[3].old, two[3].new], [1, 1, 20, 25]);
});

test('prStatus picks draft, conflict, checking, ready in that order', () => {
  assert.equal(prStatus({ mergeable: true, mergeableState: 'clean', draft: false }), 'ready');
  assert.equal(prStatus({ mergeable: false, mergeableState: 'unknown', draft: false }), 'conflict');
  assert.equal(prStatus({ mergeable: true, mergeableState: 'dirty', draft: false }), 'conflict');
  assert.equal(prStatus({ mergeable: null, mergeableState: 'unknown', draft: false }), 'checking');
  assert.equal(prStatus({ mergeable: true, mergeableState: 'clean', draft: true }), 'draft');
  assert.equal(prStatus({ mergeable: false, mergeableState: 'dirty', draft: true }), 'draft');
});

test('prHasConflict sees a conflict whether or not the pull request is a draft', () => {
  assert.equal(prHasConflict({ mergeable: false, mergeableState: 'unknown', draft: true }), true);
  assert.equal(prHasConflict({ mergeable: null, mergeableState: 'dirty', draft: true }), true);
  assert.equal(prHasConflict({ mergeable: false, mergeableState: 'dirty', draft: false }), true);
  assert.equal(prHasConflict({ mergeable: true, mergeableState: 'clean', draft: true }), false);
  assert.equal(prHasConflict({ mergeable: null, mergeableState: 'unknown', draft: false }), false);
});

test('prListState reports no-branch first, then loading, errors and ok', () => {
  assert.equal(prListState({ signedIn: true, branch: null, result: null }), 'no-branch');
  assert.equal(prListState({ signedIn: false, branch: null, result: null }), 'no-branch');
  assert.equal(prListState({ signedIn: false, branch: 'main', result: null }), 'signed-out');
  assert.equal(prListState({ signedIn: true, branch: 'main', result: null }), 'loading');
  assert.equal(prListState({ signedIn: true, branch: 'main', result: { ok: false, error: 'rate-limited' } }), 'rate-limited');
  assert.equal(prListState({ signedIn: true, branch: 'main', result: { ok: true, data: [] } }), 'ok');
});

test('scmSyncFrame takes up no room when shut and matches the resting box when open', () => {
  const shut = plain(scmSyncFrame(0, 170, 6, 10)), open = plain(scmSyncFrame(170, 170, 6, 10));
  assert.deepEqual([shut.flexBasis, shut.marginLeft, shut.paddingLeft, shut.borderLeftWidth, shut.opacity], ['0px', '-6px', '0px', '0px', 0]);
  assert.deepEqual([open.flexBasis, open.marginLeft, open.paddingLeft, open.borderLeftWidth, open.opacity], ['170px', '0px', '10px', '1px', 1]);
});

test('scmSyncFrame scales the box with the width, so a morph can restart from part-way', () => {
  const half = plain(scmSyncFrame(85, 170, 6, 10));
  assert.deepEqual([half.marginLeft, half.paddingLeft, half.opacity], ['-3px', '5px', .5]);
});

test('fairDiff keeps short files whole and shares the rest, so a long first file hides none', () => {
  const file = (name, lines) => `diff --git a/${name} b/${name}\n${Array.from({ length: lines }, (_, i) => `+line ${i}`).join('\n')}\n`;
  const small = file('z.ts', 3), diff = file('a.lock', 2000) + file('m.ts', 1000) + small;
  assert.equal(fairDiff(diff, 1e6), diff);
  const cut = fairDiff(diff, 4000);
  assert.ok(cut.length < 4200);
  assert.ok(cut.endsWith(small));
  assert.match(cut, /a\/m\.ts/);
  const notes = [...cut.matchAll(/…\((\d+) more lines/g)].map(m => Number(m[1]));
  assert.equal(notes.length, 2);
  assert.equal(notes.reduce((a, b) => a + b, 0) + cut.split('\n').filter(l => l.startsWith('+')).length, 3003); // every line is shown or counted
});
