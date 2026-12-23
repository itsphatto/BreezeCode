const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const ctx = vm.createContext({});
vm.runInContext(stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/breeze/aicompletecore.ts'), 'utf8')), ctx);
const { aiCompleteContext, aiCompletePrompt, aiCompleteClean, aiGhostText, aiOffsetAt, aiFromRange, aiScan, aiCursorNote, aiLooksLikeProse, aiJoinTail, aiSuggestion } = vm.runInContext('({ aiCompleteContext, aiCompletePrompt, aiCompleteClean, aiGhostText, aiOffsetAt, aiFromRange, aiScan, aiCursorNote, aiLooksLikeProse, aiJoinTail, aiSuggestion })', ctx);

test('context: the text on each side of the caret', () => {
  const text = 'const a = 1;\nconst b = ';
  assert.deepEqual({ ...aiCompleteContext(text, text.length) }, { before: text, after: '' });
});

test('context: a long file is cut at whole lines', () => {
  const line = 'x'.repeat(99) + '\n';
  const text = line.repeat(200);
  const pos = 100 * 100;
  const { before, after } = aiCompleteContext(text, pos);
  assert.ok(before.length <= 6000 && before.startsWith('x') && (pos - before.length) % 100 === 0);
  assert.ok(after.length <= 2000 && after.endsWith('x'));
});

test('prompt marks the cursor and names the file', () => {
  const p = aiCompletePrompt({ path: 'a.ts', lang: 'TypeScript', before: 'let x = ', after: ';' });
  assert.match(p, /File: a\.ts \(TypeScript\)/);
  assert.match(p, /let x = <CURSOR>;/);
});

test('clean: plain reply comes back as it is', () => {
  assert.equal(aiCompleteClean('items.map(i => i.id);', 'const ids = ', ''), 'items.map(i => i.id);');
});

test('clean: code fences are taken off', () => {
  assert.equal(aiCompleteClean('```ts\nreturn a + b;\n```', '  ', '\n}'), 'return a + b;');
});

test('clean: an echoed line start is taken off', () => {
  assert.equal(aiCompleteClean('  const total = items.length;', '  const total = ', ''), 'items.length;');
});

test('indentation written again on an indented empty line is dropped, and the lines below keep theirs', () => {
  assert.equal(aiCompleteClean('    return a + b', '    ', ''), 'return a + b');
  assert.equal(aiCompleteClean('    if not xs:\n        return []\n    return xs[0]', '    ', ''), 'if not xs:\n        return []\n    return xs[0]');
  assert.equal(aiCompleteClean('  return x;', '    ', ''), '  return x;');
});

test('clean: closing lines that already follow are dropped', () => {
  assert.equal(aiCompleteClean('\n  return a + b;\n}', 'function add(a, b) {', '\n}\n'), '\n  return a + b;');
});

test('clean: nothing, or what already follows, is no suggestion', () => {
  assert.equal(aiCompleteClean('   \n', 'x', ''), '');
  assert.equal(aiCompleteClean(');', 'foo(', ');'), '');
});

test('clean: long answers are cut', () => {
  const reply = Array.from({ length: 40 }, (_, i) => `line${i}`).join('\n');
  assert.equal(aiCompleteClean(reply, '', '').split('\n').length, 16);
});

test('ghost: one line as it is, more lines counted', () => {
  assert.equal(aiGhostText('a + b;'), 'a + b;');
  assert.equal(aiGhostText('{\n  x\n}'), '{  … +2 lines (Tab)');
});

test('offset of a line and character, clamped to the line', () => {
  const text = 'ab\ncdef\ng';
  assert.equal(aiOffsetAt(text, 0, 1), 1);
  assert.equal(aiOffsetAt(text, 1, 2), 5);
  assert.equal(aiOffsetAt(text, 1, 99), 7);
  assert.equal(aiOffsetAt(text, 9, 0), text.length);
});

test('language server: a whole-line replacement becomes the rest after the caret', () => {
  const text = '  const total = \n';
  const pos = text.indexOf('\n');
  assert.deepEqual({ ...aiFromRange(text, pos, 0, pos, '  const total = items.length;') }, { text: 'items.length;', end: pos });
});

test('language server: trailing spaces after the caret are replaced', () => {
  const text = 'let x = ';
  assert.deepEqual({ ...aiFromRange(text + '   ', 8, 0, 11, 'let x = 1;') }, { text: '1;', end: 11 });
});

test('language server: text that does not go on from what is typed is no suggestion', () => {
  assert.equal(aiFromRange('let y = ', 8, 0, 8, 'const z = 2;'), null);
  assert.equal(aiFromRange('let y = ', 8, 0, 8, 'let y = '), null);
});

test('language server: a closing part already after the caret is kept out', () => {
  const text = 'foo()';
  assert.deepEqual({ ...aiFromRange(text, 4, 0, 5, 'foo(a, b)') }, { text: 'a, b', end: 4 });
});
// Syntax around the caret, and joining a reply with the closers after it.
const put = (text, reply, kind) => {
  const pos = text.indexOf('|'), v = text.replace('|', '');
  const s = aiSuggestion(v, pos, reply, kind);
  return s && v.slice(0, pos) + s.text + v.slice(s.end);
};

test('scan: strings, comments, brackets; Rust lifetimes are not strings', () => {
  assert.equal(aiScan('print("a(b', 'py').quote, '"');
  assert.equal(aiScan('x = 1 # (', 'py').comment, true);
  assert.equal(aiScan('let a = f(1, [2', 'rs').stack.join(''), '([');
  assert.equal(aiScan("fn f<'a>(x: &'a str) -> char { 'x'", 'rs').quote, null);
  assert.equal(aiScan('a)', 'js').errors, 1);
});

test('cursor note: in a string, a comment, or before closers', () => {
  assert.match(aiCursorNote('js', 'console.log("Listening on ', '");'), /double-quoted string.*\+/);
  assert.match(aiCursorNote('py', 'x = 1  # the ', '\n'), /comment/);
  assert.match(aiCursorNote('rs', '    println!(', ')\n}'), /`\)`/);
  assert.equal(aiCursorNote('rs', '    let x = ', '\n}'), '');
});

test('prose replies are dropped, code and strings are kept', () => {
  assert.equal(aiLooksLikeProse("I can't tell what field belongs here from the file alone, so I'm leaving this blank."), true);
  assert.equal(aiLooksLikeProse('items.length;'), false);
  assert.equal(put('let board = vec![|];', "I can't infer the board's contents from this file, so I'm leaving it empty.", 'rs'), null);
  assert.equal(put('console.log("|");', 'I am listening on the port', 'js'), 'console.log("I am listening on the port");');
});

test('join: a reply that writes the closers and a ; replaces them', () => {
  assert.equal(put('    println!(|)', '"age: {}", age);', 'rs'), '    println!("age: {}", age);');
});

test('join: a reply without closers goes in front of them', () => {
  assert.equal(put('    println!(|)', '"age: {}", age', 'rs'), '    println!("age: {}", age)');
  assert.equal(put('print(foo(|))', 'x', 'py'), 'print(foo(x))');
});

test('join: a reply with its own nested call keeps the closer after it', () => {
  assert.equal(put('print(|)', 'len(nums)', 'py'), 'print(len(nums))');
});

test('join: the start of the tail written again is dropped', () => {
  assert.equal(put('console.log("|")', 'Hello"', 'js'), 'console.log("Hello")');
  assert.equal(put('for i in range(|):', 'len(nums)):', 'py'), 'for i in range(len(nums)):');
});

test('join: only the closers again is no suggestion', () => {
  assert.equal(put('foo(|)', ')', 'js'), null);
});
test('join: an empty string reopened before the closing quote is folded away', () => {
  assert.equal(put('console.log("|");', 'Server listening on port " + port + "', 'js'), 'console.log("Server listening on port " + port);');
});

test('echo: the characters before the caret written again are dropped', () => {
  assert.equal(put('    let board = vec![|];', 'vec![0; 9]', 'rs'), '    let board = vec![0; 9];');
  assert.equal(put('    return |', 'return a + b;', 'rs'), '    return a + b;');
  assert.equal(put('const total = |', 'totalPrice * 2;', 'ts'), 'const total = totalPrice * 2;');
});
const { aiTypeThrough, aiCacheKey, AiCache } = vm.runInContext('({ aiTypeThrough, aiCacheKey, AiCache })', ctx);

test('type-through: typing the start of the suggestion keeps the rest', () => {
  const was = 'let x = \n', prev = { pos: 8, end: 8, text: 'compute(a, b);' };
  assert.deepEqual({ ...aiTypeThrough(was, prev, 'let x = com\n', 11) }, { pos: 11, end: 11, text: 'pute(a, b);' });
  assert.equal(aiTypeThrough(was, prev, 'let x = cox\n', 11), null);              // something else typed
  assert.equal(aiTypeThrough(was, prev, 'let x = compute(a, b);\n', 22), null);   // all of it typed
  assert.equal(aiTypeThrough(was, prev, 'let x = \n', 8), null);                 // nothing typed (or deleted)
});

test('type-through: a closer the editor put in is part of the rest', () => {
  const was = 'x = \n', prev = { pos: 4, end: 4, text: 'f(a)' };
  assert.deepEqual({ ...aiTypeThrough(was, prev, 'x = f()\n', 6) }, { pos: 6, end: 7, text: 'a)' });
});

test('type-through: a suggestion that replaces the closers keeps replacing them', () => {
  const was = 'println!()\n', prev = { pos: 9, end: 10, text: '"hi");' };
  assert.deepEqual({ ...aiTypeThrough(was, prev, 'println!("h)\n', 11) }, { pos: 11, end: 12, text: 'i");' });
});

test('cache: the same spot hits, a different one does not, the oldest goes', () => {
  const c = new AiCache();
  c.set(aiCacheKey('a.rs', 'let x = \n', 8), 'one');
  assert.equal(c.get(aiCacheKey('a.rs', 'let x = \n', 8)), 'one');
  assert.equal(c.get(aiCacheKey('b.rs', 'let x = \n', 8)), undefined);
  assert.equal(c.get(aiCacheKey('a.rs', 'let y = \n', 8)), undefined);
  for (let i = 0; i < 70; i++) c.set(String(i), i);
  assert.equal(c.get('0'), undefined);
  assert.equal(c.get('69'), 69);
});

test('scan: code inside f-strings and template strings', () => {
  assert.equal(aiScan('print(f"Hello, {name}!")', 'py').errors, 0);
  assert.equal(aiScan('print(f"Hello, {name}!}")', 'py').errors, 1);     // a lone } in an f-string
  assert.equal(aiScan('print(f"{{x}} {a[0]}")', 'py').errors, 0);
  assert.equal(aiScan('log(`a ${f(x)} b`)', 'ts').stack.length, 0);
  assert.equal(aiScan('log(`a ${f(x', 'ts').stack.join(''), '(${(');
  assert.equal(aiScan('foo(a;)', 'rs').errors, 1);
  assert.equal(aiScan('for (;;)', 'c').errors, 0);
});

test('join: f-string and template interpolations', () => {
  assert.equal(put('    print(f"Hello, {|}")', 'name}!', 'py'), '    print(f"Hello, {name}!")');
  assert.equal(put('    print(f"Hello, {|}")', 'name', 'py'), '    print(f"Hello, {name}")');
  assert.equal(put('console.log(`Total: ${|}`);', 'total}', 'js'), 'console.log(`Total: ${total}`);');
});

test('join: the ; written before the closers goes after them', () => {
  assert.equal(put('    println!(|)', '"age: {}", age;', 'rs'), '    println!("age: {}", age);');
});

test('join: a reply that closes the string itself skips only the quote', () => {
  assert.equal(put('  console.log("|");', 'Listening on " + port', 'js'), '  console.log("Listening on " + port);');
});
