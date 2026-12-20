// src/renderer/breeze/agents.ts scrollChat: a chat someone scrolled up in stays where they left it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = fs.readFileSync(require.resolve('../src/renderer/breeze/agents.ts'), 'utf8').replaceAll('\r\n', '\n');
const part = src.slice(src.indexOf('const chatLeft'), src.indexOf('\nfunction addMsg'));

test('new messages follow at the end, and leave a reader who scrolled up alone', () => {
  const ctx = vm.createContext({ document: { createElement: () => ({ classList: { toggle() {} } }) }, svgIcon: () => '', SURFACES: {} });
  vm.runInContext(stripTypeScriptTypes(part), ctx);
  let on;
  const chat = { scrollTop: 0, clientHeight: 100, scrollHeight: 100, querySelector: () => null, addEventListener: (_t, f) => { on = f; }, append() {} };
  const s = { chat };
  const user = top => { chat.scrollTop = top; on(); };
  const grow = h => { chat.scrollHeight = h; ctx.scrollChat(s); chat.scrollTop = Math.min(chat.scrollTop, h - 100); };
  ctx.watchChatScroll(chat);
  grow(500); on();
  assert.equal(chat.scrollTop, 400);
  chat.scrollHeight = 700; on(); // it grew before the last scroll's event came: still following
  grow(800);
  assert.equal(chat.scrollTop, 700);
  user(300);
  grow(900);
  assert.equal(chat.scrollTop, 300);
  user(790); // back near the end
  grow(1000);
  assert.equal(chat.scrollTop, 900);
  user(200);
  ctx.scrollChat(s, true); // a message was sent, or the button pressed
  assert.equal(chat.scrollTop, 1000);
});
