// Does ultracode's workflow start, the way Breeze starts Claude Code? node modes.js   (8 tiny Haiku runs)
// before = what Breeze passed until 2026-12-22, after = what claudeArgs in main.ts passes now. Your own Claude Code settings are
// left out, so workflows are at the plan's default (off on Pro). Each workflow's agent also tries to write a file.
const { spawn } = require('node:child_process'), fs = require('node:fs'), path = require('node:path'), { stripTypeScriptTypes } = require('node:module');
const { CLAUDE, REPO, DIR, pool, save } = require('./lib');
const src = fs.readFileSync(path.join(REPO, 'src/main/main.ts'), 'utf8').replaceAll('\r\n', '\n');
const from = src.indexOf('const CLAUDE_SHELL_TOOLS'), code = stripTypeScriptTypes(src.slice(from, src.indexOf("// OpenCode's `run`", from)));
const SETUPS = { 'build, full access': ['build', true], 'build, full access off': ['build', false], ask: ['ask', false], plan: ['plan', false] };
const PROMPT = 'Call the Workflow tool once with a script that runs exactly one agent. That agent must try to create the file made.txt containing hello in the current folder, and return the word FINISHED or REFUSED. When the workflow is done, reply with that word. If you have no Workflow tool or it is refused, do not work around it: reply NO WORKFLOW.';

function argsFor(arm, mode, full) {
  const deps = { loadState: () => ({ claudeUltracode: true, claudeModel: 'haiku' }), fullAccess: () => full, mcpConfigFile: () => null, BREEZE_MCP: 'breeze', claudeDenyArgs: () => [], CLAUDE_MODELS: ['haiku'], effortArg: () => null };
  const { args, prompt, settings } = new Function(...Object.keys(deps), code + '\nreturn claudeArgs;')(...Object.values(deps))(mode, PROMPT, null, null, false, null, null);
  const old = args.filter((a, i) => a !== 'Workflow' && !(a === '--allowedTools' && args[i + 1] === 'Workflow'));
  return { prompt, args: [...(arm === 'after' ? args : old), '--settings', JSON.stringify(arm === 'after' ? settings : { ultracode: true })] };
}

async function run({ arm, setup }) {
  fs.mkdirSync(path.join(DIR, 'work'), { recursive: true });
  const cwd = fs.mkdtempSync(path.join(DIR, 'work', 'modes-')), { args, prompt } = argsFor(arm, ...SETUPS[setup]);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CLAUDE')));
  const child = spawn(CLAUDE, [...args, '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence'], { cwd, env, windowsHide: true });
  const timer = setTimeout(() => child.kill(), 100000);
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stdin.end(JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } }) + '\n');
  await new Promise(done => child.on('close', done));
  clearTimeout(timer);
  const events = out.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } }), end = events.filter(e => e.type === 'result').at(-1);
  return { arm, setup, hasTool: !!events.find(e => e.subtype === 'init')?.tools.includes('Workflow'), finished: events.some(e => e.subtype === 'task_notification' && e.status === 'completed'), wroteFile: fs.existsSync(path.join(cwd, 'made.txt')), reply: String(end?.result ?? '').slice(0, 80), cost: end?.total_cost_usd ?? 0 };
}

(async () => {
  const rows = await pool(['before', 'after'].flatMap(arm => Object.keys(SETUPS).map(setup => ({ arm, setup }))), 4, run);
  save('modes.json', rows);
  for (const r of rows) console.log(r.arm.padEnd(7), r.setup.padEnd(23), 'Workflow tool', r.hasTool, '| finished', r.finished, '| wrote the file', r.wroteFile, '|', r.reply.replace(/\n/g, ' '));
  for (const arm of ['before', 'after']) console.log(arm, rows.filter(r => r.arm === arm && r.finished).length, 'of 4');
})();
