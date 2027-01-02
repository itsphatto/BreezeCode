/* ================= Collaborative sessions ================= */
// Share the open folder with other Breeze users, or join someone else's session (main: collabmain.ts). The host's
// buffers stay as they are and send their edits on; a guest's shared files open as tabs under collab:<path>. Edits
// from others come in as 'remote-edit' and are applied here without going back out. Loaded after tabs.ts and
// commands' globals; nothing here runs other files' code at load time except subscribing to main's events.

interface CollabState {
  mode: 'host' | 'guest' | null;
  role: CollabRole | 'host' | null;
  readOnly: boolean;                 // a guest that may only read (or isn't let in yet)
  people: CollabParticipant[];
  shared: Set<string>;               // host: the shared paths
  entries: CollabEntry[];            // guest: the host's file list
  link: string;
  httpsLink: string;
  me: string | null;                 // this side, as listed in people
  where: Map<string, string | null>; // the file each other person is in
  follow: string | null;             // whose cursor the editor goes along with
}
const collab: CollabState = { mode: null, role: null, readOnly: false, people: [], shared: new Set(), entries: [], link: '', httpsLink: '', me: null, where: new Map(), follow: null };

let collabApplying = false;                       // applying someone else's edit: don't send it back
const collabWatched = new WeakSet<CodeSurface>(); // surfaces whose caret is sent to the session
const collabLoading = new Set<string>();          // host: files catching up with the session's text (see collabAdopt)
const collabCarets = new Map<string, RemoteCaret[]>();
// Per shared file, the page's side of the stream to main (collabcore.ts EditChannel): typing that crosses someone
// else's edit on its way is shifted, not misplaced.
const collabChannels = new Map<string, EditChannel>();
const collabChannel = (rel: string) => { let c = collabChannels.get(rel); if (!c) { c = new EditChannel(false); collabChannels.set(rel, c); } return c; };

const collabRelFor = (b: EditorBuffer): string | null =>
  collab.mode === 'guest' ? collabRelOf(b.path) : collab.mode === 'host' && collab.shared.has(b.path) ? b.path : null;
const collabBufferFor = (rel: string): EditorBuffer | undefined =>
  buffers.get(collab.mode === 'guest' ? collabBufferPath(rel) : rel);

// docsync.ts calls this for every change to a buffer's text (typing, commands, undo, reloads).
function collabSync(b: EditorBuffer, before: string, after: string, edits: readonly TextEdit[] | null): void {
  if (collabApplying || !collab.mode || b.kind !== 'text') return;
  const rel = collabRelFor(b);
  if (!rel || before === after || collabLoading.has(rel)) return;
  // A guest who may only read changed the text anyway (a command, Format, Replace All): put the session's text back.
  if (collab.mode === 'guest' && collab.readOnly) { void collabResync(b, rel); return; }
  const es = edits ? [...edits] : [textEdit(before, after)];
  void api.collab.edit(rel, es, collabChannel(rel).send(es));
  // Others' carets after this edit, until the session sends fresh ones.
  const carets = collabCarets.get(rel);
  if (carets && b.ta) {
    const moved = carets.map(c => ({ ...c, anchor: shiftOffset(c.anchor, es, true), head: shiftOffset(c.head, es, true) }));
    collabCarets.set(rel, moved);
    b.ta.setRemoteCarets(moved);
  }
}
collabHook = collabSync;

// Someone else's edit: into the buffer and its surface, with the local selection kept on its text. Not recorded
// in this side's undo history, which is cleared instead (its whole-text snapshots would undo the other person's work).
function collabApplyRemote(b: EditorBuffer, edits: readonly TextEdit[]): void {
  const before = b.text;
  const after = applyTextEdits(before, edits);
  if (after === before) return;
  const wasDirty = isDirty(b);
  shiftMarks(b.path, before, after, edits);
  shiftBreakpoints(b.path, before, after, edits);
  collabApplying = true;
  try {
    b.text = after;
    if (b.ta) {
      const s = shiftOffset(b.ta.selectionStart, edits), e = shiftOffset(b.ta.selectionEnd, edits);
      const top = b.ta.scrollTop;
      b.ta.value = after;
      b.ta.setSelectionRange(s, e, b.ta.selectionDirection);
      b.ta.scrollTop = top;
    }
    docSync(b, before, after, edits);
  } finally { collabApplying = false; }
  b.undo = [];
  b.redo = [];
  if (wasDirty !== isDirty(b)) { renderTabs(); renderTree(); }
  if (b.path === splitPath) renderSplit();
  if (b.path === active) queueRender();
  scheduleLint(b);
  lspChanged(b);
}

