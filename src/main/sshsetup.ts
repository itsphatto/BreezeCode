// SSH set-up without a terminal: Breeze's own key (~/.ssh/breeze_ed25519), installing it on a server, and turning
// this PC's own Windows SSH server on and off. Plain Node with every program run through an injected `run`, so
// test/sshsetup.test.js uses fakes and temp folders and never elevates.
//
// Everything ssh.ts promises still holds here: programs get argument arrays and no shell, hosts come from validHost,
// host keys are asked about (StrictHostKeyChecking=ask). Beyond that:
// - The private key never leaves its file: ssh-keygen makes it and reads it (-y); only the public line comes back.
// - What runs on a server is a constant string. The public key is the only thing sent, and it goes over stdin.
// - The elevated script (this PC) is passed inline (-EncodedCommand), never as a file; it writes nowhere an ordinary
//   user can, and reports by exit code only. Its one value, the public key, is checked and quoted here, and the page
//   supplies none of it. The user name and profile are read here, unelevated, since UAC may elevate as someone else.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { commonArgs, validHost } from './ssh';
import type { SshHost } from './ssh';

type Checked<T> = { ok: true; value: T } | { ok: false; error: string };
export interface RunOpts { input?: string; env?: NodeJS.ProcessEnv; timeout?: number }
export interface RunResult { code: number | null; stdout: string; stderr: string; error?: string }
export type Run = (cmd: string, args: string[], opts?: RunOpts) => Promise<RunResult>;
type Spawn = (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;

export const KEY_NAME = 'breeze_ed25519';
export const KEY_COMMENT = 'breeze-code';
export const THIS_PC = 'This PC';

// A program run to its end: argument array, no shell, no window; what it prints (capped) and its exit code.
export function spawnRunner(spawn: Spawn): Run {
  return (cmd, args, opts = {}) => new Promise(res => {
    let out = '', err = '', done = false;
    let timer: NodeJS.Timeout | null = null;
    const finish = (code: number | null, error?: string) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      res({ code, stdout: out, stderr: err, ...(error ? { error } : {}) });
    };
    let child: ChildProcess;
    try {
      child = spawn(cmd, args, { env: opts.env ?? process.env, shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) { finish(null, e instanceof Error ? e.message : String(e)); return; }
    child.stdout?.setEncoding('utf8');
    child.stderr?.setEncoding('utf8');
    child.stdout?.on('data', (d: string) => { if (out.length < 1 << 20) out += d; });
    child.stderr?.on('data', (d: string) => { if (err.length < 1 << 20) err += d; });
    child.on('error', e => finish(null, e.message));
    child.on('close', code => finish(code));
    child.stdin?.on('error', () => { /* it exited before reading */ });
    child.stdin?.end(opts.input ?? '');
    if (opts.timeout) timer = setTimeout(() => { try { child.kill(); } catch { /* gone */ } finish(null, 'It took too long'); }, opts.timeout);
  });
}
const lastLine = (s: string) => s.split(/\r?\n/).map(l => l.trim()).filter(Boolean).at(-1) ?? '';
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/* ----- Breeze's key ----- */
export function keyPaths(home: string): { dir: string; key: string; pub: string } {
  const dir = path.join(home, '.ssh');
  return { dir, key: path.join(dir, KEY_NAME), pub: path.join(dir, `${KEY_NAME}.pub`) };
}

// One ed25519 public key line, checked down to its bytes (ssh's wire form: "ssh-ed25519", then 32 bytes), and given
// back as Breeze writes it everywhere: "ssh-ed25519 <base64> breeze-code". Whatever comment it had is dropped.
export function validPublicKey(v: unknown): Checked<string> {
  const s = typeof v === 'string' ? v.replace(/\r?\n$/, '') : '';
  const m = /^ssh-ed25519 ([A-Za-z0-9+/]{68})(?: [\x21-\x7e][\x20-\x7e]*)?$/.exec(s);
  if (!m) return { ok: false, error: 'That is not an ed25519 public key' };
  const b = Buffer.from(m[1], 'base64');
  const want = Buffer.concat([Buffer.from([0, 0, 0, 11]), Buffer.from('ssh-ed25519'), Buffer.from([0, 0, 0, 32])]);
  if (b.length !== 51 || !b.subarray(0, 19).equals(want) || b.toString('base64') !== m[1]) return { ok: false, error: 'That is not an ed25519 public key' };
  return { ok: true, value: `ssh-ed25519 ${m[1]} ${KEY_COMMENT}` };
}
// "ssh-ed25519 <base64>": what makes two lines the same key, whatever their comments or options.
export const keyId = (line: string) => line.split(' ').slice(0, 2).join(' ');

function isFile(p: string): boolean { try { return fs.statSync(p).isFile(); } catch { return false; } }

// The key when both halves are there; nothing is made.
export function readBreezeKey(home: string): { publicKey: string; keyPath: string } | null {
  const { key, pub } = keyPaths(home);
  if (!isFile(key) || !isFile(pub)) return null;
  try {
    const v = validPublicKey(fs.readFileSync(pub, 'utf8').trim());
    return v.ok ? { publicKey: v.value, keyPath: key } : null;
  } catch { return null; }
}

// Makes the key if it isn't there (ssh-keygen, no passphrase), never overwriting a file: a private key without its
// .pub gets the .pub back from it; a .pub alone is left where it is and named.
export async function ensureBreezeKey(o: { home: string; run: Run; keygen: string }): Promise<
  { ok: true; publicKey: string; keyPath: string; created: boolean } | { ok: false; error: string }> {
  const { dir, key, pub } = keyPaths(o.home);
  try { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); } catch (e) { return { ok: false, error: `Breeze could not make ${dir}: ${errText(e)}` }; }
  const hasKey = fs.existsSync(key), hasPub = fs.existsSync(pub);
  if (hasKey && hasPub) {
    const v = validPublicKey(fs.readFileSync(pub, 'utf8').trim());
    if (!v.ok) return { ok: false, error: `${pub} is not an ed25519 public key. Breeze leaves it alone.` };
    return { ok: true, publicKey: v.value, keyPath: key, created: false };
  }
  if (hasKey) {
    const r = await o.run(o.keygen, ['-y', '-f', key], { timeout: 30000 });
    const v = validPublicKey(r.stdout.trim());
    if (r.code !== 0 || !v.ok) return { ok: false, error: `Breeze could not read the public half of ${key}: ${lastLine(r.stderr) || r.error || 'it is not an ed25519 key'}` };
    try { fs.writeFileSync(pub, v.value + '\n', { flag: 'wx' }); } catch (e) { return { ok: false, error: `Breeze could not write ${pub}: ${errText(e)}` }; }
    return { ok: true, publicKey: v.value, keyPath: key, created: false };
  }
  if (hasPub) return { ok: false, error: `${pub} is there without its private key, and Breeze will not replace it. Move or delete that file, then try again.` };
  const r = await o.run(o.keygen, ['-q', '-t', 'ed25519', '-N', '', '-C', KEY_COMMENT, '-f', key], { timeout: 60000 });
  if (r.code !== 0 || !isFile(key) || !isFile(pub)) return { ok: false, error: `ssh-keygen could not make Breeze's key: ${lastLine(r.stderr) || r.error || `exit code ${r.code}`}` };
  const v = validPublicKey(fs.readFileSync(pub, 'utf8').trim());
  if (!v.ok) return { ok: false, error: 'ssh-keygen made a key Breeze cannot read' };
  return { ok: true, publicKey: v.value, keyPath: key, created: true };
}

/* ----- authorized_keys, edited here (this PC, unelevated) ----- */
// A line holds the key when it isn't a comment and has "ssh-ed25519 <base64>" as two of its words.
const lineHas = (line: string, id: string) => { const l = line.trim(); return !l.startsWith('#') && ` ${l} `.includes(` ${id} `); };

export function authorizedKeysAdd(text: string, line: string): { text: string; changed: boolean } {
  const id = keyId(line);
  if (text.split('\n').some(l => lineHas(l, id))) return { text, changed: false };
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const pre = text && !text.endsWith('\n') ? nl : '';
  return { text: text + pre + line + nl, changed: true };
}
export function authorizedKeysRemove(text: string, line: string): { text: string; changed: boolean } {
  const id = keyId(line);
  const lines = text.split(/(?<=\n)/);
  const keep = lines.filter(l => !lineHas(l, id));
  return keep.length === lines.length ? { text, changed: false } : { text: keep.join(''), changed: true };
}
function editKeysFile(file: string, edit: (t: string) => { text: string; changed: boolean }): string | null {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const st = fs.lstatSync(file, { throwIfNoEntry: false });
    if (st && !st.isFile()) return `${file} is not a plain file, so Breeze left it alone`;
    const r = edit(st ? fs.readFileSync(file, 'utf8') : '');
    if (r.changed) fs.writeFileSync(file, r.text, { mode: 0o600 });
    return null;
  } catch (e) { return errText(e); }
}

