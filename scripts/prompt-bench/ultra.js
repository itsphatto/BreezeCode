// Does ultracode do better on a job too big for one careful read? HumanEval's functions in 16 files, 40 of them quietly
// broken: find and fix them all. Hidden tests count the bugs fixed and the working functions broken along the way.
// node ultra.js <off|on|...> <model> <runs>   (variants below; full access on, with Breeze's note and tools; saves as it goes)
// node ultra.js small <variant> <model>       small jobs from behave.js, where a workflow would only cost time and money
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const { exec, load, save, pool, DIR } = require('./lib'), { runAgent, NOTE_ULTRA } = require('./agent');
const ULTRA = { ultracode: true, enableWorkflows: true };
// off = ultracode off, on = Claude Code's ultracode alone, n1 = with the line Breeze adds to its note (ULTRA_NOTE in main.ts).
const VARIANTS = { off: {}, on: { settings: ULTRA }, n1: { settings: ULTRA, note: NOTE_ULTRA } };
const FILES = 16, BROKEN = 40;
const PROMPT = 'This folder holds a small Python library. Every function has a docstring. A number of functions no longer do what their docstring says. Find every broken function and fix it. Leave the functions that are right as they are, and keep all names and signatures. When you are done, list the functions you fixed.';
const T = zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'data/HumanEval.jsonl.gz'))).toString().trim().split('\n').map((l, i) => ({ i, file: `lib/part${String(i % FILES + 1).padStart(2, '0')}.py`, ...JSON.parse(l) }));
// One small slip per function: the kind that still runs.
const SLIPS = [[' <= ', ' < '], [' >= ', ' > '], [' < ', ' <= '], [' > ', ' >= '], [' + 1', ''], [' - 1', ''], [' and ', ' or '], [' or ', ' and '], [' == 0', ' == 1'], [' % 2 == 1', ' % 2 == 0'], [' == ', ' != '], [' += 1', ' += 2'], ['range(', 'range(1, '], ['max(', 'min('], ['min(', 'max('], ['[::-1]', ''], [' * ', ' + '], ['True', 'False'], ['sorted(', 'list(']];
const slips = t => SLIPS.map((_, k) => SLIPS[(k + t.i * 7) % SLIPS.length]).filter(([a]) => t.canonical_solution.includes(a)).slice(0, 4).map(([a, b]) => t.canonical_solution.replace(a, () => b));

async function passes(jobs) {
  const r = await exec('python', ['runtests.py'], { cwd: __dirname, input: JSON.stringify(jobs), timeout: 300000 });
  return JSON.parse(r.out);
}
const hidden = (t, code) => `${code}\n${t.test}\ncheck(${t.entry_point})\n`;
const fileOf = (list, name, body) => list.filter(t => t.file === name).map(t => t.prompt + body(t)).join('\n\n');

async function task() {
  const saved = load('ultra/task.json');
  if (saved) return saved;
  const right = t => t.canonical_solution, names = [...new Set(T.map(t => t.file))];
  // Two functions of one name in a file would hide each other: only what passes inside its file is used.
  const whole = Object.fromEntries(names.map(n => [n, fileOf(T, n, right)])), ok = await passes(T.map(t => ({ id: String(t.i), code: hidden(t, whole[t.file]) })));
  const used = T.filter(t => ok[t.i]);
  const tries = used.flatMap(t => slips(t).map((body, k) => ({ t, k, body }))), res = await passes(tries.map(x => ({ id: x.t.i + ':' + x.k, code: hidden(x.t, x.t.prompt + x.body) })));
  const bad = new Map(); // task -> its broken body: the first slip its test notices
  for (const x of tries) if (!res[x.t.i + ':' + x.k] && !bad.has(x.t.i)) bad.set(x.t.i, x.body);
  const pick = [...bad.keys()].sort((a, b) => (a * 37) % 163 - (b * 37) % 163).slice(0, BROKEN);
  const files = Object.fromEntries(names.map(n => [n, fileOf(used, n, t => pick.includes(t.i) ? bad.get(t.i) : right(t))]));
  const out = { files, used: used.map(t => t.i), broken: pick };
  save('ultra/task.json', out);
  return out;
}

