// GitHub Copilot inline suggestions through GitHub's own Copilot language server (@github/copilot-language-server),
// the one VS Code and the other editors use: ghost text in well under a second, where a one-shot Copilot CLI run takes
// ten or more. It runs on Electron's own Node (ELECTRON_RUN_AS_NODE), started the first time a suggestion or the
// sign-in status is asked for. It keeps its own GitHub sign-in (a device code, once), apart from Copilot CLI's.
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client, lspLanguageId } from './lsp';
import type { Position } from './lsp';

export interface CopilotAuth { status: string; user?: string }
export interface CopilotSignIn { status: string; user?: string; userCode?: string; verificationUri?: string; expiresIn?: number }
export interface CopilotInline { text: string; start: Position; end: Position; command: unknown }

const MAX_DOCS = 24; // open documents kept in sync; the oldest is closed past this

// Where the server's script is, or null when the package isn't installed. A packaged app runs it from
// app.asar.unpacked (package.json asarUnpack), where its ripgrep and the rest can run.
export function copilotLsEntry(): string | null {
  try {
    return require.resolve('@github/copilot-language-server/dist/language-server.js').replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');
  } catch { return null; }
}

export class CopilotLs {
  private client: Client | null = null;
  private starting: Promise<Client> | null = null;
  private startedIn = '';
  private docs = new Map<string, { version: number; text: string }>(); // by file URI, oldest first
  private o: { version: string; root: () => string; onAuth: (a: CopilotAuth) => void };
  constructor(o: { version: string; root: () => string; onAuth: (a: CopilotAuth) => void }) { this.o = o; }

  get installed(): boolean { return !!copilotLsEntry(); }

  // The running server; started (again, for another folder) when needed.
  private async get(): Promise<Client> {
    const dir = this.o.root();
    if (this.client && !this.client.dead && this.startedIn === dir) return this.client;
    if (this.starting) return this.starting;
    this.client?.stop();
    this.client = null;
    const entry = copilotLsEntry();
    if (!entry) throw new Error('The GitHub Copilot language server is not installed');
    this.starting = (async () => {
      const c = new Client({
        cmd: process.execPath, args: [entry, '--stdio'], cwd: dir,
        env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
        init: { editorInfo: { name: 'Breeze Code', version: this.o.version }, editorPluginInfo: { name: 'breeze-copilot', version: this.o.version } },
        settings: {},
        onNotify: (method, params) => { if (method === 'didChangeStatus' && params?.kind === 'Error' && /sign/i.test(String(params?.message))) this.o.onAuth({ status: 'NotSignedIn' }); },
      });
      await c.start(dir);
      this.applyModel(c);
      this.client = c;
      this.startedIn = dir;
      this.docs.clear();
      return c;
    })().finally(() => { this.starting = null; });
    return this.starting;
  }

  async status(): Promise<CopilotAuth> {
    const r = await (await this.get()).request('checkStatus', {}, 20000);
    return { status: String(r?.status ?? 'Unknown'), user: r?.user ? String(r.user) : undefined };
  }

  // Starts GitHub's device sign-in: the code to type at the address it gives. The server waits for it in the
  // background (finishDeviceFlow), then onAuth reports how it went.
  async signIn(): Promise<CopilotSignIn> {
    const c = await this.get();
    const r = await c.request('signIn', {}, 20000);
    const out: CopilotSignIn = { status: String(r?.status ?? 'Unknown'), user: r?.user, userCode: r?.userCode, verificationUri: r?.verificationUri, expiresIn: r?.expiresIn };
    if (r?.command?.command) {
      c.request('workspace/executeCommand', { command: r.command.command, arguments: r.command.arguments ?? [] }, (Number(r.expiresIn) || 900) * 1000)
        .then(() => this.status())
        .then(a => this.o.onAuth(a), () => this.o.onAuth({ status: 'NotSignedIn' }));
    }
    return out;
  }

  async signOut(): Promise<CopilotAuth> {
    await (await this.get()).request('signOut', {}, 20000).catch(() => undefined);
    const a = await this.status().catch(() => ({ status: 'NotSignedIn' }));
    this.o.onAuth(a);
    return a;
  }

