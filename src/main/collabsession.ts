// A collaborative session's two sides. The host owns the files and every Yjs document; guests sync each file they open
// with the host, through the relay. The host is the hub: it checks each guest's right to read or edit, applies their
// changes, and passes them on to the other guests who have that file open. Cursors travel as Yjs awareness.
import { EventEmitter } from 'node:events';
import * as Y from 'yjs';
import * as syncProtocol from 'y-protocols/sync';
import * as awarenessProtocol from 'y-protocols/awareness';
import * as encoding from 'lib0/encoding';
import * as decoding from 'lib0/decoding';
import { SharedText, LOCAL, type TextEdit } from './collabdoc';
import { sharedPath, type SharedEntry } from './collabshare';
import { KIND_AWARENESS, KIND_SYNC, CLOSE_ENDED, CLOSE_SIGNIN, packPayload, unpackPayload, type Link } from './collabwire';

export interface User { provider: string; login: string; name: string; avatar: string }
export type Role = 'edit' | 'read';
export interface Participant { peer: string; name: string; login: string; avatar: string; color: string; role: Role | 'host' }
export interface RemoteCaret { peer: string; name: string; color: string; anchor: number; head: number }
export type GuestStatus = 'waiting' | 'joined' | 'denied' | 'kicked' | 'host-gone' | 'host-back' | 'ended' | 'failed';

// One color per person, in join order (the host takes the first).
export const PALETTE = ['#3b82f6', '#f97316', '#22c55e', '#ec4899', '#a855f7', '#eab308', '#14b8a6', '#ef4444'];
const OPEN_TIMEOUT_MS = 15000;
// The file list goes in parts, so a big project stays under the relay's message size.
const TREE_PART = 2000;

const userKey = (u: User) => `${u.provider}:${u.login}`;
// What others in the session are told. A Google login is an email (an older relay's) or a hash, so it stays here.
const shownAs = (u: User) => u.provider === 'google' ? { name: u.name.includes('@') ? 'Google user' : u.name || 'Google user', login: '', avatar: u.avatar } : { name: u.name, login: u.login, avatar: u.avatar };
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64');
const unb64 = (s: unknown) => typeof s === 'string' ? new Uint8Array(Buffer.from(s, 'base64')) : null;

interface CursorState { peer: string; rel: string | null; a?: string; h?: string }

/** The client ids and states in an awareness update, without applying it (to check who a guest claims to be). */
function awarenessEntries(update: Uint8Array): { client: number; state: CursorState | null }[] | null {
  try {
    const d = decoding.createDecoder(update);
    const n = decoding.readVarUint(d);
    const out = [];
    for (let i = 0; i < n; i++) {
      const client = decoding.readVarUint(d);
      decoding.readVarUint(d); // clock
      out.push({ client, state: JSON.parse(decoding.readVarString(d)) as CursorState | null });
    }
    return out;
  } catch { return null; }
}

function syncMessage(rel: string, write: (e: encoding.Encoder) => void): Uint8Array {
  const e = encoding.createEncoder();
  write(e);
  return packPayload(KIND_SYNC, rel, encoding.toUint8Array(e));
}

// What both sides share: the awareness (cursors) and turning it into carets for one file.
abstract class Side extends EventEmitter {
  protected readonly link: Link;
  protected readonly awareness = new awarenessProtocol.Awareness(new Y.Doc());
  protected me: string | null = null;
  protected people: Participant[] = [];
  private at: { rel: string | null; anchor: number; head: number } = { rel: null, anchor: 0, head: 0 };

  constructor(link: Link) {
    super();
    this.link = link;
  }

  protected abstract textOf(rel: string): SharedText | undefined;
  protected abstract openRels(): string[];

  localCursor(rel: string | null, anchor = 0, head = anchor): void {
    if (!this.me) return;
    this.at = { rel, anchor, head };
    const t = rel ? this.textOf(rel) : undefined;
    const s: CursorState = t ? { peer: this.me, rel, a: b64(t.encodeCursor(anchor)), h: b64(t.encodeCursor(head)) } : { peer: this.me, rel };
    this.awareness.setLocalState(s);
  }
  /** A file's shared text is here now: the caret in it, sent so far as just the file, gets its place. */
  protected placeCursor(rel: string): void { if (this.at.rel === rel) this.localCursor(rel, this.at.anchor, this.at.head); }