function collabSendCursor(b: EditorBuffer): void {
  const ta = b.ta, rel = collab.mode ? collabRelFor(b) : null;
  if (!rel || !ta) return;
  const back = ta.selectionDirection === 'backward';
  void api.collab.cursor(rel, back ? ta.selectionEnd : ta.selectionStart, back ? ta.selectionStart : ta.selectionEnd);
}
collabActiveHook = () => {
  if (!collab.mode) return;
  const b = active ? buffers.get(active) : undefined;
  if (b && collabRelFor(b)) collabSendCursor(b); else void api.collab.cursor(null, 0, 0);
};

/* ----- Following someone: their file opens here and the view goes where their caret goes ----- */
function collabFollow(peer: string | null): void {
  collab.follow = peer;
  renderPeople();
  if (!peer) return;
  if (!collab.where.get(peer)) toast(`${collab.people.find(p => p.peer === peer)?.name ?? 'That person'} isn't in a shared file yet`);
  void collabFollowStep();
}
let collabFollowing = false; // a step is opening a file; the one after it catches up
async function collabFollowStep(): Promise<void> {
  const peer = collab.follow, rel = peer ? collab.where.get(peer) : null;
  if (!peer || !rel || collabFollowing) return;
  const path = collab.mode === 'guest' ? collabBufferPath(rel) : rel;
  if (active !== path) {
    if (collab.mode === 'guest' && !collab.entries.some(e => e.path === rel && e.openable)) return;
    collabFollowing = true;
    try { if (collab.mode === 'guest') await collabOpen(rel); else await actuallyOpen(path); } finally { collabFollowing = false; }
    if (collab.follow !== peer || active !== path) return;
    if (collab.where.get(peer) !== rel) { void collabFollowStep(); return; } // they moved on meanwhile
  }
  const b = buffers.get(path), caret = collabCarets.get(rel)?.find(c => c.peer === peer);
  if (b?.ta && caret) revealOffset(b, caret.head);
}
// Doing something in the editor takes the view back.
for (const ev of ['pointerdown', 'wheel', 'keydown']) {
  document.getElementById('editor')?.addEventListener(ev, () => { if (collab.follow) { collabFollow(null); toast('Stopped following'); } }, { capture: true, passive: true });
}

// Sends the caret of a shared file's surface to the session (a few times a second at most).
function collabWatch(b: EditorBuffer): void {
  const ta = b.ta;
  if (!ta || collabWatched.has(ta)) return;
  collabWatched.add(ta);
  let timer = 0;
  const send = () => { timer = 0; collabSendCursor(b); };
  ta.addEventListener('selectionchange', () => { if (collab.mode && !timer) timer = window.setTimeout(send, 60); });
  // A read-only guest (or one whose host is away) can't change the text.
  ta.addEventListener('beforeinput', e => {
    if (collab.mode === 'guest' && collabRelOf(b.path) && collab.readOnly) { e.preventDefault(); toast(collabReadOnlyWhy()); }
  });
}
const collabReadOnlyWhy = () => 'You can only read in this session';

// Brings a buffer to the session's text and starts its stream to main afresh. Others' edits that arrive meanwhile
// are already in that text, so they're skipped (and so is typing in that moment, which the session's text replaces).
async function collabResync(b: EditorBuffer, rel: string): Promise<void> {
  if (collabLoading.has(rel)) return;
  collabLoading.add(rel);
  try {
    const text = await api.collab.docText(rel);
    collabChannels.set(rel, new EditChannel(false));
    if (text != null && text !== b.text) collabApplyRemote(b, [textEdit(b.text, text)]);
  } finally { collabLoading.delete(rel); }
}

// Host: a shared file opened (or open) while sharing catches up with the session's text, which may hold others' edits
// the disk doesn't have yet.
async function collabAdopt(b: EditorBuffer): Promise<void> {
  if (collab.mode !== 'host' || b.kind !== 'text' || !collab.shared.has(b.path)) return;
  collabWatch(b);
  await collabResync(b, b.path);
}
collabLoadHook = collabAdopt;

