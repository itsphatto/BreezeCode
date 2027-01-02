const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { noteFile, placeOf, recentItems } = require('../src/main/recentfiles');

test('a file opened again moves to the top, and only the last ten are kept', () => {
  let files;
  for (let i = 1; i <= 12; i++) files = noteFile(files, `/f${i}`, i);
  files = noteFile(files, '/f5', 99);
  assert.equal(Object.keys(files).length, 10);
  assert.equal(Object.keys(files)[0], '/f5');
  assert.ok(!('/f1' in files));
});

test('folders and files share one list, newest first, without folders opened only for a file', () => {
  const list = recentItems(['/a', '/solo', '/old'], { '/a': 5, '/solo': 0, '/old': null }, { '/solo/x.md': 9, '/a/y.ts': 2 });
  assert.deepEqual(list.map(r => [r.path, !!r.file]), [['/solo/x.md', true], ['/a', false], ['/a/y.ts', true], ['/old', false]]);
});

test('a place inside the home folder is named from there, any other in full', () => {
  const w = p => placeOf(p, 'C:\\Users\\me', path.win32);
  assert.equal(w('C:\\Users\\me\\Documents\\todo.md'), 'Documents');
  assert.equal(w('C:\\Users\\me\\todo.md'), 'C:\\Users\\me');
  assert.equal(w('D:\\Projects\\relay'), 'D:\\Projects');
  assert.equal(w('C:\\Users\\mel\\x'), 'C:\\Users\\mel');
});
