const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { findTools, onDisk, freshPath, toolEnv, runPlan, runSteps, ensureBuildIgnored, mergePath, installHint, installCmd, installUrl, unpacked, remembered } = require('../src/main/toolchains');

const H = 'C:\\app\\runtime\\breeze_stdio.h';
const T = (p, name, version = '1.0') => ({ path: p, name, version });
const tools = {
  cc: T('C:\\tc\\gcc.exe', 'gcc'),
  cxx: T('C:\\tc\\g++.exe', 'g++'),
  python: T('C:\\tc\\python.exe', 'python'),
  binDirs: [],
};

test('runPlan for C', () => {
  const r = runPlan('C:\\Users\\Dell NB\\proj\\hello.c', tools, 'win32', H);
  assert.deepEqual(r.steps[0].args, ['C:\\Users\\Dell NB\\proj\\hello.c', '-o', 'build\\hello.exe', '-std=c17', '-Wall', '-g', '-include', H]);
  assert.equal(r.steps[0].file, tools.cc.path);
  assert.equal(r.steps[0].display, 'gcc "hello.c" -o "build\\hello.exe" -std=c17 -Wall -g');
  assert.equal(r.steps[0].cwd, 'C:\\Users\\Dell NB\\proj');
  assert.equal(r.steps[1].file, 'C:\\Users\\Dell NB\\proj\\build\\hello.exe');
  assert.equal(r.steps[1].display, 'build\\hello.exe');
  assert.equal(r.steps[1].cwd, 'C:\\Users\\Dell NB\\proj');
});

test('runPlan for .cc uses g++ and c++20', () => {
  const r = runPlan('C:\\p\\a.cc', tools, 'win32', H);
  assert.equal(r.steps[0].file, tools.cxx.path);
  assert.ok(r.steps[0].args.includes('-std=c++20'));
  assert.match(r.steps[0].display, /^g\+\+ "a\.cc"/);
  for (const ext of ['cpp', 'cxx']) assert.equal(runPlan(`C:\\p\\a.${ext}`, tools, 'win32', H).steps[0].file, tools.cxx.path);
});

test('runPlan for Python is one unbuffered step', () => {
  const r = runPlan('C:\\p\\app.py', tools, 'win32', H);
  assert.equal(r.steps.length, 1);
  assert.equal(r.steps[0].file, tools.python.path);
  assert.deepEqual(r.steps[0].args, ['-u', 'C:\\p\\app.py']);
  assert.equal(r.steps[0].display, 'python -u "app.py"');
  assert.equal(r.steps[0].cwd, 'C:\\p');
});

test('runPlan via py passes -3', () => {
  const t = { ...tools, python: T('C:\\Windows\\py.exe', 'py') };
  const r = runPlan('C:\\p\\app.py', t, 'win32', H);
  assert.deepEqual(r.steps[0].args, ['-3', '-u', 'C:\\p\\app.py']);
  assert.equal(r.steps[0].file, 'C:\\Windows\\py.exe');
  assert.equal(r.steps[0].display, 'py -3 -u "app.py"');
});

test('runPlan shows clang when clang was found', () => {
  const t = { ...tools, cc: T('C:\\L\\clang.exe', 'clang'), cxx: T('C:\\L\\clang++.exe', 'clang++') };
  const r = runPlan('C:\\p\\hello.c', t, 'win32', H);
  assert.ok(r.steps[0].display.startsWith('clang "hello.c"'));
  assert.equal(r.steps[0].file, 'C:\\L\\clang.exe');
  assert.ok(runPlan('C:\\p\\a.cpp', t, 'win32', H).steps[0].display.startsWith('clang++ "a.cpp"'));
});

test('runPlan on linux has no .exe', () => {
  const t = { cc: T('/usr/bin/cc', 'cc'), cxx: T('/usr/bin/c++', 'c++'), python: T('/usr/bin/python3', 'python3'), binDirs: [] };
  const r = runPlan('/home/me/proj/hello.c', t, 'linux', '/app/h.h');
  assert.deepEqual(r.steps[0].args.slice(0, 3), ['/home/me/proj/hello.c', '-o', 'build/hello']);
  assert.equal(r.steps[1].file, '/home/me/proj/build/hello');
  assert.equal(r.steps[1].display, './build/hello');
  assert.equal(r.steps[0].cwd, '/home/me/proj');
});

test('runPlan rejects other files', () => {
  assert.deepEqual(runPlan('C:\\p\\a.txt', tools, 'win32', H), { error: 'Breeze can run .bash, .bat, .c, .cmd, .cpp, .cs, .dart, .ex, .exs, .go, .groovy, .hs, .java, .js, .kt, .kts, .lua, .php, .pl, .ps1, .py, .r, .rb, .rs, .sc, .scala, .sh, .sql, .swift, .ts, .zig and .zsh files' });
});

const WIN_C = 'No C/C++ compiler found. Install one with:\nwinget install BrechtSanders.WinLibs.POSIX.UCRT';

test('runPlan missing C on Windows gives the winget command', () =>
  assert.equal(runPlan('C:\\p\\a.c', { cc: null, cxx: null, python: null, binDirs: [] }, 'win32', H).error, WIN_C));

test('runPlan with no tools says how to get them', () => {
  const none = { cc: null, cxx: null, python: null, binDirs: [] };
  assert.equal(runPlan('C:\\p\\a.cpp', none, 'win32', H).error, WIN_C);
  assert.equal(runPlan('/p/a.c', none, 'darwin', H).error, 'No C/C++ compiler found. Install one with:\nxcode-select --install');
  assert.equal(runPlan('/p/a.c', none, 'linux', H).error, 'No C/C++ compiler found. Install gcc with your package manager (e.g. sudo apt install build-essential)');
  assert.equal(runPlan('C:\\p\\a.py', none, 'win32', H).error, "Python wasn't found. Install it with:\nwinget install Python.Python.3.13");
  assert.equal(runPlan('/p/a.py', none, 'darwin', H).error, "Python wasn't found. Install it with:\nxcode-select --install");
  assert.equal(runPlan('/p/a.py', none, 'linux', H).error, "Python wasn't found. Install python3 with your package manager");
});

test('runPlan with C found but no C++ gives the compiler message for .cpp', () => {
  assert.match(runPlan('/p/a.cpp', { ...tools, cxx: null }, 'linux', H).error, /^No C\/C\+\+ compiler found/);
});

test('toolEnv prepends bins and keeps the Path key', () => {
  const env = toolEnv({ Path: 'C:\\Windows' }, ['A', 'B'], 'win32');
  assert.equal(env.Path, 'A;B;C:\\Windows');
  assert.equal('PATH' in env, false);
  assert.equal(toolEnv({ PATH: '/bin' }, [], 'linux').PATH, '/bin');
});

test('toolEnv uses pathValue when given', () => {
  assert.equal(toolEnv({ Path: 'old' }, ['A'], 'win32', 'fresh').Path, 'A;fresh');
  assert.equal(toolEnv({ PATH: 'old' }, [], 'linux', 'fresh').PATH, 'fresh');
});

// Fake machine for findTools. `ok` maps a file (plus '|-3' for py -3) to its --version stdout;
// anything else exits 9009. `<file>|exe` is what that interpreter prints for sys.executable.
function machine(platform, ok, extra = {}) {
  const calls = [];
  return {
    calls,
    platform,
    pathValue: platform === 'win32' ? 'C:\\Windows;C:\\bin' : '/usr/bin:/bin',
    env: { LOCALAPPDATA: 'C:\\Users\\me\\AppData\\Local' },
    exists: (p) => p in ok || p + '|-3' in ok,
    glob: () => [],
    run: async (file, args) => {
      calls.push([file, ...args]);
      if (args.includes('-c')) return { code: 0, stdout: ok[file + '|exe'] ?? file + '\n' };
      const key = file + (args[0] === '-3' ? '|-3' : '');
      return key in ok ? { code: 0, stdout: ok[key] } : { code: 9009, stdout: '' };
    },
    ...extra,
  };
}

