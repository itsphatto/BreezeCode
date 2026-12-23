// What Claude Code's and Codex's own session logs add up to: this month's tokens, and the last 30 days for Home's Agent
// tab. They cover every run, in Breeze or not. The logs reach GBs, so this runs off the main process (logworker.ts),
// each log is read once and then only on from where the last read stopped, and what its lines came to is kept on disk
// between runs of the app.
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { costOf } from './pricing';
import { codexStep, type CodexUsage } from './codexusage';

type Loose = any;
export type DayTotals = Record<string, number>;
export interface LogHistory { days: Record<string, DayTotals>; tools: number; last: number; priced: true; unpriced: number }
// One Claude message (each id once: Claude repeats a message's usage on each of its lines, a resumed chat copies earlier ones).
type Msg = [at: string, tools: number, input: number, output: number, cacheWrite: number, cacheRead: number, cacheWrite1h: number, model: string, fast: boolean];
interface ClaudeLog { offset: number; msgs: Map<string, Msg>; fable: boolean }
// One rise of a Codex session's running total.
interface Step { at: string; total: number; input: number; cacheRead: number; output: number; model: string | null }
interface CodexLog { offset: number; steps: Step[]; calls: string[]; model: string | null; prev: CodexUsage | null }

const claudeBase = () => path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'projects');
const codexBase = () => path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
const PIECE = 4 * 1024 * 1024;
const NEWLINE = 10;

async function recentLogs(dir: string, depth: number, since: number): Promise<string[]> {
  const out: string[] = [];
  for (const e of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [] as fs.Dirent[])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth > 0) out.push(...await recentLogs(p, depth - 1, since));
    else if (e.isFile() && e.name.endsWith('.jsonl') && ((await fs.promises.stat(p).catch(() => null))?.mtimeMs ?? 0) >= since) out.push(p);
  }
  return out;
}

// Hands `add` each line the log gained since `log.offset` that holds one of `marks`, a piece at a time and never half a
// line. The marks are looked for in the raw bytes, so the lines without one (tool output, most of a log) are never decoded.
// shortcut: a log rewritten in place to the same size or larger isn't noticed; the agents only ever append to theirs.
export async function readOn(file: string, log: { offset: number }, marks: string[], add: (line: string) => void, piece = PIECE): Promise<number> {
  const fh = await fs.promises.open(file, 'r').catch(() => null);
  if (!fh) return 0;
  const from = log.offset, finds = marks.map(m => Buffer.from(m));
  try {
    const { size } = await fh.stat();
    for (let want = piece; log.offset < size;) {
      const buf = Buffer.allocUnsafe(Math.min(want, size - log.offset));
      const { bytesRead } = await fh.read(buf, 0, buf.length, log.offset);
      const end = bytesRead ? buf.lastIndexOf(NEWLINE, bytesRead - 1) + 1 : 0; // just past the last whole line
      if (!end) { if (!bytesRead || log.offset + bytesRead >= size) break; want *= 2; continue; } // a line longer than the piece, or one still being written
      const whole = buf.subarray(0, end), next = finds.map(m => whole.indexOf(m));
      for (;;) {
        const hit = Math.min(...next.map(n => (n < 0 ? end : n)));
        if (hit >= end) break;
        const stop = whole.indexOf(NEWLINE, hit);
        add(whole.toString('utf8', whole.lastIndexOf(NEWLINE, hit) + 1, stop));
        for (let i = 0; i < next.length; i++) if (next[i]! >= 0 && next[i]! <= stop) next[i] = whole.indexOf(finds[i]!, stop);
      }
      log.offset += end;
      want = piece;
    }
    return log.offset - from;
  } finally {
    await fh.close();
  }
}

