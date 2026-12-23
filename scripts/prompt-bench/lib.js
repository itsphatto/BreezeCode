// Shared pieces of the prompt benchmark: load Breeze's own TypeScript, run an agent CLI once, run things in parallel.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), { spawn, execFileSync } = require('node:child_process');
const REPO = path.join(__dirname, '../..');
// Test data, work folders and results. Never inside the repo: the agents tested here may change files without asking.
const DIR = path.resolve(process.env.BENCH_DIR || path.join(os.tmpdir(), 'breeze-prompt-bench'));
if (!path.relative(REPO, DIR).startsWith('..') && !path.isAbsolute(path.relative(REPO, DIR))) throw new Error('BENCH_DIR must be outside the repo');
// Breeze's own compiled prompt code, so the benchmark sends the shipped text. Stale build output is refused.
function fresh(rel) {
  const js = path.join(REPO, rel.replace(/\.ts$/, '.js'));
  if (fs.statSync(path.join(REPO, rel)).mtimeMs > fs.statSync(js).mtimeMs) throw new Error(rel + ' is newer than its .js: run npm run build');
  return js;
}
const loadMain = rel => require(fresh(rel));
// The renderer's files are plain scripts with no exports: run one and hand back the names asked for.
const loadScript = (rel, names) => new Function(fs.readFileSync(fresh(rel), 'utf8') + '\nreturn { ' + names.join(', ') + ' };')();
const cleanEnv = extra => { const e = { ...process.env, ...extra }; for (const k of Object.keys(e)) if (/^(CLAUDE|MCP_|ANTHROPIC)/.test(k) && !(extra && k in extra)) delete e[k]; return e; };
function exec(bin, args, { cwd, input, timeout = 55000, env } = {}) {
  return new Promise(res => {
    const t = Date.now(), c = spawn(bin, args, { cwd, env: cleanEnv(env), windowsHide: true }); let out = '', err = '', timedOut = false;
    const timer = setTimeout(() => { timedOut = true; try { execFileSync('taskkill', ['/pid', String(c.pid), '/t', '/f'], { stdio: 'ignore' }); } catch {} }, timeout);
    c.stdout.setEncoding('utf8').on('data', d => out += d); c.stderr.setEncoding('utf8').on('data', d => err += d); c.stdin.on('error', () => {});
    c.on('error', e => { clearTimeout(timer); res({ code: -1, out, err: e.message, ms: Date.now() - t }); });
    c.on('close', code => { clearTimeout(timer); res({ code, out, err, ms: Date.now() - t, timedOut }); }); c.stdin.end(input ?? '');
  });
}
const jsonLines = s => s.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
const CLAUDE = path.join(process.env.USERPROFILE, '.local/bin/claude.exe');
const CODEX_JS = path.join(process.env.APPDATA, 'npm/node_modules/@openai/codex/bin/codex.js');
// One question, one answer, no tools: how Breeze asks for commit messages, completions, verdicts and plans.
async function ask(who, prompt, { system, cwd = path.join(DIR, 'empty'), timeout, effort } = {}) {
  fs.mkdirSync(cwd, { recursive: true });
  const [kind, model] = who.split(':');
  if (kind === 'claude') {
    const sys = system === undefined ? [] : ['--system-prompt', system];
    const r = await exec(CLAUDE, ['-p', '--model', model, '--output-format', 'json', '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', ...sys, ...(effort ? ['--effort', effort] : [])], { cwd, input: prompt, timeout });
    const j = jsonLines(r.out).at(-1) ?? {}; return { text: j.is_error ? '' : j.result ?? '', cost: j.total_cost_usd ?? 0, ms: r.ms, error: j.is_error || !j.result ? String(j.result || r.err || (r.timedOut ? 'timeout' : 'no reply')).slice(0, 200) : undefined };
  }
  if (kind === 'codex') {
    const r = await exec(process.execPath, [CODEX_JS, 'exec', '--json', '--ephemeral', '-s', 'read-only', '--skip-git-repo-check', '-m', model, '-c', `model_reasoning_effort=${effort || 'low'}`, '-'], { cwd, input: prompt, timeout });
    const ev = jsonLines(r.out), text = ev.filter(e => e.item?.type === 'agent_message').at(-1)?.item.text ?? ''; return { text, ms: r.ms, tokens: ev.find(e => e.usage)?.usage, error: text ? undefined : (ev.find(e => e.type === 'turn.failed')?.error?.message ?? r.err).slice(0, 200) };
  }
  throw new Error('No such agent: ' + who);
}
// Runs fn over items, n at a time. No new item starts after BENCH_S seconds, so one call stays short; the caller saves
// what came back (undefined = not reached yet) and the next call goes on from there.
async function pool(items, n, fn) {
  const out = new Array(items.length), end = Date.now() + 1000 * (process.env.BENCH_S || 45); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length && Date.now() < end) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}
const save = (name, v) => { const f = path.join(DIR, 'out', name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)); return f; };
const load = name => { try { return JSON.parse(fs.readFileSync(path.join(DIR, 'out', name), 'utf8')); } catch { return null; } };
const firstJson = s => { const a = s.search(/[[{]/); for (let b = s.length; b > a; b--) if (/[\]}]/.test(s[b - 1])) { try { return JSON.parse(s.slice(a, b)); } catch {} } return null; };
// How many calls each agent takes at once (Codex answers 429 above two), and one retry after a wait when it says it is busy.
const LIMIT = { claude: 4, codex: 2 };
const limitOf = who => LIMIT[who.split(':')[0]];
async function askRetry(who, prompt, o) { let r; for (let i = 0; i < 3; i++) { r = await ask(who, prompt, o); if (!r.error || !/429|busy|capacity|overload/i.test(r.error)) break; await new Promise(f => setTimeout(f, 4000 * (i + 1))); } return r; }
module.exports = { askRetry, limitOf, REPO, loadMain, loadScript, exec, ask, pool, save, load, firstJson, jsonLines, cleanEnv, CLAUDE, CODEX_JS, DIR };
