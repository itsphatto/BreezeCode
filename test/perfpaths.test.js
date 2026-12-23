// The faster paths for agent logs, terminal progress lines, typing and folder switches. main.ts needs Electron and the
// others are page scripts, so the functions are lifted out of their source and run on their own.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const read = rel => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8').replace(/\r\n/g, '\n');
const lift = (src, name) => src.match(new RegExp(`\\n((?:async )?function ${name}\\b[\\s\\S]*?\\n})\\n`))[1];
const main = read('src/main/main.ts');

function mainFns() {
  const ctx = vm.createContext({ fs, Buffer });
  vm.runInContext(stripTypeScriptTypes(lift(main, 'lastLogLine'), { mode: 'transform' }), ctx);
  return ctx;
}
const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-perf-')), 'log.jsonl');

test('lastLogLine finds the last match from the tail, or in the whole file when it is further back', () => {
  const ctx = mainFns(), file = tmp();
  const filler = `${'x'.repeat(1000)}\n`.repeat(400); // 400 KB: more than the first 256 KB read
  fs.writeFileSync(file, `{"rate_limits":1}\n${filler}{"other":2}\n`);
  assert.equal(ctx.lastLogLine(file, l => l.includes('rate_limits')), '{"rate_limits":1}');
  fs.appendFileSync(file, '{"rate_limits":3}\n');
  assert.equal(ctx.lastLogLine(file, l => l.includes('rate_limits')), '{"rate_limits":3}');
  assert.equal(ctx.lastLogLine(file, l => l.includes('nothing')), undefined);
  fs.writeFileSync(file, '');
  assert.equal(ctx.lastLogLine(file, l => l.includes('rate_limits')), undefined);
});

test('lastLogLineAsync matches lastLogLine without blocking', async () => {
  const ctx = vm.createContext({ fsp: fs.promises, Buffer });
  vm.runInContext(stripTypeScriptTypes(lift(main, 'lastLogLineAsync'), { mode: 'transform' }), ctx);
  const file = tmp(), filler = `${'x'.repeat(1000)}\n`.repeat(400);
  fs.writeFileSync(file, `{"isCompactSummary":1}\n${filler}{"other":2}\n`);
  assert.equal(await ctx.lastLogLineAsync(file, l => l.includes('isCompactSummary')), '{"isCompactSummary":1}');
  fs.appendFileSync(file, '{"isCompactSummary":3}\n');
  assert.equal(await ctx.lastLogLineAsync(file, l => l.includes('isCompactSummary')), '{"isCompactSummary":3}');
  assert.equal(await ctx.lastLogLineAsync(file, l => l.includes('nothing')), undefined);
  fs.writeFileSync(file, '');
  assert.equal(await ctx.lastLogLineAsync(file, l => l.includes('isCompactSummary')), undefined);
});

test('a progress line keeps only its latest frame; a trailing \\r waits for its \\n', () => {
  const ctx = vm.createContext({});
  vm.runInContext(stripTypeScriptTypes(lift(read('src/renderer/breeze/terminal.ts'), 'lastFrame')), ctx);
  assert.equal(ctx.lastFrame('10%\r20%\r30%'), '30%');
  assert.equal(ctx.lastFrame('10%\r20%\r'), '20%\r');
  assert.equal(ctx.lastFrame('\r'), '\r');
  assert.equal(ctx.lastFrame('Name: '), 'Name: ');
  assert.equal(ctx.lastFrame(''), '');
});

test('agent and kernel output look for newlines in the new chunk only', () => {
  assert.doesNotMatch(main, /buf \+= chunk;\s*const lines = buf\.split/);
  assert.doesNotMatch(read('src/main/kernel.ts'), /k\.buf \+= dec\.write/);
});

test('linesEdited names the lines typed on, and gives up when lines were joined or split', () => {
  const editor = read('src/renderer/breeze/editor.ts');
  const ctx = vm.createContext({ lineAt: (t, at) => t.slice(0, at).split('\n').length - 1 });
  for (const f of ['editsFor', 'linesEdited', 'markEdit']) vm.runInContext(stripTypeScriptTypes(lift(editor, f)), ctx);
  const lines = (...a) => { const l = ctx.linesEdited(...a); return l && [...l]; };
  const text = 'one\ntwo\nthree\n';
  assert.deepEqual(lines(text, 'one\ntwo!\nthree\n', [{ start: 7, end: 7, text: '!' }]), [1]);
  // Two cursors: the second edit's line is found where the first one moved it to.
  assert.deepEqual(lines(text, 'xone\ntwo\nxthree\n', [{ start: 0, end: 0, text: 'x' }, { start: 8, end: 8, text: 'x' }]), [0, 2]);
  // Edits that don't add up to this change (an undo, an agent's write) are worked out from the texts.
  assert.deepEqual(lines(text, 'one\ntwo\nthree!!\n', [{ start: 0, end: 0, text: 'x' }]), [2]);
  assert.equal(lines(text, 'one\ntw\no\nthree\n', null), null);
  assert.equal(lines(text, 'onetwo\nthree\n', [{ start: 3, end: 4, text: '' }]), null);
});

test('a session is not saved while a folder is still opening, or its tabs would be forgotten', () => {
  const kept = {};
  const ctx = vm.createContext({
    rootInfo: { root: 'C:/p' }, sessionLoading: true, sessionTimer: 0, clearTimeout: () => {}, buffers: new Map(), openTabs: [], active: null, expanded: new Set(),
    isUntitled: () => false, collabRelOf: () => null, isDirty: () => true, pendingScroll: new Map(), sessionKey: () => 'tabs', hotExitKey: () => 'dirty',
    store: { set: (k, v) => { kept[k] = v; }, del: k => { delete kept[k]; } },
  });
  vm.runInContext(stripTypeScriptTypes(lift(read('src/renderer/breeze/workspace.ts'), 'flushSession')), ctx);
  Object.assign(kept, { tabs: { tabs: ['a.ts'] }, dirty: { 'a.ts': 'unsaved' } });
  ctx.flushSession();
  assert.deepEqual(kept, { tabs: { tabs: ['a.ts'] }, dirty: { 'a.ts': 'unsaved' } });
  Object.assign(ctx, { sessionLoading: false, openTabs: ['b.ts'], active: 'b.ts' });
  ctx.flushSession();
  assert.deepEqual([...kept.tabs.tabs], ['b.ts']);
  assert.equal(kept.dirty, undefined);
});
