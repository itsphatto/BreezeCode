// src/renderer/breeze/history.ts saveChat: every chat is saved, however many change at once.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = fs.readFileSync(require.resolve('../src/renderer/breeze/history.ts'), 'utf8').replaceAll('\r\n', '\n');
const part = src.slice(src.indexOf('const chatTimers'), src.indexOf('function restoreChat'));

test('two chats changing together are both saved, and one that never pauses is saved as it goes', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
  const saved = [];
  const ctx = vm.createContext({ setTimeout, clearTimeout, Date, clamp: (v, lo, hi) => Math.max(lo, Math.min(hi, v)), SURFACES: { ide: {} }, archiveChatTab: (_s, tab) => saved.push(tab.id), addEventListener() {} });
  vm.runInContext(stripTypeScriptTypes(part), ctx);
  const a = { id: 'a', surfaceName: 'ide' }, b = { id: 'b', surfaceName: 'ide' };
  ctx.saveChat(a);
  t.mock.timers.tick(200);
  ctx.saveChat(b);
  t.mock.timers.tick(400);
  assert.deepEqual(saved, ['a', 'b']);
  for (let i = 0; i < 110; i++) { ctx.saveChat(a); t.mock.timers.tick(100); }
  assert.deepEqual(saved, ['a', 'b', 'a']);
  ctx.saveChat(b);
  ctx.flushChats();
  assert.deepEqual(saved.slice(3).sort(), ['a', 'b']);
  t.mock.timers.tick(1000);
  assert.equal(saved.length, 5);
});
