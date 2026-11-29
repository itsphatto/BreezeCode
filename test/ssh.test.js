// SSH (src/main/ssh.ts, sshaskpass.ts): what the page sends is checked before ssh sees it, ssh gets an argument
// array with nothing that reads as an option, forwards bind 127.0.0.1 only, host keys are asked about (never
// skipped), and every forward ends with the app.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const ssh = require('../src/main/ssh');
const { windowsArgs, promptFrom } = require('../src/main/sshaskpass');

const main = fs.readFileSync(path.join(__dirname, '../src/main/main.ts'), 'utf8');
const preload = fs.readFileSync(path.join(__dirname, '../src/main/preload.ts'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '../src/renderer/breeze.html'), 'utf8');
const exists = () => true;
const host = (o = {}) => {
  const r = ssh.validHost({ name: 'Box', user: 'dev', host: 'example.com', port: 2222, ...o }, { exists });
  assert.ok(r.ok, r.error);
  return r.value;
};

test('hosts: good ones pass and come back normalized', () => {
  const h = host({ name: '  Box  ', identity: '~/.ssh/id_ed25519' });
  assert.equal(h.name, 'Box');
  assert.equal(h.port, 2222);
  assert.match(h.id, /^[a-f0-9]{16}$/);
  assert.equal(h.identity, path.resolve(path.join(os.homedir(), '.ssh/id_ed25519')));
  assert.equal(ssh.validHost({ name: 'a', host: '10.0.0.5' }, { exists }).value.port, 22);
  assert.ok(ssh.validHost({ name: 'a', host: 'fe80::1' }, { exists }).ok);
  assert.ok(ssh.validHost({ name: 'a', host: 'my_alias' }, { exists }).ok);
  assert.ok(ssh.validHost({ name: 'a', host: 'h', user: 'CORP\\me' }, { exists }).ok);
  assert.equal(ssh.validHost({ name: 'a', host: 'h', id: 'abcdef0123456789' }, { exists }).value.id, 'abcdef0123456789');
});

test('hosts: anything that could become an ssh option, or is malformed, is refused', () => {
  const bad = [
    { host: '-oProxyCommand=calc' }, { host: '-p' }, { host: 'a b' }, { host: 'a;b' }, { host: 'user@host' }, { host: '' },
    { host: 'a'.repeat(254) }, { host: '1:2:zz' }, { host: 'h\nx' },
    { user: '-oProxyCommand=calc' }, { user: 'a b' }, { user: 'a"b' }, { user: 'x'.repeat(65) },
    { port: 0 }, { port: 65536 }, { port: -22 }, { port: 22.5 }, { port: '22; rm' }, { port: '-1' }, { port: 'abc' },
    { identity: '-oProxyCommand=calc' }, { identity: 'relative/key' }, { identity: '/k\ney' },
    { name: '' }, { name: 'x'.repeat(61) }, { name: 'a\u0007' },
  ];
  for (const b of bad) assert.equal(ssh.validHost({ name: 'Box', host: 'example.com', ...b }, { exists }).ok, false, JSON.stringify(b));
  assert.equal(ssh.validIdentity('/no/such/key', os.homedir(), () => false).ok, false);
});

test('ports: 1 to 65535 only, numbers or digit strings', () => {
  for (const p of [1, 22, 65535, '8080', ' 443 ']) assert.ok(ssh.validPort(p).ok, String(p));
  for (const p of [0, 65536, NaN, Infinity, '1e3', '0x50', '', null, undefined, '123456', 3.5]) assert.equal(ssh.validPort(p).ok, false, String(p));
});

test('saved hosts are checked again when read back', () => {
  const good = host();
  const list = ssh.loadHosts([good, { ...good }, { name: 'x', host: '-oProxyCommand=calc' }, 'junk', null]);
  assert.deepEqual(list, [good]);
  assert.deepEqual(ssh.loadHosts('nope'), []);
});