/* ----- Host ----- */
async function collabShare(): Promise<void> {
  if (collab.mode) { collabQuick(); return; }
  if (!rootInfo) { toast('Open a folder to share it'); return; }
  const r = await api.collab.share();
  if ('error' in r) { toastError(r.error); return; }
  collab.mode = 'host';
  collab.role = 'host';
  collab.readOnly = false;
  collab.shared = new Set(r.shared);
  collab.link = r.link;
  collab.httpsLink = r.httpsLink;
  seeInvite(r.sessionId);
  for (const b of buffers.values()) void collabAdopt(b);
  collabStatus();
  collabCopyLink(r.cutAt ? `Invite link copied. This folder is big: guests see the first ${r.cutAt.toLocaleString()} files` : 'Session started. Invite link copied');
}

// The invite link to the clipboard, with a toast saying so (no dialog in the way).
function collabCopyLink(msg = 'Invite link copied'): void {
  if (!collab.httpsLink) return;
  void navigator.clipboard.writeText(collab.httpsLink).then(() => toast(msg), () => toastError('Couldn\'t copy the invite link'));
}

// The status bar button during a session: the host copies the link again, a guest goes to the shared files.
// The full panel (people, Kick, End) stays on the "collab.panel" command.
function collabQuick(): void {
  if (collab.mode === 'host') { collabCopyLink(); return; }
  if (collab.mode === 'guest') {
    if (!collab.role) { toast('Waiting for the host to let you in'); return; }
    showView('files', true);
    renderTree();
  }
}

async function collabEnd(): Promise<void> {
  if (collab.mode !== 'host') return;
  await api.collab.end();
  collabReset();
  toast('Session ended');
}

// Under a person's name: their GitHub username. Someone signed in with Google has none, and their email isn't shown.
const collabHandle = (login: string) => login ? `@${esc(login)}` : 'Google account';

// Join requests wait in a small card in the corner, one per person, so a dialog that's open stays open.
function collabAsk(peer: string, user: CollabUser): void {
  let box = document.getElementById('collabAsks');
  if (!box) {
    box = document.createElement('div');
    box.id = 'collabAsks';
    box.className = 'collab-asks';
    document.body.append(box);
  }
  const card = document.createElement('div');
  card.className = 'collab-ask';
  card.innerHTML = `${user.avatar ? `<img src="${escAttr(user.avatar)}" alt="">` : ''}<div class="collab-ask-text"><b>${esc(user.name)}</b> (${collabHandle(user.provider === 'google' ? '' : user.login)}) wants to join</div>
    <div class="row end"><button class="btn" data-r="">Deny</button><button class="btn" data-r="read">Allow (read-only)</button><button class="btn btn-primary" data-r="edit">Allow (edit)</button></div>`;
  card.querySelectorAll<HTMLButtonElement>('button').forEach(btn => btn.onclick = () => {
    const role = btn.dataset.r as CollabRole | '';
    void api.collab.approve(peer, role || null);
    card.remove();
  });
  card.dataset.peer = peer;
  box.append(card);
  sfx.play('approve');
}

const collabAskCards = () => [...document.querySelectorAll<HTMLElement>('#collabAsks .collab-ask')];

/* ----- Guest ----- */
// Invites already answered (joined, put away, or made here), so Home doesn't offer them again.
const INVITES_KEY = 'breeze.invitesSeen';
const inviteSeen = (id: string) => store.get<string[]>(INVITES_KEY, []).includes(id);
function seeInvite(id: string): void { store.set(INVITES_KEY, [id, ...store.get<string[]>(INVITES_KEY, []).filter(x => x !== id)].slice(0, 50)); }
async function collabJoin(link?: string, fail: (msg: string) => void = toastError): Promise<void> {
  if (collab.mode) { collabQuick(); return; }
  const l = link ?? await askName('Join a session', '', 'Join');
  if (!l) return;
  const r = await api.collab.join(l.trim());
  if ('error' in r) { fail(r.error); return; }
  seeInvite(r.sessionId);
  collab.mode = 'guest';
  collab.role = null;
  collab.readOnly = true;
  toast('Waiting for the host to let you in');
  collabStatus();
}

async function collabLeave(): Promise<void> {
  if (collab.mode !== 'guest') return;
  await api.collab.leave();
  collabReset();
  toast('You left the session');
}