/* ----- Installing the key on a server ----- */
// Run by the server's sh (the login shell may be fish or csh, so: one line, single-quoted, no ! and no backslash).
// The key is read from stdin and checked again there; ~/.ssh is 700, authorized_keys 600; the line is added once,
// after a newline if the file lacks one.
const POSIX_INSTALL_SCRIPT = [
  'umask 077',
  'IFS= read -r k || [ -n "$k" ] || exit 3',
  'k=$(printf %s "$k" | tr -d "[:cntrl:]")',
  'set -f', 'set -- $k', 'set +f',
  '[ "$#" -eq 3 ] && [ "$1" = ssh-ed25519 ] || exit 3',
  'printf %s "$2$3" | grep -q "[^A-Za-z0-9+/=._@-]" && exit 3',
  'b="$1 $2"', 'd="$HOME/.ssh"', 'f="$d/authorized_keys"',
  'mkdir -p "$d" && chmod 700 "$d" || exit 4',
  '[ -f "$f" ] || : > "$f" || exit 4',
  'chmod 600 "$f" || exit 4',
  'if grep -v "^[[:space:]]*#" "$f" | grep -qF -- "$b"; then exit 0; fi',
  'if [ -s "$f" ]; then case "$(tail -c 1 "$f" | wc -l | tr -d " ")" in 0) echo >> "$f" || exit 4;; esac; fi',
  'echo "$1 $2 $3" >> "$f" || exit 4',
].join('; ');