test('terminal args: a tty, host keys asked about, destination after --', () => {
  const h = host({ identity: '/keys/id' });
  const a = ssh.terminalArgs(h);
  assert.equal(a[0], '-tt');
  assert.deepEqual(a.slice(-2), ['--', 'example.com']);
  assert.ok(a.join(' ').includes('-o StrictHostKeyChecking=ask'));
  assert.ok(!a.some(x => /StrictHostKeyChecking=(no|off|accept-new)|UserKnownHostsFile=\/dev\/null|NUL/i.test(x)));
  assert.deepEqual(a.slice(a.indexOf('-l'), a.indexOf('-l') + 2), ['-l', 'dev']);
  assert.deepEqual(a.slice(a.indexOf('-p'), a.indexOf('-p') + 2), ['-p', '2222']);
  assert.equal(a[a.indexOf('-i') + 1], path.resolve('/keys/id'));
  assert.ok(!ssh.terminalArgs(host({ user: '' })).includes('-l'));
});

test('forward args: no shell, no command, 127.0.0.1 only, quits if it cannot listen', () => {
  const a = ssh.forwardArgs(host(), 8080, 3000);
  assert.ok(a.includes('-N') && a.includes('-T'));
  assert.equal(a[a.indexOf('-L') + 1], '127.0.0.1:8080:localhost:3000');
  assert.equal(a.filter(x => x === '-L').length, 1);
  assert.ok(a.join(' ').includes('ExitOnForwardFailure=yes'));
  assert.ok(a.join(' ').includes('GatewayPorts=no'));
  assert.ok(a.join(' ').includes('StrictHostKeyChecking=ask'));
  assert.deepEqual(a.slice(-2), ['--', 'example.com']);
  assert.equal(ssh.forwardSpec(1, 65535), '127.0.0.1:1:localhost:65535');
});

test('ssh program: Windows uses its own OpenSSH by full path', () => {
  assert.equal(ssh.sshProgram('win32', { SystemRoot: 'C:\\Windows' }, () => true), 'C:\\Windows\\System32\\OpenSSH\\ssh.exe');
  assert.equal(ssh.sshProgram('win32', {}, () => false), 'ssh.exe');
  assert.equal(ssh.sshProgram('linux', {}, () => true), 'ssh');
});

test('ssh questions are told apart', () => {
  assert.equal(ssh.askKind("The authenticity of host 'x' can't be established.\nED25519 key fingerprint is SHA256:abc/+d.\nAre you sure you want to continue connecting (yes/no/[fingerprint])? "), 'confirm');
  assert.equal(ssh.askKind('Are you sure you want to continue connecting (yes/no)? '), 'confirm');
  assert.equal(ssh.askKind("Please type 'yes', 'no' or the fingerprint: "), 'retry');
  assert.equal(ssh.askKind('(dev@example.com) Password:'), 'secret');
  assert.equal(ssh.askKind("Enter passphrase for key '/k': "), 'secret');
});

test('askpass reads the exact question from a Windows command line', () => {
  const prompt = "The authenticity of host '[127.0.0.1]:2222' can't be established.\nkey SHA256:a/b+c//d.\nAre you sure (yes/no/[fingerprint])? ";
  const line = `"C:\\Program Files\\Breeze Code\\Breeze Code.exe" "${prompt}"\r\n`;
  assert.equal(promptFrom(['exe', 'ignored'], 'win32', 'C:\\work', line), prompt);
  assert.deepEqual(windowsArgs('a "b c" d\\\\"e f"\\"g'), ['a', 'b c', 'd\\e f"g']);
  assert.deepEqual(windowsArgs('"x\\\\" y'), ['x\\', 'y']);
  assert.deepEqual(windowsArgs('"say ""hi"""'), ['say "hi"']);
  // Without the raw line: Node's resolved argv[1] with the folder taken off.
  assert.equal(promptFrom(['exe', 'C:\\work\\Password:'], 'win32', 'C:\\work', null), 'Password:');
  // macOS and Linux: the sh wrapper passes it as argv[2], untouched.
  assert.equal(promptFrom(['node', '/data/askpass.js', 'a/b\nc'], 'linux', '/', null), 'a/b\nc');
});

test('askpass helper does nothing unless ssh started it for Breeze', () => {
  const src = fs.readFileSync(path.join(__dirname, '../src/main/sshaskpass.ts'), 'utf8');
  assert.match(src, /BREEZE_ASKPASS_EXEC === process\.execPath\) \{/);
  assert.ok(!/\.cmd|cmd\.exe|shell:\s*true/.test(src.replace(/^\/\/.*$/gm, '')), 'no cmd.exe between the server\'s question and a program');
});

