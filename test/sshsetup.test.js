// SSH set-up (src/main/sshsetup.ts): Breeze's own key, installing it on a server, and setting up this PC. Every test
// uses temp folders and fake programs: nothing here elevates, installs, starts or stops a service, touches the
// firewall, or writes to the real ~/.ssh or %ProgramData%\ssh.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ssh = require('../src/main/ssh');
const S = require('../src/main/sshsetup');

const exists = () => true;
const host = (o = {}) => {
  const r = ssh.validHost({ name: 'Box', user: 'dev', host: 'example.com', port: 2222, ...o }, { exists });
  assert.ok(r.ok, r.error);
  return r.value;
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-sshsetup-'));
const rm = (d) => fs.rmSync(d, { recursive: true, force: true });
// ed25519 public key blobs in ssh's wire form (string "ssh-ed25519", then 32 bytes); no private half exists for them.
const blob = (seed) => {
  const s = (b) => { const l = Buffer.alloc(4); l.writeUInt32BE(b.length); return Buffer.concat([l, b]); };
  return Buffer.concat([s(Buffer.from('ssh-ed25519')), s(require('node:crypto').createHash('sha256').update(seed).digest())]).toString('base64');
};
const BLOB = blob('breeze');
const KEY = `ssh-ed25519 ${BLOB} breeze-code`;
const OTHER = `ssh-ed25519 ${blob('other')} me@laptop`;

// A stand-in for the programs Breeze runs: records each call and answers from `reply`.
function fakeRun(reply = () => ({ code: 0, stdout: '', stderr: '' })) {
  const calls = [];
  const run = async (cmd, args, opts = {}) => { calls.push({ cmd, args, opts }); return { stdout: '', stderr: '', ...(await reply(cmd, args, opts, calls.length)) }; };
  return { calls, run };
}
// ssh-keygen as far as Breeze uses it: writes the pair for a new key, prints the public half for -y.
function fakeKeygen(extra = () => null) {
  return fakeRun((cmd, args, opts) => {
    const e = extra(cmd, args, opts); if (e) return e;
    if (cmd !== 'ssh-keygen') return { code: 0 };
    const f = args[args.indexOf('-f') + 1];
    if (args.includes('-y')) return { code: 0, stdout: `ssh-ed25519 ${BLOB} old-comment\n` };
    if (fs.existsSync(f)) return { code: 1, stderr: 'exists' };
    fs.writeFileSync(f, 'PRIVATE');
    fs.writeFileSync(f + '.pub', `ssh-ed25519 ${BLOB} breeze-code\n`);
    return { code: 0 };
  });
}

/* ----- Public keys ----- */
test('public keys: only one-line ed25519 keys pass, and come back as Breeze writes them', () => {
  assert.equal(S.validPublicKey(`ssh-ed25519 ${BLOB} anything here\n`).value, KEY);
  assert.equal(S.validPublicKey(`ssh-ed25519 ${BLOB}`).value, KEY);
  for (const bad of ['', 'ssh-rsa AAAAB3NzaC1yc2E= x', `ssh-ed25519 ${BLOB}\nssh-ed25519 ${BLOB}`, `ssh-ed25519 ${BLOB.slice(0, -4)}`,
    `ssh-ed25519 ${BLOB}'; calc; '`, `ssh-ed25519 ${BLOB.replace('A', '$')}`, 'ssh-ed25519 AAAAB3NzaC1yc2EAAAADAQABAAABAQC7', null]) {
    assert.equal(S.validPublicKey(bad).ok, false, String(bad));
  }
  assert.equal(S.keyId(KEY), `ssh-ed25519 ${BLOB}`);
});

/* ----- Breeze's key ----- */
test('key: made with ssh-keygen as an argument array, no passphrase, comment breeze-code, ~/.ssh made if missing', async () => {
  const home = tmp();
  try {
    const { calls, run } = fakeKeygen();
    const r = await S.ensureBreezeKey({ home, run, keygen: 'ssh-keygen' });
    assert.ok(r.ok, r.error);
    assert.equal(r.created, true);
    assert.equal(r.publicKey, KEY);
    assert.equal(r.keyPath, path.join(home, '.ssh', 'breeze_ed25519'));
    assert.ok(!('privateKey' in r) && !JSON.stringify(r).includes('PRIVATE'), 'the private key never leaves');
    assert.deepEqual(calls[0].args, ['-q', '-t', 'ed25519', '-N', '', '-C', 'breeze-code', '-f', r.keyPath]);
    // Again: nothing is made or written, the same key comes back.
    const again = await S.ensureBreezeKey({ home, run, keygen: 'ssh-keygen' });
    assert.equal(again.created, false);
    assert.equal(again.publicKey, KEY);
    assert.equal(calls.length, 1);
  } finally { rm(home); }
});

test('key: an existing private key is never overwritten; a missing .pub is made from it', async () => {
  const home = tmp();
  try {
    fs.mkdirSync(path.join(home, '.ssh'));
    const key = path.join(home, '.ssh', 'breeze_ed25519');
    fs.writeFileSync(key, 'MINE');
    const { calls, run } = fakeKeygen();
    const r = await S.ensureBreezeKey({ home, run, keygen: 'ssh-keygen' });
    assert.ok(r.ok, r.error);
    assert.equal(r.created, false);
    assert.deepEqual(calls.map(c => c.args), [['-y', '-f', key]]);
    assert.equal(fs.readFileSync(key, 'utf8'), 'MINE');
    assert.equal(fs.readFileSync(key + '.pub', 'utf8'), KEY + '\n');
  } finally { rm(home); }
});

test('key: a .pub with no private key is left alone and named', async () => {
  const home = tmp();
  try {
    fs.mkdirSync(path.join(home, '.ssh'));
    fs.writeFileSync(path.join(home, '.ssh', 'breeze_ed25519.pub'), 'old');
    const { calls, run } = fakeKeygen();
    const r = await S.ensureBreezeKey({ home, run, keygen: 'ssh-keygen' });
    assert.equal(r.ok, false);
    assert.match(r.error, /breeze_ed25519\.pub/);
    assert.equal(calls.length, 0);
    assert.equal(fs.readFileSync(path.join(home, '.ssh', 'breeze_ed25519.pub'), 'utf8'), 'old');
  } finally { rm(home); }
});

test('key: ssh-keygen failing or printing junk is an error, not a key', async () => {
  const home = tmp();
  try {
    const r = await S.ensureBreezeKey({ home, run: fakeRun(() => ({ code: 1, stderr: 'boom' })).run, keygen: 'ssh-keygen' });
    assert.equal(r.ok, false);
    fs.writeFileSync(path.join(home, '.ssh', 'breeze_ed25519'), 'MINE');
    const j = await S.ensureBreezeKey({ home, run: fakeRun(() => ({ code: 0, stdout: 'ssh-rsa AAAA x' })).run, keygen: 'ssh-keygen' });
    assert.equal(j.ok, false);
    assert.ok(!fs.existsSync(path.join(home, '.ssh', 'breeze_ed25519.pub')));
  } finally { rm(home); }
});

const KEYGEN = ssh.sshProgram(process.platform, process.env, p => fs.existsSync(p), 'ssh-keygen');
test('key: the real ssh-keygen in a temp folder, if there is one', { skip: spawnSync(KEYGEN, ['-?'], { windowsHide: true }).error ? 'no ssh-keygen' : false }, async () => {
  const home = tmp();
  try {
    const run = S.spawnRunner(require('node:child_process').spawn);
    const keygen = ssh.sshProgram(process.platform, process.env, p => fs.existsSync(p), 'ssh-keygen');
    const r = await S.ensureBreezeKey({ home, run, keygen });
    if (!r.ok && /ENOENT|not found/i.test(r.error)) return; // no ssh-keygen on this machine
    assert.ok(r.ok, r.error);
    assert.match(r.publicKey, /^ssh-ed25519 [A-Za-z0-9+/]+=* breeze-code$/);
    const priv = fs.readFileSync(r.keyPath, 'utf8');
    fs.rmSync(r.keyPath + '.pub');
    const again = await S.ensureBreezeKey({ home, run, keygen });
    assert.ok(again.ok, again.error);
    assert.equal(again.publicKey, r.publicKey, '.pub made again from the private key');
    assert.equal(fs.readFileSync(r.keyPath, 'utf8'), priv, 'private key untouched');
  } finally { rm(home); }
});

/* ----- authorized_keys edits ----- */
test('authorized_keys: added once, after a missing newline, and kept line endings', () => {
  assert.deepEqual(S.authorizedKeysAdd('', KEY), { text: KEY + '\n', changed: true });
  assert.deepEqual(S.authorizedKeysAdd(OTHER, KEY), { text: `${OTHER}\n${KEY}\n`, changed: true });
  assert.deepEqual(S.authorizedKeysAdd(`${OTHER}\r\n`, KEY), { text: `${OTHER}\r\n${KEY}\r\n`, changed: true });
  const once = S.authorizedKeysAdd(OTHER + '\n', KEY).text;
  assert.deepEqual(S.authorizedKeysAdd(once, KEY), { text: once, changed: false });
  // The same key under another comment, or with options, is already there.
  assert.equal(S.authorizedKeysAdd(`from="10.0.0.1" ssh-ed25519 ${BLOB} laptop\n`, KEY).changed, false);
  // A commented-out copy does not count.
  assert.equal(S.authorizedKeysAdd(`# ssh-ed25519 ${BLOB} old\n`, KEY).changed, true);
});

test('authorized_keys: removal takes only Breeze\'s line', () => {
  const text = `${OTHER}\r\n# keep this\r\n${KEY}\r\nssh-rsa AAAAB3 x\r\n`;
  assert.deepEqual(S.authorizedKeysRemove(text, KEY), { text: `${OTHER}\r\n# keep this\r\nssh-rsa AAAAB3 x\r\n`, changed: true });
  assert.deepEqual(S.authorizedKeysRemove(`${OTHER}\n${KEY}`, KEY), { text: `${OTHER}\n`, changed: true });
  assert.deepEqual(S.authorizedKeysRemove(OTHER + '\n', KEY), { text: OTHER + '\n', changed: false });
  assert.equal(S.authorizedKeysRemove(`# ${KEY}\n`, KEY).changed, false);
});

/* ----- Installing on a server ----- */
test('remote: the command is a constant, the key goes on stdin, and nothing from the host is in it', () => {
  const posix = S.remoteInstallCommand('posix');
  const win = S.remoteInstallCommand('windows');
  assert.equal(posix, S.remoteInstallCommand('posix'));
  assert.match(posix, /^sh -c '[^']+'$/);
  assert.ok(!/[!\\\n]/.test(posix), 'no ! (csh history), backslash (fish) or newline in the quoted script');
  assert.match(win, /^powershell -NoProfile -NonInteractive -EncodedCommand [A-Za-z0-9+/=]+$/);
  assert.ok(win.length < 8000, `cmd.exe takes it: ${win.length}`);
  const h = host({ user: 'weird.user', host: 'h.example', identity: '/keys/id' });
  for (const kind of ['posix', 'windows']) {
    const a = S.installArgs(h, kind);
    assert.equal(a.at(-1), S.remoteInstallCommand(kind));
    assert.deepEqual(a.slice(-3, -1), ['--', 'h.example']);
    assert.ok(a.includes('-T') && !a.includes('-tt'));
    assert.ok(a.join(' ').includes('StrictHostKeyChecking=ask'));
    assert.ok(!a.at(-1).includes('weird.user') && !a.at(-1).includes(KEY));
  }
  const v = S.verifyArgs(h, '/home/me/.ssh/breeze_ed25519');
  for (const o of ['PasswordAuthentication=no', 'KbdInteractiveAuthentication=no', 'StrictHostKeyChecking=ask', 'IdentitiesOnly=yes']) assert.ok(v.join(' ').includes(o), o);
  assert.equal(v[v.indexOf('-i') + 1], '/home/me/.ssh/breeze_ed25519');
  assert.equal(v.filter(x => x === '-i').length, 1, 'only Breeze\'s key is tried');
  assert.deepEqual(v.slice(-3), ['--', 'h.example', 'exit']);
});

// sh: Git's on Windows, the system's elsewhere.
const SH = process.platform === 'win32'
  ? ['C:\\Program Files\\Git\\usr\\bin\\sh.exe', 'C:\\Program Files\\Git\\bin\\sh.exe'].find(p => fs.existsSync(p))
  : '/bin/sh';
test('remote (POSIX): run through a shell as the server would; 700/600, one line, newline fixed', { skip: !SH }, () => {
  const home = tmp();
  try {
    const run = (input) => spawnSync(SH, ['-c', S.remoteInstallCommand('posix')], { input, env: { HOME: home, PATH: process.env.PATH }, encoding: 'utf8' });
    const f = path.join(home, '.ssh', 'authorized_keys');
    let r = run(KEY + '\n');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(f, 'utf8'), KEY + '\n');
    if (process.platform !== 'win32') {
      assert.equal(fs.statSync(path.join(home, '.ssh')).mode & 0o777, 0o700);
      assert.equal(fs.statSync(f).mode & 0o777, 0o600);
    }
    r = run(KEY); // no newline at the end of the input, and already there
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(f, 'utf8'), KEY + '\n');
    fs.writeFileSync(f, OTHER); // no trailing newline
    assert.equal(run(KEY + '\n').status, 0);
    assert.equal(fs.readFileSync(f, 'utf8'), `${OTHER}\n${KEY}\n`);
    for (const bad of ['ssh-rsa AAAA x\n', `ssh-ed25519 ${BLOB} x; touch pwned\n`, `ssh-ed25519 $(touch pwned) x\n`, '\n']) {
      assert.notEqual(run(bad).status, 0, bad);
    }
    assert.equal(fs.readFileSync(f, 'utf8'), `${OTHER}\n${KEY}\n`);
    assert.ok(!fs.existsSync(path.join(home, 'pwned')));
  } finally { rm(home); }
});

