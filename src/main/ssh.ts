// SSH through the system's own ssh: saved hosts, a terminal tab running ssh to one, and local port forwards.
// Plain Node with no Electron, so test/ssh.test.js can run it.
//
// Everything the page sends is checked here before it gets near ssh (validHost and friends): ssh is always started
// with an argument array, never through a shell, nothing may start with "-" (it would read as one of ssh's options),
// the destination comes after "--", and forwards listen on 127.0.0.1 only. Host keys are checked as ssh's
// StrictHostKeyChecking=ask does: an unknown key is shown to the user (AskpassBridge), never accepted on its own.
// Passwords are never stored: ssh asks for one through the bridge each time, and the answer only passes through.
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import type { ChildProcess, SpawnOptions } from 'node:child_process';

export interface SshHost { id: string; name: string; user: string; host: string; port: number; identity: string }
export interface SshTunnel {
  id: number; hostId: string; hostName: string; localPort: number; remotePort: number; url: string;
  state: 'starting' | 'open' | 'failed'; error?: string;
}
type Checked<T> = { ok: true; value: T } | { ok: false; error: string };

export const MAX_HOSTS = 50;
export const MAX_TUNNELS = 20;
const CTRL = /[\u0000-\u001f\u007f]/;

/* ----- Checking what the page sends ----- */
export function validName(v: unknown): Checked<string> {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return { ok: false, error: 'Give the host a name' };
  if (s.length > 60 || CTRL.test(s)) return { ok: false, error: 'The name must be 1 to 60 plain characters' };
  return { ok: true, value: s };
}
// Empty leaves it to ssh (the config file or the local user name). DOMAIN\user and user@domain are allowed: the user
// goes to ssh as -l's value, never inside the destination.
export function validUser(v: unknown): Checked<string> {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return { ok: true, value: '' };
  if (!/^[A-Za-z0-9_][A-Za-z0-9._@\\$-]{0,63}$/.test(s)) return { ok: false, error: 'User names use letters, digits and . _ - @ \\ only, and cannot start with -' };
  return { ok: true, value: s };
}
// A host name (or an alias from ~/.ssh/config), an IPv4 address or an IPv6 address without brackets.
export function validHostName(v: unknown): Checked<string> {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return { ok: false, error: 'Enter a host' };
  if (s.startsWith('-')) return { ok: false, error: 'A host cannot start with -' };
  if (s.includes(':')) return net.isIPv6(s) ? { ok: true, value: s } : { ok: false, error: 'That is not a valid IPv6 address' };
  const label = '[A-Za-z0-9_](?:[A-Za-z0-9_-]{0,61}[A-Za-z0-9_])?';
  if (s.length > 253 || !new RegExp(`^${label}(?:\\.${label})*\\.?$`).test(s)) return { ok: false, error: 'Hosts use letters, digits, dots and hyphens only' };
  return { ok: true, value: s };
}
export function validPort(v: unknown, what = 'Port'): Checked<number> {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\d{1,5}$/.test(v.trim()) ? Number(v.trim()) : NaN;
  if (!Number.isInteger(n) || n < 1 || n > 65535) return { ok: false, error: `${what} must be a whole number from 1 to 65535` };
  return { ok: true, value: n };
}
// Optional. A key file that is there: absolute (or ~/...), no line breaks, not starting with -.
export function validIdentity(v: unknown, home = os.homedir(), exists: (p: string) => boolean = isFile): Checked<string> {
  const s = typeof v === 'string' ? v.trim() : '';
  if (!s) return { ok: true, value: '' };
  if (s.startsWith('-') || CTRL.test(s) || s.length > 1024) return { ok: false, error: 'That identity file path is not allowed' };
  const p = /^~(?=$|[\\/])/.test(s) ? path.join(home, s.slice(1)) : s;
  if (!path.isAbsolute(p)) return { ok: false, error: 'Use the identity file\'s full path' };
  const abs = path.resolve(p);
  if (!exists(abs)) return { ok: false, error: 'No identity file there' };
  return { ok: true, value: abs };
}
function isFile(p: string): boolean { try { return fs.statSync(p).isFile(); } catch { return false; } }

