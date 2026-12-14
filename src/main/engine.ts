// The text engine: one Rust sidecar (runtime/breeze-engine) that holds large documents so the page doesn't.
// Requests and replies are JSON lines; every reply names its request's id. The process starts on the first
// request and starts again on the next one after it dies. Emits 'down' once each time it exits on its own.
// A watch (watch()) sends event lines, with `event` and no `id`; each is emitted as 'event' too.
import { EventEmitter } from 'node:events';
import * as childProcess from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { StringDecoder } from 'node:string_decoder';
import * as fs from 'node:fs';

// Bound once at load, like a destructured require: test/engine.test.js swaps child_process.spawn while it loads a copy of
// this module, and the copy keeps the stand-in.
const { spawn } = childProcess;

const NOT_BUILT = "The Breeze engine isn't built. Run npm run build:engine";

interface GrepHit { path: string; line: number; col: number; text: string }
// A watch's changes come in batches of paths from its root ('/' between parts); lost() is called once if it ends on its
// own (the folder went, or the engine stopped).
interface WatchHandlers { changed: (paths: string[]) => void; lost: (err: Error) => void }
interface BrainLink { a: string; b: string; w: number }

interface Session { pending: Map<number, { resolve: (reply: any) => void; reject: (err: Error) => void }>; parts: string[] }

class Engine extends EventEmitter {
  exe: string;
  journalDir: string;
  child: ChildProcess | null = null;   // the current ChildProcess, or null; public so a test can kill it
  stderr = '';                         // the end of the engine's stderr, for a debugger only
  nextId = 1;
  session: Session | null = null;      // the current child's requests and the pieces of the reply being read

  args: string[];
  notBuilt: string;
  watches = new Map<number, WatchHandlers>();   // by the number the engine gave each watch

  // `args` and `notBuilt` let another sidecar (Breeze Agent's hands, hands.ts) speak the same JSON lines.
  constructor({ exe, journalDir, args, notBuilt }: { exe: string; journalDir: string; args?: string[]; notBuilt?: string }) {
    super();
    this.exe = exe;
    this.journalDir = journalDir;
    this.args = args ?? ['--journal-dir', journalDir];
    this.notBuilt = notBuilt ?? NOT_BUILT;
    // An engine that stops has lost every watch.
    this.on('down', () => {
      const lost = [...this.watches.values()];
      this.watches.clear();
      for (const h of lost) h.lost(new Error('The engine stopped'));
    });
  }

  get running() { return this.child !== null; }