  // Sends the file's text when it is new or changed (whole text: the server takes that as well as pieces).
  private sync(c: Client, uri: string, file: string, text: string): number {
    const doc = this.docs.get(uri);
    if (!doc) {
      c.notify('textDocument/didOpen', { textDocument: { uri, languageId: lspLanguageId(file), version: 1, text } });
      this.docs.set(uri, { version: 1, text });
      if (this.docs.size > MAX_DOCS) {
        const [oldest] = this.docs.keys();
        this.docs.delete(oldest);
        c.notify('textDocument/didClose', { textDocument: { uri: oldest } });
      }
      return 1;
    }
    this.docs.delete(uri); // to the newest end
    this.docs.set(uri, doc);
    if (doc.text !== text) {
      doc.version++;
      doc.text = text;
      c.notify('textDocument/didChange', { textDocument: { uri, version: doc.version }, contentChanges: [{ text }] });
    }
    return doc.version;
  }

  // The first suggestion for the caret at `position`, or null. Its text replaces start..end (often the whole line).
  async inline(o: { file: string; text: string; position: Position; tabSize: number; insertSpaces: boolean; automatic: boolean }): Promise<CopilotInline | null> {
    const c = await this.get();
    const uri = pathToFileURL(path.resolve(o.file)).href;
    const version = this.sync(c, uri, o.file, o.text);
    c.notify('textDocument/didFocus', { textDocument: { uri } });
    // A newer request (more typing) makes the server drop the older one: that is no suggestion, not an error.
    const r = await c.request('textDocument/inlineCompletion', {
      textDocument: { uri, version }, position: o.position,
      context: { triggerKind: o.automatic ? 2 : 1 },
      formattingOptions: { tabSize: o.tabSize, insertSpaces: o.insertSpaces },
    }, 15000).catch((e: Error) => { if (/supersede|cancel/i.test(e.message)) return null; throw e; });
    const item = (Array.isArray(r) ? r : r?.items)?.[0];
    if (!item) return null;
    const text = typeof item.insertText === 'string' ? item.insertText : String(item.insertText?.value ?? '');
    if (!text) return null;
    const range = item.range ?? { start: o.position, end: o.position };
    return { text, start: range.start, end: range.end, command: item.command ?? null };
  }

  // The completion models the signed-in account may use (copilot/models, those with the "completion" scope).
  async models(): Promise<{ id: string; name: string }[]> {
    const r = await (await this.get()).request('copilot/models', {}, 20000);
    const list: any[] = Array.isArray(r) ? r : Array.isArray(r?.models) ? r.models : [];
    return list.filter(m => m?.id && Array.isArray(m.scopes) && m.scopes.includes('completion'))
      .map(m => ({ id: String(m.id), name: String(m.modelName || m.id) }));
  }
  // The completion model to use ('' for Copilot's default), as VS Code's github.copilot.selectedCompletionModel.
  private model = '';
  async setModel(id: string): Promise<void> {
    this.model = id;
    if (!this.client || this.client.dead) return; // applied when it starts (get)
    this.applyModel(this.client);
  }
  private applyModel(c: Client): void {
    const copilot = { selectedCompletionModel: this.model };
    // Asked for by section (workspace/configuration) or pushed whole: both carry it.
    c.spec.settings = { 'github.copilot': copilot, github: { copilot }, '': { github: { copilot } } };
    c.notify('workspace/didChangeConfiguration', { settings: { github: { copilot } } });
  }

  // Tells the server a suggestion was taken (the command it sent with it), as editors do.
  async accepted(command: unknown): Promise<void> {
    const cmd = command as { command?: unknown; arguments?: unknown } | null;
    if (!cmd || typeof cmd.command !== 'string' || !this.client || this.client.dead) return;
    await this.client.request('workspace/executeCommand', { command: cmd.command, arguments: Array.isArray(cmd.arguments) ? cmd.arguments : [] }, 10000).catch(() => undefined);
  }

  stop(): void { this.client?.stop(); this.client = null; this.docs.clear(); }
}
