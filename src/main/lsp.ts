// Language servers (LSP): completions, hover, go to definition, references, rename and problems for the editor.
// One server per kind of file and open folder, started the first time such a file opens. TypeScript 7's own
// compiler is the JavaScript and TypeScript server, shipped with Breeze; the others are used when found on the PATH.
import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import type { ChildProcess } from 'node:child_process';
import { onDisk } from './toolchains';

// The parts of the Language Server Protocol that Breeze reads. A server may leave any optional field out.
export interface Position { line: number; character: number }
export interface Range { start: Position; end: Position }
interface LspMessage { id?: number | string | null; method?: string; params?: any; result?: unknown; error?: { message?: string } }
interface LspDiagnostic { range?: Range; severity?: number; message?: unknown }
interface LspLocation { uri?: string; range: Range; targetUri?: string; targetSelectionRange?: Range }
interface LspTextEdit { range: Range; newText: string }
// A workspace edit: text edits per file, and (with documentChanges) files to create, rename or delete.
interface LspDocChange { kind?: string; uri?: string; textDocument?: { uri: string }; edits?: LspTextEdit[] }
interface LspWorkspaceEdit { changes?: Record<string, LspTextEdit[]>; documentChanges?: LspDocChange[] }
interface LspCommand { title?: string; command: string; arguments?: unknown[] }
// A code action, or (from older servers) a bare command in its place.
interface LspCodeAction { title: string; kind?: string; disabled?: { reason?: string }; isPreferred?: boolean; edit?: LspWorkspaceEdit; command?: LspCommand | string; arguments?: unknown[]; data?: unknown }
// A workspace edit as the editor applies it: edits per file in the folder, files to create first, and how many
// changes were left out (outside the folder, or a file renamed or deleted).
export interface FileEdits { edits: Record<string, { start: Position; end: Position; text: string }[]>; create: string[]; skipped: number }
interface LspCompletionItem {
  label: string; kind?: number; detail?: string; sortText?: string; filterText?: string; insertText?: string; insertTextFormat?: number;
  textEdit?: { newText: string; range?: Range; insert?: Range };
}
type HoverContents = string | { value?: string } | HoverContents[] | null | undefined;
export interface ServerSpec { cmd: string; args: string[]; shell?: boolean; init?: unknown; settings?: Record<string, unknown>; env?: NodeJS.ProcessEnv; cwd?: string }
interface InstallInfo { name: string; cmd?: string | Record<string, string>; url?: string }
interface Doc { kind: string; lang: string; version: number; text: string }
interface Edit { start: number; end: number; text: string }

// File extension → LSP language id and the server that handles it.
const LANGS: Record<string, [string, string]> = {
  ts: ['typescript', 'ts'], mts: ['typescript', 'ts'], cts: ['typescript', 'ts'], tsx: ['typescriptreact', 'ts'],
  js: ['javascript', 'ts'], mjs: ['javascript', 'ts'], cjs: ['javascript', 'ts'], jsx: ['javascriptreact', 'ts'],
  py: ['python', 'python'],
  rs: ['rust', 'rust'],
  go: ['go', 'go'],
  c: ['c', 'clangd'], h: ['c', 'clangd'], cpp: ['cpp', 'clangd'], cc: ['cpp', 'clangd'], cxx: ['cpp', 'clangd'], hpp: ['cpp', 'clangd'],
  cs: ['csharp', 'csharp'],
  css: ['css', 'css'], scss: ['scss', 'css'], less: ['less', 'css'],
  html: ['html', 'html'], htm: ['html', 'html'],
  json: ['json', 'json'], jsonc: ['jsonc', 'json'],
  java: ['java', 'java'], php: ['php', 'php'], phtml: ['php', 'php'],
  rb: ['ruby', 'ruby'], rake: ['ruby', 'ruby'], gemspec: ['ruby', 'ruby'], kt: ['kotlin', 'kotlin'], kts: ['kotlin', 'kotlin'],
  swift: ['swift', 'swift'], dart: ['dart', 'dart'], zig: ['zig', 'zig'], scala: ['scala', 'scala'], sc: ['scala', 'scala'],
  ex: ['elixir', 'elixir'], exs: ['elixir', 'elixir'], hs: ['haskell', 'haskell'], r: ['r', 'r'], pl: ['perl', 'perl'], pm: ['perl', 'perl'],
  groovy: ['groovy', 'groovy'], gradle: ['groovy', 'groovy'],
};
const SERVER_IDLE_MS = 3 * 60_000; // LspManager.stopWhenUnused
const langOf = (rel: string) => LANGS[path.extname(rel).slice(1).toLowerCase()] ?? null;
// The LSP language id for a file (typescript, python…), else its extension: GitHub Copilot's server uses it for its prompt.
export const lspLanguageId = (rel: string) => langOf(rel)?.[0] ?? (path.extname(rel).slice(1).toLowerCase() || 'plaintext');