// PowerShell's half of the same rules, shared by the server script and the elevated one.
export const PS_KEY_FUNCTIONS = [
  "function Test-HasKey([string]$l, [string]$id) { $l = $l.Trim(); return (-not $l.StartsWith('#')) -and (' ' + $l + ' ').Contains(' ' + $id + ' ') }",
  "function Get-KeyId([string]$k) { return ($k -split ' ')[0..1] -join ' ' }",
  'function Test-Plain([string]$f) { return -not ((Get-Item -LiteralPath $f -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) }',
  'function Add-BreezeKey([string]$f, [string]$k) {',
  " $id = Get-KeyId $k; $t = ''",
  ' if (Test-Path -LiteralPath $f) { if (-not (Test-Plain $f)) { return 14 }; $t = [IO.File]::ReadAllText($f) }',
  ' foreach ($l in ($t -split "`n")) { if (Test-HasKey $l $id) { return 0 } }',
  " $pre = ''; if ($t.Length -gt 0 -and -not $t.EndsWith(\"`n\")) { $pre = \"`r`n\" }",
  ' [IO.File]::AppendAllText($f, $pre + $k + "`r`n", (New-Object Text.UTF8Encoding $false)); return 0',
  '}',
  'function Remove-BreezeKey([string]$f, [string]$k) {',
  ' if (-not (Test-Path -LiteralPath $f)) { return 0 }; if (-not (Test-Plain $f)) { return 14 }',
  " $id = Get-KeyId $k; $t = [IO.File]::ReadAllText($f)",
  " $n = -join @(foreach ($l in [regex]::Split($t, '(?<=\\n)')) { if (-not (Test-HasKey $l $id)) { $l } })",
  ' if ($n -ne $t) { [IO.File]::WriteAllText($f, $n, (New-Object Text.UTF8Encoding $false)) }; return 0',
  '}',
  // %ProgramData%\ssh must be a real folder owned by Administrators or SYSTEM before anything elevated writes in it:
  // an ordinary user can make folders under %ProgramData%, and could have made this one, or a link, first.
  'function Test-AdminDir([string]$d) {',
  ' if (-not (Test-Path -LiteralPath $d -PathType Container)) { return $false }; if (-not (Test-Plain $d)) { return $false }',
  " $o = (Get-Acl -LiteralPath $d).GetOwner([Security.Principal.SecurityIdentifier]).Value; return ($o -eq 'S-1-5-32-544' -or $o -eq 'S-1-5-18')",
  '}',
  // administrators_authorized_keys: Administrators and SYSTEM only, by SID (names are translated), nothing inherited.
  'function Lock-AdminKeys([string]$f) {',
  ' $a = New-Object Security.AccessControl.FileSecurity; $a.SetAccessRuleProtection($true, $false)',
  " foreach ($s in 'S-1-5-32-544', 'S-1-5-18') { $a.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier $s), 'FullControl', 'Allow'))) }",
  ' [IO.File]::SetAccessControl($f, $a)',
  '}',
].join('\n');

