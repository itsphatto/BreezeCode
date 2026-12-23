// The agents' session logs, added up (src/main/usagelogs.ts): a log is read once, then only on from where that stopped.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readOn, UsageLogs } = require('../src/main/usagelogs.js');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-logs-'));
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const tmp = () => fs.mkdtempSync(path.join(root, 't-'));
const reader = file => { const log = { offset: 0 }, got = []; return async (marks = ['x']) => { await readOn(file, log, marks, l => got.push(l), 16); return got; }; };

test('readOn reads only what a log gained, a piece at a time, and never half a line', async () => {
  const file = path.join(tmp(), 'log.jsonl'), read = reader(file);
  fs.writeFileSync(file, 'x one\nx two\nx three is longer than a piece\nx four-unfinish');
  assert.deepEqual(await read(), ['x one', 'x two', 'x three is longer than a piece']);
  fs.appendFileSync(file, 'ed\nx five\n');
  assert.deepEqual(await read(), ['x one', 'x two', 'x three is longer than a piece', 'x four-unfinished', 'x five']);
});

test('readOn hands over each line with a mark once, and none of the others', async () => {
  const file = path.join(tmp(), 'log.jsonl');
  fs.writeFileSync(file, 'plain\na "usage" and "usage"\nplain\n"count" then "usage"\n"count"\nplain\n');
  assert.deepEqual(await reader(file)(['"usage"', '"count"']), ['a "usage" and "usage"', '"count" then "usage"', '"count"']);
  assert.equal(await readOn(path.join(tmp(), 'missing.jsonl'), { offset: 0 }, ['x'], () => assert.fail('no lines')), 0);
});

/* ----- The totals ----- */
const claudeLine = (id, at, output, tools = 0) => JSON.stringify({ timestamp: at, message: { id, model: 'claude-opus-4-1',
  usage: { input_tokens: 1, output_tokens: output, cache_read_input_tokens: 100 }, content: Array(tools).fill({ type: 'tool_use' }) } });
const codexLine = (at, total) => JSON.stringify({ timestamp: at, type: 'event_msg',
  payload: { type: 'token_count', info: { total_token_usage: { total_tokens: total, input_tokens: total, cached_input_tokens: 0, output_tokens: 0 } } } });
function agents() {
  const dir = tmp(), claude = path.join(dir, 'claude', 'projects', 'p', 'a.jsonl'), codex = path.join(dir, 'codex', 'sessions', '2026', '12', '01', 'b.jsonl');
  for (const f of [claude, codex]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, ''); }
  process.env.CLAUDE_CONFIG_DIR = path.join(dir, 'claude');
  process.env.CODEX_HOME = path.join(dir, 'codex');
  return { claude, codex, keep: path.join(dir, 'kept.json') };
}
const add = (file, ...lines) => fs.appendFileSync(file, `${lines.join('\n')}\n`);
const SINCE = Date.parse('2026-11-20T00:00:00Z');

test('a month counts each message once and a session from where the month began', async () => {
  const { claude, codex, keep } = agents();
  // Claude repeats a message's usage on each of its lines: the last one stands.
  add(claude, claudeLine('m0', '2026-11-30T23:00:00Z', 7), claudeLine('m1', '2026-12-01T10:00:00Z', 5), claudeLine('m1', '2026-12-01T10:00:01Z', 9));
  add(codex, codexLine('2026-11-30T23:00:00Z', 1000), codexLine('2026-12-01T01:00:00Z', 1500));
  const logs = new UsageLogs(keep);
  assert.deepEqual(await logs.usage('2026-12', SINCE, false), { claude: 1 + 9 + 100, codex: 500, fable: false });
  add(claude, claudeLine('m2', '2026-12-02T10:00:00Z', 20));
  add(codex, codexLine('2026-12-02T01:00:00Z', 1600));
  assert.deepEqual(await logs.usage('2026-12', SINCE, false), { claude: 110 + 121, codex: 600, fable: false });
  fs.writeFileSync(claude, `${claudeLine('m9', '2026-12-03T10:00:00Z', 1)}\n`); // shorter than before: started over
  assert.equal((await logs.usage('2026-12', SINCE, false)).claude, 102);
});

test('the history goes by day, leaves out the days before it, and counts tool calls', async () => {
  const { claude, codex, keep } = agents();
  add(claude, claudeLine('old', '2026-11-19T10:00:00Z', 50, 3), claudeLine('m1', '2026-12-01T10:00:00Z', 5, 2), claudeLine('m2', '2026-12-02T10:00:00Z', 6));
  add(codex, codexLine('2026-12-01T01:00:00Z', 40), codexLine('2026-12-01T02:00:00Z', 70));
  const h = await new UsageLogs(keep).history(SINCE);
  assert.deepEqual(Object.keys(h.claude.days), ['2026-12-01', '2026-12-02']);
  assert.equal(h.claude.days['2026-12-01'].output, 5);
  assert.equal(h.claude.tools, 2);
  assert.equal(h.claude.last, Date.parse('2026-12-02T10:00:00Z'));
  assert.equal(h.codex.days['2026-12-01'].input, 70);
});

test('after a restart the kept totals stand, and only what the log gained since is read', async () => {
  const { claude, keep } = agents();
  const filler = `${'-'.repeat(1023)}\n`.repeat(17 * 1024); // past SAVE_AFTER, or nothing is kept
  add(claude, claudeLine('m1', '2026-12-01T10:00:00Z', 5));
  fs.appendFileSync(claude, filler);
  const first = await new UsageLogs(keep).usage('2026-12', SINCE, false);
  assert.equal(first.claude, 106);
  // The same length with other numbers in it: were it read again, the total would change.
  const size = fs.statSync(claude).size;
  fs.writeFileSync(claude, fs.readFileSync(claude, 'utf8').replace('"output_tokens":5', '"output_tokens":8'));
  assert.equal(fs.statSync(claude).size, size);
  add(claude, claudeLine('m2', '2026-12-02T10:00:00Z', 6));
  assert.equal((await new UsageLogs(keep).usage('2026-12', SINCE, false)).claude, 106 + 107);
  fs.writeFileSync(keep, '{ broken');
  assert.equal((await new UsageLogs(keep).usage('2026-12', SINCE, false)).claude, 109 + 107); // read again from the start
});