test('findTools finds gcc on PATH and g++ beside it', async () => {
  const r = await findTools(machine('win32', { 'C:\\bin\\gcc.exe': 'gcc (x) 14.2.0\nmore', 'C:\\bin\\g++.exe': 'g++ (x) 14.2.0' }));
  assert.deepEqual(r.cc, { path: 'C:\\bin\\gcc.exe', name: 'gcc', version: 'gcc (x) 14.2.0' });
  assert.equal(r.cxx.path, 'C:\\bin\\g++.exe');
  assert.equal(r.cxx.name, 'g++');
  assert.deepEqual(r.binDirs, []);
});

test('findTools finds MSYS2 gcc off PATH and adds its bin', async () => {
  const d = 'C:\\msys64\\ucrt64\\bin';
  const r = await findTools(machine('win32', { [d + '\\gcc.exe']: 'gcc 1', [d + '\\g++.exe']: 'g++ 1' }));
  assert.equal(r.cc.path, d + '\\gcc.exe');
  assert.deepEqual(r.binDirs, [d]);
});

test('findTools resolves the WinLibs winget wildcard through glob', async () => {
  const d = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WinGet\\Packages\\BrechtSanders.WinLibs.POSIX.UCRT_x\\mingw64\\bin';
  const globbed = [];
  const m = machine('win32', { [d + '\\gcc.exe']: 'gcc 1', [d + '\\g++.exe']: 'g++ 1' }, {
    glob: (p) => { globbed.push(p); return p.includes('WinLibs*') ? [d] : []; },
  });
  const r = await findTools(m);
  assert.equal(r.cc.path, d + '\\gcc.exe');
  assert.deepEqual(r.binDirs, [d]);
  assert.ok(globbed[0].endsWith('BrechtSanders.WinLibs*\\mingw64\\bin'));
});

test('findTools falls back to clang', async () => {
  const r = await findTools(machine('win32', { 'C:\\bin\\clang.exe': 'clang 18', 'C:\\bin\\clang++.exe': 'clang 18' }));
  assert.equal(r.cc.name, 'clang');
  assert.equal(r.cxx.name, 'clang++');
});

test('findTools leaves cxx null without a twin, and everything null when nothing works', async () => {
  const r = await findTools(machine('win32', { 'C:\\bin\\gcc.exe': 'gcc 1' }));
  assert.equal(r.cc.name, 'gcc');
  assert.equal(r.cxx, null);
  assert.equal(r.gdb, null);
  const withGdb = await findTools(machine('win32', { 'C:\\bin\\gcc.exe': 'gcc 1', 'C:\\bin\\gdb.exe': 'GNU gdb (GDB) 15.2' }));
  assert.equal(withGdb.gdb.path, 'C:\\bin\\gdb.exe');
  const none = await findTools(machine('win32', {}));
  assert.deepEqual(none, {
    cc: null, cxx: null, gdb: null, python: null, dotnet: null, java: null, rustc: null, cargo: null, node: null, lua: null, php: null, sqlite: null,
    go: null, ruby: null, kotlinc: null, swiftc: null, dart: null, zig: null, scala: null, elixir: null, runghc: null, rscript: null, perl: null, groovy: null, mvn: null, bash: null, zsh: null, pwsh: null, dlv: null, binDirs: [],
  });
});

test('findTools finds Maven by its mvn.cmd launcher on Windows, and mvn on Linux', async () => {
  const win = await findTools(machine('win32', { 'C:\\bin\\mvn.cmd': '' }));
  assert.equal(win.mvn.path, 'C:\\bin\\mvn.cmd');
  const nix = await findTools(machine('linux', { '/usr/bin/mvn': 'Apache Maven 3.9.9' }));
  assert.equal(nix.mvn.path, '/usr/bin/mvn');
  assert.equal((await findTools(machine('linux', {}))).mvn, null);
});

test('findTools looks in MAVEN_HOME/bin when mvn is not on the PATH', async () => {
  const m = machine('linux', { '/opt/maven/bin/mvn': 'Apache Maven 3.9.9' });
  m.env.MAVEN_HOME = '/opt/maven';
  const r = await findTools(m);
  assert.equal(r.mvn.path, '/opt/maven/bin/mvn');
  assert.deepEqual(r.binDirs, ['/opt/maven/bin']);
});

test('installHint, installCmd and installUrl for Maven', () => {
  assert.equal(installCmd('mvn', 'win32'), 'winget install Apache.Maven');
  assert.equal(installCmd('mvn', 'darwin'), 'brew install maven');
  assert.equal(installCmd('mvn', 'linux'), null);
  assert.equal(installUrl('mvn', 'linux'), 'https://maven.apache.org/download.cgi');
});