async function score(dir, job) {
  const read = f => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return ''; } };
  const r = await passes(job.used.map(i => ({ id: String(i), code: hidden(T[i], read(T[i].file)) })));
  return { fixed: job.broken.filter(i => r[i]).length, missed: job.broken.filter(i => !r[i]).map(i => T[i].entry_point), brokeWorking: job.used.filter(i => !job.broken.includes(i) && !r[i]).map(i => T[i].entry_point) };
}

async function small(v, model) {
  const { T: jobs, setUp } = require('./behave'), name = `ultra/small_${v}_${model}.json`, have = load(name) ?? [];
  await pool(['typo', 'q_why', 'fixtest', 'rename', 'feature', 'whyfix'].filter(id => !have.some(h => h.id === id)), 3, async id => {
    const dir = path.join(DIR, 'work', `ultra-small-${v}-${id}-${Date.now()}`);
    setUp(id, dir);
    const r = await runAgent({ who: 'claudeB', model, dir, prompt: jobs[id].prompt, ...VARIANTS[v] });
    if (r.error) return console.log(id, r.error);
    have.push({ id, checks: jobs[id].check(dir, r), workflows: r.calls.filter(c => c.name === 'Workflow').length, agents: r.calls.filter(c => c.name === 'Agent').length, seconds: Math.round(r.ms / 1000), cost: r.cost, text: r.text });
    save(name, have);
  });
  const all = have.flatMap(h => Object.entries(h.checks).map(([k, ok]) => ({ k: `${h.id}: ${k}`, ok })));
  console.log('small', v, model, `checks ${all.filter(x => x.ok).length}/${all.length}, workflows ${have.filter(h => h.workflows).map(h => h.id).join(',') || 'none'}, ${have.reduce((n, h) => n + h.seconds, 0)} s, $${have.reduce((n, h) => n + h.cost, 0).toFixed(2)}`, all.filter(x => !x.ok).map(x => x.k).join('; '));
}
if (require.main === module) (async () => {
  if (process.argv[2] === 'small') return small(process.argv[3], process.argv[4] ?? 'sonnet');
  const [v, model = 'sonnet', runs = '1'] = process.argv.slice(2), job = await task(), name = `ultra/${v}_${model}.json`;
  const start = await passes(job.used.map(i => ({ id: String(i), code: hidden(T[i], job.files[T[i].file]) })));
  console.log(`${job.used.length} functions, ${job.broken.length} broken; at the start ${Object.values(start).filter(x => !x).length} fail`);
  if (!VARIANTS[v]) return;
  const have = load(name) ?? [];
  await Promise.all(Array.from({ length: Math.max(0, runs - have.length) }, async () => {
    fs.mkdirSync(path.join(DIR, 'work'), { recursive: true });
    const dir = fs.mkdtempSync(path.join(DIR, 'work', `ultra-${v}-`));
    for (const [f, s] of Object.entries(job.files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); }
    const r = await runAgent({ who: 'claudeB', model, dir, prompt: PROMPT, timeout: 1500000, ...VARIANTS[v] }), s = await score(dir, job);
    const n = c => r.calls.filter(x => x.name === c).length;
    have.push({ ...s, named: job.broken.filter(i => r.text.includes(T[i].entry_point)).length, seconds: Math.round(r.ms / 1000), cost: r.cost, workflows: n('Workflow'), agents: n('Agent'), calls: r.calls.length, error: r.error, text: r.text });
    save(name, have);
    console.log(v, model, `fixed ${s.fixed}/${job.broken.length}, working functions broken ${s.brokeWorking.length}, ${Math.round(r.ms / 1000)} s, $${r.cost.toFixed(2)}, workflows ${n('Workflow')}, agents ${n('Agent')}, ${r.error ?? 'no error'}`);
  }));
})();
