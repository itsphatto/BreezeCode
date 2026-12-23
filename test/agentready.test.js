// An agent started while its message is typed (agent:ready), and the waits around it that were taken out.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os');
const { EventEmitter } = require('node:events');
const { stripTypeScriptTypes } = require('node:module');
const { BreezeMcpServer } = require('../src/main/breezemcp.js');
const read = (...f) => fs.readFileSync(path.join(__dirname, '..', 'src', ...f), 'utf8').replaceAll('\r\n', '\n');
const main = read('main', 'main.ts');
const cut = (src, from, to) => { const i = src.indexOf(from); assert.notEqual(i, -1, from); return src.slice(i, src.indexOf(to, i)); };
const load = (code, names, deps) => new Function(...Object.keys(deps), stripTypeScriptTypes(code) + '\nreturn { ' + names + ' };')(...Object.values(deps));

function setUp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-ready-'));
  const state = { claudeModel: 'opus' }, started = [], ended = [], handlers = {}, runs = new Map(), teamOf = new Map(), device = { on: false };
  const breezeMcp = new BreezeMcpServer({ tools: [{ name: 'ask_user' }], call: () => '', extra: () => (device.on ? [{ name: 'screen_capture' }] : []) });
  t.after(() => { breezeMcp.stop(); fs.rmSync(dir, { recursive: true, force: true }); });
  const spawn = (bin, args, opts) => {
    const child = Object.assign(new EventEmitter(), { bin, args, cwd: opts.cwd, stdin: Object.assign(new EventEmitter(), { writable: true }) });
    started.push(child);
    return child;
  };
  let files = 0;
  const cliArgs = (agent, mode, prompt, session, _team, _shell, _pick, url) => {
    const mcpFile = path.join(dir, `mcp-${++files}.json`).replaceAll('\\', '/');
    fs.writeFileSync(mcpFile, url);
    return { args: ['--model', state.claudeModel, '--mcp-config', mcpFile, ...(session ? ['--resume', session] : [])], mcpFile, prompt };
  };
  const box = load(`let nextRun = 1; const send = () => nextRun++;\n${cut(main, 'function cliLine(', '// Agents work in the open project;')}`, 'cliLine, takeReady, dropReady, noteSent, send', {
    process, os, path, fs, spawn, cliArgs, runs, teamOf, breezeMcp, root: dir, SAFE_ID: /^[\w-]{6,80}$/, rcRefused: false, rcHosts: new Map(), rcKey: () => '', rcFits: () => false,
    app: { on() {} }, handle: (name, fn) => { handlers[name] = fn; }, killTree() {}, endCli: child => ended.push(child), logError: () => () => {}, shellCommand: () => '',
    loadState: () => state, saveState: s => Object.assign(state, s), agentBins: new Map([['claude', 'claude.exe'], ['copilot', 'copilot.exe']]), chatKeyOf: v => v, boardPick: () => null, boxKeyOf: v => v, boards: {},
    skillsLib: { shareSkills: async () => 0 }, skillDirs: () => ({}), teamSettingsFile: () => null,
    dropSettingsFile: run => { if (run.mcpFile) fs.rmSync(run.mcpFile, { force: true }); run.mcpFile = null; },
  });
  // What startRun does on Enter: the waiting program if it is the one this message would start, else a new one.
  const enter = async (session = null) => {
    const runId = box.send(), run = { agent: 'claude' };
    runs.set(runId, run);
    await breezeMcp.listen();
    const { cli, key, start } = box.cliLine(runId, run, { agent: 'claude', bin: 'claude.exe', mode: 'build', prompt: 'hello', session, base: dir, rc: false, hasMcp: true });
    return { runId, run, cli, child: box.takeReady(key, runId, run) ?? start() };
  };
  const type = (o = {}) => handlers['agent:ready'](null, { agent: 'claude', folder: dir, session: null, ...o });
  return { ...box, dir, state, started, ended, runs, device, breezeMcp, enter, type };
}

