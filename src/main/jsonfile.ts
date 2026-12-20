// Breeze's own JSON files (sign-ins, settings, agent tasks): read without mistaking a locked file for an empty one,
// and written so a crash halfway leaves the old file whole.
import * as fs from 'node:fs';

const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// A virus scanner or a backup holds a file for a moment: tried again a few times before giving up.
const HELD = new Set(['EBUSY', 'EPERM', 'EACCES']);
function whileHeld<T>(run: () => T): T {
  for (let i = 0; ; i++) {
    try { return run(); } catch (e) {
      if (i >= 4 || !HELD.has((e as NodeJS.ErrnoException).code ?? '')) throw e;
      nap(20 * (i + 1));
    }
  }
}

/** The file's parsed JSON, or undefined when there is none. One that isn't valid JSON is set aside as `<file>.bad` and
 *  counts as none. Throws when the file is there but can't be read: the caller must not write over it then. */
export function readJson(file: string): unknown {
  let text: string;
  try { text = whileHeld(() => fs.readFileSync(file, 'utf8')); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
  try { return JSON.parse(text); } catch {
    fs.copyFileSync(file, `${file}.bad`);
    return undefined;
  }
}

/** Writes to a file beside it, then swaps it in. */
export function writeAtomic(file: string, data: string, mode?: number): void {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w', mode);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    whileHeld(() => fs.renameSync(tmp, file));
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}