// An administrator's keys are read from %ProgramData%\ssh (sshd_config's "Match Group administrators"). Membership
// is read by SID, so it works in any language and in a filtered (UAC) token, where the group is deny-only.
export const PS_ADMIN_CHECK = "$admin = [bool]((whoami.exe /groups) -match 'S-1-5-32-544')";
export const WINDOWS_INSTALL_SCRIPT = [
  "$ErrorActionPreference = 'Stop'",
  PS_KEY_FUNCTIONS,
  '$k = ([string][Console]::In.ReadLine()).Trim()',
  "if ($k -cnotmatch '^ssh-ed25519 [A-Za-z0-9+/]+={0,3} [A-Za-z0-9._@-]+$') { exit 3 }",
  PS_ADMIN_CHECK,
  'try {',
  " if ($admin) { $d = Join-Path $env:ProgramData 'ssh'; if (-not (Test-AdminDir $d)) { exit 14 }; $f = Join-Path $d 'administrators_authorized_keys'; $r = Add-BreezeKey $f $k; if ($r) { exit $r }; Lock-AdminKeys $f }",
  " else { $d = Join-Path $env:USERPROFILE '.ssh'; if (-not (Test-Path -LiteralPath $d)) { [void](New-Item -ItemType Directory -Path $d) }; $r = Add-BreezeKey (Join-Path $d 'authorized_keys') $k; if ($r) { exit $r } }",
  '} catch { exit 13 }',
  'exit 0',
].join('\n');

export const encodePowerShell = (script: string) => Buffer.from(script, 'utf16le').toString('base64');
export type ServerKind = 'posix' | 'windows';
export function remoteInstallCommand(kind: ServerKind): string {
  return kind === 'windows'
    ? `powershell -NoProfile -NonInteractive -EncodedCommand ${encodePowerShell(WINDOWS_INSTALL_SCRIPT)}`
    : `sh -c '${POSIX_INSTALL_SCRIPT}'`;
}
// ssh to the host as usual (password through the askpass bridge), no terminal, then the constant command.
export function installArgs(h: SshHost, kind: ServerKind): string[] {
  return ['-T', ...commonArgs(h), '--', h.host, remoteInstallCommand(kind)];
}
// Only Breeze's key, no password or keyboard prompts; host keys still asked about.
export function verifyArgs(h: SshHost, keyPath: string): string[] {
  const a = ['-T', '-o', 'StrictHostKeyChecking=ask', '-o', 'BatchMode=no', '-o', 'ConnectTimeout=20',
    '-o', 'PasswordAuthentication=no', '-o', 'KbdInteractiveAuthentication=no', '-o', 'PreferredAuthentications=publickey',
    '-i', keyPath, '-o', 'IdentitiesOnly=yes', '-p', String(h.port)];
  if (h.user) a.push('-l', h.user);
  return [...a, '--', h.host, 'exit'];
}
// This PC's "Working" check, read in the background: nothing may be asked, and an unknown host key fails it.
export function localProbeArgs(user: string, keyPath: string): string[] {
  return ['-T', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes', '-o', 'ConnectTimeout=8',
    '-o', 'PasswordAuthentication=no', '-o', 'KbdInteractiveAuthentication=no', '-i', keyPath, '-o', 'IdentitiesOnly=yes',
    '-p', '22', '-l', user, '--', '127.0.0.1', 'exit'];
}

// What went wrong, in plain words. `rejected` is ssh's "Permission denied".
export function sshFailure(r: RunResult, kind: ServerKind): { error: string; rejected: boolean } {
  const e = r.stderr;
  if (/Permission denied/i.test(e)) return { error: 'The server rejected the sign-in. Check the user name and password.', rejected: true };
  if (/Host key verification failed/i.test(e)) return { error: 'The host key was not accepted, so nothing was sent to the server.', rejected: false };
  if (kind === 'posix' && (/is not recognized|CommandNotFoundException/i.test(e) || r.code === 9009)) return { error: 'The server did not run the Linux or macOS commands. If it is a Windows server, choose Windows.', rejected: false };
  if (kind === 'windows' && (/command not found|not found/i.test(e) || r.code === 127)) return { error: 'The server did not run the Windows commands. If it is a Linux or macOS server, choose Linux or macOS.', rejected: false };
  if (r.code === 3) return { error: 'The server did not accept the key Breeze sent.', rejected: false };
  if (r.code === 4) return { error: 'The server could not write ~/.ssh/authorized_keys.', rejected: false };
  if (r.code === 13) return { error: 'The server could not add the key to its authorized keys file.', rejected: false };
  if (r.code === 14) return { error: 'The server\'s administrators key folder is not owned by administrators, so nothing was written there.', rejected: false };
  if (/Could not resolve|Connection refused|timed out|No route|Network is unreachable/i.test(e)) return { error: `Breeze could not reach the server: ${lastLine(e)}`, rejected: false };
  return { error: `Adding the key did not work: ${lastLine(e) || r.error || `exit code ${r.code}`}`, rejected: false };
}