// Programs to look for on the PATH, first found wins. `init` is sent as initializationOptions.
const SERVERS: Record<string, { bin: string; args: string[]; init?: unknown }[]> = {
  python: [{ bin: 'pyright-langserver', args: ['--stdio'] }, { bin: 'basedpyright-langserver', args: ['--stdio'] }, { bin: 'pylsp', args: [] }],
  // Build scripts and proc macros would run the project's own code just by opening it, so they stay off.
  rust: [{ bin: 'rust-analyzer', args: [], init: { cargo: { buildScripts: { enable: false } }, procMacro: { enable: false }, checkOnSave: false } }],
  go: [{ bin: 'gopls', args: [] }],
  clangd: [{ bin: 'clangd', args: [] }],
  csharp: [{ bin: 'csharp-ls', args: [] }],
  // These three format only when told at the start that they may.
  css: [{ bin: 'vscode-css-language-server', args: ['--stdio'], init: { provideFormatter: true } }],
  html: [{ bin: 'vscode-html-language-server', args: ['--stdio'], init: { provideFormatter: true } }],
  json: [{ bin: 'vscode-json-language-server', args: ['--stdio'], init: { provideFormatter: true } }],
  // Windows installs several of these as .cmd/.bat shims (npm, gem, the elixir-ls zip), which findServer runs through
  // cmd.exe; their arguments are all plain words. R is R.exe, so its -e expression never goes through a shell.
  java: [{ bin: 'jdtls', args: [] }],
  php: [{ bin: 'intelephense', args: ['--stdio'] }],
  ruby: [{ bin: 'solargraph', args: ['stdio'] }],
  kotlin: [{ bin: 'kotlin-language-server', args: [] }],
  swift: [{ bin: 'sourcekit-lsp', args: [] }],
  dart: [{ bin: 'dart', args: ['language-server'] }],
  zig: [{ bin: 'zls', args: [] }],
  scala: [{ bin: 'metals', args: [] }],
  elixir: [{ bin: 'elixir-ls', args: [] }, { bin: 'language_server', args: [] }],
  haskell: [{ bin: 'haskell-language-server-wrapper', args: ['--lsp'] }],
  r: [{ bin: 'R', args: ['--slave', '-e', 'languageserver::run()'] }],
  perl: [{ bin: 'perlnavigator', args: [] }],
  groovy: [{ bin: 'groovy-language-server', args: [] }],
};
// Where to get each one, for Settings → Tools and the "no language server" hint. `cmd` is what the Install button
// runs in a terminal (one string, or one per platform); `url` is the download page. Nothing installs on its own.
const WEB: InstallInfo = { name: 'CSS, HTML and JSON', cmd: 'npm i -g vscode-langservers-extracted', url: 'https://github.com/hrsh7th/vscode-langservers-extracted' };
const INSTALL: Record<string, InstallInfo> = {
  python: { name: 'Python (Pyright)', cmd: 'npm i -g pyright', url: 'https://github.com/microsoft/pyright' },
  rust: { name: 'Rust (rust-analyzer)', cmd: 'rustup component add rust-analyzer', url: 'https://rust-analyzer.github.io' },
  go: { name: 'Go (gopls)', cmd: 'go install golang.org/x/tools/gopls@latest', url: 'https://go.dev/gopls' },
  clangd: { name: 'C/C++ (clangd)', cmd: { win32: 'winget install LLVM.LLVM', darwin: 'brew install llvm' }, url: 'https://clangd.llvm.org/installation' },
  csharp: { name: 'C# (csharp-ls)', cmd: 'dotnet tool install -g csharp-ls', url: 'https://github.com/razzmatazz/csharp-language-server' },
  css: WEB, html: WEB, json: WEB,
  java: { name: 'Java (jdtls)', cmd: { darwin: 'brew install jdtls' }, url: 'https://download.eclipse.org/jdtls/milestones/' },
  php: { name: 'PHP (Intelephense)', cmd: 'npm i -g intelephense', url: 'https://intelephense.com' },
  ruby: { name: 'Ruby (Solargraph)', cmd: 'gem install solargraph', url: 'https://solargraph.org' },
  kotlin: { name: 'Kotlin', cmd: { darwin: 'brew install kotlin-language-server' }, url: 'https://github.com/fwcd/kotlin-language-server/releases' },
  swift: { name: 'Swift (sourcekit-lsp, comes with Swift)', url: 'https://www.swift.org/install/' },
  dart: { name: 'Dart (comes with the Dart SDK)', url: 'https://dart.dev/get-dart' },
  zig: { name: 'Zig (zls)', cmd: { darwin: 'brew install zls' }, url: 'https://github.com/zigtools/zls/releases' },
  scala: { name: 'Scala (Metals)', cmd: 'cs install metals', url: 'https://scalameta.org/metals/' },
  elixir: { name: 'Elixir (ElixirLS)', cmd: { darwin: 'brew install elixir-ls' }, url: 'https://github.com/elixir-lsp/elixir-ls/releases' },
  haskell: { name: 'Haskell (HLS)', cmd: 'ghcup install hls', url: 'https://www.haskell.org/ghcup/' },
  r: { name: 'R (languageserver)', cmd: `R -e "install.packages('languageserver', repos='https://cloud.r-project.org')"`, url: 'https://github.com/REditorSupport/languageserver' },
  perl: { name: 'Perl (Perl Navigator)', cmd: 'npm i -g perlnavigator-server', url: 'https://github.com/bscan/PerlNavigator' },
  groovy: { name: 'Groovy', url: 'https://github.com/GroovyLanguageServer/groovy-language-server' },
};
const installOf = (kind: string, platform: string = process.platform) => {
  const i = INSTALL[kind];
  if (!i) return null;
  return { kind, name: i.name, cmd: (typeof i.cmd === 'object' ? i.cmd[platform] : i.cmd) ?? null, url: i.url ?? null };
};
// One entry per server (CSS, HTML and JSON share one), for the Tools list.
const lspInstalls = (platform: string = process.platform) =>
  Object.keys(INSTALL).filter((k, n, all) => all.findIndex(o => INSTALL[o] === INSTALL[k]) === n).map(k => installOf(k, platform)!);