test('askpass bridge: unknown tokens get nothing, cancel stops the repeats, confirm answers only yes or no', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-ssh-'));
  const asked = [];
  let reply = 'yes';
  const bridge = new ssh.AskpassBridge({ dir, exec: process.execPath, helper: path.join(__dirname, '../src/main/sshaskpass.js'), ask: async q => { asked.push(q); return reply; } });
  try {
    const { env, token } = await bridge.env('Box');
    assert.equal(env.SSH_ASKPASS_REQUIRE, 'force');
    assert.equal(env.BREEZE_ASKPASS_TOKEN, token);
    assert.ok(fs.existsSync(path.join(dir, 'askpass.js')));
    if (process.platform === 'win32') assert.equal(env.SSH_ASKPASS, process.execPath);
    else assert.equal(env.SSH_ASKPASS, path.join(dir, 'askpass.sh'));
    assert.equal(await bridge.answer({ token: 'wrong', prompt: 'Password:' }), null);
    assert.equal(asked.length, 0);
    assert.equal(await bridge.answer({ token, prompt: 'Continue (yes/no/[fingerprint])? ' }), 'yes');
    assert.equal(asked[0].kind, 'confirm');
    assert.equal(asked[0].label, 'Box');
    reply = 'yes; rm -rf /';
    assert.equal(await bridge.answer({ token, prompt: 'Continue (yes/no)? ' }), 'no');
    assert.equal(await bridge.answer({ token, prompt: "Please type 'yes', 'no' or the fingerprint: " }), 'no');
    reply = 'hunter2';
    assert.equal(await bridge.answer({ token, prompt: 'Password:' }), 'hunter2');
    reply = null;
    const n = asked.length;
    assert.equal(await bridge.answer({ token, prompt: 'Password:' }), null);
    assert.equal(await bridge.answer({ token, prompt: 'Password:' }), null);
    assert.equal(asked.length, n + 1, 'after a cancel ssh is refused without asking again');
    bridge.release(token);
    assert.equal(await bridge.answer({ token, prompt: 'Password:' }), null);
  } finally {
    bridge.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('askpass helper answers ssh through the pipe, end to end', { skip: process.platform !== 'win32' && process.platform !== 'linux' && process.platform !== 'darwin' }, async () => {
  const { spawn } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-ssh-'));
  const bridge = new ssh.AskpassBridge({ dir, exec: process.execPath, helper: path.join(__dirname, '../src/main/sshaskpass.js'), ask: async q => (q.kind === 'secret' ? `got:${q.prompt}` : null) });
  try {
    const { env } = await bridge.env('Box');
    // As ssh would start it: SSH_ASKPASS with the question as its one argument, never through a shell.
    const prompt = '(dev@h) Password: & echo pwned "x"';
    const child = spawn(env.SSH_ASKPASS, [prompt], { env: { ...process.env, ...env }, shell: false, windowsHide: true });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    const code = await new Promise(res => child.on('close', res));
    assert.equal(code, 0);
    assert.equal(out, `got:${prompt}\n`);
  } finally {
    bridge.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// A stand-in for ssh: records how it was started and whether it was killed.
function fakeSpawn() {
  const calls = [];
  const spawnFn = (cmd, args, opts) => {
    const c = new EventEmitter();
    c.stderr = new EventEmitter(); c.stderr.setEncoding = () => {};
    c.exitCode = null; c.signalCode = null; c.killed = false;
    c.kill = () => { c.killed = true; c.signalCode = 'SIGTERM'; return true; };
    calls.push({ cmd, args, opts, child: c });
    return c;
  };
  return { calls, spawnFn };
}

test('tunnels: start with an args array and no shell, refuse busy ports, stop kills ssh', async () => {
  const { calls, spawnFn } = fakeSpawn();
  const busy = new Set([9000]);
  const events = [];
  const released = [];
  const m = new ssh.TunnelManager({
    spawn: spawnFn, program: 'ssh', changed: l => events.push(l),
    env: async () => ({ env: { SSH_ASKPASS_REQUIRE: 'force' }, token: 't1' }), release: t => released.push(t),
    probe: async p => busy.has(p), baseEnv: {},
  });
  const h = host();
  assert.match((await m.start(h, 0, 80)).error, /Local port/);
  assert.match((await m.start(h, 80, 70000)).error, /Remote port/);
  assert.match((await m.start(h, 9000, 80)).error, /already using port 9000/);
  const r = await m.start(h, '8080', 3000);
  assert.equal(r.tunnel.url, 'http://127.0.0.1:8080/');
  assert.equal(r.tunnel.state, 'starting');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].opts.shell, false);
  assert.ok(Array.isArray(calls[0].args));
  assert.equal(calls[0].args[calls[0].args.indexOf('-L') + 1], '127.0.0.1:8080:localhost:3000');
  assert.equal(calls[0].opts.env.SSH_ASKPASS_REQUIRE, 'force');
  assert.match((await m.start(h, 8080, 1)).error, /already forwarded/);
  busy.add(8080); // ssh is listening now
  await new Promise(res => setTimeout(res, 450));
  assert.equal(m.list()[0].state, 'open');
  m.stop(r.tunnel.id);
  assert.equal(calls[0].child.killed, true);
  assert.deepEqual(m.list(), []);
  assert.deepEqual(released, ['t1']);
});

test('tunnels: an ssh that exits is marked failed with its last error line', async () => {
  const { calls, spawnFn } = fakeSpawn();
  const m = new ssh.TunnelManager({ spawn: spawnFn, program: 'ssh', changed: () => {}, env: async () => ({ env: {}, token: 't' }), probe: async () => false, baseEnv: {} });
  await m.start(host(), 8081, 80);
  calls[0].child.stderr.emit('data', 'Warning: x\nHost key verification failed.\r\n');
  calls[0].child.exitCode = 255;
  calls[0].child.emit('exit', 255);
  assert.equal(m.list()[0].state, 'failed');
  assert.equal(m.list()[0].error, 'Host key verification failed.');
  m.stopAll();
});

test('tunnels: stopAll kills every ssh at once', async () => {
  const { calls, spawnFn } = fakeSpawn();
  const m = new ssh.TunnelManager({ spawn: spawnFn, program: 'ssh', changed: () => {}, env: async () => ({ env: {}, token: 't' }), probe: async () => false, baseEnv: {} });
  await m.start(host(), 8082, 80);
  await m.start(host(), 8083, 81);
  m.stopAll();
  assert.ok(calls.every(c => c.child.killed));
  assert.deepEqual(m.list(), []);
});

test('main: hosts are looked up by id and checked, ssh is never run through a shell, forwards end with the app', () => {
  assert.match(main, /handle\('ssh:connect', async \(_e, hostId\) => \{\s*const h = sshHostById\(hostId\);/);
  assert.match(main, /spawn\(sshProgram\(\), terminalArgs\(h\), \{.*shell: false \}\);/);
  assert.match(main, /handle\('ssh:saveHost', \(_e, input\) => \{\s*const r = validHost\(input\);/);
  assert.match(main, /app\.on\('before-quit', \(\) => \{ tunnels\.stopAll\(\);/);
  assert.match(main, /app\.on\('will-quit', \(\) => \{ tunnels\.stopAll\(\);/);
  assert.ok(!/ssh[^\n]*shell: true/.test(main));
  for (const ch of ['ssh:hosts', 'ssh:saveHost', 'ssh:removeHost', 'ssh:connect', 'ssh:answer', 'ssh:forward', 'ssh:tunnels', 'ssh:stopTunnel', 'ssh:pickIdentity']) {
    assert.ok(main.includes(`handle('${ch}'`), ch);
    assert.ok(preload.includes(`'${ch}'`), ch);
  }
});

test('the preview frame may show forwarded ports on 127.0.0.1 only', () => {
  const csp = /frame-src ([^"]+)"/.exec(html)[1];
  assert.match(csp, /http:\/\/127\.0\.0\.1:\*/);
  assert.ok(!/localhost|0\.0\.0\.0|http:\/\/\*|https?:(\s|$)/.test(csp));
});