async function collabOpen(rel: string): Promise<void> {
  const path = collabBufferPath(rel);
  if (!buffers.has(path)) {
    const r = await api.collab.open(rel);
    if ('error' in r) { toastError(r.error); return; }
    if (!buffers.has(path)) {
      const b: EditorBuffer = { path, size: r.text.length, kind: 'text', eol: '\n', text: r.text, saved: r.text, ta: null, undo: [], redo: [], lastEdit: null, docSkip: true };
      b.ta = createSurface(b);
      buffers.set(path, b);
      collabWatch(b);
      scheduleLint(b, 0);
      await collabResync(b, rel); // edits made while the tab was being built
    }
  }
  openFile(path);
}

// A guest's Ctrl+S: the host saves the file.
function collabSave(b: EditorBuffer): boolean {
  if (collab.mode !== 'guest' || !collabRelOf(b.path)) return false;
  void api.collab.save(collabRelOf(b.path)!);
  b.saved = b.text;
  renderTabs();
  return true;
}

// The session is over for this side: guests' tabs close, carets go, the status bar goes back to Share.
function collabReset(): void {
  const guestTabs = [...buffers.values()].filter(b => collabRelOf(b.path));
  for (const b of guestTabs) b.saved = b.text;
  if (guestTabs.length) closeTabs(guestTabs.map(b => b.path));
  for (const b of buffers.values()) b.ta?.setRemoteCarets([]);
  collabCarets.clear();
  collabChannels.clear();
  collabLoading.clear();
  document.getElementById('collabAsks')?.remove();
  Object.assign(collab, { mode: null, role: null, readOnly: false, people: [], shared: new Set(), entries: [], link: '', httpsLink: '', me: null, where: new Map(), follow: null });
  collabExpanded.clear();
  collabOpenNext.clear();
  collabStatus();
  renderTree();
}

/* ----- Guest: the host's files in the Explorer ----- */
const collabExpanded = new Set<string>();
const collabKids = () => collabTree(collab.entries.filter(e => !e.dir).map(e => e.path), collab.entries.filter(e => e.dir).map(e => e.path));

