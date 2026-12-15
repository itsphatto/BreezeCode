// Syntax colours come from two places: the Rust engine (engine/src/hl.rs) for a file it holds, and languages.ts for
// one it doesn't. The engine runs the page's own regexes (HL_SOURCES), so each sample here goes through both and is compared.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const { Engine } = require('../src/main/engine.js');

const ctx = vm.createContext({});
const load = (file) => vm.runInContext(stripTypeScriptTypes(fs.readFileSync(require.resolve(file), 'utf8')), ctx);
load('../src/renderer/editcore.ts');
vm.runInContext("var baseName = (p) => p.slice(p.lastIndexOf('/') + 1); var esc = (s) => s;", ctx);
load('../src/renderer/breeze/languages.ts');
const { fullToks, HL_SOURCES } = vm.runInContext('({ fullToks, HL_SOURCES })', ctx);
const plain = v => JSON.parse(JSON.stringify(v));

const exe = path.join(__dirname, '..', 'runtime', process.platform === 'win32' ? 'breeze-engine.exe' : 'breeze-engine');
const skip = fs.existsSync(exe) ? false : 'engine not built: run npm run build:engine';

const SAMPLES = {
  js: ['const re = /[)/]+/g; x = a / b / c;', 'const t = `a ${ {b: `c ${d}`} } e`;\nf(`${ x`)', 'const el = <div className="a">{x /* y */}</div>;',
    '// 😀 emoji\nlet s = "a😀b"; if (x) { return 1.5e3; }', 'a = 1;\r\nb = "x";\r\n/* c\r\n d */ e()'],
  py: ['def f(a):\n    """doc\n    string"""\n    return a  # c\n', "s = '''x\nif y", 'print(f"x{y}")'],
  rs: ["fn f<'a>(x: &'a str) -> char { let c = '('; r#\"x\"# }", '/* a */ let v: Vec<u8> = vec![1, 0xff];'],
  css: ['a:hover { color: red; }\n@media x { .b { margin: 0 !important; } }\n/* c */ #id > p { x: #fff }', 'a { b: "c }'],
  html: ['<!doctype html>\n<style>a { b: c }</style>\n<script>let x = "<p>";</script>\n<script type="text/template"><p>{{x}}</p></script>\n<script type="application/json">{"a": 1}</script>\n<!-- <script>x</script> -->\n<p class="a">t</p>',
    '<SCRIPT TYPE=Module>f(</Script><div', '<script>let a = 1'],
  php: ['<html><?php echo "x"; $a = 1; ?><p>t</p><?= $b ?>\n<script>f()</script>', '<?php\nfunction f() {'],
  yaml: ['a: 1\nb: "x" # c\nlist:\n  - true\n  - \'y\'', 'key: |\n  text'],
  md: ['# Title\n\nSome *em* and `code` and [link](http://x).\n\n```js\nlet a = 1;\n```\n'],
  json: ['{"a": [1, -2.5e3, true, null, "x\\"y"]}'],
  sql: ['SELECT a, "b" FROM t WHERE x = :p -- c\n/* d */ AND y = \'z\''],
};

// Every [line, col] .. [line, col] of an offset in text (all samples edited are ASCII, so cols are units).
const pos = (text, at) => { const pre = text.slice(0, at); const line = pre.split('\n').length - 1; return { line, col: at - (pre.lastIndexOf('\n') + 1) }; };

async function withEngine(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-hl-'));
  const e = new Engine({ exe, journalDir: path.join(dir, 'j') });
  try { await fn(e, dir); } finally { e.stop(); }
}
const open = async (e, dir, text) => {
  const file = path.join(dir, `f${Math.random().toString(36).slice(2)}.txt`);
  fs.writeFileSync(file, text);
  return (await e.request('open', { path: file })).doc;
};
const engineToks = async (e, doc, lexer) => {
  const r = await e.request('tokens', { doc, lexer, first: 0, count: 1e6 });
  return { starts: r.starts, kinds: r.kinds };
};

test('every lexer compiles in the engine', { skip }, () => withEngine(async (e) => {
  const r = await e.request('hlDefine', { lexers: HL_SOURCES() });
  assert.deepEqual(r.failed, []);
}));

test('engine tokens match fullToks', { skip }, () => withEngine(async (e, dir) => {
  await e.request('hlDefine', { lexers: HL_SOURCES() });
  const lexers = Object.keys(HL_SOURCES()).filter(n => !/_/.test(n));
  for (const lexer of lexers) {
    const texts = SAMPLES[lexer] ?? Object.values(SAMPLES).flat(); // lexers without a sample get every other sample
    for (const text of texts) {
      const doc = await open(e, dir, text);
      assert.deepEqual(await engineToks(e, doc, lexer), plain(fullToks(text.replaceAll('\r\n', '\n'), lexer)), `${lexer}: ${JSON.stringify(text)}`);
    }
  }
}));

test('engine relex matches fullToks after edits', { skip }, () => withEngine(async (e, dir) => {
  await e.request('hlDefine', { lexers: HL_SOURCES() });
  for (const lexer of ['js', 'py', 'yaml', 'html', 'css']) {
    let text = SAMPLES[lexer][0];
    const doc = await open(e, dir, text);
    await engineToks(e, doc, lexer);
    const second = text.indexOf('\n') + 1;
    const edits = [[5, 5, '"'], [second, text.indexOf('\n', second) + 1, ''], [0, 0, '/*']];
    for (const [from, to, ins] of edits) {
      await e.request('edit', { doc, start: pos(text, from), end: pos(text, to), text: ins, kind: 'other' });
      text = text.slice(0, from) + ins + text.slice(to);
      assert.deepEqual(await engineToks(e, doc, lexer), plain(fullToks(text, lexer)), `${lexer}: ${JSON.stringify(text)}`);
    }
  }
}));

// Pieces that matter to some lexer, joined at random: the generated texts reach the corners the samples miss.
const PIECES = ['(', ')', '{', '}', "'", '"', '`', '/', '*', '\\', '\n', '\r\n', ':', ';', '#', '<', '>', '=', '-', '$', '@', ' ', '\t', '😀', 'é',
  'a', 'let', 'if', 'def', 'fn', 'true', '1.5', '0x1f', '//', '/*', '*/', '${', '"""', "'''", '<div>', '</div>', '<p class="x">', '<script>', '</script>',
  '<style>', '</style>', '<!--', '-->', '<?php', '?>', 'type="module"', ' type="text/x"', '#!', '---', '- ', '```', '[x](y)', '--', ':p', 'SELECT'];

test('engine tokens match fullToks on random texts', { skip, timeout: 120000 }, () => withEngine(async (e, dir) => {
  await e.request('hlDefine', { lexers: HL_SOURCES() });
  const doc = await open(e, dir, '');
  let seed = 777;
  const next = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed; };
  let coloured = 0;
  for (const lexer of Object.keys(HL_SOURCES()).filter(n => !/_/.test(n))) {
    for (let n = 0; n < 150; n++) {
      const text = Array.from({ length: next() % 60 }, () => PIECES[next() % PIECES.length]).join('');
      await e.request('edit', { doc, start: { line: 0, col: 0 }, end: { line: 2 ** 31 - 1, col: 0 }, text, kind: 'other' });
      const want = plain(fullToks(text.replaceAll('\r\n', '\n'), lexer));
      coloured += want.kinds.filter(Boolean).length;
      assert.deepEqual(await engineToks(e, doc, lexer), want, `${lexer}: ${JSON.stringify(text)}`);
    }
  }
  assert.ok(coloured > 1000, `the texts get coloured (${coloured})`);
}));
