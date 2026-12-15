// hlsync.ts, the page side of engine syntax colours, against a fake engine (no exe needed). editcore, languages and
// hlsync load into one context, as breeze.html loads them; the globals hlsync names (api, engineOff, ...) are stubs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = f => stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/' + f), 'utf8'));
const tick = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };

function harness({ failed = [] } = {}) {
  const calls = { define: 0, tokens: [] }, redraws = [];
  const hooks = { tokens: null };
  const ctx = vm.createContext({
    setTimeout, clearTimeout,
    engineOff: false, active: 'a.js', splitPath: null,
    queueRender: () => redraws.push('render'), paintSplit: () => redraws.push('split'),
    errMsg: e => (e instanceof Error ? e.message : String(e)),
    baseName: p => p.slice(p.lastIndexOf('/') + 1), esc: s => s,
  });
  for (const f of ['editcore.ts', 'breeze/languages.ts', 'breeze/hlsync.ts']) vm.runInContext(src(f), ctx);
  const { fullToks, engineHl, lineStartsOf } = vm.runInContext('({ fullToks, engineHl, lineStartsOf })', ctx);
  const b = { path: 'a.js', text: '', doc: 1, docQ: { idle: true, flush: async () => {} } };
  ctx.api = {
    doc: {
      async hlDefine() { calls.define++; return { failed }; },
      // Like the engine: the tokens of the lines asked for, from the text the page holds when asked.
      async tokens(doc, lexer, first, count, exact) {
        const text = b.text;
        calls.tokens.push({ first, count, exact });
        if (hooks.tokens) await hooks.tokens();
        const all = fullToks(text, lexer), lines = lineStartsOf(text);
        const from = lines[first], to = first + count < lines.length ? lines[first + count] : text.length;
        const starts = [], kinds = [];
        all.starts.forEach((s, k) => { const end = all.starts[k + 1] ?? text.length; if (end > from && s < to) { starts.push(s); kinds.push(all.kinds[k]); } });
        return { rev: 1, lines: lines.length, dirty: false, starts, kinds };
      },
    },
  };
  const draw = (first = 0, count = 1e6) => engineHl(b, 'js', lineStartsOf(b.text), first, count);
  return { b, calls, hooks, redraws, draw, fullToks, ctx };
}

test('first draw is the page\'s, then the engine\'s tokens', async () => {
  const h = harness();
  h.b.text = 'let a = "x";\nif (a) f();';
  assert.equal(h.draw(), null);
  await tick();
  const d = h.draw();
  assert.deepEqual({ starts: [...d.starts], kinds: [...d.kinds] }, JSON.parse(JSON.stringify(h.fullToks(h.b.text, 'js'))));
  assert.deepEqual(h.redraws, ['render']);
  assert.equal(h.calls.tokens.length, 1, 'a covered window is not fetched again');
});

test('stale answer is shifted, not drawn raw', async () => {
  const h = harness();
  h.b.text = 'let a = 1;\nlet b = 2;';
  h.draw();
  await tick();
  const old = h.draw();
  let release;
  h.hooks.tokens = () => new Promise(r => { release = r; });
  h.b.text = 'xx' + h.b.text;
  const d = h.draw(); // the fetch for the new text is on its way
  assert.deepEqual([...d.starts], [0, ...old.starts.map(s => s + 2)]); // the inserted text joins the token at the edit
  await tick();
  release();
  await tick();
  assert.deepEqual([...h.draw().starts], [...h.fullToks(h.b.text, 'js').starts]);
});

test('redefines after an engine restart', async () => {
  const h = harness();
  h.b.text = 'let a';
  const tokens = h.ctx.api.doc.tokens;
  let failOnce = true;
  h.ctx.api.doc.tokens = (...a) => { if (failOnce) { failOnce = false; return Promise.reject(new Error("Error invoking remote method 'doc:tokens': Error: Unknown lexer")); } return tokens(...a); };
  h.draw();
  await tick(10);
  assert.equal(h.calls.define, 2);
  assert.ok(h.draw(), 'the retry\'s tokens are used');
});

test('failed lexer stays on the page', async () => {
  const h = harness({ failed: ['js'] });
  h.b.text = 'let a';
  assert.equal(h.draw(), null);
  await tick();
  assert.equal(h.draw(), null);
  assert.equal(h.calls.tokens.length, 0);
});

test('two windows are kept together, plain outside them', async () => {
  const h = harness();
  h.b.text = Array.from({ length: 30 }, (_, i) => `let v${i} = "${i}";`).join('\n');
  const lines = h.ctx.lineStartsOf(h.b.text), want = h.fullToks(h.b.text, 'js');
  h.draw(0, 2); await tick();
  h.draw(20, 2); await tick();
  const d = h.draw(20, 2);
  assert.equal(h.calls.tokens.length, 2);
  const kindAt = (toks, at) => toks.kinds[h.ctx.lineOfOffset(toks.starts, at)];
  for (const line of [0, 1, 20, 21]) for (let at = lines[line]; at < lines[line + 1]; at++) assert.equal(kindAt(d, at), kindAt(want, at), `${line}:${at}`);
  for (let at = lines[5]; at < lines[6]; at++) assert.equal(kindAt(d, at), null, 'never fetched: plain');
  assert.ok(h.draw(0, 2), 'the first window still drawn from what was fetched');
  assert.equal(h.calls.tokens.length, 2);
});
