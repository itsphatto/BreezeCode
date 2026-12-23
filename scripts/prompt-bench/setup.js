// Fetches the public test data into BENCH_DIR, skipping what is already there: node setup.js
const fs = require('node:fs'), path = require('node:path'), { execFile } = require('node:child_process'), { promisify } = require('node:util');
const { DIR } = require('./lib'), COMMITS = require('./commits.json');
const run = promisify(execFile), at = (...p) => path.join(DIR, ...p), RAW = 'https://raw.githubusercontent.com/';
const IFEVAL = RAW + 'google-research/google-research/master/instruction_following_eval/';
const REPOS = { express: 'expressjs/express', click: 'pallets/click', 'date-fns': 'date-fns/date-fns' };

async function file(url, to) {
  if (fs.existsSync(at(to))) return;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const body = Buffer.from(await r.arrayBuffer());
  fs.mkdirSync(path.dirname(at(to)), { recursive: true });
  fs.writeFileSync(at(to), body);
}

// Only the commits the test uses and the one before each, by full id, so it works however far the project has moved on.
async function repo(name) {
  const dir = at('repos', name), ids = [...COMMITS.dev, ...COMMITS.held].filter(c => c[0] === name).map(c => c[1]);
  if (fs.existsSync(path.join(dir, 'ready'))) return;
  fs.mkdirSync(dir, { recursive: true });
  await run('git', ['init', '-q', dir]);
  await run('git', ['-C', dir, 'fetch', '-q', '--depth', '2', `https://github.com/${REPOS[name]}.git`, ...ids]);
  fs.writeFileSync(path.join(dir, 'ready'), '');
}

async function polyglot() {
  const dir = at('data/polyglot');
  if (fs.existsSync(path.join(dir, 'python/exercises'))) return;
  await run('git', ['clone', '-q', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/Aider-AI/polyglot-benchmark.git', dir]);
  await run('git', ['-C', dir, 'sparse-checkout', 'set', 'python']);
}

async function python() {
  if (!fs.existsSync(at('pydeps/nltk'))) await run('python', ['-m', 'pip', 'install', '-q', '--target', at('pydeps'), 'absl-py==2.5.1', 'langdetect==1.0.9', 'nltk==3.10.4', 'immutabledict==4.3.1']);
  if (!fs.existsSync(at('data/nltk'))) await run('python', [path.join(__dirname, 'ifeval_score.py'), '--setup'], { env: { ...process.env, BENCH_DIR: DIR } });
}

const jobs = {
  HumanEval: () => file(RAW + 'openai/human-eval/master/data/HumanEval.jsonl.gz', 'data/HumanEval.jsonl.gz'),
  IFEval: () => Promise.all([
    file(IFEVAL + 'data/input_data.jsonl', 'data/ifeval.jsonl'),
    ...['evaluation_lib', 'instructions', 'instructions_registry', 'instructions_util'].map(f => file(`${IFEVAL}${f}.py`, `data/instruction_following_eval/${f}.py`)),
  ]),
  'Exercism (Aider polyglot)': polyglot,
  ...Object.fromEntries(Object.keys(REPOS).map(n => [`${n} commits`, () => repo(n)])),
  'Python packages': python,
};
Promise.all(Object.entries(jobs).map(async ([name, job]) => {
  try { await job(); console.log('ok     ', name); } catch (e) { console.log('FAILED ', name, '-', e.message); process.exitCode = 1; }
})).then(() => console.log('in', DIR));