const PS = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe') : null;
const runPs = (script, input, env) => spawnSync(PS, ['-NoProfile', '-NonInteractive', '-EncodedCommand', S.encodePowerShell(script)], { input, env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout: 60000 });
test('remote (Windows): a user\'s own authorized_keys, key from stdin, same rules', { skip: !PS || !fs.existsSync(PS) }, () => {
  const prof = tmp();
  try {
    // As a user who is not an administrator (this machine's user may be one).
    const script = S.WINDOWS_INSTALL_SCRIPT.replace(S.PS_ADMIN_CHECK, '$admin = $false');
    assert.notEqual(script, S.WINDOWS_INSTALL_SCRIPT);
    const f = path.join(prof, '.ssh', 'authorized_keys');
    let r = runPs(script, KEY + '\n', { USERPROFILE: prof });
    assert.equal(r.status, 0, r.stderr + r.stdout);
    assert.equal(fs.readFileSync(f, 'utf8'), KEY + '\r\n');
    assert.equal(runPs(script, KEY + '\n', { USERPROFILE: prof }).status, 0);
    assert.equal(fs.readFileSync(f, 'utf8'), KEY + '\r\n', 'not added twice');
    fs.writeFileSync(f, OTHER);
    assert.equal(runPs(script, KEY + '\r\n', { USERPROFILE: prof }).status, 0);
    assert.equal(fs.readFileSync(f, 'utf8'), `${OTHER}\r\n${KEY}\r\n`);
    assert.equal(runPs(script, `ssh-ed25519 ${BLOB} x'; New-Item pwned; '\n`, { USERPROFILE: prof }).status, 3);
    assert.ok(!fs.existsSync(path.join(prof, 'pwned')));
  } finally { rm(prof); }
});