// A whole host from the page (or from breeze-state.json, which is checked again on the way in). Any error stops it.
export function validHost(v: unknown, opts: { home?: string; exists?: (p: string) => boolean } = {}): Checked<SshHost> {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const name = validName(o.name); if (!name.ok) return name;
  const user = validUser(o.user); if (!user.ok) return user;
  const host = validHostName(o.host); if (!host.ok) return host;
  const port = validPort(o.port ?? 22); if (!port.ok) return port;
  const identity = validIdentity(o.identity, opts.home, opts.exists); if (!identity.ok) return identity;
  const id = typeof o.id === 'string' && /^[a-f0-9]{16}$/.test(o.id) ? o.id : crypto.randomBytes(8).toString('hex');
  return { ok: true, value: { id, name: name.value, user: user.value, host: host.value, port: port.value, identity: identity.value } };
}
// Saved hosts read back: the good ones, at most MAX_HOSTS. A key file that has since gone keeps the host (ssh says so).
export function loadHosts(v: unknown): SshHost[] {
  if (!Array.isArray(v)) return [];
  const out: SshHost[] = [];
  for (const h of v.slice(0, MAX_HOSTS)) {
    const r = validHost(h, { exists: () => true });
    if (r.ok && !out.some(x => x.id === r.value.id)) out.push(r.value);
  }
  return out;
}

/* ----- ssh's arguments ----- */
// For both kinds: host keys checked and asked about, prompts allowed (through SSH_ASKPASS), the user's key if given.
export function commonArgs(h: SshHost): string[] {
  const a = ['-o', 'StrictHostKeyChecking=ask', '-o', 'BatchMode=no', '-o', 'ConnectTimeout=20', '-p', String(h.port)];
  if (h.user) a.push('-l', h.user);
  if (h.identity) a.push('-i', h.identity, '-o', 'IdentitiesOnly=yes');
  return a;
}
// A terminal tab: -tt asks for a terminal on the far side, though the tab's input is a pipe here.
export function terminalArgs(h: SshHost): string[] {
  return ['-tt', ...commonArgs(h), '--', h.host];
}
// 127.0.0.1:<local> here to localhost:<remote> on the host; no shell, no command. ssh quits if it can't listen.
export function forwardSpec(localPort: number, remotePort: number): string {
  return `127.0.0.1:${localPort}:localhost:${remotePort}`;
}
export function forwardArgs(h: SshHost, localPort: number, remotePort: number): string[] {
  return ['-N', '-T', ...commonArgs(h), '-o', 'ExitOnForwardFailure=yes', '-o', 'GatewayPorts=no',
    '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3', '-L', forwardSpec(localPort, remotePort), '--', h.host];
}
// Windows' own OpenSSH by its full path when it is there, else whatever ssh is on the PATH. `tool` is ssh or
// ssh-keygen (the key set-up in sshsetup.ts).
export function sshProgram(platform = process.platform, env: NodeJS.ProcessEnv = process.env, exists: (p: string) => boolean = isFile, tool: 'ssh' | 'ssh-keygen' = 'ssh'): string {
  if (platform === 'win32') {
    const own = path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', `${tool}.exe`);
    if (exists(own)) return own;
    return `${tool}.exe`;
  }
  return tool;
}

/* ----- ssh's questions ----- */
// A host key to confirm ("... (yes/no/[fingerprint])?"), ssh asking again after an answer it didn't take, or
// anything else (a password, a passphrase, a code), which is typed and hidden.
export type AskKind = 'confirm' | 'retry' | 'secret';
export function askKind(prompt: string): AskKind {
  if (/\(yes\/no(?:\/\[fingerprint\])?\)\?\s*$/i.test(prompt)) return 'confirm';
  if (/^Please type 'yes', 'no'/i.test(prompt.trim())) return 'retry';
  return 'secret';
}
export interface AskRequest { kind: 'confirm' | 'secret'; prompt: string; label: string }

// The pipe sshaskpass.js talks to. Each ssh gets its own token (and its host's name for the dialog); a question with
// an unknown token gets no answer. After the user cancels one, that ssh's later questions are refused at once, so a
// cancelled password isn't asked for three more times.
export class AskpassBridge {
  private server: net.Server | null = null;
  private pipe = '';
  private ready: Promise<void> | null = null;
  private tokens = new Map<string, { label: string; refused: boolean }>();
  private readonly dir: string;
  private readonly exec: string;
  private readonly platform: string;
  private readonly helper: string;
  private readonly ask: (q: AskRequest) => Promise<string | null>;