// An editing guest's New File / New Folder makes it in the host's folder; a new file opens once the host's list has it.
const collabOpenNext = new Set<string>();
async function collabCreate(dir: boolean, into?: string): Promise<void> {
  if (collab.role !== 'edit') { toast('You can only read in this session'); return; }
  const here = active ? collabRelOf(active) : null;
  const base = into !== undefined ? into && `${into}/` : here && here.includes('/') ? here.slice(0, here.lastIndexOf('/') + 1) : '';
  const name = await askName(dir ? 'New folder' : 'New file', base, 'Create');
  const rel = name?.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  if (!rel) return;
  if (collab.entries.some(e => e.path === rel || e.path.startsWith(rel + '/'))) { toast(`${rel} already exists`); return; }
  const parts = rel.split('/');
  for (let i = 1; i < parts.length + (dir ? 1 : 0); i++) collabExpanded.add(parts.slice(0, i).join('/'));
  if (!dir) collabOpenNext.add(rel);
  await api.collab.create(rel, dir);
}
async function collabRename(rel: string): Promise<void> {
  if (collab.role !== 'edit') { toast('You can only read in this session'); return; }
  for (let d = dirName(rel); d; d = dirName(d)) collabExpanded.add(d);
  const name = (await nameInTree({ dir: '', folder: false, rename: collabBufferPath(rel) }, 'Rename', baseName(rel), 'Rename'))?.trim();
  if (!name || name === baseName(rel)) return;
  if (/[\\/]/.test(name)) { toast('Names cannot contain slashes'); return; }
  const moved = joinPath(dirName(rel), name);
  if (moved.toLowerCase() !== rel.toLowerCase() && collab.entries.some(e => e.path === moved || e.path.startsWith(moved + '/'))) { toast(`${moved} already exists`); return; }
  await api.collab.move(rel, moved);
}
// Asked first, unlike in your own folder: only the host can bring it back.
function collabDelete(rel: string): void {
  if (collab.role !== 'edit') { toast('You can only read in this session'); return; }
  openModal(`<h3>Delete ${esc(baseName(rel))}?</h3><p class="sub">It goes to the host's bin, for everyone in the session. Only the host can bring it back.</p>
    <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn btn-danger" id="collabDel">Delete</button></div>`, m => {
    $('#collabDel', m).onclick = () => { closeModal(); void api.collab.move(rel, null); };
  });
}
function collabTreeMenu(x: number, y: number, rel: string, isDir: boolean): void {
  const edit = () => collab.role === 'edit';
  const into = isDir ? rel : dirName(rel);
  popupMenu(x, y, [
    { label: 'New File', enabled: edit, run: () => background(collabCreate(false, into)) },
    { label: 'New Folder', enabled: edit, run: () => background(collabCreate(true, into)) },
    { sep: true },
    { label: 'Rename', enabled: edit, run: () => background(collabRename(rel)) },
    { label: 'Delete', enabled: edit, run: () => collabDelete(rel) },
    { sep: true },
    { label: 'Copy Relative Path', run: () => background(navigator.clipboard.writeText(rel).then(() => toast('Path copied'))) },
  ]);
}
collabTreeHook = el => {
  if (collab.mode !== 'guest' || !collab.role || !collab.entries.length) return false;
  const kids = collabKids();
  const openable = new Map(collab.entries.map(e => [e.path, e.openable]));
  const activeRel = active ? collabRelOf(active) : null;
  const rows: string[] = [];
  const walk = (dir: string, depth: number) => {
    for (const e of kids.get(dir) ?? []) {
      const open = e.dir && collabExpanded.has(e.path);
      const cls = ['tree-item', e.path === activeRel ? 'on' : '', !e.dir && !openable.get(e.path) ? 'git-ignored' : ''].filter(Boolean).join(' ');
      rows.push(`<div class="${cls}" data-depth="${depth}" data-path="${escAttr(collabBufferPath(e.path))}" data-collab="${escAttr(e.path)}" ${e.dir ? 'data-dir="1" ' : ''}role="treeitem" aria-level="${depth + 1}"${e.dir ? ` aria-expanded="${open}"` : ''} draggable="false">
        <span class="chev ${e.dir ? (open ? 'open' : '') : 'none'}">${CHEV}</span><span class="ico">${e.dir ? folderIcon(e.name, open) : fileIcon(e.path)}</span>${treeEdit?.rename === collabBufferPath(e.path) ? treeInputHtml(`Rename ${e.name}`) : `<span class="nm">${e.dir ? `<span class="nm-base">${esc(e.name)}</span>` : fileNameHtml(e.name)}</span>`}</div>`);
      if (open) walk(e.path, depth + 1);
    }
  };
  walk('', 0);
  el.innerHTML = rows.join('');
  for (const row of $$<HTMLElement>('[data-depth]', el)) row.style.paddingLeft = `${4 + Number(row.dataset.depth) * 12}px`;
  return true;
};
// Guest: a path of this side's own project that the host shares too (same place from the project root).
const collabSharedLocal = (path: string): string | null => {
  if (collab.mode !== 'guest' || !collab.role || collabRelOf(path) || isUntitled(path)) return null;
  const rel = path.replace(/\\/g, '/');
  return collab.entries.some(e => e.path === rel && e.openable) ? rel : null;
};
collabOpenHook = path => {
  const rel = collabSharedLocal(path);
  if (!rel) return false;
  void collabOpen(rel).then(() => renderTree());
  return true;
};
// Guest, once let in: own tabs of files the host shares become the shared ones (ones with unsaved changes stay).
function collabSwapLocalTabs(): void {
  const swap = openTabs.filter(p => collabSharedLocal(p) && !isDirty(buffers.get(p)));
  if (!swap.length) return;
  const wasActive = active && swap.includes(active) ? active : null;
  closeTabs(swap);
  void (async () => {
    for (const p of swap) if (p !== wasActive) await collabOpen(p);
    if (wasActive) await collabOpen(wasActive);
    renderTree();
  })();
}
function collabTreeClick(rel: string, dir: boolean): void {
  if (dir) {
    if (!collabExpanded.delete(rel)) collabExpanded.add(rel);
    renderTree();
    return;
  }
  if (!collab.entries.find(e => e.path === rel)?.openable) { toast('This file can\'t be opened in a session'); return; }
  void collabOpen(rel).then(() => renderTree());
}

/* ----- Status bar and panel ----- */
function collabStatus(): void {
  renderPeople();
  const btn = document.getElementById('sbCollab');
  if (!btn) return;
  const label = btn.querySelector('span')!;
  const n = collab.people.length;
  label.textContent = collab.mode === 'host' ? (n > 1 ? `${n} in session` : 'Sharing')
    : collab.mode === 'guest' ? (collab.role ? `${n || 1} in session` : 'Joining…') : 'Share';
  btn.classList.toggle('live', !!collab.mode);
  btn.title = collab.mode ? 'Collaborative session' : 'Share this folder with others';
}

