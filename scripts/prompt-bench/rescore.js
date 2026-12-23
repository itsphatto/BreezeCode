// Scores saved infilling replies again with the clean-up code as it is now: node rescore.js <variant>
const { loadScript, exec, load, save, DIR } = require('./lib'); const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'); const v = process.argv[2];
const ai = loadScript('src/renderer/breeze/aicompletecore.ts', ['aiSuggestion']);
const T = zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'data/HumanEval.jsonl.gz'))).toString().trim().split('\n').map(l => JSON.parse(l));
(async () => { const rows = [...load(`infill/${v}_0.json`), ...load(`infill/${v}_82.json`)], jobs = rows.map(o => { const t = T[o.i], lines = t.canonical_solution.split('\n'), at = lines.map((l, k) => [l, k]).filter(([l]) => l.trim().length > 3).map(([, k]) => k), k = at[(o.i * 31 + 7) % at.length], ind = /^\s*/.exec(lines[k])[0];
  const head = t.prompt + lines.slice(0, k).map(l => l + '\n').join('') + ind, text = head + '\n' + lines.slice(k + 1).join('\n'), s = ai.aiSuggestion(text, head.length, o.reply, 'py'); o.got = s?.text ?? null; return { id: String(o.i), code: head + (s?.text ?? '') + text.slice(s?.end ?? head.length) + `\n${t.test}\ncheck(${t.entry_point})\n` }; });
  const r = await exec('python', ['runtests.py'], { cwd: __dirname, input: JSON.stringify(jobs), timeout: 60000 }), p = JSON.parse(r.out), ok = Object.values(p).filter(Boolean).length; save(`infill/${v}_rescored.json`, { ok, n: rows.length });
  console.log(v, 'rescored', ok, '/', rows.length, 'still failing:', rows.filter(o => !p[o.i]).map(o => o.i).join(' ')); })();