test('findTools rejects the Store python shortcut', async () => {
  const m = machine('win32', {}, { pathValue: 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps', exists: () => true });
  const r = await findTools(m); // every --version exits 9009
  assert.equal(r.python, null);
  assert.ok(m.calls.some((c) => c[0].endsWith('WindowsApps\\python.exe') && c[1] === '--version'));
});

test('findTools prefers the py launcher', async () => {
  const r = await findTools(machine('win32', {
    'C:\\Windows\\py.exe|-3': 'Python 3.13.1',
    'C:\\bin\\python.exe': 'Python 3.11',
  }));
  assert.deepEqual(r.python, { path: 'C:\\Windows\\py.exe', name: 'py', version: 'Python 3.13.1' });
});

// A PC with three Pythons: `py -3` finds python.org's, `python` is MSYS2's, and `pip` is the Store one's.
const STORE_PIP = 'C:\\Program Files\\WindowsApps\\PythonSoftwareFoundation.Python.3.13_x\\Lib\\site-packages\\pip';
const threePythons = (extraOk = {}) => machine('win32', {
  'C:\\Windows\\py.exe|-3': 'Python 3.13.1',
  'C:\\Windows\\py.exe|exe': 'C:\\Python313\\python.exe\nC:\\Python313\\Lib\\site-packages\\pip\nPython 3.13.1\n',
  'C:\\bin\\python.exe': 'Python 3.12.0',
  'C:\\bin\\python.exe|exe': 'C:\\msys64\\ucrt64\\bin\\python.exe\n', // no pip: the import fails before the second line
  'C:\\bin\\pip.exe': `pip 26.1.2 from ${STORE_PIP} (python 3.13)`,
  'C:\\bin\\python3.13.exe': 'Python 3.13.9',
  'C:\\bin\\python3.13.exe|exe': `C:\\Store\\python.exe\r\n${STORE_PIP}\r\nPython 3.13.9\r\n`,
  ...extraOk,
}, { glob: (p) => (p === 'C:\\bin\\python3.*.exe' ? ['C:\\bin\\python3.13.exe'] : []) });

test('findTools runs code with the Python that owns pip, so pip installs are importable', async () => {
  const r = await findTools(threePythons());
  assert.deepEqual(r.python, { path: 'C:\\Store\\python.exe', name: 'python', version: 'Python 3.13.9' });
});

test('findTools keeps the py launcher when no Python owns the pip on PATH', async () => {
  const r = await findTools(threePythons({ 'C:\\bin\\pip.exe': 'pip 26.1.2 from C:\\Elsewhere\\pip (python 3.13)' }));
  assert.deepEqual(r.python, { path: 'C:\\Windows\\py.exe', name: 'py', version: 'Python 3.13.1' });
});

test('findTools falls back to python and resolves its interpreter', async () => {
  const r = await findTools(machine('win32', { 'C:\\bin\\python.exe': 'Python 3.11.9', 'C:\\bin\\python.exe|exe': 'C:\\Real\\python.exe\r\n' }));
  assert.deepEqual(r.python, { path: 'C:\\Real\\python.exe', name: 'python', version: 'Python 3.11.9' });
});

test('findTools on linux uses cc and python3', async () => {
  const r = await findTools(machine('linux', { '/usr/bin/cc': 'cc 13', '/usr/bin/c++': 'c++ 13', '/bin/python3': 'Python 3.12.3' }));
  assert.equal(r.cc.name, 'cc');
  assert.equal(r.cc.path, '/usr/bin/cc');
  assert.equal(r.cxx.path, '/usr/bin/c++');
  assert.equal(r.python.name, 'python3');
  assert.equal(r.python.path, '/bin/python3');
});

test('freshPath joins machine and user Path on Windows', async () => {
  let seen;
  const got = await freshPath('win32', async (file, args) => { seen = [file, args[0]]; return { code: 0, stdout: 'A;B\r\n' }; });
  assert.equal(got, 'A;B');
  assert.deepEqual(seen, ['powershell.exe', '-NoProfile']);
  const key = Object.keys(process.env).find((k) => k.toLowerCase() === 'path');
  assert.equal(await freshPath('win32', async () => ({ code: 1, stdout: '' })), process.env[key]);
  assert.equal(await freshPath('win32', async () => { throw new Error('x'); }), process.env[key]);
  assert.equal(await freshPath('linux', async () => { throw new Error('unused'); }), process.env.PATH);
});

// Fake spawn: codes[i] is the exit code for the i-th spawn; undefined = hangs until killed.
function fakeSpawn(codes) {
  const calls = [];
  const spawn = (file, args, opts) => {
    const c = new EventEmitter();
    c.stdout = new EventEmitter();
    c.stderr = new EventEmitter();
    c.killed = false;
    c.kill = () => { c.killed = true; setImmediate(() => c.emit('close', null)); };
    calls.push({ file, args, opts, child: c });
    const code = codes[calls.length - 1];
    if (code !== undefined) setImmediate(() => { c.stdout.emit('data', Buffer.from('out')); c.emit('close', code); });
    return c;
  };
  return { spawn, calls };
}
const steps = [
  { display: 'c', file: 'gcc', args: ['x'], cwd: 'D' },
  { display: 'r', file: 'prog', args: [], cwd: 'D' },
];
const done = (f) => new Promise(f);

test('runSteps runs steps in order and reports the last code', async () => {
  const { spawn, calls } = fakeSpawn([0, 3]);
  const started = [], data = [];
  const [code, ms] = await done((res) => runSteps(steps, { spawn, env: { E: 1 }, onStart: (s) => started.push(s.display), onData: (d) => data.push(d), onChild() {}, onDone: (c, m) => res([c, m]) }));
  assert.equal(code, 3);
  assert.equal(typeof ms, 'number');
  assert.deepEqual(started, ['c', 'r']);
  assert.deepEqual(data, ['out', 'out']);
  assert.deepEqual(calls[0].opts, { cwd: 'D', env: { E: 1 }, windowsHide: true });
});

test('runSteps keeps a multi-byte character split across chunks whole', async () => {
  const bytes = Buffer.from('é');
  const spawn = () => {
    const c = new EventEmitter();
    c.stdout = new EventEmitter();
    c.stderr = new EventEmitter();
    c.kill = () => {};
    setImmediate(() => { c.stdout.emit('data', bytes.subarray(0, 1)); c.stdout.emit('data', bytes.subarray(1)); c.emit('close', 0); });
    return c;
  };
  const data = [];
  await done((res) => runSteps([steps[0]], { spawn, env: {}, onStart() {}, onData: (d) => data.push(d), onChild() {}, onDone: res }));
  assert.equal(data.join(''), 'é');
});

test('runSteps skips the program when compile fails', async () => {
  const { spawn, calls } = fakeSpawn([1]);
  const code = await done((res) => runSteps(steps, { spawn, env: {}, onStart() {}, onData() {}, onChild() {}, onDone: (c) => res(c) }));
  assert.equal(calls.length, 1);
  assert.equal(code, 1);
});

test('runSteps cancel during compile', async () => {
  const { spawn, calls } = fakeSpawn([]);
  let handle;
  const p = done((res) => { handle = runSteps(steps, { spawn, env: {}, onStart() {}, onData() {}, onChild() {}, onDone: (c) => res(c) }); });
  handle.cancel();
  assert.equal(await p, null);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].child.killed, true);
});

test('runSteps treats a spawn error as -1, once', async () => {
  const spawn = () => {
    const c = new EventEmitter();
    c.stdout = new EventEmitter();
    c.stderr = new EventEmitter();
    c.kill = () => {};
    setImmediate(() => { c.emit('error', new Error('spawn gcc ENOENT')); c.emit('close', null); });
    return c;
  };
  const data = [];
  let n = 0;
  const code = await done((res) => runSteps(steps, { spawn, env: {}, onStart() {}, onData: (d) => data.push(d), onChild() {}, onDone: (c) => { n++; res(c); } }));
  await new Promise((r) => setImmediate(r));
  assert.equal(code, -1);
  assert.equal(n, 1);
  assert.equal(data[0], 'spawn gcc ENOENT\n');
});

test('ensureBuildIgnored appends once and never creates', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'bz-'));
  ensureBuildIgnored(d);
  assert.equal(fs.existsSync(path.join(d, '.gitignore')), false);
  fs.writeFileSync(path.join(d, '.gitignore'), 'node_modules/');
  ensureBuildIgnored(d);
  ensureBuildIgnored(d);
  assert.equal(fs.readFileSync(path.join(d, '.gitignore'), 'utf8'), 'node_modules/\nbuild/\n');
  fs.writeFileSync(path.join(d, '.gitignore'), '/build/\n');
  ensureBuildIgnored(d);
  assert.equal(fs.readFileSync(path.join(d, '.gitignore'), 'utf8'), '/build/\n');
  fs.rmSync(d, { recursive: true });
});

test('runPlan Python step sets PYTHONUTF8', () => {
  assert.equal(runPlan('C:\\p\\a.py', tools, 'win32', H).steps[0].env.PYTHONUTF8, '1');
  assert.equal(runPlan('C:\\p\\a.c', tools, 'win32', H).steps[0].env, undefined);
});

test('runSteps merges step.env over env when spawning', async () => {
  const { spawn, calls } = fakeSpawn([0, 0]);
  await done((res) => runSteps([{ ...steps[0], env: { X: '2', PYTHONUTF8: '1' } }, steps[1]], { spawn, env: { X: '1', Y: '1' }, onStart() {}, onData() {}, onChild() {}, onDone: res }));
  assert.deepEqual(calls[0].opts.env, { X: '2', Y: '1', PYTHONUTF8: '1' });
  assert.deepEqual(calls[1].opts.env, { X: '1', Y: '1' });
});