test('remote (Windows): an administrators folder Breeze does not trust is not written to', { skip: !PS || !fs.existsSync(PS) }, () => {
  const pd = tmp();
  try {
    fs.mkdirSync(path.join(pd, 'ssh')); // made by this (ordinary) user, so not owned by Administrators or SYSTEM
    const script = S.WINDOWS_INSTALL_SCRIPT.replace(S.PS_ADMIN_CHECK, '$admin = $true');
    const r = runPs(script, KEY + '\n', { ProgramData: pd });
    assert.equal(r.status, 14, r.stderr + r.stdout);
    assert.ok(!fs.existsSync(path.join(pd, 'ssh', 'administrators_authorized_keys')));
  } finally { rm(pd); }
});

test('remote: setting up key sign-in installs, then checks a key-only sign-in, then gives the key', async () => {
  const home = tmp();
  try {
    const released = [];
    const { calls, run } = fakeKeygen();
    const r = await S.setUpKeySignIn({
      host: host(), kind: 'posix', run, program: 'ssh', keygen: 'ssh-keygen', home, baseEnv: {},
      askEnv: async () => ({ env: { SSH_ASKPASS_REQUIRE: 'force' }, token: `t${calls.length}` }), release: t => released.push(t),
    });
    assert.ok(r.ok, r.error);
    assert.equal(r.identity, path.join(home, '.ssh', 'breeze_ed25519'));
    const [install, verify] = calls.filter(c => c.cmd === 'ssh');
    assert.deepEqual(install.args, S.installArgs(host(), 'posix'));
    assert.equal(install.opts.input, KEY + '\n');
    assert.equal(install.opts.env.SSH_ASKPASS_REQUIRE, 'force');
    assert.deepEqual(verify.args, S.verifyArgs(host(), r.identity));
    assert.equal(released.length, 2);
  } finally { rm(home); }
});

