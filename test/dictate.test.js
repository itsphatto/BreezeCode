// Voice typing: the names it puts right (its own and the open project's), where it cuts a long recording, and the model's download.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto'), fs = require('node:fs'), http = require('node:http'), os = require('node:os'), path = require('node:path');
const { devWords } = require('../src/main/devwords');
const { download, wholeSentences } = require('../src/main/dictate');
const { PACKAGE_FILE, packagesIn, projectNames } = require('../src/main/projectnames');

test('developer names are written their own way', () => {
  assert.equal(devWords('Ask cloud code to move the Superbase tables, then run pnpm V test.'), 'Ask Claude Code to move the Supabase tables, then run pnpm Vitest.');
  assert.equal(devWords('Let Code X and Open Code start ultra code on port eighty eighty.'), 'Let Codex and OpenCode start ultracode on port 8080.');
  assert.equal(devWords('Put it in cloud dot md or claw.md and check the CI CD logs on local host.'), 'Put it in CLAUDE.md or CLAUDE.md and check the CI/CD logs on localhost.');
  assert.equal(devWords('The use-effect hook in our Nest JS back end, a Fast API app, a C sharp script, and Py Test.'), 'The useEffect hook in our NestJS backend, a FastAPI app, a C# script, and pytest.');
});

test('a number read out digit by digit is written as one', () => {
  assert.equal(devWords('PR four eight two one, room one oh four, call three one two, five five five, zero one six four.'), 'PR 4821, room 104, call 312, 555, 0164.');
});

test('everyday words that sound like them stay', () => {
  for (const s of ['One or two at most. One, two, three, go!', 'Host it in the cloud. Code review is next.', 'We need a fast API.', 'Open code review comments first.', 'The sequel to the book is done.', 'Laura is stuck in traffic in Tokyo.', 'Open src/fast api.ts', 'The llama is a pack animal.'])
    assert.equal(devWords(s), s);
});

test('the open project’s files and packages are written their own way', () => {
  const fix = projectNames([
    'src/main/agentbrain.ts', 'src/main/devwords.ts', 'src/main/index.ts', 'src/renderer/index.ts', 'src/renderer/core.ts', 'src/renderer/aicompletecore.ts', 'src/renderer/LayerUI.scss', 'src/renderer/_app.tsx',
    'tests/claims/denial_parser_test.py', 'tests/test.py', 'db/2026_05_add_code.sql', 'pkg/__init__.py', 'cloud.md',
  ], ['nanoid', 'chokidar', 'electron-builder', 'jest', 'cors', 'jotai', 'menu', '@hocuspocus/server']);
  for (const [said, written] of [
    // Files: put together, misheard, with their folders, or with the marks said aloud.
    ['The bug is in Agent Brain.ts, not in Core.ts.', 'The bug is in agentbrain.ts, not in core.ts.'],
    ['Fix I complete core.ts and layer UI.css.', 'Fix aicompletecore.ts and LayerUI.scss.'],
    ['Open source slash main slash dev words dot ts first.', 'Open src/main/devwords.ts first.'],
    ['Is it src/main/index.ts or renderer slash index dot ts?', 'Is it src/main/index.ts or renderer/index.ts?'],
    ['Run test slash claims slash denial underscore parser underscore test dot py.', 'Run tests/claims/denial_parser_test.py.'],
    ['Queue db slash 2026 underscore zero five underscore add underscore code dot SQL now.', 'Queue db/2026_05_add_code.sql now.'],
    ['Open underscore app.tsx and underscore underscore init underscore underscore dot py.', 'Open _app.tsx and __init__.py.'],
    // Packages: in too many pieces, or written like a name nobody knows.
    ['Bump Nano ID, Choki Dar and Joe Tie.', 'Bump nanoid, chokidar and jotai.'],
    ['Hocus Pocus Server’s down.', '@hocuspocus/server’s down.'],
  ]) assert.equal(fix(said), written);
  // Files the project doesn't have, names that are right, and words that only sound like a package.
  for (const s of ['Create referral underscore test dot py and dev server.ts.', 'Add it to CLAUDE.md.', 'Electron Builder and Jest are fine.', 'Of course it just works, on many of them. Go to the end. Test it.', 'main.constructor', '']) assert.equal(fix(s), s);
});

