// The second brain saved by the engine (brainSave op, engine/src/brain.rs) is the brain BrainStore writes itself:
// brain.json and brain.md come out byte for byte the same, and a store with the engine as its saver still falls back
// to writing them itself when the engine can't.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { BrainStore, BRAIN_DIR } = require('../src/main/secondbrain.js');
const { Engine } = require('../src/main/engine.js');

const exe = path.join(__dirname, '..', 'runtime', process.platform === 'win32' ? 'breeze-engine.exe' : 'breeze-engine');
const skip = fs.existsSync(exe) ? false : 'engine not built: run npm run build:engine';

function tmp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-brainsave-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const project = name => { const p = path.join(dir, name); fs.mkdirSync(p); return p; };
  return { legacy: path.join(dir, 'second-brain.json'), project };
}
const files = p => ['brain.json', 'brain.md'].map(n => fs.readFileSync(path.join(p, BRAIN_DIR, n), 'utf8'));

// Many memories that share files and words, with ties, odd spaces, long and non-Latin text, and links agents made.
function fill(s, folder) {
  const words = 'parser engine rope journal crash watch board chat theme glass blur terminal editor split commit branch merge release token login compaction preview debugger plugin search graph atomic lint markup'.split(' ');
  let seed = 11;
  const rnd = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const facts = [];
  for (let i = 0; i < 260; i++) {
    const text = Array.from({ length: 4 + rnd(9) }, () => words[rnd(words.length)]).join(rnd(5) ? ' ' : '　 ');
    facts.push(rnd(3) ? `${text} in src/mod${rnd(25)}.ts` : `${text}.`);
  }
  facts.push(`Ünïcode 😀 ${'very long memory about the renderer '.repeat(6)}`);
  s.addFacts(folder, facts, 'claude', 1000);
  s.addSummary(folder, 'Decisions:\n- Chose ropes for the engine because of large files\nPending Tasks:\n- Still need the journal replay test\nFiles:\n- src/mod3.ts: the parser', 'codex', 2000, ['chat-1']);
  const m = s.remember(folder, 'The board relay uses src/mod4.ts', 'decision', [], 'claude', 3000);
  s.remember(folder, 'Crash journal replays on open', 'fact', [m.id, 'nope'], 'claude', 4000);
}

test('the engine writes the same brain.json and brain.md as BrainStore', { skip }, async t => {
  const { legacy, project } = tmp(t);
  const engine = new Engine({ exe, journalDir: '', args: [] });
  t.after(() => engine.stop());

  const here = project('here');
  const mine = new BrainStore(null, 'linux');
  fill(mine, here);

  const there = project('there');
  const saves = [];
  const viaEngine = new BrainStore(legacy, 'linux', {
    saver: { save: req => { const p = engine.request('brainSave', req); saves.push(p); return p; }, saveSync: () => { throw new Error('not here'); } },
  });
  fill(viaEngine, there);
  await Promise.all(saves);
  assert.ok(saves.length > 0, 'the engine saved');

  const [json, md] = files(here), [ejson, emd] = files(there);
  assert.ok(JSON.parse(json).links.length > 1000, 'a brain with many links');
  assert.equal(ejson, json);
  assert.equal(emd, md);
});

test('when the engine fails, the store writes the brain itself', async t => {
  const { legacy, project } = tmp(t);
  const folder = project('p');
  const s = new BrainStore(legacy, 'linux', {
    saver: { save: () => Promise.reject(new Error('The engine stopped')), saveSync: () => { throw new Error('no engine'); } },
  });
  s.open(folder);
  s.addFacts(folder, ['The parser lives in src/a.ts'], 'x', 1);
  await new Promise(r => setImmediate(r));
  assert.equal(JSON.parse(files(folder)[0]).nodes.length, 2);
});

test('flush writes again what the engine had not finished', async t => {
  const { legacy, project } = tmp(t);
  const folder = project('p');
  const s = new BrainStore(legacy, 'linux', {
    saver: { save: () => new Promise(() => {}), saveSync: () => { throw new Error('no engine'); } },
  });
  s.open(folder);
  s.addFacts(folder, ['The parser lives in src/a.ts'], 'x', 1);
  assert.equal(JSON.parse(files(folder)[0]).nodes.length, 0, 'still with the engine');
  s.flush();
  assert.equal(JSON.parse(files(folder)[0]).nodes.length, 2);
});
