// src/renderer/breeze/collab.ts, the page side of collaborative sessions, against a fake api.collab and stubbed
// editor globals. editcore, collabcore and collab load into one context, as breeze.html loads them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = f => stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/' + f), 'utf8'));
const tick = () => new Promise(r => setImmediate(r));

class FakeSurface {
  constructor(text) { this.value = text; this.selectionStart = this.selectionEnd = 0; this.selectionDirection = 'none'; this.scrollTop = 0; this.carets = []; this.listeners = {}; }
  setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; }
  setRemoteCarets(list) { this.carets = list; }
  addEventListener(t, fn) { (this.listeners[t] ??= []).push(fn); }
  fire(t, ev = { preventDefault() { this.prevented = true; } }) { for (const fn of this.listeners[t] ?? []) fn(ev); return ev; }
}

function page() {
  const calls = [], toasts = [], handlers = {};
  const api = {
    collab: {
      edit: async (rel, edits) => { calls.push(['edit', rel, edits]); },
      save: async rel => { calls.push(['save', rel]); },
      cursor: async () => {},
      share: async () => ({ sessionId: 'x', link: 'breeze://join/x', httpsLink: 'https://r/j/x', shared: ['a.ts'] }),
      join: async () => ({ sessionId: 'x' }),
      open: async () => ({ text: 'shared text' }),
      docText: async () => null,
      pendingInvite: async () => null,
      reply: async () => {},
      on: fn => { handlers.event = fn; return () => {}; },
      onBufferRequest: fn => { handlers.buffer = fn; return () => {}; },
      onSaveRequest: fn => { handlers.save = fn; return () => {}; },
    },
  };
  const ctx = vm.createContext({
    api, toasts, calls, FakeSurface, console, setTimeout, clearTimeout,
    window: { setTimeout, clearTimeout },
    navigator: { clipboard: { writeText: async () => {} } },
    document: { getElementById: () => null, querySelectorAll: () => [], createElement: () => ({}), body: { append() {} } },
  });
  vm.runInContext(`
    let collabHook = null, collabLoadHook = null;
    const buffers = new Map();
    let rootInfo = { root: '/p', name: 'p' }, active = null, splitPath = null;
    const toast = t => toasts.push(t);
    const isDirty = b => b.text !== b.saved;
    const docSync = (b, before, after, edits) => { collabHook?.(b, before, after, edits ?? null); };
    const shiftMarks = () => {}, shiftBreakpoints = () => {}, renderTabs = () => {}, renderTree = () => {}, renderSplit = () => {};
    const queueRender = () => {}, scheduleLint = () => {}, lspChanged = () => {}, openFile = () => {}, closeTabs = () => {};
    const createSurface = b => new FakeSurface(b.text);
    const esc = s => s, escAttr = s => s, sfx = { play() {} };
    const openModal = () => {}, closeModal = () => {}, askName = async () => null, saveFile = async () => true;
  `, ctx);
  for (const f of ['editcore.ts', 'breeze/collabcore.ts', 'breeze/collab.ts']) vm.runInContext(src(f), ctx, { filename: f });
  const run = code => vm.runInContext(code, ctx);
  const buffer = (path, text) => run(`(() => { const b = { path: ${JSON.stringify(path)}, kind: 'text', text: ${JSON.stringify(text)}, saved: ${JSON.stringify(text)}, undo: [{ text: 'old', sel: [0, 0] }], redo: [], lastEdit: null }; b.ta = new FakeSurface(b.text); buffers.set(b.path, b); return b; })()`);
  // What the input handler does for a keystroke (buffers.ts createSurface): take the text, then docSync.
  const type = (b, edit) => { const before = b.text; b.text = before.slice(0, edit.start) + edit.text + before.slice(edit.end); b.ta.value = b.text; run('docSync')(b, before, b.text, [edit]); };
  return { run, buffer, type, calls, toasts, handlers };
}