// The People side-bar view: who is in the session, and starting, joining or leaving one.
const PEOPLE_ROLE = { host: 'Host', edit: 'Can edit', read: 'Read-only' } as const;
function renderPeople(): void {
  const el = document.getElementById('peopleBody');
  if (!el) return;
  if (!collab.mode) {
    el.innerHTML = `<div class="ppl-empty">
      <div class="ppl-title">Code together</div>
      <p class="ppl-lead">Share this folder and send the link. You let each person in, as an editor or a reader.</p>
      <button class="btn btn-primary ppl-wide" data-act="collab.share">Share this folder</button>
      <button class="btn ppl-wide" data-act="collab.join">Join with a link</button>
    </div>`;
    return;
  }
  const host = collab.mode === 'host';
  const n = collab.people.length;
  const status = !host && !collab.role ? 'Waiting for the host to let you in' : `Live · ${n === 1 ? 'just you' : `${n} people`}`;
  const who = (p: CollabParticipant) => {
    const on = collab.follow === p.peer, name = escAttr(p.name || p.login);
    const inner = `<span class="ppl-av">${p.avatar ? `<img src="${escAttr(p.avatar)}" alt="">` : esc(initialsOf(p.name || p.login))}</span>
      <span class="ppl-who"><span class="ppl-name">${esc(p.name || p.login)}</span><span class="ppl-sub">${on ? 'Following' : collabHandle(p.login)}</span></span>`;
    return p.peer === collab.me ? inner : `<button class="ppl-follow" data-follow="${escAttr(p.peer)}" aria-pressed="${on}" title="${on ? `Stop following ${name}` : `Follow ${name}'s cursor`}">${inner}</button>`;
  };
  const rows = collab.people.map(p => `<li class="ppl-row${collab.follow === p.peer ? ' on' : ''}" data-who="${escAttr(p.color)}">
      ${who(p)}
      ${host && p.role !== 'host' ? `<button class="ppl-role ppl-role-btn" data-role-of="${escAttr(p.peer)}" aria-haspopup="menu" title="Change what ${escAttr(p.name || p.login)} may do">${PEOPLE_ROLE[p.role]}${CHEV}</button>` : `<span class="ppl-role">${PEOPLE_ROLE[p.role]}</span>`}
    </li>`).join('');
  const link = host && collab.httpsLink ? `<div class="ppl-label">Invite link</div>
    <div class="ppl-link"><span class="ppl-url" title="${escAttr(collab.httpsLink)}">${esc(collab.httpsLink.replace(/^https?:\/\//, ''))}</span>
      <button class="icon-btn" data-people="copy" title="Copy invite link" aria-label="Copy invite link">${svgIcon('copy', 14)}</button></div>` : '';
  el.innerHTML = `<div class="ppl-status${!host && !collab.role ? ' waiting' : ''}"><span class="ppl-live"></span>${status}</div>
    <div class="ppl-label">People</div>
    <ul class="ppl-list">${rows}</ul>
    ${link}
    <button class="btn ppl-wide ppl-end" data-act="${host ? 'collab.end' : 'collab.leave'}">${host ? 'End session' : 'Leave session'}</button>`;
  // Set here: the page's content policy drops inline style attributes.
  el.querySelectorAll<HTMLElement>('[data-who]').forEach(r => r.style.setProperty('--who', r.dataset.who!));
}
function collabRoleMenu(btn: HTMLElement, peer: string): void {
  if (menuWasOpen(btn)) { closeMenu(); return; }
  const now = collab.people.find(p => p.peer === peer)?.role;
  const r = btn.getBoundingClientRect();
  popupMenu(r.left, r.bottom + 4, [
    ...(['edit', 'read'] as const).map(role => ({ label: PEOPLE_ROLE[role], checked: () => now === role, run: () => { void api.collab.setRole(peer, role); } })),
    { sep: true },
    { label: 'Remove from session', run: () => { void api.collab.kick(peer); } },
  ], undefined, btn);
}
document.getElementById('peopleBody')?.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-people], [data-role-of], [data-follow]');
  if (!b) return;
  if (b.dataset.follow) { collabFollow(collab.follow === b.dataset.follow ? null : b.dataset.follow); return; }
  if (b.dataset.roleOf) { collabRoleMenu(b, b.dataset.roleOf); return; }
  collabCopyLink();
});
renderPeople();