  constructor(opts: { dir: string; exec: string; helper: string; platform?: string; ask: (q: AskRequest) => Promise<string | null> }) {
    this.dir = opts.dir; this.exec = opts.exec; this.helper = opts.helper;
    this.platform = opts.platform ?? process.platform; this.ask = opts.ask;
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      // The helper and its sh wrapper live in Breeze's data folder: a packaged app's own files are inside its archive.
      fs.writeFileSync(path.join(this.dir, 'askpass.js'), fs.readFileSync(this.helper));
      if (this.platform !== 'win32') {
        fs.writeFileSync(path.join(this.dir, 'askpass.sh'), '#!/bin/sh\nexec "$BREEZE_ASKPASS_EXEC" "$BREEZE_ASKPASS_JS" "$@"\n', { mode: 0o700 });
        fs.chmodSync(path.join(this.dir, 'askpass.sh'), 0o700);
      }
      const id = crypto.randomBytes(8).toString('hex');
      this.pipe = this.platform === 'win32' ? `\\\\.\\pipe\\breeze-askpass-${id}` : path.join(this.dir, `ap-${id}.sock`);
      this.server = net.createServer(sock => this.serve(sock));
      await new Promise<void>((res, rej) => { this.server!.once('error', rej); this.server!.listen(this.pipe, () => res()); });
    })();
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }

  private serve(sock: net.Socket): void {
    let buf = '';
    sock.setEncoding('utf8');
    sock.on('error', () => { /* the helper went away */ });
    sock.on('data', d => {
      buf += d;
      if (buf.length > 65536) { sock.destroy(); return; }
      const nl = buf.indexOf('\n');
      if (nl < 0) return;
      sock.removeAllListeners('data');
      let msg: { token?: unknown; prompt?: unknown } = {};
      try { msg = JSON.parse(buf.slice(0, nl)); } catch { /* answered as a refusal below */ }
      void this.answer(msg).then(a => sock.end(JSON.stringify(a == null ? { cancel: true } : { answer: a }) + '\n'));
    });
  }

  async answer(msg: { token?: unknown; prompt?: unknown }): Promise<string | null> {
    const t = typeof msg.token === 'string' ? this.tokens.get(msg.token) : undefined;
    const prompt = typeof msg.prompt === 'string' ? msg.prompt.slice(0, 4000) : '';
    if (!t || !prompt) return null;
    const kind = askKind(prompt);
    if (kind === 'retry') return 'no';
    if (t.refused) return kind === 'confirm' ? 'no' : null;
    const a = await this.ask({ kind, prompt, label: t.label }).catch(() => null);
    if (a == null) { t.refused = true; return kind === 'confirm' ? 'no' : null; }
    return kind === 'confirm' ? (a === 'yes' ? 'yes' : 'no') : a;
  }

  // The variables one ssh needs to ask through Breeze. Call release(token) when it has exited.
  async env(label: string): Promise<{ env: Record<string, string>; token: string }> {
    await this.start();
    const token = crypto.randomBytes(24).toString('base64url');
    this.tokens.set(token, { label, refused: false });
    const js = path.join(this.dir, 'askpass.js');
    const env: Record<string, string> = {
      SSH_ASKPASS_REQUIRE: 'force',
      ELECTRON_RUN_AS_NODE: '1',
      BREEZE_ASKPASS_PIPE: this.pipe,
      BREEZE_ASKPASS_TOKEN: token,
      BREEZE_ASKPASS_EXEC: this.exec,
      BREEZE_ASKPASS_JS: js,
    };
    if (this.platform === 'win32') {
      env.SSH_ASKPASS = this.exec;
      env.NODE_OPTIONS = `--require "${js.replaceAll('\\', '/')}"`; // forward slashes: NODE_OPTIONS reads \ as an escape
    } else {
      env.SSH_ASKPASS = path.join(this.dir, 'askpass.sh');
      if (!process.env.DISPLAY) env.DISPLAY = ':0'; // ssh before 8.4 only uses SSH_ASKPASS with DISPLAY set
    }
    return { env, token };
  }
  release(token: string): void { this.tokens.delete(token); }
  close(): void { this.server?.close(); this.server = null; this.ready = null; }
}

/* ----- Port forwards ----- */
type Spawn = (cmd: string, args: string[], opts: SpawnOptions) => ChildProcess;
interface TunnelRec { t: SshTunnel; child: ChildProcess; timer: NodeJS.Timeout | null; log: string; token: string }

// Is anything listening at 127.0.0.1:port? Used before (should be nothing) and after starting (should be ssh).
export function portOpen(port: number, timeout = 800): Promise<boolean> {
  return new Promise(res => {
    const s = net.connect({ host: '127.0.0.1', port });
    const done = (v: boolean) => { s.destroy(); res(v); };
    s.setTimeout(timeout, () => done(false));
    s.once('connect', () => done(true));
    s.once('error', () => done(false));
  });
}