async function hosting(p) {
  await p.run('collabShare()');
  await tick();
}

test('host edit calls collab.edit with surface edits', async () => {
  const p = page();
  const b = p.buffer('a.ts', 'hello');
  await hosting(p);
  p.type(b, { start: 5, end: 5, text: '!' });
  assert.deepEqual(p.calls.filter(c => c[0] === 'edit'), [['edit', 'a.ts', [{ start: 5, end: 5, text: '!' }]]]);
  const other = p.buffer('not-shared.ts', 'x');
  p.type(other, { start: 0, end: 0, text: 'y' });
  assert.equal(p.calls.filter(c => c[0] === 'edit').length, 1);
});

test('remote edit updates text, keeps caret, skips undo stack', async () => {
  const p = page();
  const b = p.buffer('a.ts', 'hello world');
  await hosting(p);
  b.ta.setSelectionRange(6, 6);
  p.handlers.event({ type: 'remote-edit', rel: 'a.ts', edits: [{ start: 0, end: 0, text: '>> ' }] });
  assert.equal(b.text, '>> hello world');
  assert.equal(b.ta.value, '>> hello world');
  assert.equal(b.ta.selectionStart, 9);
  assert.deepEqual(b.undo, []);
});

test('remote edit not echoed back', async () => {
  const p = page();
  p.buffer('a.ts', 'abc');
  await hosting(p);
  p.handlers.event({ type: 'remote-edit', rel: 'a.ts', edits: [{ start: 3, end: 3, text: 'd' }] });
  assert.equal(p.calls.filter(c => c[0] === 'edit').length, 0);
});

test('disk reload reaches guests', async () => {
  const p = page();
  const b = p.buffer('a.ts', 'one');
  await hosting(p);
  // loadDiskVersion (tabs.ts) replaces the text and calls docSync without surface edits.
  const before = b.text;
  b.text = 'one\ntwo';
  p.run('docSync')(b, before, b.text);
  assert.deepEqual(p.calls.filter(c => c[0] === 'edit').pop(), ['edit', 'a.ts', [{ start: 3, end: 3, text: '\ntwo' }]]);
});

async function guestIn(p, role = 'edit') {
  await p.run('collabJoin("breeze://join/x")');
  p.handlers.event({ type: 'role', role });
  await p.run('collabOpen("src/a.ts")');
  return p.run('buffers.get("collab:src/a.ts")');
}

test('guest save calls collab.save', async () => {
  const p = page();
  const b = await guestIn(p);
  b.text = 'changed';
  assert.equal(p.run('collabSave')(b), true);
  assert.deepEqual(p.calls.filter(c => c[0] === 'save'), [['save', 'src/a.ts']]);
  assert.equal(b.saved, 'changed');
});

test('read-only guest surface rejects typing', async () => {
  const p = page();
  const b = await guestIn(p, 'read');
  const ev = b.ta.fire('beforeinput', { prevented: false, preventDefault() { this.prevented = true; } });
  assert.equal(ev.prevented, true);
});

test('host-gone makes guest read-only, host-back restores', async () => {
  const p = page();
  const b = await guestIn(p, 'edit');
  const fire = () => b.ta.fire('beforeinput', { prevented: false, preventDefault() { this.prevented = true; } }).prevented;
  assert.equal(fire(), false);
  p.handlers.event({ type: 'status', status: 'host-gone' });
  assert.equal(fire(), true);
  p.handlers.event({ type: 'status', status: 'host-back' });
  assert.equal(fire(), false);
});

test('remote carets reach the surface', async () => {
  const p = page();
  const b = p.buffer('a.ts', 'hello');
  await hosting(p);
  const list = [{ peer: 'g', name: 'G', color: '#f00', anchor: 1, head: 2 }];
  p.handlers.event({ type: 'cursors', rel: 'a.ts', list });
  assert.deepEqual(b.ta.carets, list);
});
