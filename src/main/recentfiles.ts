// Home's Recent list: the folders and the single files opened last, newest first. Folders are kept in the state's
// `recent` (with `recentAt`); files in `recentFiles`, a path and when it was opened.
import * as path from 'path';

const KEPT = 10;
export type RecentFiles = Record<string, number>;

export function noteFile(files: RecentFiles | undefined, abs: string, at = Date.now()): RecentFiles {
  return Object.fromEntries(Object.entries({ ...files, [abs]: at }).sort((a, b) => b[1] - a[1]).slice(0, KEPT));
}

// Where it sits, short: inside the person's own folder only what comes after that ("Documents").
export function placeOf(p: string, home: string, lib: typeof path.win32 | typeof path.posix = path): string {
  const dir = lib.dirname(p), rel = lib.relative(home, dir);
  return rel && !/^\.\.([\\/]|$)/.test(rel) && !lib.isAbsolute(rel) ? rel : dir;
}

// A folder whose time is 0 was only ever opened for a file in it: the file is listed, not the folder (setRoot).
export function recentItems(folders: string[], folderAt: Record<string, number | null> | undefined, files: RecentFiles | undefined): { path: string; openedAt: number | null; file?: true }[] {
  return [
    ...folders.map(p => ({ path: p, openedAt: folderAt?.[p] ?? null })).filter(f => f.openedAt !== 0),
    ...Object.entries(files ?? {}).map(([p, at]) => ({ path: p, openedAt: at, file: true as const })),
  ].sort((a, b) => (b.openedAt ?? 0) - (a.openedAt ?? 0));
}
