// Collaborative sessions in the main process: the 'collab:*' IPC channels, one session at a time (host or guest), and
// the round trips to the page for a shared file's buffer text and saves. main.ts passes in what it owns.
import * as crypto from 'node:crypto';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import type { HostSession, GuestSession, Role, User } from './collabsession';
import { RelayLink } from './collabwire';
import { MAX_SHARED_FILES, hidesSecrets, listShared, pathIn, sharedPath, type SharedEntry } from './collabshare';
import type { EditChannel, TextEdit } from './collabdoc';

// Loaded with the first session, not with Breeze: the syncing library under them held every launch up for 35 ms.
const sessions = () => require('./collabsession') as typeof import('./collabsession');
const docs = () => require('./collabdoc') as typeof import('./collabdoc');

export const INVITE_PREFIX = 'breeze://join/';
const SESSION_ID = /^[0-9a-f]{32}$/;
const PAGE_REPLY_MS = 5000;

export interface CollabDeps {
  handle: (channel: string, fn: (e: IpcMainInvokeEvent, ...args: any[]) => unknown) => void;
  win: () => BrowserWindow | null;
  root: () => string | null;
  relayUrl: () => string;
  /** The text on the clipboard. */
  clipboard: () => Promise<string>;
  /** The signed-in account's sign-in for the relay to check, or null (signed out, or an account without a kept token). */
  signIn: () => Promise<{ provider: 'github' | 'google'; token: string; user: User } | null>;
  ignoredDirs: ReadonlySet<string>;
}

class CollabError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

/** The session id in an invite (breeze://join/<id>, the https://…/j/<id> page, or a bare id), or null. Only the id
 *  is used: a guest always connects to the configured relay, never to the link's host. */