  request(op: string, args: Record<string, unknown> = {}): Promise<any> {
    let s: Session;
    try { s = this.start(); } catch (e) { return Promise.reject(e); }
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      s.pending.set(id, { resolve, reject });
      // id and op go last so an argument can't override them. JSON.stringify never emits a raw newline.
      this.child!.stdin!.write(JSON.stringify({ ...args, id, op }) + '\n');
    });
  }

  start(): Session {
    if (this.child) return this.session!;
    if (!fs.existsSync(this.exe)) throw new Error(this.notBuilt);
    let child: ChildProcess;
    try {
      child = spawn(this.exe, this.args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      throw (e as NodeJS.ErrnoException)?.code === 'ENOENT' ? new Error(this.notBuilt) : e;
    }
    // Each process gets its own session, so a late event from a dead one can't touch the next one's requests.
    const s: Session = { pending: new Map(), parts: [] };
    this.child = child;
    this.session = s;
    // A multi-byte character can be split between two chunks; the decoder holds the partial one back.
    const dec = new StringDecoder('utf8');
    child.stdout!.on('data', (b: Buffer) => {
      // A reply is one line and can be tens of MB, so the newline is looked for only in the piece just decoded,
      // and the pieces are joined once, when the line ends. (Re-scanning everything received would be quadratic.)
      let piece = dec.write(b);
      for (let i = piece.indexOf('\n'); i !== -1; i = piece.indexOf('\n')) {
        s.parts.push(piece.slice(0, i));
        const line = s.parts.join('');
        s.parts = [];
        piece = piece.slice(i + 1);
        this.reply(s, line);
      }
      if (piece) s.parts.push(piece);
    });
    child.stderr!.setEncoding('utf8');
    child.stderr!.on('data', (t: string) => { this.stderr = (this.stderr + t).slice(-2000); });
    // Writing to a process that just died raises EPIPE here; the close event rejects what was waiting.
    child.stdin!.on('error', () => {});
    const gone = (e?: NodeJS.ErrnoException) => {
      if (this.child !== child) return; // stop() already let go of it
      this.child = null;
      this.session = null;
      // A spawn that failed after returning (a blocked exe: EACCES, EPERM) keeps its "spawn ..." message, so the page
      // can tell the engine can't start from the engine stopping.
      const fromSpawn = e && (String(e.syscall ?? '').startsWith('spawn') || String(e.message ?? '').startsWith('spawn'));
      const why = e?.code === 'ENOENT' ? new Error(this.notBuilt) : fromSpawn ? new Error(e.message) : new Error('The engine stopped');
      for (const p of s.pending.values()) p.reject(why);
      s.pending.clear();
      this.emit('down');
    };
    child.on('error', gone);
    // 'close', not 'exit': it comes after stdout has been read to its end, so a reply written just before the exit isn't lost.
    child.on('close', () => gone());
    return s;
  }

  // One reply line: settle the request it names. A line that isn't JSON, or names nobody, is ignored.
  reply(s: Session, line: string): void {
    let reply: { id?: number; ok?: boolean; error?: string; [key: string]: unknown } | null;
    try { reply = JSON.parse(line); } catch { return; }
    if (reply && reply.id === undefined && typeof reply.event === 'string') { this.event(reply); return; }
    const p = reply && reply.id !== undefined ? s.pending.get(reply.id) : undefined;
    if (!p || !reply) return;
    s.pending.delete(reply.id!);
    if (reply.ok) {
      const { id, ok, ...rest } = reply;
      p.resolve(rest);
    } else {
      p.reject(new Error(reply.error));
    }
  }

  // The files under `root` as `/` paths from it: folders named in `ignore` aren't entered, and the list stops at `max`.
  async walk(root: string, ignore: string[], max: number): Promise<string[]> {
    const { files } = await this.request('walk', { root, ignore, max });
    if (!Array.isArray(files)) throw new Error('The engine sent a bad reply');
    return files;
  }

  // Find in Files over the same walk: the first `limit` lines holding `query`, in file order then line order.
  // `col` counts UTF-16 units of the line as searched (lowercased without matchCase); `text` is the line cut to 300 units.
  async grep(root: string, ignore: string[], maxFiles: number, query: string, matchCase: boolean, limit: number): Promise<GrepHit[]> {
    const { hits } = await this.request('grep', { root, ignore, maxFiles, query, matchCase, limit });
    if (!Array.isArray(hits)) throw new Error('The engine sent a bad reply');
    return hits;
  }

  // The same search over `files` (paths from `root`, searched in that order) instead of a walk. With `regex` the query is
  // a JavaScript regex, run as `new RegExp(query, matchCase ? '' : 'i')` would; one the engine can't run with that meaning
  // (lookaround, backreferences, ...) is an error, so the caller can run it in JS.
  async grepFiles(root: string, files: string[], query: string, matchCase: boolean, regex: boolean, limit: number): Promise<GrepHit[]> {
    const { hits } = await this.request('grepFiles', { root, files, query, matchCase, regex, limit });
    if (!Array.isArray(hits)) throw new Error('The engine sent a bad reply');
    return hits;
  }

  // An event line: a watch's changes, or its end.
  event(e: { event?: unknown; watch?: unknown; paths?: unknown; error?: unknown }): void {
    this.emit('event', e);
    const h = typeof e.watch === 'number' ? this.watches.get(e.watch) : undefined;
    if (!h) return;
    if (e.event === 'changed' && Array.isArray(e.paths)) h.changed(e.paths.filter((p): p is string => typeof p === 'string'));
    else if (e.event === 'lost') { this.watches.delete(e.watch as number); h.lost(new Error(String(e.error ?? 'The watch stopped'))); }
  }

  // Watches `root` and everything in it; changes inside folders named in `ignore` aren't reported. Resolves once the watch
  // runs, with a function that ends it.
  async watch(root: string, ignore: string[], h: WatchHandlers): Promise<() => void> {
    const { watch } = await this.request('watch', { root, ignore });
    if (typeof watch !== 'number') throw new Error('The engine sent a bad reply');
    this.watches.set(watch, h);
    return () => {
      if (!this.watches.delete(watch)) return;
      if (this.running) this.request('unwatch', { watch }).catch(() => {});
    };
  }

  // The second brain's links from each memory's words and files (secondbrain.ts linkInput); maxPerNode Infinity for no limit.
  async links(mems: { id: string; words: string[]; files: string[] }[], fileIds: [string, string][], maxPerNode: number, minJaccard: number): Promise<BrainLink[]> {
    const { links } = await this.request('links', { mems, fileIds, maxPerNode: Number.isFinite(maxPerNode) ? maxPerNode : null, minJaccard });
    if (!Array.isArray(links)) throw new Error('The engine sent a bad reply');
    return links;
  }

  // An agent's session log (logscan.rs): its lines holding every one of `has`, or just the last such line when `last`.
  async logLines(path: string, has: string[], last: boolean): Promise<string[]> {
    const { lines } = await this.request('logLines', { path, has, last });
    if (!Array.isArray(lines)) throw new Error('The engine sent a bad reply');
    return lines;
  }

  stop(): void {
    const child = this.child, s = this.session;
    this.watches.clear(); // they end with the process; whoever stops it knows
    if (!child) return;
    this.child = null;
    this.session = null;
    for (const p of s!.pending.values()) p.reject(new Error('The engine stopped'));
    s!.pending.clear();
    child.kill();
  }
}

export { Engine, NOT_BUILT };
export type { GrepHit, WatchHandlers, BrainLink };