export class TunnelManager {
  private next = 1;
  private recs = new Map<number, TunnelRec>();
  private readonly spawn: Spawn;
  private readonly program: string;
  private readonly env: (label: string) => Promise<{ env: Record<string, string>; token: string }>;
  private readonly release: (token: string) => void;
  private readonly changed: (list: SshTunnel[]) => void;
  private readonly probe: (port: number) => Promise<boolean>;
  private readonly baseEnv: NodeJS.ProcessEnv;

  constructor(opts: {
    spawn: Spawn; program: string; changed: (list: SshTunnel[]) => void;
    env: (label: string) => Promise<{ env: Record<string, string>; token: string }>; release?: (token: string) => void;
    probe?: (port: number) => Promise<boolean>; baseEnv?: NodeJS.ProcessEnv;
  }) {
    this.spawn = opts.spawn; this.program = opts.program; this.changed = opts.changed; this.env = opts.env;
    this.release = opts.release ?? (() => {}); this.probe = opts.probe ?? (p => portOpen(p)); this.baseEnv = opts.baseEnv ?? process.env;
  }

  list(): SshTunnel[] { return [...this.recs.values()].map(r => ({ ...r.t })); }
  private emit(): void { this.changed(this.list()); }

  async start(host: SshHost, local: unknown, remote: unknown): Promise<{ tunnel?: SshTunnel; error?: string }> {
    const lp = validPort(local, 'Local port'); if (!lp.ok) return { error: lp.error };
    const rp = validPort(remote, 'Remote port'); if (!rp.ok) return { error: rp.error };
    const live = [...this.recs.values()].filter(r => r.t.state !== 'failed');
    if (live.length >= MAX_TUNNELS) return { error: `At most ${MAX_TUNNELS} forwards at once` };
    if (live.some(r => r.t.localPort === lp.value)) return { error: `Port ${lp.value} is already forwarded` };
    if (await this.probe(lp.value)) return { error: `Something on this computer is already using port ${lp.value}` };
    const { env, token } = await this.env(host.name);
    const child = this.spawn(this.program, forwardArgs(host, lp.value, rp.value), {
      env: { ...this.baseEnv, ...env }, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true, shell: false,
    });
    const t: SshTunnel = { id: this.next++, hostId: host.id, hostName: host.name, localPort: lp.value, remotePort: rp.value, url: `http://127.0.0.1:${lp.value}/`, state: 'starting' };
    const rec: TunnelRec = { t, child, timer: null, log: '', token };
    this.recs.set(t.id, rec);
    child.stderr?.setEncoding('utf8');
    child.stderr?.on('data', (d: string) => { rec.log = (rec.log + d).slice(-2000); });
    child.on('error', err => this.fail(rec, err.message));
    child.on('exit', code => this.fail(rec, lastLine(rec.log) || `ssh exited with code ${code}`));
    // Open once something answers on the local port; until then ssh may be waiting for the user to answer it.
    const check = async () => {
      if (!this.recs.has(t.id) || t.state !== 'starting') return;
      if (await this.probe(lp.value)) { t.state = 'open'; this.emit(); return; }
      rec.timer = setTimeout(check, 400);
    };
    rec.timer = setTimeout(check, 300);
    this.emit();
    return { tunnel: { ...t } };
  }

  private fail(rec: TunnelRec, why: string): void {
    if (rec.timer) clearTimeout(rec.timer);
    rec.timer = null;
    this.release(rec.token);
    if (!this.recs.has(rec.t.id) || rec.t.state === 'failed') return;
    rec.t.state = 'failed';
    rec.t.error = why;
    this.emit();
  }

  stop(id: unknown): SshTunnel[] {
    const rec = typeof id === 'number' ? this.recs.get(id) : undefined;
    if (rec) {
      this.recs.delete(rec.t.id);
      if (rec.timer) clearTimeout(rec.timer);
      this.release(rec.token);
      if (rec.child.exitCode === null && rec.child.signalCode === null) rec.child.kill();
      this.emit();
    }
    return this.list();
  }
  // On quit: kill() ends each ssh at once (TerminateProcess on Windows), no waiting on taskkill.
  stopAll(): void {
    for (const rec of this.recs.values()) {
      if (rec.timer) clearTimeout(rec.timer);
      try { if (rec.child.exitCode === null && rec.child.signalCode === null) rec.child.kill(); } catch { /* already gone */ }
    }
    this.recs.clear();
  }
}
const lastLine = (s: string) => s.split(/\r?\n/).map(l => l.trim()).filter(Boolean).at(-1) ?? '';