type AskEnv = (label: string) => Promise<{ env: Record<string, string>; token: string }>;
async function withAsk<T>(askEnv: AskEnv, release: (t: string) => void, label: string, work: (env: Record<string, string>) => Promise<T>): Promise<T> {
  const { env, token } = await askEnv(label);
  try { return await work(env); } finally { release(token); }
}

// Installs Breeze's key on a saved host, then signs in with that key alone. Only then does the caller set the host's
// identity file (to `identity`): a host that had another key keeps it if anything here fails.
export async function setUpKeySignIn(o: {
  host: SshHost; kind: ServerKind; run: Run; program: string; keygen: string; home: string;
  askEnv: AskEnv; release: (token: string) => void; baseEnv: NodeJS.ProcessEnv;
}): Promise<{ ok: true; identity: string } | { ok: false; error: string; rejected?: boolean }> {
  if (o.kind !== 'posix' && o.kind !== 'windows') return { ok: false, error: 'Choose the server type' };
  const key = await ensureBreezeKey({ home: o.home, run: o.run, keygen: o.keygen });
  if (!key.ok) return key;
  const put = await withAsk(o.askEnv, o.release, o.host.name, env =>
    o.run(o.program, installArgs(o.host, o.kind), { input: key.publicKey + '\n', env: { ...o.baseEnv, ...env }, timeout: 5 * 60 * 1000 }));
  if (put.code !== 0) return { ok: false, ...sshFailure(put, o.kind) };
  const check = await withAsk(o.askEnv, o.release, o.host.name, env =>
    o.run(o.program, verifyArgs(o.host, key.keyPath), { env: { ...o.baseEnv, ...env }, timeout: 2 * 60 * 1000 }));
  if (check.code !== 0) return { ok: false, error: `The key was added, but signing in with it did not work: ${lastLine(check.stderr) || check.error || `exit code ${check.code}`}` };
  return { ok: true, identity: key.keyPath };
}

/* ----- This PC (Windows) ----- */
export type StartType = 'auto' | 'manual' | 'disabled' | 'other';
// sshd's state by number (ServiceControllerStatus 4 = Running; StartType 2 Automatic, 3 Manual, 4 Disabled), never
// by Windows' translated words.
export const SERVICE_QUERY = "$s = Get-Service -Name sshd -ErrorAction SilentlyContinue; if ($s) { 'sshd {0} {1}' -f [int]$s.Status, [int]$s.StartType } else { 'sshd none' }";
export function parseServiceState(out: string): { installed: boolean; running: boolean; startType: StartType | null } | null {
  const m = /^sshd (?:(none)|(\d+) (\d+))\s*$/m.exec(out ?? '');
  if (!m) return null;
  if (m[1]) return { installed: false, running: false, startType: null };
  const st = Number(m[3]);
  return { installed: true, running: Number(m[2]) === 4, startType: st === 2 ? 'auto' : st === 3 ? 'manual' : st === 4 ? 'disabled' : 'other' };
}
export const isAdminGroups = (whoami: string) => /\bS-1-5-32-544\b/.test(whoami ?? '');

// A value for a PowerShell single-quoted string. Printable ASCII only: PowerShell also ends a string at the curly
// quotes (U+2018 to U+201B), so anything outside ASCII is refused rather than escaped.
export function psQuote(v: string): string {
  if (typeof v !== 'string' || !/^[\x20-\x7e]*$/.test(v)) throw new Error('A value for the set-up script is not plain text');
  return `'${v.replaceAll("'", "''")}'`;
}

