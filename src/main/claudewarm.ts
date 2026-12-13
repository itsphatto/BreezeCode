// AI code suggestions from Claude Code, fast: one `claude -p` process kept running (stream-json in and out), so a
// suggestion costs one turn (under a second on Haiku) instead of starting Claude Code each time (five seconds or
// more). It has no tools, no MCP servers, no settings or CLAUDE.md, and saves no session.
// The conversation grows with every suggestion, so after MAX_TURNS the process is started again, right after an answer,
// while the user is still typing. (/clear between suggestions was tried: it is quick, but it also loses the
// instructions, and right answers fell from 40 in 40 to 23.)
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { shellCommand } from './guard';

const MAX_TURNS = 40;
const SYSTEM = 'You are a code completion engine, like GitHub Copilot inline suggestions. Each message is a new, unrelated file with <CURSOR> in it. '
  + 'Reply with ONLY the exact text to insert at <CURSOR>: no explanation, no markdown, no code fences, and never repeat code that is already before or after the cursor. '
  + 'Prefer finishing the current line or statement. Never reply with prose about the task: when unsure, give your best guess.';

interface Waiting { resolve: (text: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }

export class WarmClaude {
  private child: ChildProcess | null = null;
  private key = '';       // bin, model and folder the running process was started with
  private args: [string, string, string] | null = null;
  private turns = 0;
  private buf = '';
  private waiting: Waiting | null = null;

  private start(bin: string, model: string, cwd: string): ChildProcess {
    this.stop();
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--model', model,
      '--tools', '', '--strict-mcp-config', '--setting-sources', '', '--no-session-persistence', '--system-prompt', SYSTEM];
    const child = /\.(?:cmd|bat)$/i.test(bin)
      ? spawn(shellCommand(bin, args), { cwd, windowsHide: true, env: { ...process.env, PWD: cwd }, shell: true })
      : spawn(bin, args, { cwd, windowsHide: true, env: { ...process.env, PWD: cwd } });
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => this.read(chunk));
    child.stdin!.on('error', () => { /* exited; 'exit' says so */ });
    const gone = () => {
      if (this.child !== child) return;
      this.child = null;
      this.fail(new Error('Claude Code stopped'));
    };
    child.on('exit', gone);
    child.on('error', gone);
    this.child = child;
    this.key = `${bin}\n${model}\n${cwd}`;
    this.args = [bin, model, cwd];
    this.turns = 0;
    this.buf = '';
    return child;
  }

  private read(chunk: string): void {
    this.buf += chunk;
    for (let i = this.buf.indexOf('\n'); i >= 0; i = this.buf.indexOf('\n')) {
      const line = this.buf.slice(0, i);
      this.buf = this.buf.slice(i + 1);
      let ev: any;
      try { ev = JSON.parse(line); } catch { continue; }
      if (ev?.type !== 'result' || !this.waiting) continue;
      const w = this.waiting;
      this.waiting = null;
      clearTimeout(w.timer);
      if (ev.is_error) w.reject(new Error(String(ev.result || ev.subtype || 'Claude Code ran into an error')));
      else w.resolve(String(ev.result ?? ''));
      // A long conversation slows every turn: a fresh process now, so it is up before the next suggestion.
      if (this.turns >= MAX_TURNS && this.args) this.start(...this.args);
    }
  }

  // Starts the process ahead of the first suggestion, so that one doesn't wait for Claude Code to start.
  warm(bin: string, model: string, cwd: string): void {
    if (!this.child || this.key !== `${bin}\n${model}\n${cwd}`) this.start(bin, model, cwd);
  }

  private fail(e: Error): void {
    const w = this.waiting;
    this.waiting = null;
    if (w) { clearTimeout(w.timer); w.reject(e); }
  }

  // One suggestion. One at a time: the renderer waits for an answer before it asks again.
  ask(bin: string, model: string, cwd: string, prompt: string, timeout = 30000): Promise<string> {
    if (this.waiting) return Promise.reject(new Error('Busy'));
    let child = this.child;
    if (!child || this.key !== `${bin}\n${model}\n${cwd}`) child = this.start(bin, model, cwd);
    this.turns++;
    return new Promise<string>((resolve, reject) => {
      // A turn that never ends (Claude Code stuck) takes the process with it; the next suggestion starts a new one.
      const timer = setTimeout(() => { this.fail(new Error('Claude Code took too long')); this.stop(); }, timeout);
      this.waiting = { resolve, reject, timer };
      child!.stdin!.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: prompt } })}\n`);
    });
  }

  stop(): void {
    const c = this.child;
    this.child = null;
    this.fail(new Error('Stopped'));
    if (c && !c.killed) c.kill();
  }
}
