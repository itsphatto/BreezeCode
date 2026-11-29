// Source-text checks: a chat's next message resumes its session, so instructions go once (main.ts needs Electron to run).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const brain = require('../src/main/agentbrain');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const main = read('src/main/main.ts');

test("Antigravity's session event keeps its conversation id, so the next message resumes it", () => {
  const body = main.slice(main.indexOf('async function runAntigravity'), main.indexOf('\n}', main.indexOf('async function runAntigravity')));
  assert.match(body, /t: ev\.type,\s*id: ev\.id,/);
});

test('Settings instructions go with the first message of a chat only', () => {
  assert.match(read('src/renderer/breeze/teams.ts'), /if \(!session\) prompt = withAgentInstructions\(prompt\);/);
});

test("the local agent moves Settings instructions into its system prompt and keeps the message's attachments on top", () => {
  const re = new RegExp(/const own = fresh \? \/(.+?)\/\.exec\(prompt\)/.exec(main)[1]);
  const settings = read('src/renderer/breeze/settings.ts');
  const wrap = new Function('text', 'prompt', `return ${/return text \? (`<user-instructions>[^`]*`) : prompt;/.exec(settings)[1]};`);
  const prompt = wrap('Answer in English.', '[Attached image: shot.png]\n\nWhat is this?');
  const own = re.exec(prompt)?.[0];
  assert.ok(own?.includes('Answer in English.'));
  assert.deepEqual(brain.attachedPaths(prompt.slice(own.length)), ['shot.png']);
});