function addClaude(log: ClaudeLog, line: string): void {
  try {
    const d: Loose = JSON.parse(line), u = d.message?.usage;
    if (!u || !d.message.id || !d.timestamp) return;
    const tools = Array.isArray(d.message.content) ? d.message.content.filter((c: Loose) => c?.type === 'tool_use').length : 0;
    const model = String(d.message.model ?? '');
    log.fable ||= model.startsWith('claude-fable');
    log.msgs.set(d.message.id, [d.timestamp, Math.max(tools, log.msgs.get(d.message.id)?.[1] ?? 0), u.input_tokens || 0, u.output_tokens || 0,
      u.cache_creation_input_tokens || 0, u.cache_read_input_tokens || 0, u.cache_creation?.ephemeral_1h_input_tokens || 0, model, u.speed === 'fast']);
  } catch { /* not a whole JSON line */ }
}
// A Codex session logs a running total; each step's growth goes to the day it was logged on.
function addCodex(log: CodexLog, line: string): void {
  try {
    const d: Loose = JSON.parse(line);
    if (d.type === 'turn_context') { if (d.payload?.model) log.model = d.payload.model; return; }
    if (/^(function_call|custom_tool_call)$/.test(d.payload?.type || '')) { log.calls.push(d.timestamp); return; }
    const t = d.payload?.info?.total_token_usage;
    if (typeof t?.total_tokens !== 'number') return;
    log.steps.push({ at: d.timestamp, total: t.total_tokens, ...codexStep(t, log.prev), model: log.model });
    log.prev = t;
  } catch { /* not a whole JSON line */ }
}

const emptyDay = (): DayTotals => ({ input: 0, output: 0, cacheWrite: 0, cacheRead: 0, other: 0, cost: 0 });
export function addDay(days: Record<string, DayTotals>, date: string, part: DayTotals): void {
  const d = days[date] ??= emptyDay();
  for (const k of Object.keys(part)) d[k] = (d[k] ?? 0) + (part[k] || 0);
}

// Re-reading this much log costs about as much as writing the kept file, so a smaller gain isn't saved.
const SAVE_AFTER = 16 * 1024 * 1024;
const VERSION = 1;

export class UsageLogs {
  claude = new Map<string, ClaudeLog>();
  codex = new Map<string, CodexLog>();
  keep: string;               // where the totals are kept between runs
  private loaded = false;
  private unsaved = 0;        // bytes read since the last save
  private job: Promise<unknown> = Promise.resolve();
  constructor(keep: string) { this.keep = keep; }

