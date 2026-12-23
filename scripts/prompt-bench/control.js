// Is the infilling scorer honest? The reference line must pass everywhere and a stand-in line must fail almost everywhere.
const { exec, DIR } = require('./lib'); const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const T = zlib.gunzipSync(fs.readFileSync(path.join(DIR, 'data/HumanEval.jsonl.gz'))).toString().trim().split('\n').map(l => JSON.parse(l));
const make = fill => T.map((t, i) => { const lines = t.canonical_solution.split('\n'), at = lines.map((l, k) => [l, k]).filter(([l]) => l.trim().length > 3).map(([, k]) => k), k = at[(i * 31 + 7) % at.length], ind = /^\s*/.exec(lines[k])[0];
  return { id: String(i), code: t.prompt + [...lines.slice(0, k), ind + (fill ?? lines[k].trim()), ...lines.slice(k + 1)].join('\n') + `\n${t.test}\ncheck(${t.entry_point})\n` }; });
(async () => { await Promise.all([['reference line', null], ['pass', 'pass']].map(async ([n, f]) => { const r = await exec('python', ['runtests.py'], { cwd: __dirname, input: JSON.stringify(make(f)), timeout: 60000 }), v = Object.values(JSON.parse(r.out)); console.log(n, v.filter(Boolean).length, '/', v.length, 'pass'); })); })();