// The editor's one-line hint when a file's server is missing.
const installHint = (kind: string) => { const i = installOf(kind); return i && (i.cmd ?? `download it from ${i.url}`); };

/* ----- Messages: JSON with a Content-Length header ----- */
function frame(msg: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(msg), 'utf8');
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'ascii'), body]);
}
// Splits a byte stream into messages; a message may arrive in pieces or several in one chunk.
class Reader {
  buf: Buffer = Buffer.alloc(0);
  onMessage: (m: LspMessage) => void;
  constructor(onMessage: (m: LspMessage) => void) { this.onMessage = onMessage; }
  push(chunk: Buffer): void {
    this.buf = Buffer.concat([this.buf, chunk]);
    for (;;) {
      const end = this.buf.indexOf('\r\n\r\n');
      if (end === -1) return;
      const len = Number(/content-length:\s*(\d+)/i.exec(this.buf.subarray(0, end).toString('ascii'))?.[1]);
      if (!Number.isFinite(len)) { this.buf = this.buf.subarray(end + 4); continue; } // garbage before a header
      if (this.buf.length < end + 4 + len) return;
      const body = this.buf.subarray(end + 4, end + 4 + len).toString('utf8');
      this.buf = this.buf.subarray(end + 4 + len);
      try { this.onMessage(JSON.parse(body)); } catch { /* not JSON: skip it */ }
    }
  }
}

/* ----- One running server ----- */
class Client {
  spec: ServerSpec;
  onNotify: (method: string, params: any) => void;
  nextId = 1;
  pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
  caps: { textDocumentSync?: number | { change?: number }; diagnosticProvider?: unknown; documentFormattingProvider?: unknown; documentSymbolProvider?: unknown; signatureHelpProvider?: unknown; inlayHintProvider?: unknown; codeActionProvider?: boolean | { resolveProvider?: boolean } } = {};
  // While a code action's command runs, the edits the server asks us to make go here (see answer).
  applyEdit: ((edit: LspWorkspaceEdit) => void) | null = null;
  dead = false;
  child!: ChildProcess;
  ready?: Promise<void>;
  constructor({ cmd, args, shell, cwd, env, init, settings, onNotify }: ServerSpec & { onNotify?: (method: string, params: any) => void }) {
    this.spec = { cmd, args, shell, cwd, env, init, settings };
    this.onNotify = onNotify ?? (() => undefined);
  }
  start(rootDir: string): Promise<void> {
    const { cmd, args, shell, cwd, env, init } = this.spec;
    const child = this.child = spawn(cmd, args, { cwd, env, shell, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    const reader = new Reader(m => this.receive(m));
    child.stdout!.on('data', (c: Buffer) => reader.push(c));
    child.stdin!.on('error', () => { /* the server exited */ });
    const gone = () => {
      this.dead = true;
      for (const p of this.pending.values()) p.reject(new Error('The language server stopped'));
      this.pending.clear();
    };
    child.on('error', gone);
    child.on('exit', gone);
    const uri = pathToFileURL(rootDir).href;
    this.ready = this.request('initialize', {
      processId: process.pid,
      rootUri: uri,
      workspaceFolders: [{ uri, name: path.basename(rootDir) }],
      initializationOptions: init,
      capabilities: {
        textDocument: {
          synchronization: { didSave: false, dynamicRegistration: false },
          completion: { completionItem: { snippetSupport: true, documentationFormat: ['plaintext', 'markdown'] }, contextSupport: true },
          hover: { contentFormat: ['plaintext', 'markdown'] },
          definition: { linkSupport: true },
          references: {},
          formatting: {},
          signatureHelp: { contextSupport: false, signatureInformation: { documentationFormat: ['plaintext', 'markdown'], parameterInformation: { labelOffsetSupport: true }, activeParameterSupport: true } },
          inlayHint: {},
          documentSymbol: { hierarchicalDocumentSymbolSupport: true },
          rename: { prepareSupport: false },
          codeAction: {
            codeActionLiteralSupport: { codeActionKind: { valueSet: ['refactor', 'refactor.extract', 'refactor.inline', 'refactor.move', 'refactor.rewrite', 'source', 'source.organizeImports'] } },
            resolveSupport: { properties: ['edit'] }, dataSupport: true, disabledSupport: true, isPreferredSupport: true,
          },
          publishDiagnostics: { versionSupport: true },
          diagnostic: { dynamicRegistration: false },
        },
        workspace: { workspaceFolders: true, configuration: true, applyEdit: true, workspaceEdit: { documentChanges: true, resourceOperations: ['create'] } },
      },
    }, 60000).then((r: { capabilities?: Client['caps'] } | null) => { this.caps = r?.capabilities ?? {}; this.notify('initialized', {}); });
    return this.ready;
  }
  send(msg: LspMessage): void { if (!this.dead) this.child.stdin!.write(frame({ jsonrpc: '2.0', ...msg })); }
  notify(method: string, params?: unknown): void { this.send({ method, params }); }
  request<T = any>(method: string, params: unknown, timeout = 15000): Promise<T> {
    if (this.dead) return Promise.reject(new Error('The language server stopped'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`${method} timed out`)); }, timeout);
      this.pending.set(id, { resolve: (v: T) => { clearTimeout(timer); resolve(v); }, reject: (e: Error) => { clearTimeout(timer); reject(e); } });
      this.send({ id, method, params });
    });
  }
  receive(m: LspMessage): void {
    if (m.id != null && m.method) { this.answer(m); return; } // the server asks us something
    const p = m.id != null && this.pending.get(m.id as number);
    if (!p) { if (m.method) this.onNotify(m.method, m.params); return; } // a notification (diagnostics, progress)
    this.pending.delete(m.id as number);
    if (m.error) p.reject(new Error(m.error.message || 'Language server error')); else p.resolve(m.result);
  }
  // Settings requests get the server's `settings` by section (or none); registrations and progress bars are
  // accepted and ignored. An edit to apply is taken only while a code action's command runs (the editor applies it
  // once the command is done); any other time it is turned down.
  answer(m: LspMessage): void {
    if (m.method === 'workspace/applyEdit') {
      const sink = this.applyEdit, edit = m.params?.edit;
      if (sink && edit) sink(edit);
      this.send({ id: m.id, result: { applied: !!(sink && edit) } });
      return;
    }
    const items: { section?: string }[] = m.params?.items ?? [];
    const settings = this.spec.settings ?? {};
    this.send({ id: m.id, result: m.method === 'workspace/configuration' ? items.map(it => settings[it.section ?? ''] ?? null) : null });
  }
  stop(): void {
    if (this.dead) return;
    this.request('shutdown', null, 2000).catch(() => undefined).then(() => { this.notify('exit'); setTimeout(() => this.child.kill(), 1000); });
  }
}

