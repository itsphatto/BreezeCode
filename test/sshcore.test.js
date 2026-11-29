// The Add host form's paste field (src/renderer/breeze/sshcore.ts): an ssh command or address is only taken apart,
// never run, and whatever it gives still goes through main's validHost when saved.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const ctx = vm.createContext({});
vm.runInContext(stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/breeze/sshcore.ts'), 'utf8')), ctx);
const { parseSshPaste, sshIgnoredLine } = vm.runInContext('({ parseSshPaste, sshIgnoredLine })', ctx);
const p = (s) => JSON.parse(JSON.stringify(parseSshPaste(s)));
const fields = (s) => { const r = p(s); delete r.ignored; return r; };

test('paste: the forms the design names', () => {
  assert.deepEqual(fields('ssh user@host'), { user: 'user', host: 'host' });
  assert.deepEqual(fields('ssh -p 2222 user@host'), { user: 'user', host: 'host', port: 2222 });
  assert.deepEqual(fields('ssh -i ~/.ssh/id -l user host'), { user: 'user', host: 'host', identity: '~/.ssh/id' });
  assert.deepEqual(fields('user@host'), { user: 'user', host: 'host' });
  assert.deepEqual(fields('user@host:2222'), { user: 'user', host: 'host', port: 2222 });
  assert.deepEqual(fields('host'), { host: 'host' });
  assert.deepEqual(fields('[fe80::1]:2222'), { host: 'fe80::1', port: 2222 });
  assert.deepEqual(fields('user@[2001:db8::5]'), { user: 'user', host: '2001:db8::5' });
  assert.deepEqual(fields('fe80::1'), { host: 'fe80::1' });
  assert.deepEqual(fields('ssh://dev@example.com:2200'), { user: 'dev', host: 'example.com', port: 2200 });
});

test('paste: flags in any order, attached values, quoted identity paths', () => {
  assert.deepEqual(fields('ssh user@host -p 2222'), { user: 'user', host: 'host', port: 2222 });
  assert.deepEqual(fields('ssh -p2222 -luser host'), { user: 'user', host: 'host', port: 2222 });
  assert.deepEqual(fields('ssh.exe -i "C:\\Users\\me\\My Keys\\id_ed25519" me@10.0.0.5'), { user: 'me', host: '10.0.0.5', identity: 'C:\\Users\\me\\My Keys\\id_ed25519' });
  assert.deepEqual(fields("ssh -i '/home/me/my key' host"), { host: 'host', identity: '/home/me/my key' });
  assert.deepEqual(fields('C:\\Windows\\System32\\OpenSSH\\ssh.exe host'), { host: 'host' });
  assert.deepEqual(fields('ssh -o Port=2022 -o User=bob -oIdentityFile=~/.ssh/k host'), { user: 'bob', host: 'host', port: 2022, identity: '~/.ssh/k' });
  assert.deepEqual(fields('ssh -tt -vvv host'), { host: 'host' });
  assert.deepEqual(fields('  ssh   CORP\\me@box  '), { user: 'CORP\\me', host: 'box' });
  assert.deepEqual(fields('ssh me@corp.com@box'), { user: 'me@corp.com', host: 'box' });
});

test('paste: unsupported options are ignored and named, never their values', () => {
  const r = p('ssh -o ProxyCommand="calc.exe" -L 8080:localhost:80 -J jump -A -v host uptime');
  assert.equal(r.host, 'host');
  assert.deepEqual(r.ignored, ['-o ProxyCommand', '-L', '-J', '-A', 'a remote command']);
  assert.equal(sshIgnoredLine(r.ignored), 'Ignored: -o ProxyCommand, -L, -J, -A, a remote command');
  assert.equal(sshIgnoredLine([]), '');
  assert.ok(!JSON.stringify(r).includes('calc'), 'the ignored value is not carried');
  assert.deepEqual(p('ssh -v -q host').ignored, [], 'output flags are dropped quietly');
});

test('paste: hostile or broken input gives an error or nothing runnable', () => {
  for (const s of ['', '   ', 'ssh', 'ssh -p', 'ssh -p 99999 host', 'ssh -p abc host', 'a\nb', 'ssh host\u0000', 'x'.repeat(3000), 'ssh "unclosed host']) {
    assert.ok(p(s).error, JSON.stringify(s));
  }
  // Shell syntax is just text: it lands in a field that validHost then refuses, and nothing is run.
  assert.equal(p('ssh host; rm -rf ~').host, 'host;');
  assert.deepEqual(p('ssh host; rm -rf ~').ignored, ['a remote command']);
  assert.equal(p('ssh $(calc)@host').user, '$(calc)');
  assert.equal(p('ssh -- -oProxyCommand=calc').host, '-oProxyCommand=calc'); // validHost refuses a leading -
  assert.ok(p('ssh user@').error);
  assert.ok(p('ssh @host').error);
  assert.ok(p('ssh [fe80::1').error);
});
