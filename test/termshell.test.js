const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const { useCmd, neededInstalls, psScript } = require('../src/main/termshell');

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
