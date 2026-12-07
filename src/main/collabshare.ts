// Which of the host's files a collaborative session shares, and the guard every guest request for a path goes through.
// Left out: what .gitignore ignores, .env files (any folder), .git/. Big, media and binary files are listed but
// can't be opened: guests see them in the tree only.
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import { execFile } from 'node:child_process';

export interface SharedEntry { path: string; size: number; openable: boolean }

// A file's whole text must fit in one relay message (1 MiB), with room to grow while it's edited.
export const MAX_SHARED_BYTES = 512 * 1024;
export const MAX_SHARED_FILES = 10000;
// Files the text editor doesn't open, told by name (a binary file with a text name is refused when it's opened).
const MEDIA = /\.(png|jpe?g|gif|webp|bmp|ico|icns|avif|svgz|mp4|webm|mov|mkv|avi|mp3|wav|ogg|flac|pdf|zip|gz|tgz|7z|rar|exe|dll|so|dylib|bin|wasm|class|jar|pyc|docx?|pptx?|xlsx?|woff2?|ttf|otf)$/i;

/** True for a path (forward slashes, relative) a guest must never see. */
export function excluded(rel: string): boolean {
  const parts = rel.split('/');
  return parts.some(p => p === '.git') || /^\.env(\..*)?$/i.test(parts[parts.length - 1]);
}

function gitFiles(root: string): Promise<string[] | null> {
  return new Promise(resolve => {
    execFile('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (err, out) => resolve(err ? null : out.split('\0').filter(Boolean)));
  });
}

async function walk(root: string, ignoredDirs: ReadonlySet<string>): Promise<string[]> {
  const out: string[] = [];
  const visit = async (rel: string) => {
    if (out.length >= MAX_SHARED_FILES) return;
    let entries;
    try { entries = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!ignoredDirs.has(e.name)) await visit(p); }
      else if (e.isFile()) out.push(p);
      if (out.length >= MAX_SHARED_FILES) return;
    }
  };
  await visit('');
  return out;
}

/** The files to share: git's own list (tracked plus untracked, without ignored ones) in a repository, otherwise a
 *  walk that skips `ignoredDirs` (the Explorer's list). */
export async function listShared(root: string, ignoredDirs: ReadonlySet<string> = new Set()): Promise<SharedEntry[]> {
  const files = (await gitFiles(root)) ?? await walk(root, ignoredDirs);
  const out: SharedEntry[] = [];
  for (const rel of files) {
    if (out.length >= MAX_SHARED_FILES) break;
    if (excluded(rel)) continue;
    let size: number;
    try {
      const st = await fsp.stat(path.join(root, rel));
      if (!st.isFile()) continue;
      size = st.size;
    } catch { continue; }
    out.push({ path: rel, size, openable: size <= MAX_SHARED_BYTES && !MEDIA.test(rel) });
  }
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** The absolute path for a guest's `rel`, or null unless it is a listed, shared file inside `root`. */
export function sharedPath(root: string, rel: unknown, list: ReadonlySet<string>): string | null {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) return null;
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm) || norm.split('/').some(p => p === '..' || p === '.' || p === '')) return null;
  if (excluded(norm) || !list.has(norm)) return null;
  const abs = path.resolve(root, norm);
  const back = path.relative(root, abs);
  if (!back || back.startsWith('..') || path.isAbsolute(back)) return null;
  return abs;
}
