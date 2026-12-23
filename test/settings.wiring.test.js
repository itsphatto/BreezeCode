// The Settings dialog's sections and its search (settings.ts is a page script, so the pieces that need no page are cut
// out of the compiled file and run here).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const js = fs.readFileSync(path.join(__dirname, '../src/renderer/breeze/settings.js'), 'utf8').replace(/\r\n/g, '\n');
// One top-level declaration: from its first line to the next line that starts at the margin with a closing mark.
const cut = head => {
  const at = js.indexOf(head);
  assert.ok(at >= 0, head);
  const line = js.slice(at, js.indexOf('\n', at));
  return /[;}]$/.test(line) ? line : js.slice(at, at + js.slice(at).search(/\n[\]})]+;?(\n|$)/)) + js.slice(at).match(/\n[\]})]+;?/)[0];
};
const { tabs, words, fit } = new Function(`${['const SETTINGS_TABS', 'const searchWords', 'function oneTypo', 'function wordFit'].map(cut).join('\n')}
  return { tabs: SETTINGS_TABS, words: searchWords, fit: wordFit };`)();

test('every part has a body and an id of its own', () => {
  const ids = tabs.flatMap(t => t[3].map(p => p[0]));
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.ok(js.includes(`case '${id}':`), id);
});

test('search forgives one typo and ranks a whole word over a part of one', () => {
  assert.deepEqual(words('Auto save, Ctrl+B'), ['auto', 'save', 'ctrl', 'b']);
  assert.equal(fit('minimap', ['minimap']), 3);
  assert.ok(fit('mini', ['minimap']) > fit('map', ['minimap']));
  for (const typo of ['minmap', 'minimpa', 'minimapp', 'manimap']) assert.ok(fit(typo, ['minimap']) > 0, typo);
  assert.equal(fit('font', ['continue']), 0);
  assert.equal(fit('map', ['minimap'], true), 0); // a section's name only counts from its start
});
