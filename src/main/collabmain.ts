// Collaborative sessions in the main process: the 'collab:*' IPC channels, one session at a time (host or guest), and
// the round trips to the page for a shared file's buffer text and saves. main.ts passes in what it owns.
import * as crypto from 'node:crypto';
import * as fsp from 'node:fs/promises';
import * as path from 'node:path';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { HostSession, GuestSession, type Role, type User } from './collabsession';
import { RelayLink } from './collabwire';
import { listShared, sharedPath } from './collabshare';
import type { TextEdit } from './collabdoc';

export const INVITE_PREFIX = 'breeze://join/';
const SESSION_ID = /^[0-9a-f]{32}$/;
const PAGE_REPLY_MS = 5000;

export interface CollabDeps {
  handle: (channel: string, fn: (e: IpcMainInvokeEvent, ...args: any[]) => unknown) => void;
  win: () => BrowserWindow | null;
  root: () => string | null;
  relayUrl: () => string;
  /** The active account's sign-in for the relay to check, or null (signed out, or an account without a kept token). */
  signIn: () => Promise<{ provider: 'github' | 'google'; token: string; user: User } | null>;
  ignoredDirs: ReadonlySet<string>;
}

class CollabError extends Error {
  readonly code: string;
  constructor(code: string, message: string) { super(message); this.code = code; }
}

/** The session id in a breeze://join/<id> link (or a bare id), or null. */
export function inviteId(s: unknown): string | null {
  if (typeof s !== 'string') return null;
  const id = s.startsWith(INVITE_PREFIX) ? s.slice(INVITE_PREFIX.length).replace(/\/+$/, '') : s;
  return SESSION_ID.test(id) ? id : null;
}
/** The invite in a command line, if Breeze was started (or started again) from a breeze:// link. */
export function inviteFrom(argv: readonly string[]): string | null {
  for (const a of argv) if (a.startsWith(INVITE_PREFIX)) return inviteId(a);
  return null;
}

