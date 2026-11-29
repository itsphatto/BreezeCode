// SSH_ASKPASS for the ssh Breeze starts (ssh.ts). ssh runs it for each question it would type at a terminal (is this
// host key right, a password, a key's passphrase); it asks Breeze over a local pipe, Breeze asks the user, and the
// answer goes back to ssh on stdout. Nothing is written down anywhere.
//
// It runs as plain Node (Breeze's own executable with ELECTRON_RUN_AS_NODE), started by ssh with the question as its
// only argument. On macOS and Linux a small sh wrapper passes it through ("$@", never evaluated). Windows has no
// wrapper that is safe: a .cmd would hand the server's question to cmd.exe, which cuts it at the first line break and
// runs `&`, `|` and `%VAR%` in it. So ssh starts Breeze's executable directly, this file is loaded with --require, and
// the exact question is read from the process's own command line, since Node has already turned it into a path.
//
// Copied into Breeze's data folder before use (ssh.ts), so it must need nothing but Node's own modules.
import * as net from 'node:net';
import * as path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

// Splits a Windows command line the way CommandLineToArgvW (and the C runtime) do: 2n backslashes before a quote are
// n backslashes and the quote toggles quoting; 2n+1 are n and a literal quote; other backslashes are themselves.
export function windowsArgs(line: string): string[] {
  const out: string[] = [];
  let i = 0;
  const n = line.length;
  while (i < n) {
    while (i < n && (line[i] === ' ' || line[i] === '\t')) i++;
    if (i >= n) break;
    let arg = '', quoted = false;
    for (; i < n; i++) {
      const c = line[i];
      if (c === '\\') {
        let k = i;
        while (k < n && line[k] === '\\') k++;
        const run = k - i;
        if (line[k] === '"') { arg += '\\'.repeat(run >> 1); if (run & 1) { arg += '"'; i = k; } else i = k - 1; }
        else { arg += '\\'.repeat(run); i = k - 1; }
      } else if (c === '"') {
        if (quoted && line[i + 1] === '"') { arg += '"'; i++; } // "" inside quotes is one quote
        else quoted = !quoted;
      } else if (!quoted && (c === ' ' || c === '\t')) break;
      else arg += c;
    }
    out.push(arg);
  }
  return out;
}

// The question ssh asked. Windows: from the raw command line when it could be read, else Node's path-resolved
// argv[1] with the folder taken back off (close, but slashes come back as backslashes).
export function promptFrom(argv: string[], platform: string, cwd: string, rawLine: string | null): string {
  if (platform !== 'win32') return argv[2] ?? argv[1] ?? '';
  if (rawLine != null) {
    const args = windowsArgs(rawLine.replace(/\r?\n$/, ''));
    if (args.length >= 2) return args[1];
  }
  const a = argv[1] ?? '';
  const pre = cwd.endsWith(path.win32.sep) ? cwd : cwd + path.win32.sep;
  return a.toLowerCase().startsWith(pre.toLowerCase()) ? a.slice(pre.length) : a;
}

function ownCommandLine(): string | null {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  try {
    return execFileSync(ps, ['-NoProfile', '-NonInteractive', '-Command',
      `(Get-CimInstance Win32_Process -Filter "ProcessId=${process.pid}").CommandLine`],
    { encoding: 'utf8', windowsHide: true, timeout: 15000 });
  } catch { return null; }
}

// Loaded with --require (Windows), this runs before Node loads argv[1] as the program, and returning would let it try
// (the question is no script). So it finishes here, synchronously: the asking is done by a second copy of this file
// run as a plain script (no NODE_OPTIONS), and this one exits with its answer.
function relay(): void {
  const prompt = promptFrom(process.argv, process.platform, process.cwd(), process.platform === 'win32' ? ownCommandLine() : null);
  const env: NodeJS.ProcessEnv = { ...process.env, BREEZE_ASKPASS_STAGE: 'client', BREEZE_ASKPASS_PROMPT: prompt.slice(0, 4000) };
  delete env.NODE_OPTIONS;
  const r = spawnSync(process.execPath, [__filename], { env, encoding: 'utf8', windowsHide: true, timeout: 10 * 60 * 1000 });
  if (r.status === 0 && r.stdout) process.stdout.write(r.stdout);
  process.exit(r.status === 0 ? 0 : 1);
}

function main(prompt: string): void {
  const pipe = process.env.BREEZE_ASKPASS_PIPE!, token = process.env.BREEZE_ASKPASS_TOKEN!;
  let buf = '', done = false;
  const finish = (answer: string | null) => {
    if (done) return;
    done = true;
    if (answer == null) process.exit(1);
    process.stdout.write(answer + '\n', () => process.exit(0));
  };
  const sock = net.connect(pipe, () => sock.write(JSON.stringify({ token, prompt }) + '\n'));
  sock.setEncoding('utf8');
  sock.on('data', d => {
    buf += d;
    const nl = buf.indexOf('\n');
    if (nl < 0) return;
    try {
      const r = JSON.parse(buf.slice(0, nl));
      finish(typeof r?.answer === 'string' ? r.answer : null);
    } catch { finish(null); }
  });
  sock.on('error', () => finish(null));
  sock.on('close', () => finish(null));
}

// Only when ssh started it for Breeze: the same variables reach anything else ssh starts (a ProxyCommand), and this
// file must do nothing there. Requiring it (the tests, main) does nothing either.
if (process.env.BREEZE_ASKPASS_TOKEN && process.env.BREEZE_ASKPASS_PIPE && process.env.BREEZE_ASKPASS_EXEC === process.execPath) {
  if (process.env.BREEZE_ASKPASS_STAGE === 'client') main(process.env.BREEZE_ASKPASS_PROMPT ?? '');
  else if (require.main === module) main(promptFrom(process.argv, process.platform, process.cwd(), null)); // the sh wrapper
  else relay();
}
