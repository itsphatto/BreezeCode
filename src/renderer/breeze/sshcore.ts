/* ================= SSH paste parser (the Add host form's first field) ================= */
// Takes an ssh command line or an address apart into the form's fields. The text is only read, never run: no shell
// sees it, and what comes out is typed into the form, then checked again by main's validHost when it is saved.
// Plain functions with no DOM, so test/sshcore.test.js can run them.

interface SshPaste { user?: string; host?: string; port?: number; identity?: string; ignored: string[]; error?: string }

// ssh's options that take a value, and those that don't. Of these only -p, -l, -i (and -o Port/User/IdentityFile)
// fill a field; the rest are named in the "Ignored" line, except the quiet output ones.
const SSH_VALUE_FLAGS = 'BbcDEeFIiJLlmOoPpQRSWw';
const SSH_BOOL_FLAGS = '46AaCfGgKkMNnqsTtVvXxYy';
const SSH_QUIET_FLAGS = 'qvtT'; // verbosity and terminal: they change nothing a saved host keeps

// Splits like a shell would for quoting only: '...' and "..." group, nothing else is special (backslashes stay, so
// Windows paths paste as they are). null when a quote is left open.
function sshTokens(s: string): string[] | null {
  const out: string[] = [];
  let cur = '', has = false, quote = '';
  for (const c of s) {
    if (quote) { if (c === quote) quote = ''; else cur += c; continue; }
    if (c === '"' || c === "'") { quote = c; has = true; continue; }
    if (c === ' ' || c === '\t') { if (has) out.push(cur); cur = ''; has = false; continue; }
    cur += c; has = true;
  }
  if (quote) return null;
  if (has) out.push(cur);
  return out;
}