// The script run elevated. setup: install the server if it isn't (then, and only then, turn its firewall rule off,
// so only this PC can connect), start it (startup type left as it is), and with `publicKey` (the signed-in user is
// an administrator) add Breeze's key to administrators_authorized_keys. off: stop the server and, with `publicKey`,
// take Breeze's line out again. Each step that fails exits with its own code.
export function buildElevatedScript(o: { action: 'setup' | 'off'; publicKey?: string }): string {
  if (o.action !== 'setup' && o.action !== 'off') throw new Error('Unknown set-up action');
  let key = '';
  if (o.publicKey != null) {
    const v = validPublicKey(o.publicKey);
    if (!v.ok) throw new Error(v.error);
    key = v.value;
  }
  // Windows' own modules only: the default path lists the user's Documents folder first, which anyone running as the
  // user could fill with a module that then runs elevated.
  const head = ["$ErrorActionPreference = 'Stop'", "$ProgressPreference = 'SilentlyContinue'", "$env:PSModulePath = Join-Path $PSHOME 'Modules'"];
  const keyDir = "$d = Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'ssh'; $f = Join-Path $d 'administrators_authorized_keys'";
  const keyPart = key ? [PS_KEY_FUNCTIONS, `$k = ${psQuote(key)}`] : [];
  if (o.action === 'off') {
    return [...head, ...keyPart,
      'try { $s = Get-Service -Name sshd -ErrorAction SilentlyContinue; if ($s -and [int]$s.Status -ne 1) { Stop-Service -Name sshd } } catch { exit 20 }',
      ...(key ? [`try { ${keyDir}; if (Test-Path -LiteralPath $d) { if (-not (Test-AdminDir $d)) { exit 14 }; $r = Remove-BreezeKey $f $k; if ($r) { exit $r } } } catch { exit 21 }`] : []),
      'exit 0'].join('\n');
  }
  const fw = "$r = Get-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' -ErrorAction SilentlyContinue; if ($r) { Disable-NetFirewallRule -Name 'OpenSSH-Server-In-TCP' }";
  return [...head, ...keyPart,
    '$fresh = $false',
    'if (-not (Get-Service -Name sshd -ErrorAction SilentlyContinue)) {',
    " try { [void](Add-WindowsCapability -Online -Name 'OpenSSH.Server~~~~0.0.1.0') } catch { exit 10 }",
    ' if (-not (Get-Service -Name sshd -ErrorAction SilentlyContinue)) { exit 10 }',
    ' $fresh = $true',
    '}',
    `if ($fresh) { try { ${fw} } catch { exit 11 } }`,
    'try { if ([int](Get-Service -Name sshd).Status -ne 4) { Start-Service -Name sshd } } catch { exit 12 }',
    // Again once it runs, in case the rule only appeared then; if that fails the server is stopped again.
    `if ($fresh) { try { ${fw} } catch { Stop-Service -Name sshd -ErrorAction SilentlyContinue; exit 11 } }`,
    ...(key ? [`try { ${keyDir}; if (-not (Test-AdminDir $d)) { exit 14 }; $r = Add-BreezeKey $f $k; if ($r) { exit $r }; Lock-AdminKeys $f } catch { exit 13 }`] : []),
    'exit 0'].join('\n');
}

// Finds a Win32 error under PowerShell's wrappers: 1223 is ERROR_CANCELLED (the UAC prompt was declined).
export const PS_NATIVE_CODE = 'function Get-NativeCode($e) { while ($e) { if ($e -is [ComponentModel.Win32Exception]) { if ($e.NativeErrorCode -eq 1223) { return 1223 }; return 1224 }; $e = $e.InnerException }; return 1224 }';
// Run unelevated: starts Windows PowerShell (by its full path in System32) elevated, with the script inline from
// BREEZE_ELEVATED, waits however long it takes, and exits with its code. 1223: UAC cancelled; 1224: did not start.
export const ELEVATE_LAUNCHER = [
  "$ErrorActionPreference = 'Stop'",
  PS_NATIVE_CODE,
  '$b = [string]$env:BREEZE_ELEVATED',
  "if ($b -cnotmatch '^[A-Za-z0-9+/=]+$') { exit 1224 }",
  '$i = New-Object Diagnostics.ProcessStartInfo',
  "$i.FileName = Join-Path ([Environment]::SystemDirectory) 'WindowsPowerShell\\v1.0\\powershell.exe'",
  "$i.Arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ' + $b",
  "$i.Verb = 'runas'",
  '$i.UseShellExecute = $true',
  '$i.WindowStyle = [Diagnostics.ProcessWindowStyle]::Hidden',
  'try { $p = [Diagnostics.Process]::Start($i) } catch { exit (Get-NativeCode $_.Exception) }',
  'if (-not $p) { exit 1224 }',
  '$p.WaitForExit()',
  'exit $p.ExitCode',
].join('\n');