function collabPeopleHtml(): string {
  const host = collab.mode === 'host';
  return collab.people.map(p => `<li class="collab-person">
      <span class="collab-dot" style="--who:${escAttr(p.color)}"></span>
      ${p.avatar ? `<img src="${escAttr(p.avatar)}" alt="">` : ''}
      <span class="collab-name">${esc(p.name)} <span class="sub">${collabHandle(p.login)}</span></span>
      ${p.role === 'host' ? '<span class="collab-badge">Host</span>' : p.role === 'read' ? '<span class="collab-badge">Read-only</span>' : ''}
      ${host && p.role !== 'host' ? `<button class="btn" data-kick="${escAttr(p.peer)}">Kick</button>` : ''}
    </li>`).join('');
}

function collabTreeHtml(): string {
  const kids = collabKids();
  const openable = new Map(collab.entries.map(e => [e.path, e.openable]));
  const branch = (dir: string, depth: number): string => (kids.get(dir) ?? []).map(e => e.dir
    ? `<details><summary style="--d:${depth}">${esc(e.name)}</summary>${branch(e.path, depth + 1)}</details>`
    : `<button class="collab-file" style="--d:${depth}" data-rel="${escAttr(e.path)}" ${openable.get(e.path) ? '' : 'disabled title="This file can\'t be opened in a session"'}>${esc(e.name)}</button>`).join('');
  return branch('', 0);
}