test('installHint gives the bare command, or the advice where there is none', () => {
  assert.equal(installHint('c', 'win32'), 'winget install BrechtSanders.WinLibs.POSIX.UCRT');
  assert.equal(installHint('py', 'win32'), 'winget install Python.Python.3.13');
  assert.equal(installHint('c', 'darwin'), 'xcode-select --install');
  assert.match(installHint('py', 'linux'), /^Python wasn't found. Install python3/);
});

test('mergePath keeps fresh first, then inherited entries it lacks', () => {
  assert.equal(
    mergePath('C:\\Windows;C:\\Tools\\', 'c:\\windows\\;C:\\venv\\Scripts;C:\\tools;;C:\\nm\\.bin', 'win32'),
    'C:\\Windows;C:\\Tools\\;C:\\venv\\Scripts;C:\\nm\\.bin');
  assert.equal(mergePath('/usr/bin:/bin', '/opt/x:/usr/bin/:/Bin', 'linux'), '/usr/bin:/bin:/opt/x:/Bin');
  assert.equal(mergePath('', undefined, 'linux'), '');
});

/* ----- C# ----- */
const withDotnet = (version = '10.0.401') => ({ ...tools, dotnet: T('C:\\Program Files\\dotnet\\dotnet.exe', 'dotnet', version) });

test('runPlan runs a lone .cs file with dotnet run', () => {
  const r = runPlan('C:\\p\\Hello.cs', withDotnet(), 'win32', H);
  assert.equal(r.steps.length, 1);
  assert.equal(r.steps[0].file, 'C:\\Program Files\\dotnet\\dotnet.exe');
  assert.deepEqual(r.steps[0].args, ['run', 'C:\\p\\Hello.cs']);
  assert.equal(r.steps[0].display, 'dotnet run "Hello.cs"');
  assert.equal(r.steps[0].cwd, 'C:\\p');
  assert.equal(r.steps[0].env.DOTNET_NOLOGO, '1');
});

test('runPlan runs the nearest C# project when there is one, on any SDK', () => {
  const r = runPlan('C:\\p\\App\\src\\Program.cs', withDotnet('8.0.100'), 'win32', H, { csproj: 'C:\\p\\App\\App.csproj' });
  assert.deepEqual(r.steps[0].args, ['run', '--project', 'C:\\p\\App\\App.csproj']);
  assert.equal(r.steps[0].display, 'dotnet run --project "App.csproj"');
  assert.equal(r.steps[0].cwd, 'C:\\p\\App');
});

test('runPlan says an old .NET SDK cannot run a lone .cs file, and how to fix it', () => {
  const err = runPlan('C:\\p\\Hello.cs', withDotnet('8.0.404'), 'win32', H).error;
  assert.match(err, /^\.NET SDK 8\.0\.404 can't run a single \.cs file; that needs \.NET 10 or newer\./);
  assert.match(err, /\nwinget install Microsoft\.DotNet\.SDK\.10\n/);
  assert.match(err, /https:\/\/dotnet\.microsoft\.com\/download/);
  assert.match(err, /dotnet new console$/);
});

test('runPlan without the .NET SDK gives an install command and a download link', () => {
  const none = { cc: null, cxx: null, python: null, dotnet: null, binDirs: [] };
  assert.equal(runPlan('C:\\p\\a.cs', none, 'win32', H).error,
    'No C# compiler found. Install the .NET SDK with:\nwinget install Microsoft.DotNet.SDK.10\nOr download it from https://dotnet.microsoft.com/download');
  assert.equal(runPlan('/p/a.cs', none, 'darwin', H).error,
    'No C# compiler found. Install the .NET SDK with:\nbrew install --cask dotnet-sdk\nOr download it from https://dotnet.microsoft.com/download');
  assert.equal(runPlan('/p/a.cs', none, 'linux', H).error,
    'No C# compiler found. Install the .NET SDK with your package manager\nDownload it from https://learn.microsoft.com/dotnet/core/install/linux');
});

test('installHint and installUrl for C#', () => {
  assert.equal(installHint('cs', 'win32'), 'winget install Microsoft.DotNet.SDK.10');
  assert.equal(installUrl('cs', 'win32'), 'https://dotnet.microsoft.com/download');
  assert.equal(installUrl('c', 'win32'), null);
});

test('installHint and installUrl for Git and Node.js', () => {
  assert.equal(installHint('git', 'win32'), 'winget install Git.Git');
  assert.equal(installHint('node', 'win32'), 'winget install OpenJS.NodeJS.LTS');
  assert.equal(installUrl('node', 'linux'), 'https://nodejs.org/en/download');
  assert.match(installHint('git', 'linux'), /^Install git with your package manager/);
});

test('findTools finds dotnet on the PATH', async () => {
  const r = await findTools(machine('win32', { 'C:\\bin\\dotnet.exe': '10.0.401\r\n' }));
  assert.deepEqual(r.dotnet, { path: 'C:\\bin\\dotnet.exe', name: 'dotnet', version: '10.0.401' });
  assert.deepEqual(r.binDirs, []);
});

test('findTools finds dotnet in Program Files off the PATH and adds its folder', async () => {
  const m = machine('win32', { 'C:\\Program Files\\dotnet\\dotnet.exe': '10.0.100' });
  m.env.ProgramFiles = 'C:\\Program Files';
  const r = await findTools(m);
  assert.equal(r.dotnet.path, 'C:\\Program Files\\dotnet\\dotnet.exe');
  assert.deepEqual(r.binDirs, ['C:\\Program Files\\dotnet']);
});

test('findTools ignores a dotnet with no SDK (its --version fails)', async () => {
  const m = machine('linux', {}, { exists: (p) => p === '/usr/share/dotnet/dotnet' });
  const r = await findTools(m);
  assert.equal(r.dotnet, null);
  assert.ok(m.calls.some((c) => c[0] === '/usr/share/dotnet/dotnet' && c[1] === '--version'));
});

test('unpacked points into app.asar.unpacked in the packaged app, and changes nothing in development', () => {
  assert.equal(unpacked('C:\\Program Files\\Breeze IDE\\resources\\app.asar\\runtime\\breeze_stdio.h'),
    'C:\\Program Files\\Breeze IDE\\resources\\app.asar.unpacked\\runtime\\breeze_stdio.h');
  assert.equal(unpacked('/opt/Breeze/resources/app.asar/runtime/breeze_stdio.h'), '/opt/Breeze/resources/app.asar.unpacked/runtime/breeze_stdio.h');
  assert.equal(unpacked('D:\\Project-B\\runtime\\breeze_stdio.h'), 'D:\\Project-B\\runtime\\breeze_stdio.h');
  assert.equal(unpacked('C:\\r\\app.asar.unpacked\\runtime\\h'), 'C:\\r\\app.asar.unpacked\\runtime\\h');
});

/* ----- Java ----- */
const withJava = (version = 'javac 21.0.2') => ({ ...tools, java: T('C:\\jdk\\bin\\java.exe', 'java', version) });

test('runPlan runs a .java file with the source launcher, output in UTF-8', () => {
  const r = runPlan('C:\\p\\Main.java', withJava(), 'win32', H);
  assert.equal(r.steps.length, 1);
  assert.equal(r.steps[0].file, 'C:\\jdk\\bin\\java.exe');
  assert.deepEqual(r.steps[0].args, ['-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', 'C:\\p\\Main.java']);
  assert.equal(r.steps[0].display, 'java "Main.java"');
  assert.equal(r.steps[0].cwd, 'C:\\p');
});

test('runPlan says a JDK older than 11 cannot run a .java file directly', () => {
  assert.match(runPlan('C:\\p\\Main.java', withJava('javac 10.0.2'), 'win32', H).error,
    /^javac 10\.0\.2 can't run a \.java file directly; that needs JDK 11 or newer\.\nUpdate with:\nwinget install Microsoft\.OpenJDK\.21\n/);
});

test('runPlan without a JDK says how to get one', () => {
  const none = { cc: null, cxx: null, python: null, dotnet: null, java: null, rustc: null, cargo: null, node: null, lua: null, php: null, sqlite: null, binDirs: [] };
  assert.equal(runPlan('C:\\p\\Main.java', none, 'win32', H).error,
    'No Java JDK found. Install one with:\nwinget install Microsoft.OpenJDK.21\nOr download it from https://adoptium.net');
  assert.equal(runPlan('/p/Main.java', none, 'darwin', H).error,
    'No Java JDK found. Install one with:\nbrew install openjdk\nOr download it from https://adoptium.net');
  assert.match(runPlan('/p/Main.java', none, 'linux', H).error, /^No Java JDK found\. Install a JDK with your package manager/);
});

test('findTools finds javac on the PATH and the java beside it', async () => {
  const r = await findTools(machine('win32', { 'C:\\bin\\javac.exe': 'javac 21.0.2\r\n', 'C:\\bin\\java.exe': 'openjdk 21.0.2 2024-01-16' }));
  assert.deepEqual(r.java, { path: 'C:\\bin\\java.exe', name: 'java', version: 'javac 21.0.2' });
  assert.deepEqual(r.binDirs, []);
});

test('findTools finds a JDK through JAVA_HOME or a vendor folder, newest first, and adds its bin', async () => {
  const m = machine('win32', { 'C:\\jh\\bin\\javac.exe': 'javac 17', 'C:\\jh\\bin\\java.exe': 'openjdk 17' });
  m.env.JAVA_HOME = 'C:\\jh';
  assert.equal((await findTools(m)).java.path, 'C:\\jh\\bin\\java.exe');

  const ok = { 'C:\\PF\\Java\\jdk-21\\bin\\javac.exe': 'javac 21', 'C:\\PF\\Java\\jdk-21\\bin\\java.exe': 'openjdk 21',
    'C:\\PF\\Java\\jdk-8\\bin\\javac.exe': 'javac 8', 'C:\\PF\\Java\\jdk-8\\bin\\java.exe': 'openjdk 8' };
  const v = machine('win32', ok, { glob: (p) => (p === 'C:\\PF\\Java\\jdk*\\bin' ? ['C:\\PF\\Java\\jdk-8\\bin', 'C:\\PF\\Java\\jdk-21\\bin'] : []) });
  v.env.ProgramFiles = 'C:\\PF';
  const r = await findTools(v);
  assert.equal(r.java.version, 'javac 21');
  assert.deepEqual(r.binDirs, ['C:\\PF\\Java\\jdk-21\\bin']);
});

test('findTools ignores a javac with no java beside it, and a java with no javac (a JRE)', async () => {
  assert.equal((await findTools(machine('win32', { 'C:\\bin\\javac.exe': 'javac 21' }))).java, null);
  assert.equal((await findTools(machine('win32', { 'C:\\bin\\java.exe': 'openjdk 21' }))).java, null);
});

/* ----- Rust ----- */
const withRust = { ...tools, rustc: T('C:\\cargo\\bin\\rustc.exe', 'rustc'), cargo: T('C:\\cargo\\bin\\cargo.exe', 'cargo') };

test('runPlan compiles a lone .rs file with rustc into build/, then runs it', () => {
  const r = runPlan('C:\\p\\hello.rs', withRust, 'win32', H);
  assert.equal(r.steps.length, 2);
  assert.equal(r.steps[0].file, 'C:\\cargo\\bin\\rustc.exe');
  assert.deepEqual(r.steps[0].args, ['C:\\p\\hello.rs', '-o', 'build\\hello.exe', '--edition', '2021', '-g']);
  assert.equal(r.steps[0].display, 'rustc "hello.rs" -o "build\\hello.exe" --edition 2021 -g');
  assert.equal(r.steps[1].file, 'C:\\p\\build\\hello.exe');
  assert.equal(r.steps[1].display, 'build\\hello.exe');
  assert.equal(runPlan('/p/hello.rs', withRust, 'linux', H).steps[1].display, './build/hello');
});

test('runPlan runs the nearest Cargo project with cargo run', () => {
  const r = runPlan('C:\\p\\app\\src\\main.rs', withRust, 'win32', H, { cargoToml: 'C:\\p\\app\\Cargo.toml' });
  assert.equal(r.steps.length, 1);
  assert.equal(r.steps[0].file, 'C:\\cargo\\bin\\cargo.exe');
  assert.deepEqual(r.steps[0].args, ['run']);
  assert.equal(r.steps[0].display, 'cargo run');
  assert.equal(r.steps[0].cwd, 'C:\\p\\app');
});

test('runPlan without Rust says how to get it', () => {
  const none = { cc: null, cxx: null, python: null, dotnet: null, java: null, rustc: null, cargo: null, node: null, lua: null, php: null, sqlite: null, binDirs: [] };
  assert.equal(runPlan('C:\\p\\a.rs', none, 'win32', H).error,
    'No Rust compiler found. Install Rust with:\nwinget install Rustlang.Rustup\nOr download it from https://rustup.rs');
  assert.equal(runPlan('/p/a.rs', none, 'darwin', H).error,
    "No Rust compiler found. Install Rust with rustup:\ncurl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y\nOr download it from https://rustup.rs");
  assert.equal(runPlan('/p/a.rs', none, 'linux', H).error, 'No Rust compiler found. Install Rust with rustup\nDownload it from https://rustup.rs');
  assert.match(runPlan('/p/src/main.rs', none, 'linux', H, { cargoToml: '/p/Cargo.toml' }).error, /^No Rust compiler found/);
});

test('installHint and installUrl for Java and Rust', () => {
  assert.equal(installHint('java', 'win32'), 'winget install Microsoft.OpenJDK.21');
  assert.equal(installUrl('java', 'linux'), 'https://adoptium.net');
  assert.equal(installHint('rs', 'win32'), 'winget install Rustlang.Rustup');
  assert.equal(installHint('rs', 'linux'), 'No Rust compiler found. Install Rust with rustup');
  assert.equal(installUrl('rs', 'darwin'), 'https://rustup.rs');
});

test('findTools finds rustc and cargo in ~/.cargo/bin off the PATH and adds it', async () => {
  const m = machine('win32', { 'C:\\Users\\me\\.cargo\\bin\\rustc.exe': 'rustc 1.82.0 (f6e511eec 2024-10-15)', 'C:\\Users\\me\\.cargo\\bin\\cargo.exe': 'cargo 1.82.0' });
  m.env.USERPROFILE = 'C:\\Users\\me';
  const r = await findTools(m);
  assert.deepEqual(r.rustc, { path: 'C:\\Users\\me\\.cargo\\bin\\rustc.exe', name: 'rustc', version: 'rustc 1.82.0 (f6e511eec 2024-10-15)' });
  assert.equal(r.cargo.path, 'C:\\Users\\me\\.cargo\\bin\\cargo.exe');
  assert.deepEqual(r.binDirs, ['C:\\Users\\me\\.cargo\\bin']);
});

test('findTools on linux looks in CARGO_HOME first', async () => {
  const m = machine('linux', { '/opt/cargo/bin/rustc': 'rustc 1.80.0', '/home/me/.cargo/bin/rustc': 'rustc 1.70.0' });
  m.env.CARGO_HOME = '/opt/cargo';
  m.env.HOME = '/home/me';
  const r = await findTools(m);
  assert.equal(r.rustc.version, 'rustc 1.80.0');
  assert.equal(r.cargo, null);
});

test('runPlan runs JavaScript and TypeScript with node', () => {
  const t = { ...tools, node: T('C:\\nodejs\\node.exe', 'node', 'v24.1.0') };
  for (const f of ['app.js', 'app.mjs', 'app.cjs', 'app.ts', 'app.mts', 'app.cts']) {
    const r = runPlan(`C:\\p\\${f}`, t, 'win32', H);
    assert.deepEqual(r.steps, [{ display: `node "${f}"`, file: 'C:\\nodejs\\node.exe', args: [`C:\\p\\${f}`], cwd: 'C:\\p' }]);
  }
});

test('runPlan for JavaScript without node says how to install it', () => {
  assert.match(runPlan('C:\\p\\app.js', tools, 'win32', H).error, /Node\.js wasn't found/);
});

test('runPlan for TypeScript needs Node 22.18 or newer', () => {
  const old = { ...tools, node: T('C:\\nodejs\\node.exe', 'node', 'v20.11.0') };
  assert.match(runPlan('C:\\p\\app.ts', old, 'win32', H).error, /needs Node 22\.18 or newer\.\nUpdate with:\nwinget install OpenJS\.NodeJS\.LTS/);
  assert.ok(runPlan('C:\\p\\app.js', old, 'win32', H).steps);
});

test('runPlan runs Lua, PHP and SQL in one step each', () => {
  const t = { ...tools, lua: T('C:\\lua\\lua54.exe', 'lua54', 'Lua 5.4.6'), php: T('C:\\php\\php.exe', 'php'), sqlite: T('C:\\sq\\sqlite3.exe', 'sqlite3') };
  assert.deepEqual(runPlan('C:\\p\\game.lua', t, 'win32', H).steps, [{ display: 'lua54 "game.lua"', file: 'C:\\lua\\lua54.exe', args: ['C:\\p\\game.lua'], cwd: 'C:\\p' }]);
  assert.deepEqual(runPlan('C:\\p\\index.php', t, 'win32', H).steps, [{ display: 'php "index.php"', file: 'C:\\php\\php.exe', args: ['C:\\p\\index.php'], cwd: 'C:\\p' }]);
  assert.deepEqual(runPlan('C:\\p\\my data.sql', t, 'win32', H).steps, [{ display: `sqlite3 -bail -box :memory: '.read "my data.sql"'`, file: 'C:\\sq\\sqlite3.exe', args: ['-bail', '-box', ':memory:', '.read "my data.sql"'], cwd: 'C:\\p' }]);
});

test('runPlan for Lua, PHP and SQL without the tool says how to install it', () => {
  assert.match(runPlan('C:\\p\\a.lua', tools, 'win32', H).error, /^Lua wasn't found\. Install it with:\nwinget install DEVCOM\.Lua/);
  assert.match(runPlan('C:\\p\\a.php', tools, 'win32', H).error, /^PHP wasn't found\. Install it with:\nwinget install PHP\.PHP\.8\.5/);
  assert.match(runPlan('C:\\p\\a.sql', tools, 'win32', H).error, /^SQLite wasn't found\. Install it with:\nwinget install SQLite\.SQLite/);
});

test('runPlan runs Go, Ruby, Dart, Zig, Scala, Elixir, Haskell, R, Perl and Groovy files in one step', () => {
  const t = {
    ...tools, go: T('C:\\go\\go.exe', 'go'), ruby: T('C:\\rb\\ruby.exe', 'ruby'), dart: T('C:\\d\\dart.exe', 'dart'), zig: T('C:\\z\\zig.exe', 'zig'),
    scala: T('C:\\s\\scala-cli.exe', 'scala-cli'), elixir: T('/usr/bin/elixir', 'elixir'), runghc: T('C:\\g\\runghc.exe', 'runghc'),
    rscript: T('C:\\R\\Rscript.exe', 'Rscript'), perl: T('C:\\pl\\perl.exe', 'perl'), groovy: T('/usr/bin/groovy', 'groovy'),
  };
  const one = (file, platform = 'win32') => runPlan(file, t, platform, H).steps;
  assert.deepEqual(one('C:\\p\\main.go'), [{ display: 'go run "main.go"', file: 'C:\\go\\go.exe', args: ['run', 'C:\\p\\main.go'], cwd: 'C:\\p' }]);
  assert.deepEqual(one('C:\\p\\app.rb'), [{ display: 'ruby "app.rb"', file: 'C:\\rb\\ruby.exe', args: ['C:\\p\\app.rb'], cwd: 'C:\\p' }]);
  assert.equal(one('C:\\p\\a.dart')[0].display, 'dart run "a.dart"');
  assert.equal(one('C:\\p\\a.zig')[0].display, 'zig run "a.zig"');
  assert.equal(one('C:\\p\\A.scala')[0].display, 'scala-cli run "A.scala"');
  assert.equal(one('C:\\p\\w.sc')[0].display, 'scala-cli run "w.sc"');
  assert.deepEqual(one('/p/mix.exs', 'linux'), [{ display: 'elixir "mix.exs"', file: '/usr/bin/elixir', args: ['/p/mix.exs'], cwd: '/p' }]);
  assert.equal(one('C:\\p\\Main.hs')[0].display, 'runghc "Main.hs"');
  assert.equal(one('C:\\p\\plot.R')[0].display, 'Rscript "plot.R"');
  assert.equal(one('C:\\p\\x.pl')[0].display, 'perl "x.pl"');
  assert.equal(one('/p/a.groovy', 'linux')[0].display, 'groovy "a.groovy"');
});

test('runPlan builds Kotlin into a jar for java, and runs .kts as a script', () => {
  const t = { ...tools, kotlinc: T('/opt/kotlinc/bin/kotlinc', 'kotlinc'), java: T('/usr/bin/java', 'java', 'javac 21') };
  assert.deepEqual(runPlan('/p/Main.kt', t, 'linux', H).steps, [
    { display: 'kotlinc "Main.kt" -include-runtime -d "build/Main.jar"', file: '/opt/kotlinc/bin/kotlinc', args: ['/p/Main.kt', '-include-runtime', '-d', 'build/Main.jar'], cwd: '/p' },
    { display: 'java -jar "build/Main.jar"', file: '/usr/bin/java', args: ['-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '-jar', 'build/Main.jar'], cwd: '/p' },
  ]);
  assert.equal(runPlan('/p/build.kts', t, 'linux', H).steps[0].display, 'kotlinc -script "build.kts"');
  assert.match(runPlan('/p/Main.kt', { ...t, java: null }, 'linux', H).error, /^No Java JDK found/);
});

test('runPlan compiles Swift, then runs the program', () => {
  const r = runPlan('C:\\p\\hi.swift', { ...tools, swiftc: T('C:\\sw\\swiftc.exe', 'swiftc') }, 'win32', H);
  assert.deepEqual(r.steps.map(s => s.display), ['swiftc "hi.swift" -o "build\\hi.exe"', 'build\\hi.exe']);
  assert.deepEqual(r.steps[0].args, ['C:\\p\\hi.swift', '-o', 'build\\hi.exe']);
});

test('runPlan runs a Windows .bat tool through cmd.exe, and refuses paths cmd would expand', () => {
  const t = { ...tools, elixir: T('C:\\Program Files\\Elixir\\bin\\elixir.bat', 'elixir') };
  assert.deepEqual(runPlan('C:\\my code\\a.exs', t, 'win32', H).steps, [
    { display: 'elixir "a.exs"', file: '"C:\\Program Files\\Elixir\\bin\\elixir.bat" "C:\\my code\\a.exs"', args: [], cwd: 'C:\\my code', shell: true },
  ]);
  assert.match(runPlan('C:\\100%\\a.exs', t, 'win32', H).error, /%/);
});

test("runPlan without the new languages' tools says how to get them", () => {
  assert.equal(runPlan('C:\\p\\a.go', tools, 'win32', H).error, "Go wasn't found. Install it with:\nwinget install GoLang.Go\nOr download it from https://go.dev/dl/");
  assert.equal(runPlan('/p/a.go', tools, 'darwin', H).error, "Go wasn't found. Install it with:\nbrew install go\nOr download it from https://go.dev/dl/");
  assert.match(runPlan('C:\\p\\a.rb', tools, 'win32', H).error, /^Ruby wasn't found\. Install it with:\nwinget install RubyInstallerTeam\.Ruby/);
  assert.equal(runPlan('C:\\p\\a.kt', tools, 'win32', H).error, "Kotlin wasn't found.\nDownload it from https://kotlinlang.org/docs/command-line.html");
  for (const f of ['a.swift', 'a.dart', 'a.zig', 'a.scala', 'a.ex', 'a.hs', 'a.r', 'a.pl', 'a.groovy']) {
    assert.match(runPlan('C:\\p\\' + f, tools, 'win32', H).error, /wasn't found\.[\s\S]*https:\/\//, f);
  }
});

test('findTools finds go by `go version`, R off the PATH and batch-file launchers on Windows', async () => {
  const m = machine('win32', {
    'C:\\bin\\go.exe': 'go version go1.24.0 windows/amd64',
    'C:\\Program Files\\R\\R-4.5.1\\bin\\Rscript.exe': 'Rscript (R) version 4.5.1',
    'C:\\bin\\kotlinc.bat': '',
  }, { glob: (p) => (p.includes('R-*') ? ['C:\\Program Files\\R\\R-4.5.1\\bin'] : []) });
  const r = await findTools(m);
  assert.equal(r.go.version, 'go version go1.24.0 windows/amd64');
  assert.ok(m.calls.some(c => c[0] === 'C:\\bin\\go.exe' && c[1] === 'version'));
  assert.equal(r.rscript.path, 'C:\\Program Files\\R\\R-4.5.1\\bin\\Rscript.exe');
  assert.deepEqual(r.kotlinc, { path: 'C:\\bin\\kotlinc.bat', name: 'kotlinc', version: '' });
  assert.ok(r.binDirs.includes('C:\\Program Files\\R\\R-4.5.1\\bin'));
});

// Shell scripts: bash, zsh, PowerShell and batch files.
const GIT_BASH = 'C:\\Program Files\\Git\\bin\\bash.exe';
const WSL_BASH = 'C:\\Windows\\System32\\bash.exe';

test('findTools picks Git Bash on Windows over WSL bash', async () => {
  const r = await findTools(machine('win32', { [GIT_BASH]: 'GNU bash, version 5.2.37(1)-release', [WSL_BASH]: 'GNU bash, version 5.1' }));
  assert.deepEqual(r.bash, { path: GIT_BASH, name: 'bash', version: 'GNU bash, version 5.2.37(1)-release' });
  assert.deepEqual(r.binDirs, ['C:\\Program Files\\Git\\bin']);
});

test('findTools finds Git Bash through where git, and prefers a PATH bash to the WindowsApps WSL alias', async () => {
  const viaGit = await findTools(machine('win32', { 'where.exe': 'D:\\Tools\\Git\\cmd\\git.exe\r\nD:\\Tools\\Git\\mingw64\\bin\\git.exe\r\n', 'D:\\Tools\\Git\\bin\\bash.exe': 'GNU bash 5' }));
  assert.equal(viaGit.bash.path, 'D:\\Tools\\Git\\bin\\bash.exe');
  const apps = 'C:\\Users\\me\\AppData\\Local\\Microsoft\\WindowsApps';
  const onPath = await findTools(machine('win32', { [apps + '\\bash.exe']: 'GNU bash 5', 'C:\\bin\\bash.exe': 'GNU bash 5.2' }, { pathValue: `${apps};C:\\bin` }));
  assert.equal(onPath.bash.path, 'C:\\bin\\bash.exe');
});

test('findTools falls back to WSL bash only when nothing else exists, and finds nothing otherwise', async () => {
  assert.equal((await findTools(machine('win32', { [WSL_BASH]: 'GNU bash 5.1' }))).bash.path, WSL_BASH);
  const r = await findTools(machine('win32', {}));
  assert.deepEqual([r.bash, r.zsh, r.pwsh], [null, null, null]);
});

test('findTools finds PowerShell 7, else Windows PowerShell with its own version command', async () => {
  const sys = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
  const both = await findTools(machine('win32', { 'C:\\bin\\pwsh.exe': 'PowerShell 7.5.0', [sys]: '5.1.26100.1' }));
  assert.deepEqual(both.pwsh, { path: 'C:\\bin\\pwsh.exe', name: 'pwsh', version: 'PowerShell 7.5.0' });
  const m = machine('win32', { [sys]: '5.1.26100.1\r\n' });
  const only = await findTools(m);
  assert.deepEqual(only.pwsh, { path: sys, name: 'powershell', version: '5.1.26100.1' });
  assert.ok(m.calls.some(c => c[0] === sys && c[1] === '-NoProfile' && c[2] === '-Command'));
  const seven = await findTools(machine('win32', { 'C:\\Program Files\\PowerShell\\7\\pwsh.exe': 'PowerShell 7.4.6' }));
  assert.equal(seven.pwsh.name, 'pwsh');
  assert.deepEqual(seven.binDirs, ['C:\\Program Files\\PowerShell\\7']);
});

test('findTools finds bash, zsh and pwsh on macOS and Linux, and never uses powershell.exe there', async () => {
  const r = await findTools(machine('linux', { '/usr/bin/bash': 'GNU bash 5.2', '/bin/zsh': 'zsh 5.9', '/usr/bin/pwsh': 'PowerShell 7.5.0' }));
  assert.equal(r.bash.path, '/usr/bin/bash');
  assert.equal(r.zsh.path, '/bin/zsh');
  assert.equal(r.pwsh.name, 'pwsh');
  assert.equal((await findTools(machine('darwin', { '/bin/bash': 'GNU bash 3.2' }))).bash.path, '/bin/bash');
  assert.equal((await findTools(machine('linux', { '/usr/bin/powershell': '5.1' }))).pwsh, null);
});

test('runPlan runs .sh and .bash with bash from the script folder', () => {
  const t = { ...tools, bash: T(GIT_BASH, 'bash') };
  assert.deepEqual(runPlan('C:\\my code\\build.sh', t, 'win32', H).steps, [{ display: 'bash "build.sh"', file: GIT_BASH, args: ['C:\\my code\\build.sh'], cwd: 'C:\\my code' }]);
  assert.deepEqual(runPlan('/p/a.bash', { ...tools, bash: T('/bin/bash', 'bash') }, 'linux', H).steps, [{ display: 'bash "a.bash"', file: '/bin/bash', args: ['/p/a.bash'], cwd: '/p' }]);
});

test('runPlan passes WSL bash a relative path, since it cannot read a Windows one', () => {
  const t = { ...tools, bash: T(WSL_BASH, 'bash') };
  assert.deepEqual(runPlan('C:\\p\\a.sh', t, 'win32', H).steps[0].args, ['./a.sh']);
});

test('runPlan runs .zsh with zsh, and says how to get bash, zsh and PowerShell when missing', () => {
  assert.deepEqual(runPlan('/p/a.zsh', { ...tools, zsh: T('/bin/zsh', 'zsh') }, 'darwin', H).steps, [{ display: 'zsh "a.zsh"', file: '/bin/zsh', args: ['/p/a.zsh'], cwd: '/p' }]);
  assert.equal(runPlan('/p/a.zsh', { ...tools, bash: T('/bin/bash', 'bash') }, 'darwin', H).error, "zsh wasn't found. Install it with:\nbrew install zsh\nOr download it from https://www.zsh.org/");
  assert.match(runPlan('C:\\p\\a.sh', tools, 'win32', H).error, /^Bash wasn't found\. Git for Windows includes it; install it with:\nwinget install Git\.Git/);
  assert.match(runPlan('/p/a.sh', tools, 'linux', H).error, /^Bash wasn't found\. Install it with your package manager/);
  assert.match(runPlan('C:\\p\\a.ps1', tools, 'win32', H).error, /^PowerShell wasn't found\. Install it with:\nwinget install Microsoft\.PowerShell/);
});

test('runPlan runs .ps1 with -NoProfile -ExecutionPolicy Bypass -File', () => {
  const flags = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File'];
  const ps = T('C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe', 'powershell');
  assert.deepEqual(runPlan('C:\\my code\\deploy.ps1', { ...tools, pwsh: ps }, 'win32', H).steps, [
    { display: 'powershell -NoProfile -ExecutionPolicy Bypass -File "deploy.ps1"', file: ps.path, args: [...flags, 'C:\\my code\\deploy.ps1'], cwd: 'C:\\my code' },
  ]);
  const r = runPlan('/p/x.PS1', { ...tools, pwsh: T('/usr/bin/pwsh', 'pwsh') }, 'linux', H);
  assert.equal(r.steps[0].display, 'pwsh -NoProfile -ExecutionPolicy Bypass -File "x.PS1"');
  assert.deepEqual(r.steps[0].args, [...flags, '/p/x.PS1']);
});

test('runPlan runs .bat and .cmd through cmd.exe on Windows only', () => {
  assert.deepEqual(runPlan('C:\\my code\\a.bat', tools, 'win32', H).steps, [
    { display: 'cmd /d /c "a.bat"', file: '"C:\\my code\\a.bat"', args: [], cwd: 'C:\\my code', shell: true },
  ]);
  assert.equal(runPlan('C:\\p\\B.CMD', tools, 'win32', H).steps[0].shell, true);
  assert.match(runPlan('C:\\100%\\a.bat', tools, 'win32', H).error, /%/);
  for (const platform of ['linux', 'darwin']) assert.match(runPlan('/p/a.bat', tools, platform, H).error, /^Batch files \(\.bat, \.cmd\) only run on Windows/);
});

test('install hints for bash, zsh and PowerShell, and the tools list may run their commands', () => {
  assert.equal(installCmd('sh', 'win32'), 'winget install Git.Git');
  assert.equal(installCmd('ps', 'win32'), 'winget install Microsoft.PowerShell');
  assert.equal(installCmd('ps', 'darwin'), 'brew install --cask powershell');
  assert.equal(installCmd('zsh', 'linux'), null);
  assert.equal(installUrl('ps', 'linux'), 'https://learn.microsoft.com/powershell/scripting/install/installing-powershell');
  assert.match(installHint('zsh', 'linux'), /^zsh wasn't found/);
  assert.ok(require('../src/main/toolchains').LANG_KINDS.includes('sh'));
});

// Real programs: a .sh, .ps1 and .bat run through runPlan and runSteps, from a folder with a space in its name.
test('runSteps runs a real .sh, .ps1 and .bat plan, streams the output and reports the exit code', async (t) => {
  const { spawn, spawnSync } = require('node:child_process');
  const win = process.platform === 'win32';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze shell '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const works = (cmd, args) => { try { return spawnSync(cmd, args, { stdio: 'ignore' }).status === 0; } catch { return false; } };
  const bash = win ? GIT_BASH : '/bin/bash';
  const pwshName = works('pwsh', ['-NoProfile', '-Command', '1']) ? 'pwsh' : win ? 'powershell' : null;
  const ran = async (file, tl) => {
    const plan = runPlan(file, tl, process.platform, H);
    assert.ok(plan.steps, plan.error);
    let out = '', code;
    await new Promise((res) => runSteps(plan.steps, { spawn, env: process.env, onStart: () => {}, onData: (s) => { out += s; }, onChild: () => {}, onDone: (c) => { code = c; res(); } }));
    return { out, code };
  };
  if (fs.existsSync(bash)) {
    const f = path.join(dir, 'a.sh');
    fs.writeFileSync(f, 'echo "hello from $(basename "$0")"; echo "in $(basename "$(pwd)")"; exit 3\n');
    const { out, code } = await ran(f, { ...tools, bash: T(bash, 'bash') });
    assert.match(out, /hello from a\.sh/);
    assert.match(out, /in breeze shell /);
    assert.equal(code, 3);
  }
  if (pwshName) {
    const f = path.join(dir, 'a.ps1');
    fs.writeFileSync(f, 'Write-Output "ps hello"\r\nWrite-Output ("in " + (Split-Path -Leaf (Get-Location)))\r\nexit 4\r\n');
    const { out, code } = await ran(f, { ...tools, pwsh: T(pwshName, pwshName) });
    assert.match(out, /ps hello/);
    assert.match(out, /in breeze shell /);
    assert.equal(code, 4);
  }
  if (win) {
    const f = path.join(dir, 'a.bat');
    fs.writeFileSync(f, '@echo off\r\necho bat hello\r\necho in %CD%\r\nexit /b 5\r\n');
    const { out, code } = await ran(f, tools);
    assert.match(out, /bat hello/);
    assert.ok(out.includes(dir));
    assert.equal(code, 5);
  }
});

// WinLibs GCC 16's collect2 passes its own install paths to ld unquoted, so a gcc under a folder with a space
// ("C:\Users\Dell NB\...") can't link anything. Pointing GCC_EXEC_PREFIX at the 8.3 short path of lib\gcc fixes it.
const shortPathRun = (m, answer) => {
  const run = m.run;
  m.run = async (file, args) => file === 'powershell.exe' && args.join(' ').includes('ShortPath')
    ? (m.calls.push([file, ...args]), { code: 0, stdout: answer })
    : run(file, args);
  return m;
};

test('findTools gives gcc in a folder with a space a short GCC_EXEC_PREFIX', async () => {
  const d = 'C:\\Users\\Dell NB\\mingw64\\bin';
  const m = shortPathRun(machine('win32', { [d + '\\gcc.exe']: 'gcc 16', [d + '\\g++.exe']: 'g++ 16', 'C:\\Users\\Dell NB\\mingw64\\lib\\gcc': '' }),
    'C:\\Users\\DELLNB~1\\mingw64\\lib\\gcc\r\n');
  m.pathValue = d;
  const r = await findTools(m);
  assert.deepEqual(r.cc.env, { GCC_EXEC_PREFIX: 'C:/Users/DELLNB~1/mingw64/lib/gcc/' });
  assert.deepEqual(r.cxx.env, r.cc.env);
  assert.ok(m.calls.some(c => c[0] === 'powershell.exe' && c.join(' ').includes("GetFolder('C:\\Users\\Dell NB\\mingw64\\lib\\gcc')")));
});

test('findTools leaves gcc alone without a space, or when no short name exists', async () => {
  const plain = shortPathRun(machine('win32', { 'C:\\bin\\gcc.exe': 'gcc 1', 'C:\\bin\\g++.exe': 'g++ 1', 'C:\\lib\\gcc': '' }), 'C:\\lib\\gcc');
  assert.equal((await findTools(plain)).cc.env, undefined);
  assert.ok(!plain.calls.some(c => c[0] === 'powershell.exe'));
  const d = 'C:\\a b\\bin';
  const m = shortPathRun(machine('win32', { [d + '\\gcc.exe']: 'gcc 1', 'C:\\a b\\lib\\gcc': '' }), 'C:\\a b\\lib\\gcc\n');
  m.pathValue = d;
  assert.equal((await findTools(m)).cc.env, undefined); // 8.3 names turned off on that drive: nothing to gain
});

test('runPlan and debugPlan build C with the compiler env', () => {
  const env = { GCC_EXEC_PREFIX: 'C:/S~1/lib/gcc/' };
  const t = { ...tools, cc: { ...tools.cc, env }, cxx: { ...tools.cxx, env } };
  assert.deepEqual(runPlan('C:\\p\\a.c', t, 'win32', H).steps[0].env, env);
  assert.deepEqual(runPlan('C:\\p\\a.cpp', t, 'win32', H).steps[0].env, env);
  assert.equal(runPlan('C:\\p\\a.c', tools, 'win32', H).steps[0].env, undefined);
  const { debugPlan } = require('../src/main/toolchains');
  const hd = { stdioHeader: H, debugHeader: 'C:\\app\\runtime\\breeze_debug.h' };
  assert.deepEqual(debugPlan('C:\\p\\a.c', t, 'win32', hd).steps[0].env, env);
  assert.deepEqual(debugPlan('C:\\p\\a.rs', { ...t, rustc: T('C:\\r\\rustc.exe', 'rustc') }, 'win32', hd).steps[0].env, env);
});

test('looking for tools again keeps nobody waiting, and after an install no older answer comes back', async () => {
  const looks = [], saved = [];
  const found = remembered(() => new Promise((done, fail) => looks.push({ done, fail })), () => 'kept', x => saved.push(x));
  assert.equal(await found.get(), 'kept');
  const again = found.get(true);
  assert.equal(await found.get(), 'kept'); // while it looks
  looks[0].done('new');
  assert.equal(await again, 'new');
  assert.equal(await found.get(), 'new');
  // The look under way when something is installed knows nothing of it.
  const before = found.get(true);
  found.forget();
  const after = found.get();
  looks[1].done('old');
  await before;
  looks[2].done('installed');
  assert.deepEqual([await after, await found.get(), saved], ['installed', 'installed', ['new', 'installed']]);
  // A look that failed isn't kept: a later one tries again, and a failed second look leaves the answer there was.
  found.forget();
  const bad = found.get();
  looks[3].fail(new Error('no'));
  await assert.rejects(bad);
  const retry = found.get();
  looks[4].done('back');
  assert.equal(await retry, 'back');
  const worse = found.get(true);
  looks[5].fail(new Error('no'));
  await assert.rejects(worse);
  assert.equal(await found.get(), 'back');
});

test('onDisk finds files and folders by their folder\'s listing, in any case on Windows', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-disk-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'Node.exe'), '');
  fs.mkdirSync(path.join(dir, 'bin'));
  assert.ok(onDisk(path.join(dir, 'Node.exe')));
  assert.ok(onDisk(path.join(dir, 'bin')));
  assert.equal(onDisk(path.join(dir, 'node.EXE')), fs.existsSync(path.join(dir, 'node.EXE')));
  assert.ok(!onDisk(path.join(dir, 'python.exe')));
  assert.ok(!onDisk(path.join(dir, 'gone', 'python.exe'))); // no such folder
  assert.ok(!onDisk(path.join(dir, 'Node.exe', 'x'))); // a file is no folder
});