/* ----- All servers for the open folder ----- */
// `findServer(kind)` returns how to start a server ({ cmd, args, shell?, init? }) or null when none is installed.
class LspManager {
  findServer: (kind: string) => ServerSpec | null | Promise<ServerSpec | null>;
  env: () => NodeJS.ProcessEnv | Promise<NodeJS.ProcessEnv>;
  onDiagnostics: (rel: string, diags: Diag[], lines: number) => void;
  root: string | null = null;
  clients = new Map<string, Promise<Client | null>>(); // kind → its server, once started
  docs = new Map<string, Doc>();                       // rel → the open file
  // `onDiagnostics(rel, diags, lines)` hears each open file's problems; `lines` is the line count they're for.
  constructor({ findServer, env, onDiagnostics }: { findServer: LspManager['findServer']; env: LspManager['env']; onDiagnostics?: LspManager['onDiagnostics'] }) {
    this.findServer = findServer;
    this.env = env;
    this.onDiagnostics = onDiagnostics ?? (() => undefined);
  }
  setRoot(dir: string | null): void {
    if (dir === this.root) return;
    this.stopAll();
    this.root = dir;
  }
  stopAll(): void {
    for (const c of this.clients.values()) c.then(cl => cl?.stop(), () => undefined);
    this.clients.clear();
    for (const t of this.idle.values()) clearTimeout(t);
    this.idle.clear();
    this.docs.clear();
    this.actions.clear();
  }
  client(kind: string): Promise<Client | null> {
    if (!this.clients.has(kind)) {
      let started!: Promise<Client | null>; // the promise below looks itself up in this.clients
      started = (async () => {
        const spec = await this.findServer(kind);
        // None installed yet: look again when the next file opens, so an install from Settings → Tools is picked up.
        if (!spec) { if (this.clients.get(kind) === started) this.clients.delete(kind); return null; }
        const c = new Client({ ...spec, cwd: this.root!, env: await this.env(), onNotify: (method: string, params: any) => this.notified(method, params) });
        await c.start(this.root!);
        if (this.clients.get(kind) !== started) { c.stop(); return null; } // another folder opened while it started
        return c;
      })();
      started.catch(() => this.clients.delete(kind)); // try again next time a file opens
      this.clients.set(kind, started);
    }
    return this.clients.get(kind)!;
  }
  uri(rel: string): string { return pathToFileURL(path.join(this.root!, rel)).href; }
  // Starts the file's server if needed. Returns what the editor shows: which server, or how to get one.
  async open(rel: string, text: string): Promise<{ available: boolean; error?: string; install?: string | null }> {
    const l = langOf(rel);
    if (!l || !this.root) return { available: false };
    const [lang, kind] = l;
    if (this.docs.has(rel)) { void this.change(rel, text); return { available: true }; }
    // Known before the server is up, so edits made meanwhile follow the open (they wait for the same server).
    const doc: Doc = { kind, lang, version: 1, text };
    this.docs.set(rel, doc);
    clearTimeout(this.idle.get(kind)); this.idle.delete(kind);
    let c: Client | null;
    try { c = await this.client(kind); } catch (e) { this.docs.delete(rel); return { available: false, error: (e as Error).message }; }
    if (!c) { this.docs.delete(rel); return { available: false, install: installHint(kind) }; }
    if (this.docs.get(rel) !== doc) return { available: false }; // closed, or another folder opened, meanwhile
    c.notify('textDocument/didOpen', { textDocument: { uri: this.uri(rel), languageId: lang, version: 1, text } });
    void this.pull(rel, c);
    return { available: true };
  }
  // `change` is the whole new text, or one edit { start, end, text } in offsets of the text before it. A server
  // that takes ranges gets just the edit, so a big file isn't sent and re-read in full on every keystroke.
  async change(rel: string, change: string | Edit): Promise<void> {
    const doc = this.docs.get(rel);
    if (!doc) return;
    const before = doc.text;
    const edit = typeof change === 'string' ? null : change;
    doc.text = edit ? before.slice(0, edit.start) + edit.text + before.slice(edit.end) : (change as string);
    const c = await this.client(doc.kind).catch(() => null);
    doc.version++;
    const sync = c?.caps?.textDocumentSync, kind = typeof sync === 'number' ? sync : sync?.change;
    const contentChanges = edit && kind === 2
      ? [{ range: { start: lspPos(before, edit.start), end: lspPos(before, edit.end) }, text: edit.text }]
      : [{ text: doc.text }];
    c?.notify('textDocument/didChange', { textDocument: { uri: this.uri(rel), version: doc.version }, contentChanges });
    if (c) void this.pull(rel, c);
  }
  async close(rel: string): Promise<void> {
    const doc = this.docs.get(rel);
    if (!doc) return;
    this.docs.delete(rel);
    const c = await this.client(doc.kind).catch(() => null);
    c?.notify('textDocument/didClose', { textDocument: { uri: this.uri(rel) } });
    this.stopWhenUnused(doc.kind);
  }
  // A server with none of its files open is stopped after SERVER_IDLE_MS: language servers are often the biggest
  // processes Breeze runs (hundreds of MB). Opening one of its files again starts it again (open → client).
  idle = new Map<string, NodeJS.Timeout>();
  private stopWhenUnused(kind: string): void {
    clearTimeout(this.idle.get(kind));
    if ([...this.docs.values()].some(d => d.kind === kind)) return;
    const t = setTimeout(() => {
      this.idle.delete(kind);
      if (!this.clients.has(kind) || [...this.docs.values()].some(d => d.kind === kind)) return;
      const c = this.clients.get(kind)!;
      this.clients.delete(kind);
      c.then(cl => cl?.stop(), () => undefined);
    }, SERVER_IDLE_MS);
    t.unref?.();
    this.idle.set(kind, t);
  }
  /* ----- Problems: pushed by the server, or asked for after each change when it works that way ----- */
  notified(method: string, params: any): void {
    if (method !== 'textDocument/publishDiagnostics') return;
    const rel = this.relOf(params?.uri ?? '');
    const doc = rel && this.docs.get(rel);
    if (!doc || (params.version != null && params.version !== doc.version)) return; // closed, or for older text
    this.report(rel, doc, params.diagnostics);
  }
  async pull(rel: string, c: Client): Promise<void> {
    if (!c.caps?.diagnosticProvider) return;
    const doc = this.docs.get(rel), version = doc?.version;
    let r: { kind?: string; items?: unknown } | null;
    try { r = await c.request('textDocument/diagnostic', { textDocument: { uri: this.uri(rel) } }, 30000); } catch { return; }
    if (!doc || this.docs.get(rel) !== doc || doc.version !== version) return; // the text changed meanwhile: its own pull follows
    if (r?.kind === 'full') this.report(rel, doc, r.items);
  }
  report(rel: string, doc: Doc, diagnostics: unknown): void {
    this.onDiagnostics(rel, toDiags(diagnostics), doc.text.split('\n').length);
  }
  async ask(rel: string, method: string, extra: Record<string, unknown> = {}, pos?: Position): Promise<any> {
    const doc = this.docs.get(rel);
    if (!doc) return null;
    const c = await this.client(doc.kind);
    if (!c) return null;
    return c.request(method, { textDocument: { uri: this.uri(rel) }, position: pos, ...extra });
  }
  // A file:// URI as a path in the folder (forward slashes), or null for a file outside it (a library's types).
  relOf(uri: string): string | null {
    let abs: string;
    try { abs = fileURLToPath(uri); } catch { return null; }
    const rel = path.relative(this.root!, abs);
    return rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel.split(path.sep).join('/') : null;
  }
  place(loc: LspLocation) {
    const uri = (loc.targetUri ?? loc.uri)!;
    const range = loc.targetSelectionRange ?? loc.range;
    const rel = this.relOf(uri);
    let file: string | null = rel;
    if (!rel) { try { file = fileURLToPath(uri); } catch { file = uri; } }
    return { path: rel, file, line: range.start.line, col: range.start.character, len: range.end.line === range.start.line ? range.end.character - range.start.character : 0 };
  }
  // prefix: the word typed so far. Servers send every name in scope (well over 400 globals in JS), in no useful
  // order, so the cut to 400 comes after picking the ones that start with it.
  async completion(rel: string, pos: Position, prefix = '') {
    const r = await this.ask(rel, 'textDocument/completion', { context: { triggerKind: 1 } }, pos);
    const items: LspCompletionItem[] = Array.isArray(r) ? r : r?.items ?? [];
    const low = prefix.toLowerCase();
    return items.filter(it => (it.filterText ?? it.label).toLowerCase().startsWith(low)).slice(0, 400).map((it: LspCompletionItem) => ({
      label: it.label,
      kind: it.kind ?? 0,
      detail: it.detail ?? '',
      sort: it.sortText ?? it.label,
      filter: it.filterText ?? it.label,
      insert: plainSnippet(it.textEdit?.newText ?? it.insertText ?? it.label, it.insertTextFormat === 2),
      // Where the inserted text starts, when the server says (it may replace more than the word, like a ".").
      from: (it.textEdit?.range ?? it.textEdit?.insert)?.start ?? null,
    }));
  }
  async hover(rel: string, pos: Position): Promise<string | null> {
    const r = await this.ask(rel, 'textDocument/hover', {}, pos);
    return r ? hoverText(r.contents) : null;
  }
  async definition(rel: string, pos: Position) {
    const r = await this.ask(rel, 'textDocument/definition', {}, pos);
    return ((Array.isArray(r) ? r : r ? [r] : []) as LspLocation[]).map(l => this.place(l));
  }
  async references(rel: string, pos: Position) {
    const r = await this.ask(rel, 'textDocument/references', { context: { includeDeclaration: true } }, pos);
    // Each with its line's text, read from disk once per file, for the list.
    const lines = new Map<string, string[]>();
    const lineOf = (file: string, n: number) => {
      if (!lines.has(file)) { try { lines.set(file, fs.readFileSync(file, 'utf8').split('\n')); } catch { lines.set(file, []); } }
      return (lines.get(file)![n] ?? '').replace(/\r$/, '');
    };
    return ((r ?? []) as LspLocation[]).map(l => this.place(l)).filter(p => p.path)
      .map(p => ({ ...p, text: lineOf(path.join(this.root!, p.path!), p.line) }));
  }
  // Whether the file's server offers `cap`, so the editor can say no instead of showing a server's error.
  private async offers(rel: string, cap: 'documentFormattingProvider' | 'documentSymbolProvider' | 'signatureHelpProvider' | 'inlayHintProvider'): Promise<boolean> {
    const doc = this.docs.get(rel);
    return !!(doc && (await this.client(doc.kind))?.caps[cap]);
  }
  async format(rel: string, tabSize: number, insertSpaces: boolean) {
    if (!await this.offers(rel, 'documentFormattingProvider')) throw new Error(`The language server for ${path.extname(rel)} files can't format them`);
    const r: LspTextEdit[] | null = await this.ask(rel, 'textDocument/formatting', { options: { tabSize, insertSpaces, trimTrailingWhitespace: true } });
    return (r ?? []).map(e => ({ start: e.range.start, end: e.range.end, text: e.newText }));
  }
  // The call the caret is in: its signature, and which part of it is the parameter being typed. Null outside a call.
  async signature(rel: string, pos: Position): Promise<Signature | null> {
    if (!await this.offers(rel, 'signatureHelpProvider')) return null;
    return toSignature(await this.ask(rel, 'textDocument/signatureHelp', {}, pos));
  }
  // The types the server works out for names and functions that don't state one, per line of the file.
  async typeHints(rel: string): Promise<{ line: number; text: string }[]> {
    const doc = this.docs.get(rel);
    if (!doc || !await this.offers(rel, 'inlayHintProvider')) return [];
    const text = doc.text, range = { start: { line: 0, character: 0 }, end: lspPos(text, text.length) };
    return toTypeHints(await this.ask(rel, 'textDocument/inlayHint', { range }), text);
  }
  // What a file declares, in file order, each with how deep it sits.
  async symbols(rel: string): Promise<FileSymbol[]> {
    if (!await this.offers(rel, 'documentSymbolProvider')) throw new Error(`The language server for ${path.extname(rel)} files can't list symbols`);
    return flatSymbols(await this.ask(rel, 'textDocument/documentSymbol'));
  }
  // The edits a rename makes, per file in the folder. Edits outside the folder are left out.
  async rename(rel: string, pos: Position, newName: string) {
    return this.fileEdits([await this.ask(rel, 'textDocument/rename', { newName }, pos)]).edits;
  }
  // Workspace edits as the editor applies them (FileEdits). Several are merged in order.
  fileEdits(list: (LspWorkspaceEdit | null | undefined)[]): FileEdits {
    const out: FileEdits = { edits: {}, create: [], skipped: 0 };
    const add = (uri: string, edits: LspTextEdit[]) => {
      const p = this.relOf(uri);
      if (p) (out.edits[p] ??= []).push(...edits.map(e => ({ start: e.range.start, end: e.range.end, text: e.newText })));
      else out.skipped += edits.length;
    };
    for (const we of list) {
      for (const [uri, edits] of Object.entries<LspTextEdit[]>(we?.changes ?? {})) add(uri, edits);
      for (const dc of we?.documentChanges ?? []) {
        if (dc.textDocument && dc.edits) add(dc.textDocument.uri, dc.edits);
        else if (dc.kind === 'create' && dc.uri && this.relOf(dc.uri)) out.create.push(this.relOf(dc.uri)!);
        else if (dc.kind) out.skipped++;
      }
    }
    return out;
  }