test('remote: a rejected sign-in, a wrong server type and a failed check are said plainly, and give no key', async () => {
  const home = tmp();
  try {
    const go = async (reply, kind = 'posix') => S.setUpKeySignIn({
      host: host(), kind, run: fakeKeygen((cmd, args) => cmd === 'ssh' ? reply(args) : null).run, program: 'ssh', keygen: 'ssh-keygen', home, baseEnv: {},
      askEnv: async () => ({ env: {}, token: 't' }), release: () => {},
    });
    let r = await go(() => ({ code: 255, stderr: 'dev@example.com: Permission denied (publickey,password).\r\n' }));
    assert.equal(r.ok, false); assert.equal(r.rejected, true);
    assert.match(r.error, /The server rejected the sign-in/);
    r = await go(() => ({ code: 1, stderr: "'sh' is not recognized as an internal or external command,\r\n" }));
    assert.match(r.error, /choose Windows/);
    r = await go(() => ({ code: 127, stderr: 'sh: powershell: command not found\n' }), 'windows');
    assert.match(r.error, /choose Linux or macOS/);
    r = await go(args => args.at(-1) === 'exit' ? { code: 255, stderr: 'Permission denied (publickey).' } : { code: 0 });
    assert.equal(r.ok, false);
    assert.match(r.error, /added/);
    r = await go(() => ({ code: 255, stderr: 'Host key verification failed.\n' }));
    assert.match(r.error, /host key/i);
  } finally { rm(home); }
});

