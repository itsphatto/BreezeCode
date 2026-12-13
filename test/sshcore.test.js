// The Add host form's paste field (src/renderer/breeze/sshcore.ts): an ssh command or address is only taken apart,
// never run, and whatever it gives still goes through main's validHost when saved.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const ctx = vm.createContext({});
vm.runInContext(stripTypeScriptTypes(fs.readFileSync(require.resolve('../src/renderer/breeze/sshcore.ts'), 'utf8')), ctx);
const { parseSshPaste, sshIgnoredLine, remoteText } = vm.runInContext('({ parseSshPaste, sshIgnoredLine, remoteText })', ctx);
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

// An ssh tab's output (remoteText): the chunks a Windows OpenSSH server (ConPTY) sent for `whoami` and `dir /b`, as
// captured from a real session. Its cursor moves to column 1 end each output, so they must become line breaks.
const out = (chunks) => {
  let mid = false, text = '';
  for (const c of chunks) { const r = remoteText(c, mid); text += r.text; mid = r.midLine; }
  return text.replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '').replace(/\r\n/g, '\n');
};

test('ssh tab: a Windows server\'s output ends on its own line, not in front of the next prompt', () => {
  assert.equal(out([
    '\u001b[?9001h\u001b[?1004h',
    '\u001b[?25l\u001b[2J\u001b[m\u001b[HMicrosoft Windows [Version 10.0.26300.9974]\u001b]0;C:\\WINDOWS\\system32\\conhost.exe\u0007\u001b[?25h',
    '\u001b[?25l\r\n(c) Microsoft Corporation. All rights reserved.\u001b[4;1Hme@PC C:\\Users\\me>\u001b[?25h',
    'whoami\r\n',
    '\u001b]0;C:\\WINDOWS\\system32\\conhost.exe - whoami\u0007',
    '\u001b[?25lpc\\me\u001b[7;1Hme@PC C:\\Users\\me>\u001b]0;C:\\WINDOWS\\system32\\conhost.exe\u0007\u001b[?25h',
  ]), 'Microsoft Windows [Version 10.0.26300.9974]\n(c) Microsoft Corporation. All rights reserved.\nme@PC C:\\Users\\me>whoami\npc\\me\nme@PC C:\\Users\\me>');
});

test('ssh tab: no extra line breaks, colours kept, other cursor moves dropped', () => {
  assert.equal(out(['line\r\n', '\u001b[5;1Hprompt$ ']), 'line\nprompt$ '); // already at a line start
  assert.equal(out(['a', '\u001b]0;title\u0007', '\u001b[3;1Hb']), 'a\nb'); // mid-line state carries across chunks
  assert.equal(out(['abc\u001b[1;5Hd']), 'abcd'); // a move to another column adds nothing
  assert.equal(out(['x\u001b[Ey']), 'x\ny'); // cursor next line
  assert.equal(remoteText('\u001b[32mok\u001b[0m', false).text, '\u001b[32mok\u001b[0m');
  assert.equal(remoteText('\u001b[?2004hp$ \u001b=', false).text, 'p$ ');
});
