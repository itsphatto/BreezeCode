const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { useCmd, plainLine, neededInstalls, psScript, handOver, WarmShell } = require('../src/main/termshell');

test('cmd syntax goes to cmd.exe, the rest to PowerShell', () => {
  for (const c of ['echo %PATH%', 'set A=1', 'dir /b', 'rmdir /s /q build', 'where node']) assert.ok(useCmd(c, true), c);
  for (const c of ['Get-ChildItem', 'dir src', 'npm install', 'ls | where Length -gt 1', 'a && b']) assert.ok(!useCmd(c, true), c);
  assert.ok(useCmd('a && b', false));
});

test('only missing programs are installed, once each', () => {
  const none = () => false;
  assert.deepStrictEqual(neededInstalls('npm install express', () => true), []);
  assert.strictEqual(neededInstalls('npm install && npx vite', none).length, 1);
  assert.match(neededInstalls('pip install requests', none)[0], /Python\.Python.*PrependPath=1/);
  assert.strictEqual(neededInstalls('cd app; npm.cmd i', none).length, 1);
  assert.deepStrictEqual(neededInstalls('echo npm install', none), []);
  assert.deepStrictEqual(neededInstalls('constructor x', none), []);
});

test('the script runs in Windows PowerShell and keeps the exit code', { skip: process.platform !== 'win32' }, () => {
  const run = (cmd, input) => {
    try { return { code: 0, out: String(execFileSync('powershell.exe', ['-NoProfile', '-Command', psScript(cmd, [])], { input, stdio: 'pipe' })) }; }
    catch (e) { return { code: e.status, out: String(e.stdout) }; }
  };
  assert.match(run('Write-Output "hi there"').out, /hi there/);
  assert.strictEqual(run('cmd /c exit 3').code, 3);
  assert.match(run('node -e "process.stdin.on(\'data\', d => console.log(\'got\', String(d).trim()))"', 'abc\n').out, /got abc/);
  // a stand-in for winget: the install runs first, and a failed one stops the line
  const withInstall = code => psScript('Write-Output after', [`cmd /c exit ${code} Fake.Id`]);
  const ps = (script, input) => String(execFileSync('powershell.exe', ['-NoProfile', '-Command', script], { input, stdio: 'pipe' }));
  assert.match(ps(withInstall(0), 'y\n'), /\[Y\/n\] [\s\S]*after/);
  assert.throws(() => ps(withInstall(5), 'Y\n'), e => e.status === 5 && !String(e.stdout).includes('after'));
  assert.match(ps(withInstall(0), '\n'), /after/); // Enter alone is yes
  // no, or a closed pipe, installs nothing and runs nothing
  for (const answer of ['n\n', 'no\n', 'x\n', '']) {
    assert.throws(() => ps(withInstall(0), answer), e => e.status === 1 && /Cancelled/.test(e.stdout) && !String(e.stdout).includes('after'));
  }
});

test('a line handed to a waiting PowerShell runs as it does in a fresh one', { skip: process.platform !== 'win32' }, async t => {
  const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'breeze ’[x] '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const PS = 'powershell.exe', pause = ms => new Promise(r => setTimeout(r, ms));
  const run = async (line, cwd = dir, input = '') => {
    const shell = new WarmShell();
    shell.warm(PS, process.env);
    assert.equal(shell.take(PS, process.env), null); // still starting
    let child = null;
    for (let i = 0; !child && i < 1000; i++) { await pause(20); child = shell.take(PS, process.env); }
    assert.ok(child, 'never ready');
    assert.equal(shell.take(PS, process.env), null); // one line each
    let out = '';
    for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', d => { out += d; });
    child.stdin.write(Buffer.concat([handOver(line, cwd), Buffer.from(input)]));
    return { code: await new Promise(r => child.once('close', r)), out };
  };
  const [place, code, typed, unfinished, gone] = await Promise.all([
    run('"é ✓"; (Get-Location).Path; [IO.Path]::GetFullPath("x"); node -p "process.cwd()"'),
    run('cmd /c exit 3'),
    run('node -e "process.stdin.once(\'data\', d => { console.log(\'got\', String(d).trim()); process.exit() })"', dir, 'abc é\n'),
    run('ls |'),
    run('Write-Output ran', path.join(dir, 'gone')),
  ]);
  assert.deepEqual([place.code, place.out.trim().split(/\r?\n/)], [0, ['é ✓', dir, path.join(dir, 'x'), dir]]);
  assert.equal(code.code, 3);
  assert.deepEqual([typed.code, typed.out.trim()], [0, 'got abc é']);
  assert.ok(unfinished.code === 1 && /pipe/.test(unfinished.out), unfinished.out);
  assert.ok(gone.code === 1 && !/^ran/m.test(gone.out), gone.out); // never in another folder
});

test('a waiting PowerShell is only used with the settings it was started with, and not at all where it cannot wait', { skip: process.platform !== 'win32' }, async t => {
  const shell = new WarmShell(), pause = ms => new Promise(r => setTimeout(r, ms));
  t.after(() => shell.stop());
  shell.warm('powershell.exe', process.env);
  let child = null;
  for (let i = 0; !child && i < 1000; i++) {
    await pause(20);
    assert.equal(shell.take('powershell.exe', { ...process.env, PATH: 'C:\\other' }), null);
    child = shell.take('powershell.exe', process.env);
  }
  child.kill();
  // whoami ends at once, without the dot
  shell.warm('whoami.exe', process.env);
  await pause(1500);
  assert.equal(shell.take('whoami.exe', process.env), null);
});

test('a plain line for a known program goes to cmd.exe, with the program found on the PATH; the rest is PowerShell\'s', () => {
  const chcp = 'C:\\Windows\\System32\\chcp.com', dir = 'C:\\Program Files\\bin\\';
  const line = (c, cwd = 'D:\\app', find = p => `${dir}${p.toLowerCase()}.exe`) => plainLine(c, cwd, chcp, find);
  const runs = (c, as) => assert.equal(line(c), `"${chcp}" 65001>nul & ${as}`, c);
  runs('git status', `"${dir}git.exe" status`);
  runs('  node.exe src\\app.js --port=3000 ', `"${dir}node.exe" src\\app.js --port=3000`);
  runs('npm i @types/node@22 -D', `"${dir}npm.exe" i @types/node@22 -D`);
  runs('git commit -m "one & two (it\'s fine) | x > y"', `"${dir}git.exe" commit -m "one & two (it\'s fine) | x > y"`);
  runs('python "D:\\My Project\\app.py" ""', `"${dir}python.exe" "D:\\My Project\\app.py" ""`);
  // Another program, or anything the two shells read differently.
  for (const c of ['ls', 'echo hi', '.\\git status', 'git status; ls', 'git log | more', 'git status && npm i', 'node a.js > out.txt', 'node a.js\nls',
    'git show HEAD^', 'node $env:APP', 'node "$home/a.js"', 'node %APP%', 'node "%APP%"', "git commit -m 'one two'", 'git add *.ts', 'node ~/a.js',
    'node a,b', 'node (1)', 'git log "a\\"', 'node "a', 'git stash@{0}', 'node #a', 'node `a', 'node !x!', '']) assert.equal(line(c), null, c);
  assert.equal(line('git status', '\\\\server\\share'), null); // cmd.exe can't run in a network folder
  for (const f of [null, 'git.exe', '.\\git.exe', 'C:\\bin\\git', 'C:\\bin\\git.ps1', 'C:\\100%\\git.exe']) assert.equal(line('git status', undefined, () => f), null, String(f));
});