  // One at a time: Home asks for the month and the history together, and the second then finds everything read.
  private queue<T>(work: () => Promise<T>): Promise<T> {
    const next = this.job.then(work);
    this.job = next.catch(() => undefined);
    return next;
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const k: Loose = JSON.parse(await fs.promises.readFile(this.keep, 'utf8'));
      if (k.v !== VERSION) return;
      for (const [f, offset, fable, msgs] of k.claude) this.claude.set(f, { offset, fable, msgs: new Map(msgs) });
      for (const [f, log] of k.codex) this.codex.set(f, log);
    } catch { /* first run, or a broken file: read the logs again */ }
  }
  // Messages older than the history shows are dropped; their log keeps its place, so it isn't read again.
  private async save(since: number): Promise<void> {
    if (this.unsaved < SAVE_AFTER) return;
    this.unsaved = 0;
    const from = new Date(since).toISOString().slice(0, 10); // whole days, as history() counts them
    const claude = [...this.claude].map(([f, l]) => [f, l.offset, l.fable, [...l.msgs].filter(([, m]) => m[0] >= from)]);
    const tmp = `${this.keep}.tmp`;
    await fs.promises.writeFile(tmp, JSON.stringify({ v: VERSION, claude, codex: [...this.codex] }));
    await fs.promises.rename(tmp, this.keep);
  }

  private async scan(since: number): Promise<{ claude: ClaudeLog[]; codex: CodexLog[] }> {
    await this.load();
    const read = async <T extends { offset: number }>(all: Map<string, T>, files: string[], fresh: () => T, marks: string[], add: (log: T, line: string) => void): Promise<T[]> => {
      const out: T[] = [];
      for (const file of files) {
        const size = (await fs.promises.stat(file).catch(() => null))?.size ?? 0;
        let log = all.get(file);
        if (!log || size < log.offset) all.set(file, (log = fresh())); // new, or started over
        if (size > log.offset) this.unsaved += await readOn(file, log, marks, line => add(log, line)).catch(() => 0);
        out.push(log);
      }
      return out;
    };
    const claude = await read(this.claude, await recentLogs(claudeBase(), 3, since), () => ({ offset: 0, msgs: new Map(), fable: false }), ['"usage"'], addClaude);
    const codex = await read(this.codex, await recentLogs(codexBase(), 4, since), () => ({ offset: 0, steps: [], calls: [], model: null, prev: null }),
      ['"turn_context"', '"function_call"', '"custom_tool_call"', '"token_count"'], addCodex);
    return { claude, codex };
  }

  // This month's tokens: input (cached or not) plus output, the same total Codex reports. `fable`: has any Claude Code
  // session ever run on Fable? Only looked for in every log there is when `everFable` asks.
  usage(month: string, since: number, everFable: boolean): Promise<{ claude: number; codex: number; fable: boolean }> {
    return this.queue(async () => {
      const logs = await this.scan(everFable ? 0 : Math.min(since, Date.parse(`${month}-01T00:00:00Z`)));
      const byMsg = new Map<string, number>();
      for (const l of logs.claude) for (const [id, m] of l.msgs) if (m[0].startsWith(month)) byMsg.set(id, m[2] + m[3] + m[4] + m[5]);
      let claude = 0, codex = 0;
      for (const n of byMsg.values()) claude += n;
      // This month's share of a session is its last total less the last one from before the month.
      for (const l of logs.codex) {
        let before = 0, last = 0;
        for (const s of l.steps) if (s.at?.slice(0, 7) < month) before = s.total; else last = s.total;
        codex += Math.max(0, last - before);
      }
      await this.save(since).catch(() => undefined);
      return { claude, codex, fable: logs.claude.some(l => l.fable) };
    });
  }

  // A day at a time since `since`, priced from the model each message names (pricing.ts).
  history(since: number): Promise<{ claude: LogHistory; codex: LogHistory }> {
    return this.queue(async () => {
      const logs = await this.scan(since), from = new Date(since).toISOString().slice(0, 10);
      const blank = (): LogHistory => ({ days: {}, tools: 0, last: 0, priced: true, unpriced: 0 });
      const claude = blank(), codex = blank();
      const add = (h: LogHistory, at: string, part: DayTotals, cost: number | null) => {
        addDay(h.days, at.slice(0, 10), { ...part, cost: cost ?? 0 });
        if (cost === null) h.unpriced += Object.values(part).reduce((a, b) => a + b, 0);
        h.last = Math.max(h.last, Date.parse(at) || 0);
      };
      const byMsg = new Map<string, Msg>();
      for (const l of logs.claude) for (const [id, m] of l.msgs) byMsg.set(id, m);
      for (const [at, tools, input, output, cacheWrite, cacheRead, cacheWrite1h, model, fast] of byMsg.values()) {
        if (at.slice(0, 10) < from) continue;
        const part = { input, output, cacheWrite, cacheRead };
        add(claude, at, part, costOf(model, { ...part, cacheWrite1h }, { fast }));
        claude.tools += tools;
      }
      for (const l of logs.codex) {
        for (const s of l.steps) {
          if (typeof s.at !== 'string' || s.at.slice(0, 10) < from) continue;
          const part = { input: s.input, output: s.output, cacheRead: s.cacheRead };
          add(codex, s.at, part, costOf(s.model, part));
        }
        codex.tools += l.calls.filter(t => typeof t === 'string' && t.slice(0, 10) >= from).length;
      }
      await this.save(since).catch(() => undefined);
      return { claude, codex };
    });
  }
}