test('a project’s packages are read from its package files', () => {
  const read = (file, text) => { assert.match(`sub/${file}`, PACKAGE_FILE); return packagesIn(`sub/${file}`, text).join(' '); };
  assert.equal(read('package.json', '{"name":"x","dependencies":{"nanoid":"5"},"devDependencies":{"@types/node":"24","jest":"30"}}'), 'nanoid jest');
  assert.equal(read('requirements.txt', '# web\nfastapi[all]>=0.1\n-r more.txt\nuvicorn\n'), 'fastapi uvicorn');
  assert.equal(read('pyproject.toml', '[project]\nname = "x"\ndependencies = [\n  "pydantic>=2",\n  "rich",\n]\nclassifiers = [\n  "Topic",\n]\n'), 'pydantic rich');
  assert.equal(read('Cargo.toml', '[package]\nname = "x"\n[dependencies]\nserde.workspace = true\ntokio = { version = "1" }\n[features]\nfast = []\n'), 'serde tokio');
  assert.equal(read('go.mod', 'module example.com/x\ngo 1.24\nrequire (\n\tgithub.com/cespare/xxhash/v2 v2.3.0\n\tgolang.org/x/net v0.1.0 // indirect\n)\n'), 'github.com/cespare/xxhash');
  assert.equal(read('Gemfile', "source 'https://rubygems.org'\ngem 'rails', '~> 8'\n"), 'rails');
  assert.equal(read('pubspec.yaml', 'name: x\ndependencies:\n  flutter:\n    sdk: flutter\n  http: ^1.0\nflutter:\n  uses-material-design: true\n'), 'flutter http');
});

test('the download goes on from where it stopped, and only the expected file is used', async t => {
  const file = crypto.randomBytes(3 * 2 ** 20), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-voice-')), dest = path.join(dir, 'model');
  let ranges = true; const asked = [];
  const server = http.createServer((req, res) => {
    asked.push(req.headers.range);
    const from = ranges ? Number(/\d+/.exec(req.headers.range ?? '0')[0]) : 0;
    res.writeHead(from ? 206 : 200).end(file.subarray(from));
  }).listen(0, '127.0.0.1');
  t.after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  await new Promise(r => server.once('listening', r));
  const pin = { url: `http://127.0.0.1:${server.address().port}/`, size: file.length, sha256: crypto.createHash('sha256').update(file).digest('hex') };
  const get = async () => { let seen = 0; await download(pin, dest, n => { assert.ok(n > seen); seen = n; }); assert.ok(fs.readFileSync(dest).equals(file)); assert.ok(!fs.existsSync(`${dest}.part`)); fs.rmSync(dest); };

  await get();
  fs.writeFileSync(`${dest}.part`, file.subarray(0, 1000));
  await get();
  fs.writeFileSync(`${dest}.part`, file); // stopped after the last byte: nothing left to ask for
  await get();
  assert.deepEqual(asked, [undefined, 'bytes=1000-']);
  ranges = false; // a server that sends the whole file again
  fs.writeFileSync(`${dest}.part`, file.subarray(0, 1000));
  await get();

  fs.writeFileSync(`${dest}.part`, 'something else');
  ranges = true;
  await assert.rejects(download(pin, dest, () => {}), /didn't match/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('a recording that goes on is kept up to its last finished sentence', () => {
  // Every word lasts 900 ms with 100 ms to the next one, and longer after the words in `slow`.
  const kept = (text, slow = {}) => {
    let t = 0;
    const words = text.split(' ').map(w => { const t0Ms = t; t += 1000 + (slow[w] ?? 0); return { text: w, t0Ms, t1Ms: t0Ms + 900 }; });
    return wholeSentences({ text, words }, t);
  };
  assert.deepEqual(kept('It works. Meet me at 2 p.m. to see it.'), { text: 'It works.', ms: 1950 });
  assert.deepEqual(kept('この 文は 終わり。 次の 文は まだ'), { text: 'この 文は 終わり。', ms: 2950 });
  assert.deepEqual(kept('no sentence ends in all of this so far', { no: 900, of: 300, so: 200 }), { text: 'no sentence ends in all of', ms: 7000 }, 'the longest gap of the second half');
  assert.deepEqual(wholeSentences({ text: 'All of it.', words: [] }, 5000), { text: 'All of it.', ms: 5000 });
});