/* ----- This PC ----- */
test('service state is read by number, not by Windows\' words', () => {
  assert.deepEqual(S.parseServiceState('sshd 4 3\r\n'), { installed: true, running: true, startType: 'manual' });
  assert.deepEqual(S.parseServiceState('sshd 1 2\r\n'), { installed: true, running: false, startType: 'auto' });
  assert.deepEqual(S.parseServiceState('sshd 1 4'), { installed: true, running: false, startType: 'disabled' });
  assert.deepEqual(S.parseServiceState('sshd none\r\n'), { installed: false, running: false, startType: null });
  assert.equal(S.parseServiceState('Wird ausgeführt'), null);
  assert.equal(S.parseServiceState(''), null);
  assert.match(S.SERVICE_QUERY, /\[int\]\$s\.Status/);
  assert.ok(S.isAdminGroups('BUILTIN\\Administratoren  Alias  S-1-5-32-544  Nur für Verweigerungen verwendete Gruppe'));
  assert.ok(!S.isAdminGroups('BUILTIN\\Users  Alias  S-1-5-32-545  Mandatory group'));
});

test('psQuote: single quotes doubled, PowerShell\'s other quote marks and anything unprintable refused', () => {
  assert.equal(S.psQuote("a'b"), "'a''b'");
  assert.equal(S.psQuote(KEY), `'${KEY}'`);
  for (const bad of ['a’b', 'a‘b', 'a‚b', 'a‛b', 'a\nb', 'a\u0000', 'ü', 'a\rb']) {
    assert.throws(() => S.psQuote(bad), String(bad));
  }
});

test('elevated script: firewall rule turned off only after a fresh install, values quoted, no user-writable paths', () => {
  const s = S.buildElevatedScript({ action: 'setup', publicKey: KEY });
  const fw = s.indexOf('Disable-NetFirewallRule');
  assert.ok(fw > 0);
  assert.ok(/if \(\$fresh\)/.test(s.slice(0, fw)), 'the firewall step sits under $fresh');
  assert.ok(s.indexOf("Add-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0'") < fw);
  assert.ok(s.indexOf('$fresh = $true') > s.indexOf('Add-WindowsCapability'));
  assert.ok(!/Set-Service|StartupType/.test(s), 'startup type left alone');
  assert.ok(s.includes(`$k = ${S.psQuote(KEY)}`));
  assert.ok(s.includes("'S-1-5-32-544'") && s.includes("'S-1-5-18'"), 'ACL by SID');
  assert.ok(!/TEMP|TMP|APPDATA|USERPROFILE|Out-File|Start-Transcript|\.ps1/i.test(s), 'writes nowhere a user can');
  // A non-administrator's key is added by Breeze itself, unelevated: the script then carries no key at all.
  const plain = S.buildElevatedScript({ action: 'setup' });
  assert.ok(!plain.includes('ssh-ed25519') && !plain.includes('administrators_authorized_keys'));
  const off = S.buildElevatedScript({ action: 'off', publicKey: KEY });
  assert.ok(off.includes('Stop-Service -Name sshd'));
  assert.ok(!/Remove-WindowsCapability|Uninstall|Disable-NetFirewallRule|Enable-NetFirewallRule/.test(off));
  assert.throws(() => S.buildElevatedScript({ action: 'setup', publicKey: "ssh-ed25519 x'; calc; '" }));
  assert.throws(() => S.buildElevatedScript({ action: 'nuke' }));
  assert.ok(S.encodePowerShell(s).length < 16000, 'fits a command line');
});