test('an agent started while its message is typed is handed that message', async t => {
  const b = setUp(t);
  b.noteSent('claude', b.dir);
  await b.type();
  await b.type(); // the typing goes on
  assert.equal(b.started.length, 1);
  const waiting = b.started[0], file = waiting.args[3], url = fs.readFileSync(file, 'utf8');
  const { runId, run, child, cli } = await b.enter();
  assert.equal(child, waiting);
  assert.equal(b.started.length, 1, 'no second one');
  assert.equal(cli.prompt, 'hello');
  assert.equal(run.mcpFile, file, 'its files go with the run that has it, which removes them');
  assert.deepEqual(fs.readdirSync(b.dir), [path.basename(file)], 'the ones made to compare are gone');
  assert.deepEqual([...b.runs.keys()], [runId]);
  // The address it was given answers for the message's run now.
  let asked = null;
  b.breezeMcp.toolsOf = id => { asked = id; return []; };
  await fetch(url, { method: 'POST', body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' });
  assert.equal(asked, runId);
  assert.notEqual((await b.enter()).child, waiting, 'the next message starts its own');
});

test('anything that would make it another program starts a new one', async t => {
  const b = setUp(t);
  b.noteSent('claude', b.dir);
  fs.writeFileSync(path.join(b.dir, 'CLAUDE.md'), 'Use tabs.');
  const changes = {
    model: () => { b.state.claudeModel = 'haiku'; },
    'MCP servers': () => { b.state.mcpServers = [{ name: 'x' }]; },
    'tools Breeze offers': () => { b.device.on = true; },
    'the project’s instructions': () => fs.utimesSync(path.join(b.dir, 'CLAUDE.md'), 1, 1),
  };
  for (const [what, change] of Object.entries(changes)) {
    await b.type();
    const waiting = b.started.at(-1);
    change();
    assert.notEqual((await b.enter()).child, waiting, what);
    await b.type(); // typing again replaces the one that no longer fits
    assert.equal(b.ended.at(-1), waiting, what);
    assert.equal((await b.enter()).child, b.started.at(-1), what);
  }
  await b.type();
  assert.notEqual((await b.enter('session-1')).child, b.started.at(-2), 'another chat');
});

test('it never starts before Enter where that agent was not sent a message yet, and one that ended or waited too long is not used', async t => {
  const b = setUp(t);
  await b.type();
  b.noteSent('codex', b.dir);
  await b.type();
  await b.type({ agent: 'copilot' });
  assert.equal(b.started.length, 0, 'the project’s own hooks run when an agent starts');
  b.noteSent('claude', b.dir);
  await b.type();
  b.started[0].emit('exit', 1);
  assert.notEqual((await b.enter()).child, b.started[0]);
  await b.type();
  const waiting = b.started.at(-1), now = Date.now;
  t.after(() => { Date.now = now; });
  Date.now = () => now() + 3 * 60_000 + 1;
  assert.notEqual((await b.enter()).child, waiting);
  b.dropReady();
  assert.equal(b.ended.at(-1), waiting);
});

test('typing asks for the agent once a message, and not while the chat is busy', () => {
  const asked = [], chat = { sessions: {}, busy: false }, ta = { value: 'H' }, document = { activeElement: ta };
  const page = load(cut(read('renderer', 'breeze', 'composerui.ts'), 'let aheadFor', 'function wireComposer('), "startAhead, sent: () => { aheadFor = ''; }", {
    $: () => ta, document, composerAgent: () => 'claude', composerTab: () => chat, composerFolder: () => 'C:/p', isBoardSurface: n => n.startsWith('board:'), boxKeyOf: n => n.slice(6), boardPickOf: () => ({ model: 'opus' }),
    tabBusy: c => c.busy, appState: { claudeRemote: true }, api: { agent: { ready: async o => { asked.push(o); throw new Error('nothing to see while typing'); } } },
  });
  const chip = { textContent: 'Opus High' }, box = { querySelector: () => chip }, ide = { box, surface: { name: 'ide' } };
  page.startAhead(ide);
  page.startAhead(ide);
  assert.deepEqual(asked, [{ agent: 'claude', folder: 'C:/p', session: null, chat: undefined, remote: true }]);
  page.sent();
  chat.busy = true;
  page.startAhead(ide);
  assert.equal(asked.length, 1);
  chat.busy = false;
  page.startAhead(ide); // the next message, though it looks the same
  assert.equal(asked.length, 2);
  page.startAhead({ box, surface: { name: 'board:box3', folder: 'C:/other' } });
  assert.deepEqual(asked[2], { agent: 'claude', folder: 'C:/other', session: null, chat: undefined, remote: true, boxKey: 'box3', model: 'opus' });
  page.sent();
  ta.value = ' ';
  page.startAhead(ide);
  ta.value = 'a draft put back';
  document.activeElement = null;
  page.startAhead(ide);
  assert.equal(asked.length, 3);
  document.activeElement = ta;
  page.startAhead(ide);
  chip.textContent = 'Haiku';
  page.startAhead(ide);
  assert.equal(asked.length, 5, 'another model');
  assert.match(cut(read('renderer', 'breeze', 'teams.ts'), 'async function startAgentRun(', '\n}\n'), /aheadFor = ''/, 'sending says so');
});

test('a one-off question is answered when its reply is complete, not when the program has closed', async () => {
  let child;
  const { runCommitCli } = load(cut(main, 'function runCommitCli(', '\n}\n') + '\n}\n', 'runCommitCli', {
    process, shellCommand() {}, spawn: () => (child = Object.assign(new EventEmitter(), { stdout: Object.assign(new EventEmitter(), { setEncoding() {} }), stdin: Object.assign(new EventEmitter(), { end() {} }) })),
  });
  const over = l => JSON.parse(l).type === 'result', reply = out => JSON.parse(out.trim().split('\n').at(-1)).result;
  const early = runCommitCli('claude', [], '.', 'hi', reply, over);
  child.stdout.emit('data', '{"type":"result","res');
  child.stdout.emit('data', 'ult":"Fix the login"}\n');
  assert.equal(await early, 'Fix the login'); // no close yet
  const late = runCommitCli('claude', [], '.', 'hi', reply);
  child.stdout.emit('data', '{"type":"result","result":"plain"}');
  child.emit('close', 0);
  assert.equal(await late, 'plain');
});

test('a cloud provider is asked for its models before the first message only, and still says why a later one failed', async () => {
  let answer, checks = 0;
  const { llmCheck } = load(cut(main, 'const llmSeen', '// With no address, the usual'), 'llmCheck', { llmReachable: () => { checks++; return answer; } });
  const waits = async cfg => { let out = false; answer = new Promise(() => {}); llmCheck(cfg).wait.then(() => { out = true; }); await new Promise(setImmediate); return !out; };
  const gemini = { provider: 'gemini', model: 'flash' }, local = { provider: 'local', model: 'qwen' };
  assert.equal(await waits(gemini), true);
  answer = Promise.resolve([]);
  await llmCheck(gemini).wait;
  await llmCheck(local).wait;
  assert.equal(await waits(gemini), false);
  assert.equal(await waits({ provider: 'gemini', model: 'pro' }), true, 'another model');
  assert.equal(await waits(local), true, 'a server here may have been closed');
  answer = Promise.reject(new Error('Couldn’t reach Gemini.'));
  const later = llmCheck(gemini);
  await later.wait;
  assert.equal((await later.why(new Error('fetch failed'))).message, 'Couldn’t reach Gemini.');
  assert.equal(await waits(gemini), true, 'the next message waits for the reason');
  assert.equal(checks, 8, 'every message still checks');
});
