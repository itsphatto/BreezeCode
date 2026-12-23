// HumanEval infilling: one line is taken out of the reference solution, Breeze's completion fills it in, the tests decide.
// node infill.js <variant> [from] [to]
for (const k of Object.keys(process.env)) if (/^(CLAUDE|MCP_|ANTHROPIC)/.test(k)) delete process.env[k];
const { loadMain, loadScript, pool, save, exec, CLAUDE, DIR } = require('./lib'); const fs = require('node:fs'), zlib = require('node:zlib'), path = require('node:path');
const { WarmClaude } = loadMain('src/main/claudewarm.ts');
const ai = loadScript('src/renderer/breeze/aicompletecore.ts', ['aiCompletePrompt', 'aiCompleteContext', 'aiSuggestion', 'aiLangKind']);
const V = { v0: o => ai.aiCompletePrompt(o), ...(fs.existsSync(path.join(__dirname, 'infill_variants.js')) ? require('./infill_variants')(ai) : {}) };
const [variant = 'v0', from = 0, to = 164] = process.argv.slice(2);
const T = zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'data/HumanEval.jsonl.gz'))).toString().trim().split('\n').map(l => JSON.parse(l));
const cases = T.map((t, i) => {
  const lines = t.canonical_solution.split('\n'), at = lines.map((l, k) => [l, k]).filter(([l]) => l.trim().length > 3).map(([, k]) => k), k = at[(i * 31 + 7) % at.length], ind = /^\s*/.exec(lines[k])[0];
  const head = t.prompt + lines.slice(0, k).map(l => l + '\n').join('') + ind, tail = '\n' + lines.slice(k + 1).join('\n');
  return { i, text: head + tail, pos: head.length, want: lines[k].trim(), test: `\n${t.test}\ncheck(${t.entry_point})\n` };
}).slice(+from, +to);
(async () => {
  const warm = Array.from({ length: 4 }, () => new WarmClaude()); const cwd = path.join(DIR, 'empty'); fs.mkdirSync(cwd, { recursive: true });
  const t0 = Date.now(), free = [...warm];
  const out = (await pool(cases, 4, async c => {
    const w = free.pop(), t = Date.now(), { before, after } = ai.aiCompleteContext(c.text, c.pos); let reply = '';
    try { reply = await w.ask(CLAUDE, 'haiku', cwd, V[variant]({ path: 'solution.py', lang: 'Python', before, after })); } catch (e) { reply = ''; c.error = e.message; } free.push(w);
    const s = ai.aiSuggestion(c.text, c.pos, reply, 'py'); return { i: c.i, want: c.want, reply, got: s?.text ?? null, ms: Date.now() - t, error: c.error, code: c.text.slice(0, c.pos) + (s?.text ?? '') + c.text.slice(s?.end ?? c.pos) + c.test };
  })).filter(Boolean);
  const r = await exec('python', ['runtests.py'], { cwd: __dirname, input: JSON.stringify(out.map(o => ({ id: String(o.i), code: o.code }))), timeout: 60000 }), pass = JSON.parse(r.out);
  for (const o of out) { o.pass = pass[o.i]; delete o.code; }
  save(`infill/${variant}_${from}.json`, out); const ok = out.filter(o => o.pass).length;
  console.log(variant, `${ok}/${out.length} pass`, 'shown nothing', out.filter(o => o.got === null).length, 'errors', out.filter(o => o.error).length, out.find(o => o.error)?.error ?? '', 'median ms', out.map(o => o.ms).sort((a, b) => a - b)[out.length >> 1], 'took', Date.now() - t0);
  process.exit(0);
})();