function sshPastePort(v: string): number | null {
  if (!/^\d{1,5}$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 && n <= 65535 ? n : null;
}

// user@host, user@host:port, [v6]:port, host, ssh://user@host:port. The last @ ends the user (user@domain@host).
function sshDestination(d: string): { user?: string; host?: string; port?: number; error?: string } {
  let s = d.replace(/^ssh:\/\//i, '').replace(/\/$/, '');
  const out: { user?: string; host?: string; port?: number; error?: string } = {};
  const at = s.lastIndexOf('@');
  if (at >= 0) {
    out.user = s.slice(0, at);
    s = s.slice(at + 1);
    if (!out.user) return { error: 'There is nothing before the @' };
  }
  if (s.startsWith('[')) {
    const end = s.indexOf(']');
    if (end < 0) return { error: 'An IPv6 address in [ ] is missing its ]' };
    const rest = s.slice(end + 1);
    s = s.slice(1, end);
    if (rest) {
      const port = rest.startsWith(':') ? sshPastePort(rest.slice(1)) : null;
      if (port == null) return { error: 'The port after the address is not a number from 1 to 65535' };
      out.port = port;
    }
  } else if ((s.match(/:/g) ?? []).length === 1) {
    const [h, p] = s.split(':');
    const port = sshPastePort(p);
    if (port == null) return { error: 'The port after the host is not a number from 1 to 65535' };
    s = h; out.port = port;
  }
  if (!s) return { error: 'There is no host in that' };
  out.host = s;
  return out;
}

function parseSshPaste(text: string): SshPaste {
  const ignored: string[] = [];
  const fail = (error: string): SshPaste => ({ ignored, error });
  const s = String(text ?? '').trim();
  if (!s) return fail('Paste an ssh command or an address');
  if (s.length > 2000) return fail('That is too long to be an ssh command');
  if (/[\u0000-\u001f\u007f]/.test(s.replace(/\t/g, ' '))) return fail('Paste one line');
  const toks = sshTokens(s);
  if (!toks) return fail('A quote is left open');
  if (toks.length && /(^|[\\/])ssh(\.exe)?$/i.test(toks[0])) toks.shift();
  const out: SshPaste = { ignored };
  let dest: string | null = null;
  let rest = false;
  const note = (what: string) => { if (!ignored.includes(what)) ignored.push(what); };
  const option = (kv: string) => {
    const m = /^([A-Za-z]+)\s*[= ]\s*(.*)$/.exec(kv.trim());
    const key = (m?.[1] ?? kv.trim()).toLowerCase(), val = m?.[2] ?? '';
    if (key === 'port') { const n = sshPastePort(val); if (n == null) return 'The port must be a number from 1 to 65535'; out.port = n; }
    else if (key === 'user' && val) out.user = val;
    else if (key === 'identityfile' && val) out.identity = val;
    else note(`-o ${m?.[1] ?? kv.trim()}`);
    return null;
  };
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    // ssh reads options after the destination too, up to the first word of a remote command.
    if (rest) continue;
    if (dest != null && (!t.startsWith('-') || t === '-' || t === '--')) { note('a remote command'); rest = true; continue; }
    if (t === '--') { dest = toks[i + 1] ?? null; i++; if (dest == null) return fail('There is no host in that'); continue; }
    if (!t.startsWith('-') || t === '-') { dest = t; continue; }
    // A run of flags (-tt, -vA), ending at the first one that takes a value: its value is the rest or the next word.
    for (let k = 1; k < t.length; k++) {
      const f = t[k];
      if (SSH_BOOL_FLAGS.includes(f)) { if (!SSH_QUIET_FLAGS.includes(f)) note(`-${f}`); continue; }
      if (!SSH_VALUE_FLAGS.includes(f)) { note(`-${f}`); continue; }
      let v = t.slice(k + 1);
      if (!v) { if (i + 1 >= toks.length) return fail(`-${f} needs a value after it`); v = toks[++i]; }
      if (f === 'p') { const n = sshPastePort(v); if (n == null) return fail('The port must be a number from 1 to 65535'); out.port = n; }
      else if (f === 'l') out.user = v;
      else if (f === 'i') out.identity = v;
      else if (f === 'o') { const err = option(v); if (err) return fail(err); }
      else note(`-${f}`);
      break;
    }
  }
  if (dest == null) return fail('There is no host in that');
  const d = sshDestination(dest);
  if (d.error) return fail(d.error);
  if (d.user) out.user = d.user;
  out.host = d.host;
  if (d.port) out.port = d.port;
  return out;
}

// The one line under the field: what was left out.
function sshIgnoredLine(ignored: string[]): string {
  return ignored.length ? `Ignored: ${ignored.join(', ')}` : '';
}

/* ================= An ssh tab's output (terminal.ts) ================= */
// What a remote shell sends besides text and colours: window titles (OSC), bracketed paste and keypad modes are
// dropped, since the panel draws plain lines. A Windows server (ConPTY) ends a command's output by moving the cursor
// to column 1 of a later row (ESC[7;1H) instead of printing a line break, so such a move becomes one: without it the
// output ran into the next prompt ("phatto\lovepC:\Users\lovep>"). Moves to other columns are dropped.
// `midLine` says whether the tab's output so far ends partway through a line; the result says it for the next chunk.
function remoteText(chunk: string, midLine: boolean): { text: string; midLine: boolean } {
  let text = '', mid = midLine;
  const parts = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[([0-9;?]*)[ -/]*([@-~])|\x1b[=>]|[^\x1b]+|\x1b/g;
  for (const m of chunk.matchAll(parts)) {
    const s = m[0];
    if (s[0] !== '\x1b') {
      text += s;
      const nl = s.lastIndexOf('\n');
      if (s.slice(nl + 1).replaceAll('\r', '')) mid = true;
      else if (nl >= 0) mid = false;
      continue;
    }
    if (m[2] === undefined) continue; // a title, keypad mode or a lone ESC
    const params = m[1] ?? '', final = m[2];
    if (params.startsWith('?') && (final === 'h' || final === 'l')) continue;
    if (final === 'H' || final === 'f' || final === 'E') {
      const col = final === 'E' ? 1 : Number(params.split(';')[1] || 1);
      if (col === 1 && mid) { text += '\n'; mid = false; }
      continue;
    }
    text += s;
  }
  return { text, midLine: mid };
}