function collabPanel(): void {
  if (!collab.mode) { void collabShare(); return; }
  const host = collab.mode === 'host';
  const actions = host
    ? '<button class="btn" id="collabCopy">Copy invite link</button><button class="btn btn-danger" id="collabEnd">End session</button>'
    : '<button class="btn btn-danger" id="collabLeave">Leave session</button>';
  const files = !host && collab.role ? `<h4>Shared files</h4><div class="collab-tree">${collabTreeHtml()}</div>` : '';
  openModal(`<div class="collab-panel"><h3>Collaborative session</h3>
      <p class="sub">${host ? 'People with the link can ask to join. You let each one in.' : collab.role ? `You can ${collab.role === 'edit' ? 'edit' : 'read'} the host's files.` : 'Waiting for the host to let you in.'}</p>
      <ul class="collab-people">${collabPeopleHtml()}</ul>${files}
      <div class="row end">${actions}<button class="btn btn-primary" data-close>Done</button></div></div>`, m => {
    m.querySelector<HTMLButtonElement>('#collabCopy')?.addEventListener('click', () => {
      void navigator.clipboard.writeText(collab.httpsLink).then(() => toast('Invite link copied'));
    });
    m.querySelector<HTMLButtonElement>('#collabEnd')?.addEventListener('click', () => { closeModal(); void collabEnd(); });
    m.querySelector<HTMLButtonElement>('#collabLeave')?.addEventListener('click', () => { closeModal(); void collabLeave(); });
    m.querySelectorAll<HTMLButtonElement>('[data-kick]').forEach(b => b.onclick = () => { void api.collab.kick(b.dataset.kick!); b.disabled = true; });
    m.querySelectorAll<HTMLButtonElement>('.collab-file').forEach(b => b.onclick = () => { closeModal(); void collabOpen(b.dataset.rel!); });
  });
}

/* ----- Events from main ----- */
function collabEvent(ev: CollabEvent): void {
  switch (ev.type) {
    case 'join-request': collabAsk(ev.peer, ev.user); return;
    case 'join-gone': collabAskCards().find(c => c.dataset.peer === ev.peer)?.remove(); return;
    case 'participants':
      collab.people = ev.list;
      collab.me = ev.me;
      if (collab.follow && !ev.list.some(p => p.peer === collab.follow)) collab.follow = null;
      // Someone who left or was let in elsewhere no longer needs an answer.
      collabAskCards().forEach(c => { if (ev.list.some(p => p.peer === c.dataset.peer)) c.remove(); });
      collabStatus();
      return;
    case 'role':
      if (collab.role && collab.role !== ev.role) toast(ev.role === 'edit' ? 'The host lets you edit now' : 'The host made you read-only');
      collab.role = ev.role;
      collab.readOnly = ev.role === 'read';
      collabStatus();
      return;
    case 'tree': {
      const first = !collab.entries.length;
      collab.entries = ev.entries;
      renderTree(); // later lists: a file the host made or deleted, shown live
      for (const e of ev.entries) if (collabOpenNext.delete(e.path)) void collabOpen(e.path).then(() => renderTree());
      if (!first) return;
      toast('You\'re in. Every file you open is the shared one');
      showView('files', true);
      collabSwapLocalTabs();
      return;
    }
    case 'remote-edit': {
      if (collabLoading.has(ev.rel)) return;
      const b = collabBufferFor(ev.rel);
      if (b?.kind === 'text') collabApplyRemote(b, collabChannel(ev.rel).receive(ev.edits, ev.ack));
      return;
    }
    case 'file-gone': {
      const b = collabBufferFor(ev.rel);
      toast(ev.why === 'too-big' ? `${baseName(ev.rel)} grew too big to share, so it closed` : ev.moved ? `${baseName(ev.rel)} is now ${baseName(ev.moved)}` : `${baseName(ev.rel)} was deleted`);
      if (ev.moved && b) collabOpenNext.add(ev.moved); // opens again once the host's list has it
      if (b) { b.saved = b.text; closeTabs([b.path]); }
      collabChannels.delete(ev.rel);
      return;
    }
    case 'shared':
      collab.shared = new Set(ev.list);
      for (const o of buffers.values()) if (!collabChannels.has(o.path)) void collabAdopt(o);
      return;
    case 'notice': toast(ev.text); return;
    case 'cursors': {
      collabCarets.set(ev.rel, ev.list);
      collabBufferFor(ev.rel)?.ta?.setRemoteCarets(ev.list);
      return;
    }
    case 'where':
      collab.where = new Map(ev.list.map(w => [w.peer, w.rel]));
      void collabFollowStep();
      return;
    case 'invite': void api.collab.pendingInvite().then(id => { if (id) void collabJoin(id); }); return;
    case 'status': collabOnStatus(ev.status, ev.detail); return;
  }
}

function collabOnStatus(status: CollabStatus, detail?: string): void {
  switch (status) {
    case 'joined': return;
    case 'waiting': collabStatus(); return;
    case 'host-gone': toast('The host disconnected. Your edits will reach them when they\'re back'); return;
    case 'host-back': toast('The host is back'); return;
    case 'denied': toast('The host didn\'t let you in'); break;
    case 'kicked': toast('The host removed you from the session'); break;
    case 'ended': toast(detail || 'The session ended'); break;
    case 'failed': toastError(`The session stopped: ${detail || 'connection lost'}`); break;
  }
  collabReset();
}

// Main asks for a shared file's text when someone opens it (the open buffer's, which may be ahead of the disk) and
// for a save when a guest presses Ctrl+S (the buffer saves itself, so its tab and the engine stay right).
api.collab.on(collabEvent);
api.collab.onBufferRequest(({ id, rel }) => {
  const b = buffers.get(rel);
  void api.collab.reply(id, b?.kind === 'text' && !b.untitled ? b.text : null);
});
api.collab.onSaveRequest(({ id, rel }) => {
  const b = buffers.get(rel);
  if (b?.kind !== 'text') { void api.collab.reply(id, 'not-open'); return; }
  void saveFile(rel).then(ok => api.collab.reply(id, ok), () => api.collab.reply(id, false));
});
// A guest renamed or deleted something: done here as if the host had, so open tabs follow and Ctrl+Z works.
api.collab.onMoveRequest(({ id, rel, moved, isDir, who }) => {
  const done = moved === null ? trashEntry(rel).then(stash => {
    pushAppAction({ type: 'tree-delete', path: rel, isDir, stash, prevOrder: undefined, name: baseName(rel) });
    toast(`${who} deleted ${baseName(rel)} · Ctrl+Z to undo`);
  }) : moveEntry(rel, moved).then(() => toast(`${who} renamed ${baseName(rel)} to ${baseName(moved)}`));
  done.catch(e => toastError(errMsg(e))).finally(() => void api.collab.reply(id, true));
});
// Started from a breeze://join/ link.
void api.collab.pendingInvite().then(id => { if (id) void collabJoin(id); });
document.getElementById('sbCollab')?.addEventListener('click', () => { if (collab.mode) collabQuick(); else void collabShare(); });