export function relaySocketUrl(relay: string, id: string, role: 'host' | 'guest', provider: string, token: string): string {
  const base = relay.replace(/\/+$/, '').replace(/^http/, 'ws');
  return `${base}/s/${id}?${new URLSearchParams({ role, provider, token })}`;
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

export function registerCollab(deps: CollabDeps): { invite: (id: string) => void } {
  let host: HostSession | null = null;
  let guest: GuestSession | null = null;
  let shared = new Set<string>();
  let pendingInvite: string | null = null;
  const replies = new Map<number, (v: unknown) => void>();
  let nextReply = 1;

  const emit = (ev: Record<string, unknown>) => deps.win()?.webContents.send('collab:event', ev);
  // Asks the page something about a shared file; null when it doesn't answer in time.
  const askPage = (channel: string, payload: Record<string, unknown>): Promise<unknown> => new Promise(resolve => {
    const id = nextReply++;
    const timer = setTimeout(() => { replies.delete(id); resolve(null); }, PAGE_REPLY_MS);
    replies.set(id, v => { clearTimeout(timer); replies.delete(id); resolve(v); });
    const w = deps.win();
    if (!w) { replies.get(id)!(null); return; }
    w.webContents.send(channel, { id, ...payload });
  });

  const busy = () => { if (host || guest) throw new CollabError('busy', 'A session is already running'); };
  const relay = () => {
    const url = deps.relayUrl();
    if (!/^https?:\/\//.test(url)) throw new CollabError('not-configured', 'Collaborative sessions need a relay (collab.relayUrl in breeze.config.json)');
    return url;
  };
  const signIn = async () => {
    const s = await deps.signIn();
    if (!s) throw new CollabError('signed-out', 'Sign in with GitHub to share or join a session');
    return s;
  };
  const fail = (e: unknown) => ({ error: e instanceof Error ? e.message : String(e), code: e instanceof CollabError ? e.code : 'network' });
  const guarded = (fn: (...a: any[]) => unknown) => async (_e: IpcMainInvokeEvent, ...a: any[]) => {
    try { return await fn(...a); } catch (e) { return fail(e); }
  };

  deps.handle('collab:reply', (_e, id, value) => { replies.get(Number(id))?.(value); });
  deps.handle('collab:state', () => ({
    mode: host ? 'host' : guest ? 'guest' : null,
    participants: host?.participants ?? null,
    shared: host ? [...shared] : null,
  }));
  deps.handle('collab:docText', (_e, rel) => (typeof rel === 'string' && host?.docText(rel)) ?? null);
  deps.handle('collab:pendingInvite', () => { const id = pendingInvite; pendingInvite = null; return id; });

  deps.handle('collab:share', guarded(async () => {
    busy();
    const root = deps.root();
    if (!root) throw new CollabError('no-folder', 'Open a folder to share it');
    const url = relay();
    const s = await signIn();
    const list = await listShared(root, deps.ignoredDirs);
    const id = crypto.randomBytes(16).toString('hex');
    shared = new Set(list.map(e => e.path));
    const h = new HostSession({
      link: new RelayLink(relaySocketUrl(url, id, 'host', s.provider, s.token)),
      root, user: s.user, list,
      readText: async rel => {
        const abs = sharedPath(root, rel, shared);
        if (!abs) return null;
        const open = await askPage('collab:bufferRequest', { rel });
        if (typeof open === 'string') return open;
        try { return await diskText(abs); } catch { return null; }
      },
      save: async (rel, text) => {
        const abs = sharedPath(root, rel, shared);
        if (!abs) return;
        // The page saves an open buffer itself (its own undo, dirty mark and engine); otherwise the text is written here.
        if (await askPage('collab:saveRequest', { rel }) === true) return;
        await writeKeepingStyle(abs, text);
      },
    });
    host = h;
    h.on('join-request', r => emit({ type: 'join-request', ...r }));
    h.on('participants', list => emit({ type: 'participants', list }));
    h.on('remote-edit', r => emit({ type: 'remote-edit', ...r }));
    h.on('cursors', r => emit({ type: 'cursors', ...r }));
    h.on('closed', ({ code, reason }) => { if (host === h) host = null; emit({ type: 'status', status: 'failed', detail: reason || `closed (${code})` }); });
    return { sessionId: id, link: INVITE_PREFIX + id, httpsLink: `${url.replace(/\/+$/, '')}/j/${id}`, shared: [...shared] };
  }));
  deps.handle('collab:approve', (_e, peer, role) => host?.approve(String(peer), role === 'edit' || role === 'read' ? role as Role : null));
  deps.handle('collab:kick', (_e, peer) => host?.kick(String(peer)));
  deps.handle('collab:end', () => { host?.end(); host = null; shared = new Set(); });

  deps.handle('collab:join', guarded(async (link) => {
    busy();
    const id = inviteId(link);
    if (!id) throw new CollabError('bad-link', 'That isn\'t a Breeze session link');
    const url = relay();
    const s = await signIn();
    const g = new GuestSession({ link: new RelayLink(relaySocketUrl(url, id, 'guest', s.provider, s.token)) });
    guest = g;
    g.on('status', (status, detail) => {
      emit({ type: 'status', status, detail });
      if (['denied', 'kicked', 'ended', 'failed'].includes(status) && guest === g) guest = null;
    });
    g.on('role', role => emit({ type: 'role', role }));
    g.on('tree', entries => emit({ type: 'tree', entries }));
    g.on('participants', list => emit({ type: 'participants', list }));
    g.on('remote-edit', r => emit({ type: 'remote-edit', ...r }));
    g.on('cursors', r => emit({ type: 'cursors', ...r }));
    return { sessionId: id };
  }));
  deps.handle('collab:leave', () => { guest?.leave(); guest = null; });

  deps.handle('collab:open', guarded(async rel => {
    if (!guest) throw new CollabError('no-session', 'Not in a session');
    return { text: await guest.open(String(rel)) };
  }));
  deps.handle('collab:close', (_e, rel) => guest?.close(String(rel)));
  deps.handle('collab:save', (_e, rel) => guest?.save(String(rel)));
  deps.handle('collab:edit', (_e, rel, edits) => {
    const list = cleanEdits(edits);
    if (!list || typeof rel !== 'string') return;
    if (host) { if (shared.has(rel)) host.localEdit(rel, list); }
    else guest?.localEdit(rel, list);
  });
  deps.handle('collab:cursor', (_e, rel, anchor, head) => {
    const r = typeof rel === 'string' ? rel : null;
    const a = Number.isInteger(anchor) ? anchor : 0, h = Number.isInteger(head) ? head : a;
    (host ?? guest)?.localCursor(r, a, h);
  });

  return {
    // The page takes the invite with collab:pendingInvite: at start-up when it's ready, or when told here.
    invite(id: string) {
      pendingInvite = id;
      emit({ type: 'invite' });
    },
  };
}

