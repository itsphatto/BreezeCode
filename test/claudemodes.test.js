// Claude's fast mode and ultracode toggles: what each run is started with, and the note when fast mode can't run.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { stripTypeScriptTypes } = require('node:module');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.ts'), 'utf8').replaceAll('\r\n', '\n');
const cut = (from, to) => { const i = src.indexOf(from); assert.notEqual(i, -1, from); return src.slice(i, src.indexOf(to, i)); };
const load = (code, names, deps) => new Function(...Object.keys(deps), stripTypeScriptTypes(code) + '\nreturn { ' + names + ' };')(...Object.values(deps));

const argsFor = (state, mode, breezeUrl = 'http://x') => load(cut('const CLAUDE_SHELL_TOOLS', '// OpenCode\'s `run`'), 'claudeArgs', {
  loadState: () => state, fullAccess: () => state.agentFullAccess !== false, mcpConfigFile: () => 'mcp.json', BREEZE_MCP: 'breeze',
  claudeDenyArgs: () => [], CLAUDE_MODELS: ['default', 'opus'], effortArg: e => e,
}).claudeArgs(mode, 'hi', null, null, false, null, breezeUrl);
const allowed = args => { const i = args.indexOf('--allowedTools'); return i < 0 ? [] : args.slice(i + 1).filter((a, n, l) => !l.slice(0, n + 1).some(x => x.startsWith('--'))); };

test('ultracode turns workflows on and allows them wherever Claude has to be allowed a tool', () => {
  const on = { claudeUltracode: true, agentFullAccess: false };
  for (const mode of ['build', 'ask', 'plan']) {
    const { args, settings } = argsFor(on, mode);
    assert.deepEqual(settings, { ultracode: true, enableWorkflows: true });
    assert.ok(allowed(args).includes('Workflow'), mode);
  }
  assert.ok(allowed(argsFor(on, 'ask', null).args).includes('Workflow'), 'without Breeze\'s own tools too');
  const ask = argsFor(on, 'ask').args;
  for (const t of ['Edit', 'Write', 'Bash', 'PowerShell']) assert.ok(ask.slice(ask.indexOf('--disallowedTools'), ask.indexOf('--allowedTools')).includes(t), t);
});

test('with both modes off nothing changes, and fast mode is a setting, not a flag', () => {
  const off = argsFor({ agentFullAccess: false }, 'build');
  assert.equal(off.settings, undefined);
  assert.ok(!off.args.includes('Workflow'));
  const fast = argsFor({ claudeFast: true }, 'build');
  assert.deepEqual(fast.settings, { fastMode: true });
  assert.ok(!fast.args.includes('--fast-mode'));
});

test('Opus runs as 5.5 while fast mode is on, which 5.6 does not have', () => {
  const model = state => { const { args } = argsFor(state, 'build'); return args[args.indexOf('--model') + 1]; };
  assert.equal(model({ claudeModel: 'opus', claudeFast: true }), 'claude-opus-5-5');
  assert.equal(model({ claudeModel: 'opus' }), 'opus');
});