  /* ----- Code actions: refactorings and organize imports ----- */
  // The last list asked for, by id, so the editor can pick one without sending it back.
  actions = new Map<number, { rel: string; action: LspCodeAction }>();
  nextAction = 1;
  // The actions of the kinds in `only` (like 'refactor') for a range of an open file.
  async codeActions(rel: string, range: Range, only: string[]) {
    const doc = this.docs.get(rel);
    if (!doc) return [];
    const c = await this.client(doc.kind);
    if (!c) return [];
    if (!c.caps.codeActionProvider) throw new Error(`The language server for ${path.extname(rel) || rel} files has no refactorings`);
    const r = await c.request<LspCodeAction[] | null>('textDocument/codeAction', {
      textDocument: { uri: this.uri(rel) }, range, context: { diagnostics: [], only, triggerKind: 1 },
    });
    this.actions.clear();
    return (r ?? []).filter(a => a?.title).map(a => {
      const id = this.nextAction++;
      this.actions.set(id, { rel, action: a });
      return { id, title: a.title, kind: a.kind ?? '', disabled: a.disabled ? a.disabled.reason || 'Not available here' : null, preferred: !!a.isPreferred };
    });
  }
  // What one of those actions changes. Its edit comes with it, or is asked for (resolve); a command it carries runs
  // on the server, which sends the edits it makes back while it runs (Client.answer).
  async applyCodeAction(id: number): Promise<FileEdits> {
    const found = this.actions.get(id);
    const doc = found && this.docs.get(found.rel);
    if (!found || !doc) throw new Error('That refactoring is out of date, try again');
    const c = await this.client(doc.kind);
    if (!c) throw new Error('The language server stopped');
    let a = found.action;
    const resolvable = typeof c.caps.codeActionProvider === 'object' && c.caps.codeActionProvider.resolveProvider;
    if (!a.edit && typeof a.command !== 'string' && resolvable) a = (await c.request<LspCodeAction | null>('codeAction/resolve', a, 30000)) ?? a;
    const edits: LspWorkspaceEdit[] = a.edit ? [a.edit] : [];
    const cmd: LspCommand | null = typeof a.command === 'string' ? { command: a.command, arguments: a.arguments } : a.command ?? null;
    if (cmd) {
      c.applyEdit = e => edits.push(e);
      try { await c.request('workspace/executeCommand', { command: cmd.command, arguments: cmd.arguments }, 30000); }
      finally { c.applyEdit = null; }
    }
    return this.fileEdits(edits);
  }
}