test('elevated script: the key part edits only a copy here, never the real folder (run against a temp file)', { skip: !PS || !fs.existsSync(PS) }, () => {
  // The add/remove functions the elevated script uses, on a temp file, without elevation or ACL changes.
  const d = tmp();
  try {
    const f = path.join(d, 'k');
    fs.writeFileSync(f, OTHER);
    const fns = S.PS_KEY_FUNCTIONS;
    let r = runPs(`${fns}\n$k = ${S.psQuote(KEY)}\nexit (Add-BreezeKey ${S.psQuote(f)} $k)`, '', {});
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(f, 'utf8'), `${OTHER}\r\n${KEY}\r\n`);
    r = runPs(`${fns}\n$k = ${S.psQuote(KEY)}\nexit (Add-BreezeKey ${S.psQuote(f)} $k)`, '', {});
    assert.equal(fs.readFileSync(f, 'utf8'), `${OTHER}\r\n${KEY}\r\n`);
    r = runPs(`${fns}\n$k = ${S.psQuote(KEY)}\nexit (Remove-BreezeKey ${S.psQuote(f)} $k)`, '', {});
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.readFileSync(f, 'utf8'), `${OTHER}\r\n`);
  } finally { rm(d); }
});

test('launcher: a cancelled UAC prompt is told apart from other failures (no prompt is raised here)', { skip: !PS || !fs.existsSync(PS) }, () => {
  assert.match(S.ELEVATE_LAUNCHER, /\.Verb = 'runas'/);
  assert.match(S.ELEVATE_LAUNCHER, /\$env:BREEZE_ELEVATED/);
  // Only the error-code part, fed a wrapped 1223 and a real non-UAC start failure.
  const fn = S.PS_NATIVE_CODE;
  let r = runPs(`${fn}\ntry { throw (New-Object Management.Automation.MethodInvocationException 'x', (New-Object ComponentModel.Win32Exception 1223)) } catch { exit (Get-NativeCode $_.Exception) }`, '', {});
  assert.equal(r.status, 1223);
  // Fed on stdin, as runElevated does: antivirus may refuse to start these as -EncodedCommand.
  const runIn = (script, env) => spawnSync(PS, ['-NoProfile', '-NonInteractive', '-Command', '-'], { input: script + '\n', env: { ...process.env, ...env }, encoding: 'utf8', windowsHide: true, timeout: 60000 });
  r = runIn(`${fn}\n$p = New-Object Diagnostics.ProcessStartInfo; $p.FileName = 'C:\\no\\such\\breeze.exe'; $p.UseShellExecute = $false\ntry { [void][Diagnostics.Process]::Start($p) } catch { exit (Get-NativeCode $_.Exception) }`, {});
  assert.equal(r.status, 1224, r.error?.message);
  // And a launcher whose payload is not base64 starts nothing.
  r = runIn(S.ELEVATE_LAUNCHER, { BREEZE_ELEVATED: "x'; calc" });
  assert.equal(r.status, 1224, r.error?.message);
});

test('runElevated: 1223 is cancelled, other codes name the failed step', async () => {
  const { calls, run } = fakeRun(() => ({ code: 1223 }));
  const r = await S.runElevated({ run, powershell: 'ps.exe', script: 'exit 0', baseEnv: {} });
  assert.deepEqual(r, { code: 1223, cancelled: true });
  assert.deepEqual(calls[0].args, ['-NoProfile', '-NonInteractive', '-Command', '-']);
  assert.equal(calls[0].opts.input, S.ELEVATE_LAUNCHER + '\n');
  assert.equal(calls[0].opts.env.BREEZE_ELEVATED, S.encodePowerShell('exit 0'));
  assert.equal(calls[0].opts.timeout, undefined, 'an install can take 15 minutes or more: no short timeout');
  assert.match(S.elevatedExitMessage(10), /Installing/);
  assert.match(S.elevatedExitMessage(11), /firewall/i);
  assert.match(S.elevatedExitMessage(12), /Starting/);
  assert.match(S.elevatedExitMessage(13), /key/);
  assert.match(S.elevatedExitMessage(20), /Stopping/);
  assert.match(S.elevatedExitMessage(77), /77/);
  assert.doesNotMatch(S.elevatedExitMessage(null), /null/);
});