  /** Who the others know this side as. */
  get self(): string | null { return this.me; }

  protected emitCursors(): void {
    const mine = this.awareness.clientID;
    const where: { peer: string; rel: string | null }[] = [];
    for (const [client, raw] of this.awareness.getStates()) {
      const s = raw as CursorState;
      if (client !== mine && s && s.peer !== this.me && this.people.some(p => p.peer === s.peer)) where.push({ peer: s.peer, rel: typeof s.rel === 'string' ? s.rel : null });
    }
    for (const rel of this.openRels()) {
      const t = this.textOf(rel)!;
      const list: RemoteCaret[] = [];
      for (const [client, raw] of this.awareness.getStates()) {
        const s = raw as CursorState;
        if (client === mine || s?.rel !== rel || s.peer === this.me) continue;
        const who = this.people.find(p => p.peer === s.peer);
        const a = unb64(s.a), h = unb64(s.h);
        const anchor = a ? t.decodeCursor(a) : null, head = h ? t.decodeCursor(h) : null;
        if (!who || anchor == null || head == null) continue;
        list.push({ peer: who.peer, name: who.name, color: who.color, anchor, head });
      }
      this.emit('cursors', { rel, list });
    }
    this.emit('where', where); // after the carets, so whoever follows one finds it
  }

  protected awarenessUpdate(clients: number[]): Uint8Array {
    return packPayload(KIND_AWARENESS, '', awarenessProtocol.encodeAwarenessUpdate(this.awareness, clients));
  }

  protected stop(): void {
    this.awareness.destroy();
    this.link.close();
  }
}

interface HostDoc { shared: SharedText; subs: Set<string> }
interface Guest { user: User; role: Role; color: string }

export interface HostOptions {
  link: Link;
  root: string;
  user: User;
  list: SharedEntry[];
  /** The file's current text: the open buffer's, else the disk's. Null: it can't be shared. */
  readText: (rel: string) => Promise<string | null>;
  save: (rel: string, text: string) => Promise<void>;
  /** An editing guest's new file (empty) or folder. */
  create: (rel: string, dir: boolean) => Promise<void>;
  /** An editing guest renamed a file or folder (moved: its new path) or deleted it (moved: null). */
  move: (rel: string, moved: string | null, who: string) => Promise<void>;
}

/** Events: 'ready' (peer id), 'join-request' ({ peer, user }), 'join-gone' (peer: gave up before an answer), 'participants' (Participant[]),
 *  'remote-edit' ({ rel, edits }), 'cursors' ({ rel, list }), 'where' ({ peer, rel }[]: the file each person is in),
 *  'closed' ({ code, reason }). */
export class HostSession extends Side {
  private readonly opts: HostOptions;
  private readonly shared: Set<string>;
  private readonly entries: Map<string, SharedEntry>;
  private readonly pending = new Map<string, User>();     // in the room, not yet let in
  private readonly guests = new Map<string, Guest>();
  private readonly approved = new Map<string, Role>();    // by account, so a guest who reconnects is let back in
  private readonly kicked = new Set<string>();
  private readonly asked = new Set<string>();             // waiting peers the host has been asked about once
  private readonly tooBig = new Set<string>();            // files whose text grew past what the relay carries
  private readonly docs = new Map<string, HostDoc>();
  private readonly loading = new Map<string, Promise<HostDoc | null>>();
  private readonly clientPeer = new Map<number, string>();
  private colors = 1;
  private ended = false;