test('ultracode puts its line in front of the note, in a new process and in one kept open', () => {
  const note = state => load(cut('const STEPS_NOTE', '// `breezeUrl`: this run'), 'claudeNote', { loadState: () => state }).claudeNote();
  assert.match(note({ claudeUltracode: true }), /^<breeze>The user turned on ultracode.*start a workflow.*update_steps.*<\/breeze>$/);
  assert.doesNotMatch(note({}), /ultracode|workflow/);
  assert.match(src, /agent === 'codex' \? CODEX_NOTE : claudeNote\(\)/);
  assert.match(cut('function rcReuse(', 'function rcRemoteTurn('), /claudeTurnPrompt\(mode, `\$\{claudeNote\(\)\}/);
});

test('fast mode that can\'t run says why, once', () => {
  const notes = [], state = { claudeFast: true };
  const { claudeFastOff } = load(cut('let fastOffNoted', 'function claudeEvent('), 'claudeFastOff', { loadState: () => state, emit: (_id, e) => notes.push(e.text) });
  claudeFastOff(1, { fast_mode_state: 'on' });
  claudeFastOff(1, { fast_mode_state: 'off', fast_mode_disabled_reason: 'pending' });
  claudeFastOff(1, {}); // an older Claude Code doesn't say
  assert.equal(notes.length, 0);
  claudeFastOff(1, { fast_mode_state: 'off', fast_mode_disabled_reason: 'extra_usage_disabled' });
  claudeFastOff(1, { fast_mode_state: 'off', fast_mode_disabled_reason: 'extra_usage_disabled' });
  assert.equal(notes.length, 1);
  assert.match(notes[0], /usage credits/);
  state.claudeFast = false;
  const again = load(cut('let fastOffNoted', 'function claudeEvent('), 'claudeFastOff', { loadState: () => state, emit: () => notes.push('x') });
  again.claudeFastOff(1, { fast_mode_state: 'off' });
  assert.equal(notes.length, 1, 'nothing while the toggle is off');
  assert.match(src, /if \(d\.type === 'result' \|\| d\.subtype === 'init'\) claudeFastOff\(runId, d\);/);
  assert.match(cut("handle('agent:setMode'", "handle('agent:modes'"), /if \(mode === 'fast'\) fastOffNoted = false;/);
});

test('the settings file is written for a temp folder with a space in its name, unless it has to pass a shell', () => {
  const { shellCommand } = require('../src/main/guard.js'), wrote = [];
  const { teamSettingsFile } = load(cut('function teamSettingsFile(', 'function dropSettingsFile('), 'teamSettingsFile', {
    path, os: { tmpdir: () => 'C:\\Users\\John Smith\\Temp' }, crypto: require('node:crypto'), shellCommand, fs: { writeFileSync: (_f, text) => wrote.push(JSON.parse(text)) },
  });
  assert.match(teamSettingsFile(1, false, undefined, { fastMode: true }), /John Smith/);
  assert.deepEqual(wrote, [{ fastMode: true }]);
  assert.equal(teamSettingsFile(1, true, undefined, { fastMode: true }), null);
});

// Claude Code says "result" when it has started a workflow, and again with the answer once the workflow is done.
for (const remote of [false, true]) test(`a turn stays open while a workflow runs${remote ? ' (Remote Control)' : ''}`, () => {
  const { EventEmitter } = require('node:events');
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: { ended: 0, end() { this.ended++; } } });
  child.stdout.setEncoding = child.stderr.setEncoding = () => {};
  const events = [], turnsEnded = [], run = { agent: 'claude', steerable: true }, none = { delete() {}, close() {}, cancelRun() {} };
  const host = remote ? { runId: 1, run, chat: 'c', failed: false } : undefined;
  const { streamCli, claudeEvent } = load(cut('function claudeResult(', '// How full the chat') + cut('let fastOffNoted', '// Codex\'s config may') + cut('function streamCli(', '\n}\n') + '\n}\n', 'streamCli, claudeEvent', {
    emit: (_id, e) => events.push(e), loadState: () => ({}), claudeContextWindow() {}, endSubagent() {}, rcLine: () => false, rcEndTurn: h => turnsEnded.push(h), rcHosts: new Map(),
    dropSettingsFile() {}, breezeMcp: none, runs: none, deviceAnswers: none, browserAnswers: none, questions: none, NO_SESSION: /x^/,
  });
  streamCli(1, run, child, claudeEvent, 'plan', () => false, null, host);
  const say = d => child.stdout.emit('data', JSON.stringify(d) + '\n'), result = text => say({ type: 'result', subtype: 'success', result: text, usage: { output_tokens: 5 }, duration_ms: 10 });
  const closed = () => remote ? turnsEnded.length : child.stdin.ended;
  say({ type: 'system', subtype: 'background_tasks_changed', tasks: [{ task_type: 'local_workflow' }] });
  result('It is running in the background.');
  assert.equal(closed(), 0);
  assert.deepEqual(events, [], 'its "running" message is not taken for the plan');
  say({ type: 'system', subtype: 'background_tasks_changed', tasks: [] });
  result('1. The real plan');
  assert.equal(closed(), 1);
  assert.deepEqual(events, [{ t: 'plan', text: '1. The real plan' }]);
  if (!remote) { child.emit('close', 0); assert.deepEqual(events.at(-1), { t: 'done', ok: true, tokens: 10, ms: 20 }); }
});