// `start` and `end`: the parameter being typed, inside `label` (equal when there is none). `more`: other overloads.
export interface Signature { label: string; start: number; end: number; doc: string; more: number }
function toSignature(r: any): Signature | null {
  const list: any[] = Array.isArray(r?.signatures) ? r.signatures : [];
  const sig = list[r?.activeSignature ?? 0] ?? list[0];
  if (!sig?.label) return null;
  const label = String(sig.label), params: any[] = sig.parameters ?? [];
  const at = sig.activeParameter ?? r.activeParameter ?? 0;
  // A parameter names its place in the label, or only its text, found after the ones before it.
  let from = label.indexOf('(') + 1, start = 0, end = 0;
  for (let i = 0; i <= at && i < params.length; i++) {
    const p = params[i]?.label;
    if (Array.isArray(p)) [start, end] = p;
    else { const found = label.indexOf(String(p), from); start = found < 0 ? 0 : found; end = found < 0 ? 0 : found + String(p).length; }
    from = Math.max(from, end);
  }
  if (at >= params.length) start = end = 0;
  return { label, start, end, doc: (hoverText(params[at]?.documentation) ?? hoverText(sig.documentation) ?? '').slice(0, 600), more: list.length - 1 };
}
// The editor can't push code aside, so a line's types read together at its end: "total: number", "returns string".
function toTypeHints(list: unknown, text: string): { line: number; text: string }[] {
  const lines = text.split('\n'), out = new Map<number, string[]>();
  const hints = ((Array.isArray(list) ? list : []) as { position?: Position; label?: string | { value?: string }[]; kind?: number }[]).filter(h => h?.position && h.kind === 1);
  hints.sort((a, b) => a.position!.line - b.position!.line || a.position!.character - b.position!.character);
  for (const h of hints) {
    const type = (typeof h.label === 'string' ? h.label : (h.label ?? []).map(p => p.value ?? '').join('')).replace(/^\s*(?::|->)\s*/, '').replace(/\s+/g, ' ').trim();
    const before = (lines[h.position!.line] ?? '').slice(0, h.position!.character).trimEnd();
    const name = /[\p{L}\p{N}_$]+$/u.exec(before)?.[0];
    if (!type || (!name && !before.endsWith(')'))) continue;
    const said = name ? `${name}: ${type}` : `returns ${type}`;
    out.set(h.position!.line, [...(out.get(h.position!.line) ?? []), said.length > 80 ? `${said.slice(0, 79)}…` : said]);
  }
  return [...out].map(([line, all]) => ({ line, text: all.join('   ') }));
}
// A server answers with a tree (DocumentSymbol) or, the older way, a flat list with each one's whole range
// (SymbolInformation); in that list a symbol sits inside the one whose range holds it.
export interface FileSymbol { name: string; kind: number; line: number; col: number; len: number; depth: number; parent: string }
interface LspSymbol { name?: string; kind?: number; range?: Range; selectionRange?: Range; location?: { range?: Range }; children?: LspSymbol[] }
function flatSymbols(list: unknown): FileSymbol[] {
  const out: FileSymbol[] = [];
  const add = (s: LspSymbol, at: Range, depth: number, parent: string) => {
    const one = at.start.line === at.end.line && s.selectionRange;
    out.push({ name: String(s.name).split('\n')[0].slice(0, 200), kind: s.kind ?? 0, line: at.start.line, col: at.start.character, len: one ? at.end.character - at.start.character : 0, depth, parent });
  };
  const tree = (l: LspSymbol[], depth: number, parent: string) => {
    const ready = l.filter(s => s?.name && (s.selectionRange ?? s.range)).sort((a, b) => before((a.selectionRange ?? a.range)!.start, (b.selectionRange ?? b.range)!.start));
    for (const s of ready) { add(s, (s.selectionRange ?? s.range)!, depth, parent); tree(s.children ?? [], depth + 1, String(s.name)); }
  };
  const before = (a: Position, b: Position) => a.line - b.line || a.character - b.character;
  const all = (Array.isArray(list) ? list : []) as LspSymbol[];
  if (!all[0]?.location) { tree(all, 0, ''); return out; }
  const open: { name: string; end: Position }[] = [];
  for (const s of all.filter(x => x?.name && x.location?.range).sort((a, b) => before(a.location!.range!.start, b.location!.range!.start) || before(b.location!.range!.end, a.location!.range!.end))) {
    const r = s.location!.range!;
    while (open.length && before(open[open.length - 1].end, r.end) < 0) open.pop();
    add(s, r, open.length, open[open.length - 1]?.name ?? '');
    open.push({ name: String(s.name), end: r.end });
  }
  return out;
}
// Errors and warnings as the editor draws them: line, column, length on that line, message and severity (1 error,
// 2 warning). Hints and info (unused names, style notes) are left out.
export interface Diag { line: number; col: number; len: number; msg: string; sev: number }
function toDiags(list: unknown): Diag[] {
  return ((Array.isArray(list) ? list : []) as LspDiagnostic[])
    .filter((d): d is LspDiagnostic & { range: Range } => !!d?.range && (d.severity ?? 1) <= 2)
    .map((d): Diag => {
      const { start, end } = d.range;
      const len = end.line === start.line ? Math.max(1, end.character - start.character) : 1;
      return { line: start.line, col: start.character, len, msg: String(d.message ?? '').split('\n')[0], sev: d.severity ?? 1 };
    })
    .sort((a, b) => a.line - b.line || a.col - b.col);
}
// A snippet's text without its tab stops: "log(${1:msg})$0" → "log(msg)".
// An offset as an LSP position: line, and UTF-16 column (what JavaScript strings count).
function lspPos(text: string, off: number): Position {
  let line = 0, start = 0;
  for (let i = text.indexOf('\n'); i !== -1 && i < off; i = text.indexOf('\n', i + 1)) { line++; start = i + 1; }
  return { line, character: off - start };
}
function plainSnippet(text: string, isSnippet: boolean): string {
  if (!isSnippet) return text;
  return text.replace(/\$\{\d+(?::([^}]*))?\}|\$\d+/g, (_m: string, def?: string) => def ?? '').replace(/\\([$}\\])/g, '$1');
}
// Hover contents in their many shapes, as plain text (code fences dropped).
function hoverText(c: HoverContents): string | null {
  if (!c) return null;
  if (Array.isArray(c)) return c.map(hoverText).filter(Boolean).join('\n\n') || null;
  const s = typeof c === 'string' ? c : c.value ?? '';
  return s.replace(/```\w*\n?/g, '').trim() || null;
}

// The first of `names` (with Windows' program extensions) in the PATH's folders.
function findOnPath(names: string[], pathValue: unknown, platform: string = process.platform): string | null {
  const dirs = String(pathValue || '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
  const exts = platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const name of names) {
    for (const dir of dirs) {
      for (const ext of exts) {
        const p = path.join(dir, name + ext);
        if (!onDisk(p)) continue;
        try { if (fs.statSync(p).isFile()) return p; } catch { /* a link to nothing */ }
      }
    }
  }
  return null;
}

export { LANGS, SERVERS, INSTALL, lspInstalls, langOf, frame, Reader, Client, LspManager, lspPos, plainSnippet, hoverText, findOnPath, toDiags, flatSymbols, toSignature, toTypeHints };