  constructor(opts: HostOptions) {
    super(opts.link);
    this.opts = opts;
    this.entries = new Map(opts.list.map(e => [e.path, e]));
    this.shared = new Set(this.entries.keys());
    this.link.on('text', (m: Record<string, unknown>) => this.onText(m));
    this.link.on('bin', (from: string, payload: Uint8Array) => this.onBin(from, payload));
    this.link.on('closed', (c: unknown) => { this.ended = true; this.awareness.destroy(); this.emit('closed', c); });
    this.link.on('oversize', (_to: string, kind: string, payload?: Uint8Array) => {
      const m = kind === 'bin' && payload ? unpackPayload(payload) : null;
      if (m && m.kind === KIND_SYNC && m.rel) this.dropTooBig(m.rel);
    });
    this.awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      // One frame for every admitted guest (the relay copies it); a guest's own state coming back is ignored by Yjs.
      if (this.guests.size) this.link.sendBin('', this.awarenessUpdate([...added, ...updated, ...removed]));
      this.emitCursors();
      void origin;
    });
  }

  get participants(): Participant[] { return this.people; }

  docText(rel: string): string | null { return this.docs.get(rel)?.shared.text ?? null; }

  /** This side's edits to a file. Ignored until a guest has opened it (its document is made from the text then). */
  localEdit(rel: string, edits: TextEdit[]): void { this.docs.get(rel)?.shared.applyLocal(edits); }

  approve(peer: string, role: Role | null): void {
    const user = this.pending.get(peer);
    if (!user) return;
    this.pending.delete(peer);
    this.asked.delete(peer);
    if (!role) { this.link.send({ t: 'deny', to: peer }); this.link.send({ t: 'evict', to: peer }); return; }
    this.guests.set(peer, { user, role, color: PALETTE[this.colors++ % PALETTE.length] });
    this.approved.set(userKey(user), role);
    this.link.send({ t: 'admit', to: peer });
    this.link.send({ t: 'accept', to: peer, role });
    this.sendTree(peer);
    this.peopleChanged();
    const all = [...this.awareness.getStates().keys()];
    if (all.length) this.link.sendBin(peer, this.awarenessUpdate(all));
  }

  /** Changes what someone already in may do. The guest is told as on joining, which older versions understand too. */
  setRole(peer: string, role: Role): void {
    const g = this.guests.get(peer);
    if (!g || g.role === role) return;
    g.role = role;
    this.approved.set(userKey(g.user), role);
    this.link.send({ t: 'accept', to: peer, role });
    this.peopleChanged();
  }

  /** The host's file list changed (a file made, deleted or renamed): every guest gets the new list. */
  updateList(list: SharedEntry[]): void {
    this.opts.list = list;
    this.entries.clear();
    this.shared.clear();
    for (const e of list) { this.entries.set(e.path, e); this.shared.add(e.path); }
    for (const peer of this.guests.keys()) this.sendTree(peer);
  }

  /** What `rel` is in the list guests see: a file, a folder (one with listed files, or an empty one), or nothing. */
  listed(rel: string): 'file' | 'dir' | null {
    const e = this.entries.get(rel);
    if (e) return e.dir ? 'dir' : 'file';
    return rel && [...this.shared].some(p => p.startsWith(rel + '/')) ? 'dir' : null;
  }

  /** The session's files at `rel` or under it. */
  openUnder(rel: string): string[] { return [...this.docs.keys()].filter(r => r === rel || r.startsWith(rel + '/')); }

  /** `rel` (a file or a folder) is gone from the host's folder, or has moved: guests who have its files open are told. */
  gone(rel: string, moved: string | null): void {
    for (const r of this.openUnder(rel)) {
      const d = this.docs.get(r)!;
      for (const peer of d.subs) this.link.send({ t: 'gone', to: peer, rel: r, moved: moved === null ? null : moved + r.slice(rel.length) });
      this.docs.delete(r);
      d.shared.doc.destroy();
    }
  }

  private sendTree(peer: string): void {
    const list = this.opts.list;
    for (let i = 0; i < list.length || i === 0; i += TREE_PART) {
      this.link.send({ t: 'tree', to: peer, entries: list.slice(i, i + TREE_PART), done: i + TREE_PART >= list.length });
    }
  }

  kick(peer: string): void {
    const g = this.guests.get(peer);
    if (!g) return;
    this.kicked.add(userKey(g.user));
    this.approved.delete(userKey(g.user));
    this.link.send({ t: 'kick', to: peer });
    this.link.send({ t: 'evict', to: peer });
    this.dropGuest(peer);
  }

  end(): void {
    if (this.ended) return;
    this.ended = true;
    this.link.send({ t: 'ended' });
    for (const d of this.docs.values()) d.shared.doc.destroy();
    this.docs.clear();
    this.stop();
  }

  protected textOf(rel: string): SharedText | undefined { return this.docs.get(rel)?.shared; }
  protected openRels(): string[] { return [...this.docs.keys()]; }

  private onText(m: Record<string, unknown>): void {
    const from = typeof m.from === 'string' ? m.from : '';
    switch (m.t) {
      case 'welcome':
        this.me = String(m.peer);
        this.awareness.setLocalState({ peer: this.me, rel: null } satisfies CursorState);
        this.peopleChanged();
        this.emit('ready', this.me);
        return;
      // The relay's report is the join request. The guest's own 'join-request' is lost while the host is away, and
      // the relay reports whoever is still waiting when the host returns.
      case 'peer-joined': {
        if (typeof m.peer !== 'string' || !m.user || typeof m.user !== 'object') return;
        const peer = m.peer, user = m.user as User;
        // The same account knocking again on a new connection: the relay dropped the old one without a word.
        for (const [old, u] of this.pending) if (old !== peer && userKey(u) === userKey(user)) this.giveUp(old);
        this.pending.set(peer, user);
        if (this.asked.has(peer)) return;
        if (this.kicked.has(userKey(user))) { this.approve(peer, null); return; }
        const again = this.approved.get(userKey(user));
        if (again) { this.approve(peer, again); return; }
        this.asked.add(peer);
        this.emit('join-request', { peer, user });
        return;
      }
      case 'peer-left':
        if (typeof m.peer === 'string') { this.giveUp(m.peer); this.dropGuest(m.peer); }
        return;
    }
    const guest = this.guests.get(from);
    if (!guest) return;
    const rel = typeof m.rel === 'string' ? m.rel : '';
    if (m.t === 'open') void this.openFor(from, rel);
    else if (m.t === 'close') this.docs.get(rel)?.subs.delete(from);
    else if (m.t === 'save' && guest.role === 'edit') {
      const d = this.docs.get(rel);
      if (d && d.subs.has(from)) this.opts.save(rel, d.shared.text).catch(() => { /* the host's save shows its own error */ });
    } else if (m.t === 'create' && guest.role === 'edit') {
      this.opts.create(rel, m.dir === true).catch(() => { /* already there, or not allowed: the list stays as it is */ });
    } else if (m.t === 'move' && guest.role === 'edit' && (m.moved === null || typeof m.moved === 'string')) {
      this.opts.move(rel, m.moved, guest.user.name).catch(() => { /* the list stays as it is */ });
    }
  }

  private async openFor(peer: string, rel: string): Promise<void> {
    const refuse = () => this.link.send({ t: 'refused', to: peer, rel });
    if (!sharedPath(this.opts.root, rel, this.shared) || !this.entries.get(rel)?.openable || this.tooBig.has(rel)) { refuse(); return; }
    const d = await this.docFor(rel);
    if (!d || !this.guests.has(peer)) { refuse(); return; }
    d.subs.add(peer);
    this.link.send({ t: 'opened', to: peer, rel });
    this.link.sendBin(peer, syncMessage(rel, e => syncProtocol.writeSyncStep1(e, d.shared.doc)));
  }

  private docFor(rel: string): Promise<HostDoc | null> {
    const have = this.docs.get(rel);
    if (have) return Promise.resolve(have);
    let p = this.loading.get(rel);
    if (!p) {
      p = this.opts.readText(rel).then(text => {
        this.loading.delete(rel);
        if (text == null || this.ended) return null;
        const shared = new SharedText();
        shared.seed(text);
        const d: HostDoc = { shared, subs: new Set() };
        shared.doc.on('update', (update: Uint8Array, origin: unknown) => {
          if (!d.subs.size || this.tooBig.has(rel)) return;
          // One frame for every guest (the relay copies it): guests without this file open ignore it, and the
          // guest it came from already has it (Yjs skips what it holds).
          this.link.sendBin('', syncMessage(rel, e => syncProtocol.writeUpdate(e, update)));
          void origin;
        });
        shared.onRemote(edits => { this.emit('remote-edit', { rel, edits }); this.emitCursors(); });
        this.docs.set(rel, d);
        this.placeCursor(rel);
        return d;
      }, () => { this.loading.delete(rel); return null; });
      this.loading.set(rel, p);
    }
    return p;
  }

  private onBin(from: string, payload: Uint8Array): void {
    const guest = this.guests.get(from);
    const m = guest && unpackPayload(payload);
    if (!guest || !m) return;
    if (m.kind === KIND_AWARENESS) {
      const entries = awarenessEntries(m.msg);
      // A guest may only speak for itself.
      const theirs = (c: number) => { const p = this.clientPeer.get(c); return p === undefined || p === from; };
      if (!entries || entries.some(e => (e.state && e.state.peer !== from) || !theirs(e.client))) return;
      for (const e of entries) this.clientPeer.set(e.client, from);
      awarenessProtocol.applyAwarenessUpdate(this.awareness, m.msg, from);
      return;
    }
    if (m.kind !== KIND_SYNC) return;
    const d = this.docs.get(m.rel);
    if (!d || !d.subs.has(from)) return;
    try {
      const dec = decoding.createDecoder(m.msg);
      const type = decoding.readVarUint(dec);
      if (type === syncProtocol.messageYjsSyncStep1) {
        const out = encoding.createEncoder();
        syncProtocol.readSyncStep1(dec, out, d.shared.doc);
        this.link.sendBin(from, packPayload(KIND_SYNC, m.rel, encoding.toUint8Array(out)));
      } else if (guest.role === 'edit') {
        // Step 2 and updates change the text: only from guests allowed to edit.
        if (type === syncProtocol.messageYjsSyncStep2) syncProtocol.readSyncStep2(dec, d.shared.doc, from);
        else if (type === syncProtocol.messageYjsUpdate) syncProtocol.readUpdate(dec, d.shared.doc, from);
      }
    } catch { /* a malformed message changes nothing */ }
  }

  // A file whose text no longer fits in one relay message: guests who have it open are told, and it can't be reopened.
  private dropTooBig(rel: string): void {
    const d = this.docs.get(rel);
    if (!d || this.tooBig.has(rel)) return;
    this.tooBig.add(rel);
    for (const peer of d.subs) this.link.send({ t: 'too-big', to: peer, rel });
    d.subs.clear();
  }

  private giveUp(peer: string): void {
    this.pending.delete(peer);
    if (this.asked.delete(peer)) this.emit('join-gone', peer);
  }

  private dropGuest(peer: string): void {
    if (!this.guests.delete(peer)) return;
    for (const d of this.docs.values()) d.subs.delete(peer);
    const clients = [...this.clientPeer].filter(([, p]) => p === peer).map(([c]) => c);
    for (const c of clients) this.clientPeer.delete(c);
    if (clients.length) awarenessProtocol.removeAwarenessStates(this.awareness, clients, 'relay');
    this.peopleChanged();
  }

  private peopleChanged(): void {
    const u = this.opts.user;
    this.people = [
      { peer: this.me ?? '', ...shownAs(u), color: PALETTE[0], role: 'host' },
      ...[...this.guests].map(([peer, g]) => ({ peer, ...shownAs(g.user), color: g.color, role: g.role })),
    ];
    this.link.send({ t: 'participants', list: this.people });
    this.emit('participants', this.people);
    this.emitCursors();
  }
}