// This PC, with every program faked: the service query, whoami, ssh-keygen, the elevated launcher and ssh.
function pcRig({ svc = 'sshd none', admin = true, elevated = 0, probe = 255, verify = 0 } = {}) {
  const home = tmp();
  const saved = [];
  let svcNow = svc;
  const { calls, run } = fakeKeygen((cmd, args, opts) => {
    if (cmd === 'ps.exe' && opts.env?.BREEZE_ELEVATED) { if (elevated === 0) svcNow = 'sshd 4 3'; return { code: elevated }; }
    if (cmd === 'ps.exe' && args.includes('-Command')) return { code: 0, stdout: svcNow + '\r\n' };
    if (cmd === 'whoami.exe') return { code: 0, stdout: admin ? 'BUILTIN\\Administrators Alias S-1-5-32-544 Group used for deny only' : 'BUILTIN\\Users Alias S-1-5-32-545' };
    if (cmd === 'ssh') return { code: args.includes('BatchMode=yes') ? probe : verify };
    return null;
  });
  const pc = new S.LocalSetup({
    platform: 'win32', run, home, user: 'me', baseEnv: {},
    programs: { ssh: 'ssh', keygen: 'ssh-keygen', powershell: 'ps.exe', whoami: 'whoami.exe' },
    askEnv: async () => ({ env: {}, token: 't' }), release: () => {},
    saveThisPc: keyPath => saved.push(keyPath), changed: () => {},
  });
  return { home, saved, calls, pc, elevatedCalls: () => calls.filter(c => c.cmd === 'ps.exe' && c.opts.env?.BREEZE_ELEVATED) };
}

test('this PC: states Not installed, Off, On, Working; read without elevation', async () => {
  for (const [svc, probe, want] of [['sshd none', 0, 'missing'], ['sshd 1 3', 0, 'off'], ['sshd 4 3', 255, 'on'], ['sshd 4 3', 0, 'working']]) {
    const rig = pcRig({ svc, probe });
    try {
      fs.mkdirSync(path.join(rig.home, '.ssh'));
      fs.writeFileSync(path.join(rig.home, '.ssh', 'breeze_ed25519'), 'K');
      fs.writeFileSync(path.join(rig.home, '.ssh', 'breeze_ed25519.pub'), KEY);
      const st = await rig.pc.state();
      assert.equal(st.state, want, svc);
      assert.equal(rig.elevatedCalls().length, 0);
      const pr = rig.calls.find(c => c.cmd === 'ssh');
      if (pr) for (const o of ['BatchMode=yes', 'StrictHostKeyChecking=yes', 'PasswordAuthentication=no']) assert.ok(pr.args.join(' ').includes(o), o);
    } finally { rm(rig.home); }
  }
  const off = new S.LocalSetup({ platform: 'linux', run: async () => ({ code: 0, stdout: '', stderr: '' }), home: '/', user: 'me', baseEnv: {}, programs: {}, askEnv: async () => ({ env: {}, token: '' }), release: () => {}, saveThisPc: () => {}, changed: () => {} });
  assert.deepEqual(await off.state(), { supported: false });
});

test('this PC: set up as an administrator is one elevated run with the key in it, then This PC is saved', async () => {
  const rig = pcRig({ admin: true });
  try {
    const r = await rig.pc.setup();
    assert.ok(r.ok, r.error);
    assert.equal(r.freshInstall, true);
    assert.equal(rig.elevatedCalls().length, 1);
    const script = Buffer.from(rig.elevatedCalls()[0].opts.env.BREEZE_ELEVATED, 'base64').toString('utf16le');
    assert.ok(script.includes(KEY) && script.includes('administrators_authorized_keys'));
    assert.deepEqual(rig.saved, [path.join(rig.home, '.ssh', 'breeze_ed25519')]);
    assert.ok(!fs.existsSync(path.join(rig.home, '.ssh', 'authorized_keys')), 'an administrator\'s key goes in the administrators file only');
  } finally { rm(rig.home); }
});

test('this PC: a non-administrator\'s key is added unelevated to their own authorized_keys', async () => {
  const rig = pcRig({ admin: false, svc: 'sshd 1 3' });
  try {
    const r = await rig.pc.setup();
    assert.ok(r.ok, r.error);
    assert.equal(r.freshInstall, false);
    assert.equal(r.firewallNote, true, 'already installed: its firewall rule was left as it was');
    const script = Buffer.from(rig.elevatedCalls()[0].opts.env.BREEZE_ELEVATED, 'base64').toString('utf16le');
    assert.ok(!script.includes('ssh-ed25519'));
    assert.equal(fs.readFileSync(path.join(rig.home, '.ssh', 'authorized_keys'), 'utf8'), KEY + '\n');
  } finally { rm(rig.home); }
  // Running already and not an administrator: nothing needs elevation at all.
  const quiet = pcRig({ admin: false, svc: 'sshd 4 3' });
  try {
    assert.ok((await quiet.pc.setup()).ok);
    assert.equal(quiet.elevatedCalls().length, 0);
  } finally { rm(quiet.home); }
});