export function inviteId(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const id = s.trim().replace(/^(breeze:\/\/join\/|https?:\/\/[^\s?#]+\/j\/)([^/?#]*)\/?([?#]\S*)?$/, '$2');
  return SESSION_ID.test(id) ? id : null;
}
/** The invite in a command line, if Breeze was started (or started again) from a breeze:// link. */
export function inviteFrom(argv: readonly string[]): string | null {
  for (const a of argv) if (a.startsWith(INVITE_PREFIX)) return inviteId(a);
  return null;
}

export type InviteState = { state: 'open'; host: { name: string; avatar: string } | null } | { state: 'ended' | 'unknown' | 'offline' };
/** Whether an invite's session is still going, without knocking. 'unknown': a relay too old to say. */
export async function lookUp(relay: string, id: string): Promise<InviteState> {
  try {
    const r = await fetch(`${relay.replace(/\/+$/, '')}/s/${id}?look=1`, { signal: AbortSignal.timeout(5000) });
    if (r.status === 404) return { state: 'ended' };
    if (r.status === 426) return { state: 'unknown' };
    if (!r.ok) return { state: 'offline' };
    const h = (await r.json() as { host?: { name?: unknown; avatar?: unknown } | null }).host;
    return { state: 'open', host: h ? { name: String(h.name ?? '').slice(0, 80), avatar: /^https:\/\//.test(String(h.avatar)) ? String(h.avatar) : '' } : null };
  } catch { return { state: 'offline' }; }
}
// Why the relay turned a guest away, by its close reason.
const REFUSED: Record<string, string> = {
  'no-host': 'Couldn’t join. This session has ended: an invite only works while the person who sent it is sharing. To fix: ask them for a new link.',
  full: 'Couldn’t join. The session is full. To fix: try again when someone leaves.',
  'sign-in failed': 'Couldn’t join. Your sign-in wasn’t accepted. To fix: sign out in Settings, sign in again, then join.',
};

export function relaySocketUrl(relay: string, id: string, role: 'host' | 'guest'): string {
  const base = relay.replace(/\/+$/, '').replace(/^http/, 'ws');
  return `${base}/s/${id}?role=${role}`;
}


/** Edits from the page, checked: sorted, not overlapping, in range of nothing larger than the text could be. */
export function cleanEdits(v: unknown): TextEdit[] | null {
  if (!Array.isArray(v) || v.length > 10000) return null;
  const out: TextEdit[] = [];
  let last = -1;
  for (const e of v) {
    if (!e || typeof e !== 'object') return null;
    const { start, end, text } = e as Record<string, unknown>;
    if (!Number.isInteger(start) || !Number.isInteger(end) || typeof text !== 'string') return null;
    if ((start as number) < 0 || (end as number) < (start as number) || (start as number) < last) return null;
    last = end as number;
    out.push({ start: start as number, end: end as number, text });
  }
  return out;
}

// A file's text as the editor holds it: no byte order mark, \n line breaks. Null for a binary file.
async function diskText(abs: string): Promise<string | null> {
  const buf = await fsp.readFile(abs);
  if (buf.subarray(0, 8000).includes(0)) return null;
  const t = buf.toString('utf8');
  return (t.charCodeAt(0) === 0xFEFF ? t.slice(1) : t).replace(/\r\n/g, '\n');
}
// Writes `text` back keeping the file's own line breaks and byte order mark.
async function writeKeepingStyle(abs: string, text: string): Promise<void> {
  let bom = false, crlf = false;
  try {
    const old = await fsp.readFile(abs, 'utf8');
    bom = old.charCodeAt(0) === 0xFEFF;
    crlf = old.includes('\r\n');
  } catch { /* new file */ }
  await fsp.writeFile(abs, (bom ? '﻿' : '') + (crlf ? text.replace(/\n/g, '\r\n') : text), 'utf8');
}
/** The shared file's real path, or null when it (or a folder above it) is a link that leads outside the project. */
export async function insideRoot(root: string, abs: string): Promise<string | null> {
  try {
    const [r, a] = await Promise.all([fsp.realpath(root), fsp.realpath(abs)]);
    const back = path.relative(r, a);
    return back && !back.startsWith('..') && !path.isAbsolute(back) ? a : null;
  } catch { return null; }
}
const mtimeOf = async (abs: string) => { try { return (await fsp.stat(abs)).mtimeMs; } catch { return null; } };

export function registerCollab(deps: CollabDeps): { invite: (id: string) => void; filesChanged: (rels: string[]) => void; folderChanged: () => void; guests: () => number } {
  let host: HostSession | null = null;
  let hostRoot = '';
  let relistTimer: NodeJS.Timeout | undefined;
  let lastTree = ''; // the list guests have, so a save (no new file) doesn't send it again
  const treeKey = (list: SharedEntry[]) => list.map(e => `${e.path}|${e.openable}`).join('\n');
  let guest: GuestSession | null = null;
  let shared = new Set<string>();
  let pendingInvite: string | null = null;
  const replies = new Map<number, (v: unknown) => void>();
  let nextReply = 1;
  // Per shared file: the stream to the page (see EditChannel) and, host side, the disk's mtime when the session's
  // text last matched the disk, so a save never writes over a change made on disk meanwhile (a git checkout).
  const channels = new Map<string, EditChannel>();
  const diskSeen = new Map<string, number | null>();
  // Hashes of every text each shared file has had on disk: a session text that isn't one of them has unsaved edits.
  const diskTexts = new Map<string, Set<string>>();
  const textHash = (t: string) => crypto.createHash('sha1').update(t).digest('base64');
  const channel = (rel: string) => { let c = channels.get(rel); if (!c) { c = new (docs().EditChannel)(true); channels.set(rel, c); } return c; };

  const emit = (ev: Record<string, unknown>) => {
    deps.win()?.webContents.send('collab:event', ev);
  };
  // Someone else's edit, to the page, numbered on the file's channel.
  const remoteEdit = ({ rel, edits }: { rel: string; edits: TextEdit[] }) => emit({ type: 'remote-edit', rel, edits, ack: channel(rel).send(edits) });
  // Asks the page something about a shared file; undefined when it doesn't answer in time.
  const askPage = (ch: string, payload: Record<string, unknown>): Promise<unknown> => new Promise(resolve => {
    const id = nextReply++;
    const timer = setTimeout(() => { replies.delete(id); resolve(undefined); }, PAGE_REPLY_MS);
    replies.set(id, v => { clearTimeout(timer); replies.delete(id); resolve(v); });
    const w = deps.win();
    if (!w) { replies.get(id)!(undefined); return; }
    w.webContents.send(ch, { id, ...payload });
  });

  const isDiskText = (rel: string, text: string) => diskTexts.get(rel)?.has(textHash(text)) ?? false;
  function noteDisk(rel: string, text: string): void {
    let seen = diskTexts.get(rel);
    if (!seen) diskTexts.set(rel, seen = new Set());
    seen.add(textHash(text));
  }
  // Host: a shared file that changed on disk (an agent, git) while the session held its old text takes the disk's, so
  // guests see it and the old text never comes back. Unsaved edits are kept, and a save over the new file is skipped.
  // `page`: how to treat a file the page has open. 'ask': the page reloads it itself and sends the edits here, so it
  // is only looked at again a little later. 'opening': the page is waiting for this answer.
  async function refreshFromDisk(rel: string, page: 'ask' | 'opening' | 'again'): Promise<void> {
    const h = host;
    if (!h || h.docText(rel) == null) return;
    const abs = sharedPath(hostRoot, rel, shared);
    const real = abs && await insideRoot(hostRoot, abs);
    if (!real) return;
    const seen = await mtimeOf(real);
    const disk = await diskText(real).catch(() => null);
    if (disk == null || host !== h) return;
    noteDisk(rel, disk);
    if (page !== 'opening' && disk !== h.docText(rel) && await askPage('collab:bufferRequest', { rel }) !== null) {
      if (page === 'ask') setTimeout(() => void refreshFromDisk(rel, 'again'), 3000).unref();
      return;
    }
    const now = h.docText(rel);
    if (host !== h || now == null) return;
    if (now !== disk) {
      if (!isDiskText(rel, now)) return;
      h.localEdit(rel, [docs().diffEdit(now, disk)]);
    }
    diskSeen.set(rel, seen);
  }

  const busy = () => { if (host || guest) throw new CollabError('busy', 'A session is already running'); };
  const relay = () => {
    const url = deps.relayUrl();
    if (!/^https?:\/\//.test(url)) throw new CollabError('not-configured', 'Collaborative sessions need a relay (collab.relayUrl in breeze.config.json)');
    return url;
  };
  const signIn = async () => {
    const s = await deps.signIn();
    if (!s) throw new CollabError('signed-out', 'Sharing and joining need an account. To fix: sign in with GitHub or Google. If you already use Google here, sign in once more.');
    return s;
  };
  const fail = (e: unknown) => ({ error: e instanceof Error ? e.message : String(e), code: e instanceof CollabError ? e.code : 'network' });
  const guarded = (fn: (...a: any[]) => unknown) => async (_e: IpcMainInvokeEvent, ...a: any[]) => {
    try { return await fn(...a); } catch (e) { return fail(e); }
  };
  const stopAll = () => { channels.clear(); diskSeen.clear(); diskTexts.clear(); shared = new Set(); };

  deps.handle('collab:reply', (_e, id, value) => { replies.get(Number(id))?.(value); });
  deps.handle('collab:state', () => ({
    mode: host ? 'host' : guest ? 'guest' : null,
    participants: host?.participants ?? null,
    shared: host ? [...shared] : null,
  }));
  // The session's text of a file (null: no one has it open), and a fresh start for its stream: the page takes this
  // text as its own, and edits sent before this answer are in it.
  deps.handle('collab:docText', async (_e, rel) => {
    if (typeof rel !== 'string') return null;
    await refreshFromDisk(rel, 'opening');
    channels.set(rel, new (docs().EditChannel)(true));
    return (host ? host.docText(rel) : guest?.docText(rel)) ?? null;
  });
  deps.handle('collab:pendingInvite', () => { const id = pendingInvite; pendingInvite = null; return id; });

  deps.handle('collab:share', guarded(async () => {
    busy();
    const root = deps.root();
    if (!root) throw new CollabError('no-folder', 'Open a folder to share it');
    const url = relay();
    const s = await signIn();
    const list = await listShared(root, deps.ignoredDirs);
    if (deps.root() !== root) throw new CollabError('no-folder', 'The folder changed before sharing started. Share again');
    const id = crypto.randomBytes(16).toString('hex');
    stopAll();
    shared = new Set(list.filter(e => !e.dir).map(e => e.path));
    const real = async (rel: string) => { const abs = sharedPath(root, rel, shared); return abs ? insideRoot(root, abs) : null; };
    const save = async (rel: string, text: string) => {
      const abs = await real(rel);
      if (!abs) return;
      // The page saves an open buffer itself (its undo, dirty mark and engine stay right) and may decline (the file
      // changed on disk and the host chose not to overwrite). Only a file the page doesn't have open is written here.
      if (await askPage('collab:saveRequest', { rel }) !== 'not-open') return;
      if (await mtimeOf(abs) !== diskSeen.get(rel)) {
        emit({ type: 'notice', text: `${path.basename(rel)} changed on disk, so a guest's save was skipped` });
        return;
      }
      await writeKeepingStyle(abs, text);
      diskSeen.set(rel, await mtimeOf(abs));
      noteDisk(rel, text);
    };
    const h: HostSession = new (sessions().HostSession)({
      link: new RelayLink(relaySocketUrl(url, id, 'host'), { t: 'hello', provider: s.provider, token: s.token }),
      root, user: s.user, list,
      readText: async rel => {
        const abs = await real(rel);
        if (!abs) return null;
        diskSeen.set(rel, await mtimeOf(abs));
        const disk = await diskText(abs).catch(() => null);
        if (disk != null) noteDisk(rel, disk);
        const open = await askPage('collab:bufferRequest', { rel });
        return typeof open === 'string' ? open : disk;
      },
      save,
      create: async (rel, dir) => {
        const abs = pathIn(root, rel);
        if (!abs) return;
        // The nearest folder that exists must be the real one inside the root (not a link out of it).
        const top = path.resolve(root);
        let up = path.dirname(abs);
        while (up !== top && await mtimeOf(up) == null) up = path.dirname(up);
        if (up !== top && !await insideRoot(root, up)) return;
        await fsp.mkdir(dir ? abs : path.dirname(abs), { recursive: true });
        if (!dir) await fsp.writeFile(abs, '', { flag: 'wx' }); // never over an existing file
        relist();
      },
      // The page does it, as if the host had: its open tabs follow, and Ctrl+Z brings a deleted file back.
      move: async (rel, moved, who) => {
        const abs = pathIn(root, rel), dest = moved === null ? null : pathIn(root, moved);
        const listed = h.listed(rel);
        if (!abs || !listed || !await insideRoot(root, abs)) return;
        // A rename keeps the folder, and never lands on something that is there (only its letter case may change).
        if (moved !== null && (!dest || path.posix.dirname(moved) !== path.posix.dirname(rel) || (moved.toLowerCase() !== rel.toLowerCase() && await mtimeOf(dest) !== null))) return;
        const isDir = listed === 'dir';
        if (isDir && await hidesSecrets(abs, rel, deps.ignoredDirs)) {
          emit({ type: 'notice', text: `${who} tried to ${moved === null ? 'delete' : 'rename'} ${rel}, which holds files guests can't see, so it was left alone` });
          return;
        }
        // Unsaved edits go to the file first, so they move (or go to the bin) with it.
        for (const r of h.openUnder(rel)) {
          const text = h.docText(r)!, file = await real(r);
          if (!file || await diskText(file) === text) continue;
          await save(r, text);
          if (await diskText(file) !== text) return; // the save was refused: the host is told, nothing moves
        }
        await askPage('collab:moveRequest', { rel, moved, isDir, who });
        if (await mtimeOf(abs) === null || (dest && moved!.toLowerCase() === rel.toLowerCase())) h.gone(rel, moved);
        relist();
      },
    });
    host = h;
    hostRoot = root;
    lastTree = treeKey(list);
    h.on('join-request', r => emit({ type: 'join-request', ...r }));
    h.on('join-gone', peer => emit({ type: 'join-gone', peer }));
    h.on('participants', l => emit({ type: 'participants', list: l, me: h.self }));
    h.on('where', list => emit({ type: 'where', list }));
    h.on('remote-edit', remoteEdit);
    h.on('cursors', r => emit({ type: 'cursors', ...r }));
    h.on('closed', ({ code, reason }) => {
      if (host !== h) return;
      host = null;
      stopAll();
      emit({ type: 'status', status: 'failed', detail: reason || `closed (${code})` });
    });
    return { sessionId: id, link: INVITE_PREFIX + id, httpsLink: `${url.replace(/\/+$/, '')}/j/${id}`, shared: [...shared], ...(list.length >= MAX_SHARED_FILES ? { cutAt: MAX_SHARED_FILES } : {}) };
  }));
  deps.handle('collab:approve', (_e, peer, role) => host?.approve(String(peer), role === 'edit' || role === 'read' ? role as Role : null));
  deps.handle('collab:setRole', (_e, peer, role) => { if (role === 'edit' || role === 'read') host?.setRole(String(peer), role); });
  deps.handle('collab:kick', (_e, peer) => host?.kick(String(peer)));
  deps.handle('collab:end', () => { host?.end(); host = null; stopAll(); });

  // The invite on the clipboard, if there is one and its session may still be going. The page never sees any other text.
  // Only a whole invite link counts: a bare id could be any 32-letter hash.
  deps.handle('collab:copied', async () => {
    if (host || guest) return null;
    const url = deps.relayUrl().replace(/\/+$/, ''), link = (await deps.clipboard()).trim();
    if (!url || link.length > 300 || !(link.startsWith(INVITE_PREFIX) || link.startsWith(`${url}/j/`))) return null;
    const id = inviteId(link);
    return id && { id, link, ...await lookUp(url, id) };
  });
  deps.handle('collab:join', guarded(async (link) => {
    busy();
    const id = inviteId(link);
    if (!id) throw new CollabError('bad-link', 'Couldn’t join. That isn’t a Breeze invite. To fix: copy the whole link they sent you.');
    const url = relay();
    const s = await signIn();
    stopAll();
    const wire = new RelayLink(relaySocketUrl(url, id, 'guest'), { t: 'hello', provider: s.provider, token: s.token });
    const g = new (sessions().GuestSession)({ link: wire });
    guest = g;
    // The page opens the editor once this answers, so a session that has ended is told here first, not after.
    let answered = false;
    const refused = new Promise<string | null>(resolve => {
      const answer = (why: string | null) => { answered = true; clearTimeout(timer); resolve(why); };
      const timer = setTimeout(answer, PAGE_REPLY_MS * 2, null);
      wire.once('open', () => answer(null));
      wire.once('down', () => answer(null)); // no connection yet: it keeps trying
      wire.once('closed', ({ reason }) => answer(reason || 'refused'));
    });
    g.on('status', (status, detail) => {
      if (answered) emit({ type: 'status', status, detail });
      if (['denied', 'kicked', 'ended', 'failed'].includes(status) && guest === g) { guest = null; stopAll(); }
    });
    g.on('role', role => emit({ type: 'role', role }));
    g.on('tree', entries => emit({ type: 'tree', entries }));
    g.on('participants', l => emit({ type: 'participants', list: l, me: g.self }));
    g.on('where', list => emit({ type: 'where', list }));
    g.on('remote-edit', remoteEdit);
    g.on('cursors', r => emit({ type: 'cursors', ...r }));
    g.on('file-gone', f => { channels.delete(f.rel); emit({ type: 'file-gone', ...f }); });
    const why = await refused;
    if (why) throw new CollabError(why === 'no-host' ? 'ended' : 'refused', REFUSED[why] ?? `Couldn’t join. The relay closed the connection (${why}). To fix: try again in a moment.`);
    return { sessionId: id };
  }));
  deps.handle('collab:leave', () => { guest?.leave(); guest = null; stopAll(); });

  deps.handle('collab:open', guarded(async rel => {
    if (!guest) throw new CollabError('no-session', 'Not in a session');
    return { text: await guest.open(String(rel)) };
  }));
  deps.handle('collab:close', (_e, rel) => { channels.delete(String(rel)); guest?.close(String(rel)); });
  deps.handle('collab:save', (_e, rel) => guest?.save(String(rel)));
  deps.handle('collab:move', (_e, rel, moved) => guest?.move(String(rel), typeof moved === 'string' ? moved : null));
  deps.handle('collab:create', (_e, rel, dir) => guest?.create(String(rel), dir === true));
  // The host's page syncs an open file only when it's in the shared list, so it hears about new ones. A file that is
  // gone closes for guests, unless it has edits that were never saved.
  function emitShared(was: ReadonlySet<string>): void {
    if (was.size === shared.size && [...was].every(r => shared.has(r))) return;
    emit({ type: 'shared', list: [...shared] });
    for (const rel of was) {
      const text = shared.has(rel) ? null : host?.docText(rel);
      if (text == null || !isDiskText(rel, text)) continue;
      const h = host;
      // Looked at once more: a save that swaps the file in can hide it for a moment.
      void mtimeOf(path.join(hostRoot, rel)).then(t => { if (t === null && host === h) h?.gone(rel, null); });
    }
  }
  // The host's folder changed on disk: a new file shows up for guests (and a deleted one goes) a moment later.
  function relist(): void {
    if (!host) return;
    clearTimeout(relistTimer);
    relistTimer = setTimeout(async () => {
      const h = host, root = hostRoot;
      if (!h) return;
      const list = await listShared(root, deps.ignoredDirs);
      if (host !== h) return;
      const was = shared;
      shared = new Set(list.filter(e => !e.dir).map(e => e.path));
      emitShared(was);
      const key = treeKey(list);
      if (key !== lastTree) { lastTree = key; h.updateList(list); }
    }, 500);
  }
  // The page's edits, made after it had applied `seen` of this side's: shifted over the ones it hadn't seen yet.
  deps.handle('collab:edit', (_e, rel, edits, seen) => {
    const list = cleanEdits(edits);
    if (!list || typeof rel !== 'string' || !Number.isInteger(seen)) return;
    if (host && !shared.has(rel)) return;
    const mine = channel(rel).receive(list, seen);
    if (host) host.localEdit(rel, mine);
    else guest?.localEdit(rel, mine);
  });
  deps.handle('collab:cursor', (_e, rel, anchor, head) => {
    const r = typeof rel === 'string' ? rel : null;
    const a = Number.isInteger(anchor) ? anchor : 0, h = Number.isInteger(head) ? head : a;
    (host ?? guest)?.localCursor(r, a, h);
  });

  return {
    /** How many people would be cut off if the host's session ended now. */
    guests: () => host ? host.participants.length - 1 : 0,
    filesChanged(rels) {
      relist();
      for (const rel of rels) void refreshFromDisk(rel, 'ask');
    },
    // A session belongs to the one folder it started in: opening another (or closing it) ends the host's session, and
    // takes a guest out of theirs.
    folderChanged() {
      if (!host && !guest) return;
      const detail = host ? 'You left the shared folder, so the session ended' : 'You changed folders, so you left the session';
      host?.end();
      guest?.leave();
      host = null;
      guest = null;
      stopAll();
      emit({ type: 'status', status: 'ended', detail });
    },
    // The page takes the invite with collab:pendingInvite: at start-up when it's ready, or when told here.
    invite(id: string) {
      pendingInvite = id;
      emit({ type: 'invite' });
    },
  };
}