interface GuestDoc { shared: SharedText; ready: boolean; resolve: (t: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout | null }

/** Events: 'status' (GuestStatus, detail?), 'role' (Role), 'tree' (SharedEntry[]), 'participants' (Participant[]),
 *  'remote-edit' ({ rel, edits }), 'cursors' ({ rel, list }), 'where' (as on the host),
 *  'file-gone' ({ rel, why: 'too-big' | 'moved' | 'deleted', moved }): an open file closed by the host. */
export class GuestSession extends Side {
  private host = '';
  private role: Role | null = null;
  private readonly docs = new Map<string, GuestDoc>();
  private treeParts: SharedEntry[] = [];
  private status: GuestStatus = 'waiting';
  private done = false;

  constructor(opts: { link: Link }) {
    super(opts.link);
    this.link.on('text', (m: Record<string, unknown>) => this.onText(m));
    this.link.on('bin', (from: string, payload: Uint8Array) => this.onBin(from, payload));
    this.link.on('closed', ({ code, reason }: { code: number; reason: string }) => {
      if (this.done) return;
      this.finish(code === CLOSE_ENDED ? 'ended' : 'failed', code === CLOSE_SIGNIN ? 'sign-in failed' : reason);
    });
    this.awareness.on('update', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }, origin: unknown) => {
      if (origin === 'local' && this.host && this.role) this.link.sendBin(this.host, this.awarenessUpdate([...added, ...updated, ...removed]));
      this.emitCursors();
    });
  }

  get currentRole(): Role | null { return this.role; }
  get currentStatus(): GuestStatus { return this.status; }

  /** Opens a shared file: resolves with its text once it has synced with the host. */
  open(rel: string): Promise<string> {
    const have = this.docs.get(rel);
    if (have?.ready) return Promise.resolve(have.shared.text);
    if (have) return new Promise((res, rej) => { const r = have.resolve, j = have.reject; have.resolve = t => { r(t); res(t); }; have.reject = e => { j(e); rej(e); }; });
    return new Promise((resolve, reject) => {
      const shared = new SharedText();
      const d: GuestDoc = { shared, ready: false, resolve, reject, timer: null };
      d.timer = setTimeout(() => this.fail(rel, 'The host didn\'t answer'), OPEN_TIMEOUT_MS);
      shared.doc.on('update', (update: Uint8Array, origin: unknown) => {
        if (origin === LOCAL && this.role === 'edit' && this.host) this.link.sendBin(this.host, syncMessage(rel, e => syncProtocol.writeUpdate(e, update)));
      });
      shared.onRemote(edits => { if (d.ready) { this.emit('remote-edit', { rel, edits }); this.emitCursors(); } });
      this.docs.set(rel, d);
      this.link.send({ t: 'open', rel });
    });
  }

  close(rel: string): void {
    const d = this.docs.get(rel);
    if (!d) return;
    if (d.timer) clearTimeout(d.timer);
    this.docs.delete(rel);
    d.shared.doc.destroy();
    this.link.send({ t: 'close', rel });
    if (this.awareness.getLocalState()?.rel === rel) this.localCursor(null);
  }

  /** The file's text as this side holds it, or null when it isn't open. */
  docText(rel: string): string | null { const d = this.docs.get(rel); return d?.ready ? d.shared.text : null; }

  // An editing guest's changes go into the document even while the host is away; they reach it on reconnect.
  localEdit(rel: string, edits: TextEdit[]): void {
    if (this.role !== 'edit') return;
    const d = this.docs.get(rel);
    if (d?.ready) d.shared.applyLocal(edits);
  }

  save(rel: string): void { if (this.role === 'edit') this.link.send({ t: 'save', rel }); }
  create(rel: string, dir: boolean): void { if (this.role === 'edit') this.link.send({ t: 'create', rel, dir }); }

  move(rel: string, moved: string | null): void { if (this.role === 'edit') this.link.send({ t: 'move', rel, moved }); }

  leave(): void { if (!this.done) { this.done = true; this.cleanup(); } }

  protected textOf(rel: string): SharedText | undefined { const d = this.docs.get(rel); return d?.ready ? d.shared : undefined; }
  protected openRels(): string[] { return [...this.docs].filter(([, d]) => d.ready).map(([r]) => r); }

  private setStatus(s: GuestStatus, detail?: string): void {
    this.status = s;
    this.emit('status', s, detail);
  }

  private onText(m: Record<string, unknown>): void {
    switch (m.t) {
      case 'welcome':
        // A new connection (first, or after a drop): the host answers from whatever id it has now.
        this.me = String(m.peer);
        this.host = '';
        this.link.send({ t: 'join-request' }); // for hosts up to v1.2.5, which ask only on this message
        this.setStatus('waiting');
        return;
      case 'host-gone':
        this.setStatus('host-gone');
        return;
      case 'host-back':
        this.host = typeof m.peer === 'string' ? m.peer : this.host;
        this.setStatus('host-back');
        this.resync();
        return;
    }
    // Only the host can message a guest (the relay sees to it), so whoever writes is the host.
    const from = typeof m.from === 'string' ? m.from : '';
    if (from) this.host = from;
    switch (m.t) {
      case 'accept': {
        this.host = from;
        const changed = this.role !== null && this.status === 'joined'; // already in: only the role is new
        this.role = m.role === 'edit' ? 'edit' : 'read';
        if (changed) { this.emit('role', this.role); this.resync(); return; }
        this.setStatus('joined');
        this.emit('role', this.role);
        this.localCursor(null);
        this.resync();
        return;
      }
      case 'deny': this.finish('denied'); return;
      case 'kick': this.finish('kicked'); return;
      case 'ended': this.finish('ended'); return;
      case 'tree':
        if (!Array.isArray(m.entries)) return;
        this.treeParts.push(...(m.entries as SharedEntry[]));
        if (m.done !== false) { this.emit('tree', this.treeParts); this.treeParts = []; }
        return;
      case 'too-big': {
        const rel = String(m.rel);
        if (!this.docs.has(rel)) return;
        this.close(rel);
        this.emit('file-gone', { rel, why: 'too-big', moved: null });
        return;
      }
      case 'gone': {
        const rel = String(m.rel);
        if (!this.docs.has(rel)) return;
        this.fail(rel, 'That file is gone');
        this.close(rel);
        this.emit('file-gone', { rel, why: typeof m.moved === 'string' ? 'moved' : 'deleted', moved: typeof m.moved === 'string' ? m.moved : null });
        return;
      }
      case 'participants':
        if (Array.isArray(m.list)) { this.people = m.list as Participant[]; this.emit('participants', this.people); this.emitCursors(); }
        return;
      case 'opened': {
        const rel = String(m.rel);
        const d = this.docs.get(rel);
        if (d) this.link.sendBin(this.host, syncMessage(rel, e => syncProtocol.writeSyncStep1(e, d.shared.doc)));
        return;
      }
      case 'refused': this.fail(String(m.rel), 'The host can\'t share that file'); return;
    }
  }

  private onBin(from: string, payload: Uint8Array): void {
    if (!this.role) return;
    this.host = from;
    const m = unpackPayload(payload);
    if (!m) return;
    if (m.kind === KIND_AWARENESS) { awarenessProtocol.applyAwarenessUpdate(this.awareness, m.msg, 'remote'); return; }
    const d = this.docs.get(m.rel);
    if (m.kind !== KIND_SYNC || !d) return;
    try {
      const dec = decoding.createDecoder(m.msg);
      const type = decoding.readVarUint(dec);
      if (type === syncProtocol.messageYjsSyncStep1) {
        const out = encoding.createEncoder();
        syncProtocol.readSyncStep1(dec, out, d.shared.doc);
        if (this.role === 'edit') this.link.sendBin(this.host, packPayload(KIND_SYNC, m.rel, encoding.toUint8Array(out)));
        return;
      }
      if (type === syncProtocol.messageYjsSyncStep2) syncProtocol.readSyncStep2(dec, d.shared.doc, 'remote');
      else if (type === syncProtocol.messageYjsUpdate) syncProtocol.readUpdate(dec, d.shared.doc, 'remote');
      if (type === syncProtocol.messageYjsSyncStep2 && !d.ready) {
        d.ready = true;
        if (d.timer) clearTimeout(d.timer);
        d.resolve(d.shared.text);
        this.placeCursor(m.rel);
        this.emitCursors();
      }
    } catch { /* a malformed message changes nothing */ }
  }

  // After joining or the host coming back: sync every open file and resend this side's cursor.
  private resync(): void {
    if (!this.host) return;
    for (const [rel, d] of this.docs) {
      this.link.send({ t: 'open', rel });
      if (d.ready) this.link.sendBin(this.host, syncMessage(rel, e => syncProtocol.writeSyncStep1(e, d.shared.doc)));
    }
    const s = this.awareness.getLocalState();
    if (s && this.role) this.link.sendBin(this.host, this.awarenessUpdate([this.awareness.clientID]));
  }

  private fail(rel: string, why: string): void {
    const d = this.docs.get(rel);
    if (!d || d.ready) return;
    if (d.timer) clearTimeout(d.timer);
    this.docs.delete(rel);
    d.reject(new Error(why));
  }

  private finish(s: GuestStatus, detail?: string): void {
    if (this.done) return;
    this.done = true;
    this.setStatus(s, detail);
    this.cleanup();
  }

  private cleanup(): void {
    for (const rel of [...this.docs.keys()]) this.fail(rel, 'The session ended');
    for (const d of this.docs.values()) d.shared.doc.destroy();
    this.docs.clear();
    this.stop();
  }
}