test('this PC: UAC cancelled says nothing changed, saves nothing; one run at a time', async () => {
  const rig = pcRig({ elevated: 1223 });
  try {
    const both = await Promise.all([rig.pc.setup(), rig.pc.setup()]);
    assert.equal(both[0].cancelled, true);
    assert.equal(both[0].message, 'Setup was cancelled. Nothing changed.');
    assert.match(both[1].error, /already/);
    assert.deepEqual(rig.saved, []);
    assert.equal(rig.elevatedCalls().length, 1);
    assert.equal(rig.pc.busy, null);
  } finally { rm(rig.home); }
  const bad = pcRig({ elevated: 12 });
  try {
    const r = await bad.pc.setup();
    assert.equal(r.ok, false);
    assert.match(r.error, /Starting the SSH server/);
    assert.deepEqual(bad.saved, []);
  } finally { rm(bad.home); }
});

test('this PC: a disabled service is not changed or started', async () => {
  const rig = pcRig({ svc: 'sshd 1 4' });
  try {
    const r = await rig.pc.setup();
    assert.equal(r.ok, false);
    assert.match(r.error, /Disabled/);
    assert.equal(rig.elevatedCalls().length, 0);
  } finally { rm(rig.home); }
});

test('this PC: turn off stops the server and removes only Breeze\'s line', async () => {
  const rig = pcRig({ admin: false, svc: 'sshd 4 3' });
  try {
    fs.mkdirSync(path.join(rig.home, '.ssh'));
    fs.writeFileSync(path.join(rig.home, '.ssh', 'breeze_ed25519'), 'K');
    fs.writeFileSync(path.join(rig.home, '.ssh', 'breeze_ed25519.pub'), KEY);
    fs.writeFileSync(path.join(rig.home, '.ssh', 'authorized_keys'), `${OTHER}\n${KEY}\n`);
    const r = await rig.pc.off();
    assert.ok(r.ok, r.error);
    const script = Buffer.from(rig.elevatedCalls()[0].opts.env.BREEZE_ELEVATED, 'base64').toString('utf16le');
    assert.ok(script.includes('Stop-Service -Name sshd'));
    assert.equal(fs.readFileSync(path.join(rig.home, '.ssh', 'authorized_keys'), 'utf8'), `${OTHER}\n`);
  } finally { rm(rig.home); }
});

test('This PC host: one entry, updated in place', () => {
  const k = '/home/me/.ssh/breeze_ed25519';
  const list = S.withThisPc([host()], 'me', k, { exists });
  assert.equal(list.length, 2);
  const pc = list[1];
  assert.deepEqual({ name: pc.name, host: pc.host, port: pc.port, user: pc.user, identity: pc.identity }, { name: 'This PC', host: '127.0.0.1', port: 22, user: 'me', identity: path.resolve(k) });
  const again = S.withThisPc(list, 'me', k, { exists });
  assert.equal(again.length, 2);
  assert.equal(again[1].id, pc.id);
});

/* ----- main wiring ----- */
test('main: set-up handlers are wired, never run a shell, and the page sends no script values', () => {
  const main = fs.readFileSync(path.join(__dirname, '../src/main/main.ts'), 'utf8');
  const preload = fs.readFileSync(path.join(__dirname, '../src/main/preload.ts'), 'utf8');
  for (const ch of ['ssh:keyInfo', 'ssh:useKey', 'ssh:setupKey', 'ssh:local', 'ssh:localSetup', 'ssh:localOff']) {
    assert.ok(main.includes(`handle('${ch}'`), ch);
    assert.ok(preload.includes(`'${ch}'`), ch);
  }
  assert.match(main, /handle\('ssh:setupKey', async \(_e, hostId, kind\) => \{\s*const h = sshHostById\(hostId\);/);
  assert.match(main, /handle\('ssh:localSetup', \(\) =>/, 'This PC set-up takes nothing from the page');
  assert.match(main, /handle\('ssh:localOff', \(\) =>/);
  assert.ok(!/shell: true/.test(fs.readFileSync(path.join(__dirname, '../src/main/sshsetup.ts'), 'utf8')));
});
