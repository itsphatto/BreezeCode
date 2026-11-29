const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const ctx = vm.createContext({ document: { addEventListener() {} } });
vm.runInContext(stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/breeze/subchat.ts'), 'utf8')), ctx);
const { subModelLabel } = vm.runInContext('({ subModelLabel })', ctx);

test('a Claude model id reads as its name and version', () => {
  assert.equal(subModelLabel('claude-opus-5-5'), 'Opus 5.5');
  assert.equal(subModelLabel('claude-sonnet-5-5-20261001'), 'Sonnet 5.5');
  assert.equal(subModelLabel('claude-haiku-5-5[1m]'), 'Haiku 5.5');
  assert.equal(subModelLabel('claude-fable-5-2'), 'Fable 5.2');
});

test('an alias the Agent tool was given reads as a name', () => {
  assert.equal(subModelLabel('opus'), 'Opus');
  assert.equal(subModelLabel('inherit'), '');
  assert.equal(subModelLabel(''), '');
  assert.equal(subModelLabel(undefined), '');
});

test('anything else is shown as it is', () => {
  assert.equal(subModelLabel('gpt-6.1'), 'gpt-6.1');
});

test('Claude subagent events carry the model they run on', () => {
  const main = fs.readFileSync(path.join(__dirname, '../src/main/main.ts'), 'utf8');
  // The Agent tool's model input when it starts, and the model its own replies name as it works.
  assert.match(main, /t: 'subagent', id: c\.id,[^\n]*model: /);
  assert.match(main, /d\.parent_tool_use_id[^\n]*d\.message\?\.model/);
});
