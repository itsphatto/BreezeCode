// Commit messages: node commit.js gen <agent> | teacher | grade <from> <to> | report
const { askRetry, limitOf, pool, save, load, firstJson, loadScript, REPO, DIR } = require('./lib'); const { execFileSync } = require('node:child_process'); const fs = require('node:fs'), path = require('node:path');
// Tuning commits and held-out ones: SET=held uses those no wording was tuned on.
const SFX = process.env.SET === 'held' ? '_held' : '', CASES = require('./commits.json')[SFX ? 'held' : 'dev'];
const git = (r, ...a) => execFileSync('git', ['-C', path.join(DIR, 'repos', r), ...a], { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const NAMES = { M: 'Modified', A: 'Added', D: 'Deleted', R: 'Renamed' };
const facts = ([r, h]) => ({ diff: git(r, 'show', '--format=', h), files: git(r, 'show', '--format=', '--name-status', h).split('\n').map(l => { const p = l.split('\t'); return `${NAMES[p[0][0]] ?? p[0]}: ${p.at(-1)}`; }).join('\n'), prev: git(r, 'log', '-1', '--format=%h %s', h + '~1'), stat: git(r, 'show', '--format=', '--stat=120', h) });
const { fairDiff } = loadScript('src/renderer/breeze/scmcore.ts', ['fairDiff']);
// The wording git.ts sends. v0 = with the diff cut at 5,000 characters, as it was; v0L = as shipped, 12,000 shared between the files.
const old = f => `You are an expert developer generating a concise Git commit message.
Summarize every change in the diff below, accurately and completely. Everything you need is in this message: do not run commands, read files or use any tools.

Context:
Previous commit (${f.prev.split(' ')[0]}): ${f.prev.split(' ').slice(1).join(' ')}

Changed files:
${f.files}

Diff:
${!f.whole && f.diff.length > 5000 ? f.diff.slice(0, 5000) + '\n...(truncated)' : f.diff}

Instructions:
- Follow Conventional Commits format (e.g. feat: ..., fix: ..., chore: ..., refactor: ..., docs: ..., style: ..., test: ...).
- If there are multiple distinct changes, provide a concise summary title, followed by an empty line and short bullet points (- ...) detailing the key changes.
- Output ONLY the commit message itself. Do NOT output code blocks, quotes, or conversational preamble.`;
const neu = max => f => `Write the Git commit message for the change below. Everything you need is in this message: do not run commands, read files or use any tools.

Previous commit: ${f.prev.split(' ').slice(1).join(' ')}

Changed files:
${f.files}

Diff:
${fairDiff(f.diff, max)}

Rules:
- First line: a Conventional Commits subject, "type(scope): what changed", at most 72 characters, imperative, no full stop. The type is the main change's: feat (new behaviour), fix (a bug), refactor (same behaviour), perf, docs, test, build or chore. Name what the change achieves, not the files it touches.
- If that line says it all, stop there. Otherwise leave an empty line, then one "- " bullet for each distinct change, most important first, at most 6, naming the function, option or behaviour. Group repeated edits into one bullet.
- Say only what the diff shows. Give a reason only if the diff states it. Where part of a file is cut, go by what you can see and don't fill in the rest.
- Reply with the message alone: no code block, quotes or comments.`;
const v2 = max => f => `Write the Git commit message for the change below. Everything you need is in this message: do not run commands, read files or use any tools.

Previous commit: ${f.prev.split(' ').slice(1).join(' ')}

Changed files:
${f.files}

Diff:
${fairDiff(f.diff, max)}

Rules:
- First line: a Conventional Commits subject, "type(scope): what changed", at most 72 characters, imperative. It always starts with the main change's type: feat, fix, refactor, perf, docs, test, build or chore. Put "!" before the colon when the change breaks code that relies on it (something public removed or renamed, support dropped).
- Then, unless the change is a single small edit, an empty line and "- " bullets that together cover every distinct change, tests, docs and dependencies included. One bullet each, most important first, saying which function, option or behaviour changed and how. Put the same edit made in many files in one bullet, and write none that only names a file.
- Say only what the diff shows. Code that only moved is moved, not new. Give a reason only if the diff states it. Where a file's diff is cut, describe what you can see and don't guess the rest.
- Reply with the message alone: no code block, quotes or comments.`;
const VARIANTS = { v0: old, v1s: neu(5000), v1: neu(12000), v0L: f => old({ ...f, whole: true, diff: fairDiff(f.diff, 12000) }), v2: v2(12000), v3: f => old({ ...f, whole: true, diff: fairDiff(f.diff, 12000) }).replace(/Instructions:[\s\S]*$/, `Instructions:
- The first line is a Conventional Commits subject of at most 72 characters, starting with its type (e.g. feat: ..., fix: ..., chore: ..., refactor: ..., docs: ..., style: ..., test: ...). Put ! before the colon if the change breaks code that uses it.
- If there are multiple distinct changes, follow it with an empty line and one short bullet point (- ...) per distinct change, at most 15 words each, most important first.
- Say only what the diff shows: code that only moved is not a new feature, and a cut diff is not a reason to guess.
- Output ONLY the commit message itself. Do NOT output code blocks, quotes, or conversational preamble.`) };
// The wording above is a copy: stop if git.ts has moved on.
const GIT = fs.readFileSync(path.join(REPO, 'src/renderer/breeze/git.ts'), 'utf8'); for (const l of old({ prev: 'x y', files: '', diff: '' }).split('Instructions:')[1].trim().split('\n')) if (!GIT.includes(l)) throw new Error('git.ts no longer says: ' + l);
const GR = `commit/grades_${process.env.R || 1}${SFX}.json`;
const AGENTS = ['claude:haiku', 'codex:gpt-5.6-luna'], fileOf = a => `commit/${a.replace(':', '_')}${SFX}.json`;
module.exports = { fairDiff, VARIANTS, CASES, facts, fileOf };
if (require.main === module) (async () => {
  const [cmd, a] = process.argv.slice(2), F = CASES.map(facts);
  if (cmd === 'gen') { // resumes: what already has an answer is kept
    const jobs = CASES.flatMap((_, i) => (process.env.V || 'v0').split(',').map(v => ({ i, v }))), had = (load(fileOf(a)) ?? []).filter(h => h.text), todo = jobs.filter(j => !had.some(h => h.i === j.i && h.v === j.v));
    const got = (await pool(todo, limitOf(a), async j => ({ ...j, ...await askRetry(a, VARIANTS[j.v](F[j.i])) }))).filter(Boolean); save(fileOf(a), [...had, ...got]);
    const bad = got.filter(o => o.error); console.log(a, `${had.length + got.length - bad.length}/${jobs.length}`, 'errors', bad.length, bad[0]?.error ?? '');
  }
  if (cmd === 'teacher') { const f0 = `commit/teacher${SFX}.json`, had = load(f0) ?? [], got = (await pool(F.map((f, i) => ({ f, i })).filter(x => !had.some(h => h.i === x.i)), 6, async x => ({ i: x.i, v: 'opus', ...await askRetry('claude:opus', neu(30000)(x.f), { effort: 'medium' }) }))).filter(o => o?.text); save(f0, [...had, ...got]); console.log('teacher', had.length + got.length, '/', F.length); }
  if (cmd === 'grade') { // Opus 5.6, blind: every message for one commit in one call, in an order that says nothing
    const all = [...AGENTS.flatMap(g => (load(fileOf(g)) ?? []).map(o => ({ ...o, g }))), ...(load(`commit/teacher${SFX}.json`) ?? []).map(o => ({ ...o, g: 'opus' }))].filter(o => o.text && (o.v === 'opus' || (process.env.V || 'v0').split(',').includes(o.v))), had = load(GR) ?? {};
    await pool(F, 5, async (f, i) => {
      if (had[i]) return;
      const c = all.filter(o => o.i === i).sort((x, y) => (x.text.length * 7919 % 101) - (y.text.length * 7919 % 101));
      const r = await askRetry('claude:opus', `Grade ${c.length} commit messages written for the same change. The change:\n\n${f.stat}\n\n${fairDiff(f.diff, 16000)}\n\nMessages:\n\n${c.map((o, k) => `[${k}]\n${o.text}`).join('\n\n')}\n\nScore each 0-10 on: accuracy (10 = every statement is true of the diff; take off a lot for anything false or invented), coverage (10 = every change a reader needs is there, going by the file list too), form (10 = a valid Conventional Commits subject of at most 72 characters with the right type, then only as much body as the change needs; take off for padding). Reply with only a JSON array, one object per message in order: {"accuracy":n,"coverage":n,"form":n,"flaw":"the worst flaw in at most 12 words, or none"}`, { effort: 'low' });
      const g = firstJson(r.text); had.cost = (had.cost ?? 0) + (r.cost ?? 0);
      if (Array.isArray(g) && g.length === c.length) had[i] = c.map((o, k) => ({ g: o.g, v: o.v, ...g[k] })); else console.log('bad grade', i, r.error ?? r.text.slice(0, 100));
    });
    save(GR, had); console.log('graded', Object.keys(had).filter(k => k !== 'cost').length, 'of', F.length, 'cost', had.cost?.toFixed(3));
  }
  if (cmd === 'report') {
    const had = load(GR), rows = {}; for (const [i, gs] of Object.entries(had)) if (i !== 'cost') for (const x of gs) for (const key of [`${x.g} ${x.v}`, ...(x.g === 'opus' ? [] : [`ALL ${x.v}`, `ALL ${x.v} ${F[i].diff.length > 5000 ? 'big' : 'small'}`])]) (rows[key] ??= []).push(x);
    for (const k of Object.keys(rows).sort()) { const r = rows[k], m = f => r.reduce((s, x) => s + x[f], 0) / r.length; console.log(k.padEnd(30), 'n', String(r.length).padStart(2), 'acc', m('accuracy').toFixed(2), 'cov', m('coverage').toFixed(2), 'form', m('form').toFixed(2), 'mean', ((m('accuracy') + m('coverage') + m('form')) / 3).toFixed(2)); }
  }
})();
