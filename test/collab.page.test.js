// src/renderer/breeze/collab.ts, the page side of collaborative sessions, against a fake api.collab and stubbed
// editor globals. editcore, collabcore and collab load into one context, as breeze.html loads them.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = f => stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/' + f), 'utf8'));
const tick = () => new Promise(r => setImmediate(r));
// Values made inside the vm context have its own Array/Object, which deepStrictEqual tells apart: compare copies.
const plain = v => JSON.parse(JSON.stringify(v));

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
      edit: async (rel, edits, seen) => { calls.push(['edit', rel, edits, seen]); },
      save: async rel => { calls.push(['save', rel]); },
      cursor: async (...a) => { calls.push(['cursor', ...a]); },
      share: async () => ({ sessionId: 'x', link: 'breeze://join/x', httpsLink: 'https://r/j/x', shared: ['a.ts'] }),
      join: async () => ({ sessionId: 'x' }),
      open: async () => ({ text: 'shared text' }),
      docText: async () => null,
      pendingInvite: async () => null,
      reply: async () => {},
      on: fn => { handlers.event = fn; return () => {}; },
      onBufferRequest: fn => { handlers.buffer = fn; return () => {}; },
      onMoveRequest: fn => { handlers.move = fn; return () => {}; },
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
    let collabHook = null, collabLoadHook = null, collabActiveHook = null;
    const buffers = new Map();
    let rootInfo = { root: '/p', name: 'p' }, active = null, splitPath = null;
    const toast = t => toasts.push(t), toastError = toast;
    const isDirty = b => b.text !== b.saved;
    const docSync = (b, before, after, edits) => { collabHook?.(b, before, after, edits ?? null); };
    const shiftMarks = () => {}, shiftBreakpoints = () => {}, renderTabs = () => {}, renderTree = () => {}, renderSplit = () => {};
    const queueRender = () => {}, scheduleLint = () => {}, lspChanged = () => {}, openFile = p => { active = p; }, closeTabs = () => {};
    const createSurface = b => new FakeSurface(b.text);
    const revealed = [], revealOffset = (b, off) => revealed.push([b.path, off]);
    const store = { get: (k, d) => d, set() {} };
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
  assert.deepEqual(plain(p.calls.filter(c => c[0] === 'edit')), [['edit', 'a.ts', [{ start: 5, end: 5, text: '!' }], 0]]);
  const other = p.buffer('not-shared.ts', 'x');
  p.type(other, { start: 0, end: 0, text: 'y' });
  assert.equal(p.calls.filter(c => c[0] === 'edit').length, 1);
});

test('remote edit updates text, keeps caret, skips undo stack', async () => {
  const p = page();
  const b = p.buffer('a.ts', 'hello world');
  await hosting(p);
  b.ta.setSelectionRange(6, 6);
  p.handlers.event({ type: 'remote-edit', rel: 'a.ts', edits: [{ start: 0, end: 0, text: '>> ' }], ack: 0 });
  assert.equal(b.text, '>> hello world');
  assert.equal(b.ta.value, '>> hello world');
  assert.equal(b.ta.selectionStart, 9);
  assert.deepEqual(plain(b.undo), []);
});

test('remote edit not echoed back', async () => {
  const p = page();
  p.buffer('a.ts', 'abc');
  await hosting(p);
  p.handlers.event({ type: 'remote-edit', rel: 'a.ts', edits: [{ start: 3, end: 3, text: 'd' }], ack: 0 });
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
  assert.deepEqual(plain(p.calls.filter(c => c[0] === 'edit').pop()), ['edit', 'a.ts', [{ start: 3, end: 3, text: '\ntwo' }], 0]);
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

test('an editing guest keeps editing while the host is away', async () => {
  const p = page();
  const b = await guestIn(p, 'edit');
  const fire = () => b.ta.fire('beforeinput', { prevented: false, preventDefault() { this.prevented = true; } }).prevented;
  p.handlers.event({ type: 'status', status: 'host-gone' });
  assert.equal(fire(), false);
});

test('a read-only guest\'s text changed by a command goes back to the session\'s', async () => {
  const p = page();
  const b = await guestIn(p, 'read');
  p.run('api').collab.docText = async () => 'shared text';
  p.type(b, { start: 0, end: 0, text: 'x' });
  await tick();
  assert.equal(b.text, 'shared text');
  assert.equal(p.calls.filter(c => c[0] === 'edit').length, 0);
});

test('crossing edits are shifted by the stream', async () => {
  const p = page();
  const b = p.buffer('a.ts', '0123456789');
  await hosting(p);
  p.type(b, { start: 5, end: 5, text: 'a' });          // sent with seen = 0
  // main applied a guest's 'b' at 3 before the page's edit reached it: ack 0 (it hadn't seen the page's edit)
  p.handlers.event({ type: 'remote-edit', rel: 'a.ts', edits: [{ start: 3, end: 3, text: 'b' }], ack: 0 });
  assert.equal(b.text, '012b34a56789');
});

test('remote carets reach the surface', async () => {
  const p = page();
  const b = p.buffer('a.ts', 'hello');
  await hosting(p);
  const list = [{ peer: 'g', name: 'G', color: '#f00', anchor: 1, head: 2 }];
  p.handlers.event({ type: 'cursors', rel: 'a.ts', list });
  assert.deepEqual(b.ta.carets, list);
});

test('following opens the file someone is in and goes to their caret, until they leave', async () => {
  const p = page();
  await guestIn(p);
  p.run('collab.entries = [{ path: "src/b.ts", size: 1, openable: true }]');
  const people = [{ peer: 'h', name: 'H', login: 'h', avatar: '', color: '#f00', role: 'host' }];
  p.handlers.event({ type: 'participants', list: people, me: 'g' });
  p.run('collabFollow("h")');
  p.handlers.event({ type: 'cursors', rel: 'src/b.ts', list: [{ peer: 'h', name: 'H', color: '#f00', anchor: 4, head: 4 }] });
  p.handlers.event({ type: 'where', list: [{ peer: 'h', rel: 'src/b.ts' }] });
  await tick();
  assert.equal(p.run('active'), 'collab:src/b.ts');
  assert.deepEqual(plain(p.run('revealed')), [['collab:src/b.ts', 4]]);
  p.handlers.event({ type: 'participants', list: [], me: 'g' });
  assert.equal(p.run('collab.follow'), null);
});

test('switching files tells the others where this side is', async () => {
  const p = page();
  p.buffer('a.ts', 'hello'); p.buffer('own.ts', 'x');
  await hosting(p);
  p.run('active = "a.ts"; collabActiveHook(); active = "own.ts"; collabActiveHook()');
  assert.deepEqual(plain(p.calls.filter(c => c[0] === 'cursor')), [['cursor', 'a.ts', 0, 0], ['cursor', null, 0, 0]]);
});

test('a file made during the session syncs once the host has it open', async () => {
  const p = page();
  await hosting(p);
  const b = p.buffer('new.ts', 'x');
  p.handlers.event({ type: 'shared', list: ['a.ts', 'new.ts'] });
  await tick();
  p.type(b, { start: 1, end: 1, text: 'y' });
  assert.equal(p.calls.filter(c => c[0] === 'edit').length, 1);
});