// The launcher goes in on stdin (`-Command -`, one statement per line), not as -EncodedCommand: antivirus such as
// Bitdefender refuses to start an encoded command that builds a ShellExecute ProcessStartInfo (EPERM, exit code null).
export async function runElevated(o: { run: Run; powershell: string; script: string; baseEnv: NodeJS.ProcessEnv }): Promise<{ code: number | null; cancelled: boolean }> {
  const r = await o.run(o.powershell, ['-NoProfile', '-NonInteractive', '-Command', '-'],
    { input: ELEVATE_LAUNCHER + '\n', env: { ...o.baseEnv, BREEZE_ELEVATED: encodePowerShell(o.script) } });
  return { code: r.code, cancelled: r.code === 1223 };
}
export function elevatedExitMessage(code: number | null): string {
  switch (code) {
    case 10: return 'Installing the Windows SSH server did not work. Check that this PC is online, then try again.';
    case 11: return 'Turning off the SSH server\'s firewall rule did not work, so Breeze left the server off.';
    case 12: return 'Starting the SSH server did not work.';
    case 13: return 'Adding Breeze\'s key for administrators did not work.';
    case 14: return 'The SSH server\'s settings folder is not owned by administrators, so Breeze did not write to it.';
    case 20: return 'Stopping the SSH server did not work.';
    case 21: return 'Removing Breeze\'s key did not work.';
    case 1224: return 'Windows could not start the set-up.';
    case null: return 'PowerShell did not start or was stopped, so nothing was set up. Antivirus can block it: check its log, then try again.'; // spawn failed or killed: no code to show
    default: return `The set-up stopped with exit code ${code}.`;
  }
}

// "This PC" in the saved hosts: one entry (127.0.0.1, port 22, this user, Breeze's key), updated in place.
export function withThisPc(list: SshHost[], user: string, keyPath: string, opts: { exists?: (p: string) => boolean } = {}): SshHost[] {
  const at = list.findIndex(h => h.name === THIS_PC && h.host === '127.0.0.1');
  const r = validHost({ id: at >= 0 ? list[at].id : undefined, name: THIS_PC, user, host: '127.0.0.1', port: 22, identity: keyPath }, opts);
  if (!r.ok) throw new Error(r.error);
  const out = [...list];
  if (at >= 0) out[at] = r.value; else out.push(r.value);
  return out;
}

export interface LocalState {
  supported: boolean;
  state?: 'missing' | 'off' | 'on' | 'working' | 'unknown';
  startType?: StartType | null; admin?: boolean; user?: string; hasKey?: boolean;
  busy?: 'setup' | 'off' | null; installing?: boolean;
}
export type LocalResult = { ok: true; freshInstall?: boolean; firewallNote?: boolean; verified?: boolean; note?: string }
  | { ok: false; cancelled?: boolean; message?: string; error?: string };
interface LocalDeps {
  platform: string; run: Run; home: string; user: string; baseEnv: NodeJS.ProcessEnv;
  programs: { ssh?: string; keygen?: string; powershell?: string; whoami?: string };
  askEnv: AskEnv; release: (token: string) => void;
  saveThisPc: (keyPath: string) => void; changed: (s: LocalState) => void;
}

// This PC's SSH server: its state (read unelevated), and set up / turn off, one at a time.
export class LocalSetup {
  busy: 'setup' | 'off' | null = null;
  private installing = false;
  private readonly d: LocalDeps;
  constructor(d: LocalDeps) { this.d = d; }

  private emit(): void { void this.state().then(s => this.d.changed(s), () => {}); }
  private async service() {
    const r = await this.d.run(this.d.programs.powershell!, ['-NoProfile', '-NonInteractive', '-Command', SERVICE_QUERY], { timeout: 30000, env: this.d.baseEnv });
    return parseServiceState(r.stdout);
  }
  private async admin(): Promise<boolean> {
    const r = await this.d.run(this.d.programs.whoami!, ['/groups'], { timeout: 15000, env: this.d.baseEnv });
    return isAdminGroups(r.stdout);
  }

