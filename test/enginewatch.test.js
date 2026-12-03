// The engine's folder watching (watch events) and the second brain's links (links op), through the real engine.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { Engine } = require('../src/main/engine.js');
const { BrainStore, buildLinks, linkInput, MAX_LINKS, MIN_JACCARD } = require('../src/main/secondbrain.js');
const exe = path.join(__dirname, '..', 'runtime', process.platform === 'win32' ? 'breeze-engine.exe' : 'breeze-engine');
const skip = fs.existsSync(exe) ? false : 'engine not built: run npm run build:engine';

function tmpDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-watch-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function engineFor(t) {
  const e = new Engine({ exe, journalDir: '', args: [] });
  t.after(() => e.stop());
  return e;
}
const write = (dir, rel, text) => { fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true }); fs.writeFileSync(path.join(dir, rel), text); };
const until = async (ok, ms = 5000) => { for (let i = 0; i < ms / 50 && !ok(); i++) await new Promise(r => setTimeout(r, 50)); };

test('watch reports changed paths and leaves ignored folders out', { skip }, async t => {
  const dir = tmpDir(t), e = engineFor(t);
  fs.mkdirSync(path.join(dir, 'node_modules'));
  const seen = [];
  let lost = null;
  const stop = await e.watch(dir, ['node_modules'], { changed: p => seen.push(...p), lost: err => { lost = err; } });
  await new Promise(r => setTimeout(r, 200));
  write(dir, 'node_modules/x.js', 'x');
  write(dir, 'src/a.txt', 'a');
  await until(() => seen.includes('src/a.txt'));
  assert.ok(seen.includes('src/a.txt'), JSON.stringify(seen));
  assert.ok(!seen.some(p => p.startsWith('node_modules')), JSON.stringify(seen));
  stop();
  const before = seen.length;
  write(dir, 'b.txt', 'b');
  await new Promise(r => setTimeout(r, 300));
  assert.equal(seen.length, before, 'nothing after stop');
  assert.equal(lost, null);
});

test('an engine that dies loses its watches', { skip }, async t => {
  const dir = tmpDir(t), e = engineFor(t);
  const lost = new Promise(resolve => { e.watch(dir, [], { changed() {}, lost: resolve }); });
  await until(() => e.watches.size === 1);
  e.child.kill();
  assert.match((await lost).message, /stopped/);
  assert.equal(e.watches.size, 0);
});

test('watch replies and requests share stdout without mixing', { skip }, async t => {
  const dir = tmpDir(t), e = engineFor(t);
  let batches = 0;
  await e.watch(dir, [], { changed: () => { batches++; }, lost() {} });
  await new Promise(r => setTimeout(r, 200));
  const writes = (async () => { for (let i = 0; i < 200; i++) write(dir, `f${i % 20}.txt`, String(i)); })();
  const walks = Array.from({ length: 50 }, () => e.walk(dir, [], 1000));
  await writes;
  for (const files of await Promise.all(walks)) assert.ok(Array.isArray(files));
  await until(() => batches > 0);
  assert.ok(batches > 0);
});

test("the engine's brain links are the same as buildLinks", { skip }, async t => {
  const e = engineFor(t);
  const words = 'parser lexer engine rope journal crash save undo redo webpack bundle renderer assets token stream watch folder search hit column'.split(' ');
  const files = ['src/a.ts', 'src/b.rs', 'lib/c.py', 'README.md', 'x.json'];
  let seed = 7;
  const rand = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const nodes = files.map((f, i) => ({ id: `f${i}`, kind: 'file', text: f, at: 0, agent: 'x', hits: 1 }));
  for (let i = 0; i < 300; i++) {
    const parts = Array.from({ length: 3 + rand(6) }, () => words[rand(words.length)]);
    if (rand(4) === 0) parts.push(files[rand(files.length)]);
    nodes.push({ id: `m${String(i).padStart(3, '0')}`, kind: ['fact', 'decision', 'task'][rand(3)], text: parts.join(' '), at: 0, agent: 'x', hits: 1 });
  }
  const input = linkInput(nodes);
  for (const max of [MAX_LINKS, 3]) {
    const want = buildLinks(nodes, max, MIN_JACCARD);
    assert.ok(want.length > 100);
    assert.deepEqual(await e.links(input.mems, input.fileIds, max, MIN_JACCARD), want);
  }
});

test('BrainStore.graphAsync uses the linker, and buildLinks when it fails', async () => {
  const calls = [];
  const ok = new BrainStore(null, 'linux', { linker: async input => { calls.push(input); return [{ a: 'x', b: 'y', w: 0.5 }]; } });
  ok.addSummary('/p', '- The parser lives in src/a.ts\n- Moved tokenizing into src/a.ts', 'claude');
  const g = await ok.graphAsync('/p');
  assert.equal(calls.length, 1);
  assert.deepEqual(g.links, [{ a: 'x', b: 'y', w: 0.5 }]);
  const failing = new BrainStore(null, 'linux', { linker: async () => { throw new Error('no engine'); } });
  failing.addSummary('/p', '- The parser lives in src/a.ts\n- Moved tokenizing into src/a.ts', 'claude');
  assert.deepEqual(await failing.graphAsync('/p'), failing.graph('/p'));
  assert.deepEqual(await failing.searchAsync('/p', 'parser'), failing.search('/p', 'parser'));
});
