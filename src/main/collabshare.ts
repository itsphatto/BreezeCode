// Which of the host's files a collaborative session shares, and the guard every guest request for a path goes through.
// Every file the Explorer shows is shared, gitignored ones too. Left out: files that usually hold keys or passwords
// (SECRET_FILE, SECRET_DIR), .git/, .claude/ (Claude Code settings and history), and the Explorer's skipped folders
// (node_modules, dist...). Big, media and binary files are listed but can't be opened.
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';

// `dir`: an empty folder, listed so a folder a guest just made shows up before it has a file.
export interface SharedEntry { path: string; size: number; openable: boolean; dir?: true }

// A file's whole text and its edits must fit in what a session sends at once (collabwire.ts MAX_PAYLOAD), with room to grow.
export const MAX_SHARED_BYTES = 5 * 1024 * 1024;
// Every guest holds the whole list, and gets it again when a file is made or deleted. The host is told when it is cut.
export const MAX_SHARED_FILES = 30000;
// Files the text editor doesn't open, told by name (a binary file with a text name is refused when it's opened).
const MEDIA = /\.(png|jpe?g|gif|webp|bmp|ico|icns|avif|svgz|mp4|webm|mov|mkv|avi|mp3|wav|ogg|flac|pdf|zip|gz|tgz|7z|rar|exe|dll|so|dylib|bin|wasm|class|jar|pyc|docx?|pptx?|xlsx?|woff2?|ttf|otf)$/i;

// Told by name, in any folder: .env files, package and git logins, private keys and key stores.
// shortcut: a secret in an ordinary file (config.json) is still shared, read contents if that ever matters.
const SECRET_FILE = /^(\.env(\..*)?|\.npmrc|\.pypirc|[._]netrc|\.pgpass|\.git-credentials|id_(rsa|dsa|ecdsa|ed25519)(_sk)?|.*\.(pem|key|ppk|p8|p12|pfx|jks|keystore|kdbx))$/;
const SECRET_DIR = /^\.(git|claude|ssh|aws|azure|gnupg)$/;

/** True for a path (forward slashes, relative) a guest must never see. */
export function excluded(rel: string): boolean {
  // As Windows reads a name: letter case, dots and spaces at the end, and a ":stream" don't count, and GIT~1 is .git.
  const parts = rel.split('/').map(p => p.toLowerCase().split(':')[0].replace(/[. ]+$/, '').replace(/^(git|claude|env|ssh|aws|azure|gnupg)~\d+/, '.$1'));
  return parts.some(p => SECRET_DIR.test(p)) || SECRET_FILE.test(parts[parts.length - 1]);
}

async function walk(root: string, ignoredDirs: ReadonlySet<string>): Promise<{ files: string[]; empty: string[] }> {
  const out: string[] = [], empty: string[] = [];
  const visit = async (rel: string) => {
    if (out.length >= MAX_SHARED_FILES) return;
    let entries;
    try { entries = await fsp.readdir(path.join(root, rel), { withFileTypes: true }); } catch { return; }
    if (rel && !entries.length) empty.push(rel);
    for (const e of entries) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!ignoredDirs.has(e.name)) await visit(p); }
      else if (e.isFile()) out.push(p);
      if (out.length >= MAX_SHARED_FILES) return;
    }
  };
  await visit('');
  return { files: out, empty };
}

/** The files to share: every file under `root`, skipping `ignoredDirs` (the Explorer's list). */
export async function listShared(root: string, ignoredDirs: ReadonlySet<string> = new Set()): Promise<SharedEntry[]> {
  const { files, empty } = await walk(root, new Set([...ignoredDirs, '.git']));
  const out: SharedEntry[] = empty.filter(d => !excluded(d)).map(d => ({ path: d, size: 0, openable: false, dir: true as const }));
  for (const rel of files) {
    if (out.length >= MAX_SHARED_FILES) break;
    if (!excluded(rel)) out.push({ path: rel, size: -1, openable: false });
  }
  // A batch at a time: one by one is slow for a big project.
  for (let i = 0; i < out.length; i += 64) {
    await Promise.all(out.slice(i, i + 64).map(async e => {
      if (e.dir) return;
      try {
        const st = await fsp.stat(path.join(root, e.path));
        if (st.isFile()) Object.assign(e, { size: st.size, openable: st.size <= MAX_SHARED_BYTES && !MEDIA.test(e.path) });
      } catch { /* gone meanwhile: left out below */ }
    }));
  }
  return out.filter(e => e.size >= 0).sort((a, b) => a.path.localeCompare(b.path));
}

/** True when folder `abs` (at `rel`) holds something guests aren't shown, so one must not move or delete it unseen. */
export async function hidesSecrets(abs: string, rel: string, ignoredDirs: ReadonlySet<string>): Promise<boolean> {
  for (const e of await fsp.readdir(abs, { withFileTypes: true })) {
    const p = `${rel}/${e.name}`;
    if (excluded(p)) return true;
    if (e.isDirectory() && !ignoredDirs.has(e.name) && await hidesSecrets(path.join(abs, e.name), p, ignoredDirs)) return true;
  }
  return false;
}

/** The absolute path for a guest's `rel`, or null unless it is a listed, shared file inside `root`. */
export function sharedPath(root: string, rel: unknown, list: ReadonlySet<string>): string | null {
  return typeof rel === 'string' && list.has(rel.replace(/\\/g, '/')) ? pathIn(root, rel) : null;
}

/** The absolute path for a guest's `rel` inside `root` (it may not exist yet), or null for one outside it or excluded. */
export function pathIn(root: string, rel: unknown): string | null {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) return null;
  const norm = rel.replace(/\\/g, '/');
  if (norm.startsWith('/') || /^[a-zA-Z]:/.test(norm) || norm.split('/').some(p => p === '..' || p === '.' || p === '')) return null;
  if (excluded(norm)) return null;
  const abs = path.resolve(root, norm);
  const back = path.relative(root, abs);
  if (!back || back.startsWith('..') || path.isAbsolute(back)) return null;
  return abs;
}