  async state(): Promise<LocalState> {
    if (this.d.platform !== 'win32') return { supported: false };
    const base: LocalState = { supported: true, user: this.d.user, busy: this.busy, installing: this.installing };
    const svc = await this.service();
    if (!svc) return { ...base, state: 'unknown' };
    const key = readBreezeKey(this.d.home);
    const admin = await this.admin();
    let state: LocalState['state'] = !svc.installed ? 'missing' : !svc.running ? 'off' : 'on';
    if (state === 'on' && key) {
      const p = await this.d.run(this.d.programs.ssh!, localProbeArgs(this.d.user, key.keyPath), { timeout: 20000, env: this.d.baseEnv });
      if (p.code === 0) state = 'working';
    }
    return { ...base, state, startType: svc.startType, admin, hasKey: !!key };
  }

  async setup(): Promise<LocalResult> {
    if (this.d.platform !== 'win32') return { ok: false, error: 'Setting up this PC works on Windows only' };
    if (this.busy) return { ok: false, error: 'Set-up is already running' };
    this.busy = 'setup';
    try {
      this.emit();
      const pre = await this.service();
      if (!pre) return { ok: false, error: 'Breeze could not read the SSH server\'s state.' };
      if (pre.installed && pre.startType === 'disabled') return { ok: false, error: 'Windows is set never to start the SSH server (its startup type is Disabled). Breeze leaves that setting alone, so nothing changed.' };
      const key = await ensureBreezeKey({ home: this.d.home, run: this.d.run, keygen: this.d.programs.keygen! });
      if (!key.ok) return { ok: false, error: key.error };
      const admin = await this.admin();
      if (!pre.installed || !pre.running || admin) {
        this.installing = !pre.installed;
        this.emit();
        const r = await runElevated({ run: this.d.run, powershell: this.d.programs.powershell!, script: buildElevatedScript({ action: 'setup', publicKey: admin ? key.publicKey : undefined }), baseEnv: this.d.baseEnv });
        if (r.cancelled) return { ok: false, cancelled: true, message: 'Setup was cancelled. Nothing changed.' };
        if (r.code !== 0) return { ok: false, error: elevatedExitMessage(r.code) };
      }
      if (!admin) {
        const err = editKeysFile(path.join(keyPaths(this.d.home).dir, 'authorized_keys'), t => authorizedKeysAdd(t, key.publicKey));
        if (err) return { ok: false, error: `The SSH server is on, but adding Breeze's key did not work: ${err}` };
      }
      try { this.d.saveThisPc(key.keyPath); } catch (e) { return { ok: false, error: `The SSH server is on, but Breeze could not save This PC: ${errText(e)}` }; }
      // Signs in once with the key, asking about this PC's host key the first time, so Connect needs nothing more.
      const h = validHost({ name: THIS_PC, user: this.d.user, host: '127.0.0.1', port: 22, identity: key.keyPath }, { exists: () => true });
      let verified = false, note = '';
      if (h.ok) {
        const v = await withAsk(this.d.askEnv, this.d.release, THIS_PC, env =>
          this.d.run(this.d.programs.ssh!, verifyArgs(h.value, key.keyPath), { env: { ...this.d.baseEnv, ...env }, timeout: 2 * 60 * 1000 }));
        verified = v.code === 0;
        if (!verified) note = lastLine(v.stderr) || v.error || '';
      }
      return { ok: true, freshInstall: !pre.installed, firewallNote: pre.installed, verified, ...(note ? { note } : {}) };
    } finally {
      this.busy = null;
      this.installing = false;
      this.emit();
    }
  }

  async off(): Promise<LocalResult> {
    if (this.d.platform !== 'win32') return { ok: false, error: 'This works on Windows only' };
    if (this.busy) return { ok: false, error: 'Set-up is already running' };
    this.busy = 'off';
    try {
      this.emit();
      const key = readBreezeKey(this.d.home);
      const admin = await this.admin();
      const r = await runElevated({ run: this.d.run, powershell: this.d.programs.powershell!, script: buildElevatedScript({ action: 'off', publicKey: admin && key ? key.publicKey : undefined }), baseEnv: this.d.baseEnv });
      if (r.cancelled) return { ok: false, cancelled: true, message: 'Turning off was cancelled. Nothing changed.' };
      if (r.code !== 0) return { ok: false, error: elevatedExitMessage(r.code) };
      if (!admin && key) {
        const err = editKeysFile(path.join(keyPaths(this.d.home).dir, 'authorized_keys'), t => authorizedKeysRemove(t, key.publicKey));
        if (err) return { ok: false, error: `The SSH server is off, but removing Breeze's key did not work: ${err}` };
      }
      return { ok: true };
    } finally {
      this.busy = null;
      this.emit();
    }
  }
}
