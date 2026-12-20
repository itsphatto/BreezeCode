import * as fs from 'fs';
import * as path from 'path';

// Breeze's log: one text file of what went wrong, for the user to read or send (Help → Show Log File). Errors only,
// never file contents or chats. At 1 MB it becomes <name>.old and a new one starts, so it never grows past two of them.
const MAX = 1024 * 1024;
// The user may send this file to someone, so anything that looks like a key is cut out of an error's words.
const KEYS = /\b(?:sk-|gh[pousr]_|github_pat_|xox[a-z]-|AIza|AKIA)[\w-]{8,}|\bBearer\s+[\w.~+/-]{8,}=*/g;

export class Log {
  private size = -1;
  constructor(readonly file: string, private readonly max = MAX) {}

  // Written at once, not queued: the next thing to happen may be the process ending. Never throws.
  write(line: string): void {
    const text = `${new Date().toISOString()} ${line.slice(0, 8000).replace(KEYS, '[key]')}\n`;
    try {
      if (this.size < 0) {
        fs.mkdirSync(path.dirname(this.file), { recursive: true });
        this.size = fs.existsSync(this.file) ? fs.statSync(this.file).size : 0;
      }
      if (this.size >= this.max) { fs.renameSync(this.file, `${this.file}.old`); this.size = 0; }
      fs.appendFileSync(this.file, text);
      this.size += Buffer.byteLength(text);
    } catch { /* no disk to write to: nothing left to tell */ }
  }
}

export const errorText = (err: unknown): string => (err instanceof Error ? err.stack || err.message : String(err));
