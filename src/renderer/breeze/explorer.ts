/* ================= Explorer ================= */
const GIT_LETTER: Record<string, string> = { 'git-m': 'M', 'git-u': 'U', 'git-a': 'A', 'git-d': 'D' };
const INCOMING_TAG = '<span class="gst gst-in" title="Changed on the remote · not pulled yet">M↓</span>';
function chevClass(e: DirEntry, open: boolean): string {
  if (!e.dir) return 'none';
  return open ? 'open' : '';
}
function isIgnoredPath(p: string, ignored: Set<string>): boolean {
  if (ignored.has(p) || p === '.git' || p.startsWith('.git/')) return true;
  let cur = p;
  while (cur.includes('/')) {
    cur = cur.slice(0, cur.lastIndexOf('/'));
    if (ignored.has(cur)) return true;
  }
  return false;
}
function splitFileName(filename: string): { base: string; ext: string } {
  const dot = filename.lastIndexOf('.');
  if (dot > 0 && dot < filename.length - 1) {
    return { base: filename.slice(0, dot), ext: filename.slice(dot) };
  }
  return { base: filename, ext: '' };
}

function fileNameHtml(filename: string): string {
  const { base, ext } = splitFileName(filename);
  if (!ext) return `<span class="nm-base">${esc(base)}</span>`;
  return `<span class="nm-base">${esc(base)}</span><span class="nm-ext">${esc(ext)}</span>`;
}

// What Cut or Copy picked, waiting for Paste. Only inside this project, so it lives here rather than on the OS clipboard.
let treeClip: { path: string; cut: boolean } | null = null;
const isCutPath = (p: string): boolean => !!treeClip?.cut && (p === treeClip.path || p.startsWith(treeClip.path + '/'));

// Open files with errors, and every folder above one, so a closed folder still shows a red dot. Set each redraw.
let treeErrs: { files: Set<string>; dirs: Set<string> } = { files: new Set(), dirs: new Set() };
function errorPaths(): { files: Set<string>; dirs: Set<string> } {
  const files = new Set<string>(), dirs = new Set<string>();
  for (const [p, b] of buffers) {
    if (!b.diags?.length || b.untitled) continue;
    files.add(p);
    for (let d = dirName(p); d && !dirs.has(d); d = dirName(d)) dirs.add(d);
  }
  return { files, dirs };
}

function treeRow(e: DirEntry, p: string, depth: number, decor: ReturnType<typeof gitDecor>, enter: boolean): string {
  const open = e.dir && expanded.has(p);
  const err = (e.dir ? treeErrs.dirs : treeErrs.files).has(p) ? 'has-err' : '';
  const lock = locks[p];
  const lockTag = lock ? `<span class="lock tint-ink-${lock.agent}" title="${escAttr(`${agentNameOf(lock.agent)} is editing this`)}">${esc(agentNameOf(lock.agent))}</span>` : '';
  const g = e.dir ? (decor.dirs.has(p) && 'has-changes') || '' : decor.files.get(p) ?? '';
  const isIgnored = isIgnoredPath(p, decor.ignored);
  const gitTag = !e.dir && g && !lock ? `<span class="gst">${GIT_LETTER[g] ?? ''}</span>` : '';
  // Changed on the remote and not pulled yet; shows beside the local letter when both apply.
  const inTag = !e.dir && decor.incoming.has(p) && !lock ? INCOMING_TAG : '';
  const cls = ['tree-item', p === active || (e.dir && p === treeSel) ? 'on' : '', isDirty(buffers.get(p)) ? 'dirty' : '', p === ctxPath ? 'ctx' : '', g, e.dir && decor.incomingDirs.has(p) ? 'has-incoming' : '', isIgnored ? 'git-ignored' : '', isCutPath(p) ? 'cut' : '', err, enter ? 'enter' : ''].filter(Boolean).join(' ');
  const icon = e.dir ? folderIcon(e.name, open) : fileIcon(p);
  const nameHtml = e.dir ? `<span class="nm-base">${esc(e.name)}</span>` : fileNameHtml(e.name);
  const renaming = treeEdit?.rename === p;
  return `<div class="${cls}" data-depth="${depth}" data-path="${escAttr(p)}" ${e.dir ? 'data-dir="1" ' : ''}role="treeitem" aria-level="${depth + 1}"${e.dir ? ` aria-expanded="${open}"` : ''} draggable="${!renaming && !isUntitled(p)}"${showPathTips ? ` title="${escAttr(shownPath(p))}"` : ''}>
    <span class="chev ${chevClass(e, open)}">${CHEV}</span><span class="ico">${icon}</span>${renaming ? treeInputHtml(`Rename ${e.name}`) : `<span class="nm">${nameHtml}</span>`}${lockTag}${gitTag}${inTag}</div>`;
}
// Off: a .js compiled from a .ts beside it (generatedFiles, treecore.ts) is left out of the tree. The tree's right-click
// menu turns it on.
let showGenerated = store.get<boolean>('breeze.showGenerated', false);
function toggleGenerated(): void {
  showGenerated = !showGenerated;
  store.set('breeze.showGenerated', showGenerated);
  renderTreeAnimated();
}
// Off by default: hovering a row in the file tree shows no path tip. Settings → General → Layout turns it on.
let showPathTips = store.get<boolean>('breeze.showPathTips', false);
function togglePathTips(): void {
  showPathTips = !showPathTips;
  store.set('breeze.showPathTips', showPathTips);
  renderTree();
}
// A session guest's Explorer shows the host's shared files instead (collab.ts sets this; true when it drew them).
let collabTreeHook: ((el: HTMLElement) => boolean) | null = null;
// The tree as a list, top to bottom. Past TREE_ALL rows only those near the view are in the page; empty space (breeze.css
// #tree, above the first row and ::after) stands in for the rest. `e` is null for a new entry's name box.
interface TreeLine { e: DirEntry | null; p: string; depth: number; enter: boolean }
const TREE_ALL = 150, TREE_SPARE = 30;
let treeLines: TreeLine[] = [], treeDrawn = [0, 0], treeRowH = 26;
let treeDecor: ReturnType<typeof gitDecor> | null = null;
function drawTree(el: HTMLElement): void {
  if (!treeEdit) treeLines = treeLines.filter(l => l.e); // a name box on its way out (endTreeEdit)
  const n = treeLines.length;
  let from = 0, to = n;
  if (n > TREE_ALL) {
    const row = $('.tree-item:not(.enter, .leaving, .tree-edit)', el);
    if (row) treeRowH = parseFloat(getComputedStyle(row).height) || treeRowH;
    const seen = Math.ceil(el.clientHeight / treeRowH);
    from = clamp(Math.floor(el.scrollTop / treeRowH) - TREE_SPARE, 0, Math.max(0, n - seen - TREE_SPARE));
    to = Math.min(n, from + seen + 2 * TREE_SPARE);
    // A row being dragged or named can't leave the page: its drag would never end, and its box would close.
    treeLines.forEach((l, i) => { if (!l.e || l.p === draggedTreePath || (treeEdit && l.p === treeEdit.rename)) { from = Math.min(from, i); to = Math.max(to, i + 1); } });
  }
  treeDrawn = [from, to];
  treeRendering = true;
  // Git and the watcher redraw often and usually change nothing, so unchanged rows are kept as they are.
  patchRows(el, treeLines.slice(from, to).map(l => (l.e ? treeRow(l.e, l.p, l.depth, treeDecor!, l.enter) : treeEditRow(l.depth))));
  treeRendering = false;
  // Indentation is set through the DOM: the CSP allows no inline style attributes. Kept rows have theirs.
  for (const row of $$('[data-depth]', el)) if (!row.style.paddingLeft) row.style.paddingLeft = `${4 + Number(row.dataset.depth) * 12}px`;
  padTree(el, from * treeRowH, (n - to) * treeRowH);
  markTreeCursor(el);
}
function padTree(el: HTMLElement, top: number, bottom: number): void {
  el.style.setProperty('--tree-above', `${top}px`);
  el.style.setProperty('--tree-below', `${bottom}px`);
}
function treeScrolled(): void {
  const el = $('#tree'), n = treeLines.length;
  if (n <= TREE_ALL) return;
  const top = el.scrollTop / treeRowH, end = (el.scrollTop + el.clientHeight) / treeRowH;
  if ((treeDrawn[0] > 0 && top < treeDrawn[0] + 10) || (treeDrawn[1] < n && end > treeDrawn[1] - 10)) drawTree(el);
}
$('#tree').addEventListener('scroll', treeScrolled, { passive: true });
new ResizeObserver(treeScrolled).observe($('#tree')); // also when the Explorer is shown again
function scrollTreeTo(p: string): void {
  const el = $('#tree'), i = treeLines.findIndex(l => l.p === p);
  if (i >= 0 && (i < treeDrawn[0] || i >= treeDrawn[1])) { el.scrollTop = i * treeRowH - el.clientHeight / 2; drawTree(el); }
  treeRowEl(p)?.scrollIntoView({ block: 'nearest' });
}
const treeRowEl = (p: string): HTMLElement | null => $(`#tree .tree-item[data-path="${escAttr(p)}"]`);
// The row the keys act on. The tree itself keeps the focus, so a redraw never loses it.
function markTreeCursor(el: HTMLElement): void {
  const p = treeSel ?? active, row = p ? treeRowEl(p) : null, was = $('#treeCursor');
  if (was !== row) { was?.removeAttribute('id'); was?.removeAttribute('aria-selected'); }
  if (row) { row.id = 'treeCursor'; row.setAttribute('aria-selected', 'true'); el.setAttribute('aria-activedescendant', 'treeCursor'); }
  else el.removeAttribute('aria-activedescendant');
  const rows = !!$('.tree-item[data-path]', el);
  el.tabIndex = rows ? 0 : -1;
  if (rows) el.setAttribute('role', 'tree'); else el.removeAttribute('role');
}
function renderTree(): void {
  const el = $('#tree');
  treeLines = [];
  // A name box survives redraws (the watcher, git) with its text and caret.
  const typing = $<HTMLInputElement>('#treeEditIn', el);
  if (typing && treeEdit) { treeEdit.value = typing.value; treeEdit.sel = [typing.selectionStart ?? 0, typing.selectionEnd ?? 0]; }
  treeRendering = true;
  const shared = collabTreeHook?.(el);
  treeRendering = false;
  if (shared) { padTree(el, 0, 0); markTreeCursor(el); bindTreeEdit(el); return; }
  if (!rootInfo) {
    padTree(el, 0, 0);
    if (restoringWorkspace) { el.innerHTML = skeletonRows(9); return; }
    if (!$('#newFiles', el)) el.innerHTML = `<div id="newFiles"></div><div class="side-note">You have not opened a folder yet.<button class="btn btn-primary btn-sm" data-act="file.openFolder">Open Folder</button></div><div id="recentList"></div>`;
    // New files not saved anywhere yet: a row each, to rename them by (renameEntry).
    const decor = gitDecor();
    treeErrs = errorPaths();
    treeRendering = true;
    patchRows($('#newFiles', el), openTabs.filter(isUntitled).map(p => treeRow({ name: baseName(p), dir: false }, p, 0, decor, false)));
    treeRendering = false;
    void renderRecent();
    markTreeCursor(el);
    bindTreeEdit(el);
    return;
  }
  treeDecor = gitDecor();
  treeErrs = errorPaths();
  if (rootInfo.solo) {
    for (const p of openTabs) if (!isUntitled(p)) treeLines.push({ e: { name: p.slice(p.lastIndexOf('/') + 1), dir: false }, p, depth: 0, enter: false });
    drawTree(el);
    if (!treeLines.length) el.innerHTML = '<p class="side-note">No files open.</p>';
    return;
  }
  const walk = (rel: string, depth: number) => {
    if (treeEdit && treeEdit.rename == null && treeEdit.dir === rel) treeLines.push({ e: null, p: '', depth, enter: false }); // a new entry's name box tops its folder
    const list = dirCache.get(rel) ?? [];
    const generated = showGenerated ? null : generatedFiles(list);
    for (const e of list) {
      const p = joinPath(rel, e.name);
      if (generated?.has(e.name) && p !== active) continue; // compiled output beside its .ts; the open file always shows
      const isEntering = !!justExpanded && (rel === justExpanded || rel.startsWith(justExpanded + '/'));
      treeLines.push({ e, p, depth, enter: isEntering });
      if (e.dir && expanded.has(p)) walk(p, depth + 1);
    }
  };
  walk('', 0);
  drawTree(el);
  if (!treeLines.length) el.innerHTML = '<p class="side-note">This folder is empty.</p>';
  for (const l of treeLines) l.enter = false; // animated once, not again as they scroll back
  justExpanded = null;
  bindTreeEdit(el);
}

/* ----- Naming in place: new files and folders and renames get a name box right in the tree, like VS Code ----- */
interface TreeEdit { dir: string; folder: boolean; rename?: string; value: string; sel: [number, number]; shown?: boolean; done: (name: string | null) => void }
let treeEdit: TreeEdit | null = null;
let treeRendering = false; // the box leaving in a redraw isn't the user clicking away
const treeInputHtml = (label: string) => `<input class="tree-input" id="treeEditIn" aria-label="${escAttr(label)}" spellcheck="false" autocomplete="off">`;
function treeEditRow(depth: number): string {
  const ed = treeEdit as TreeEdit;
  return `<div class="tree-item tree-edit" data-depth="${depth}"><span class="chev none">${CHEV}</span><span class="ico">${ed.folder ? folderIcon('', false) : fileIcon('untitled')}</span>${treeInputHtml(ed.folder ? 'New folder name' : 'New file name')}</div>`;
}
function bindTreeEdit(el: HTMLElement): void {
  const ed = treeEdit;
  if (!ed) return;
  const input = $<HTMLInputElement>('#treeEditIn', el);
  if (!input) { treeEdit = null; ed.done(null); return; } // its row is gone (the folder closed, the file was deleted)
  input.value = ed.value;
  if (!ed.shown) { ed.shown = true; growTreeEdit(input, ed, false); } // not again on redraws
  input.focus();
  input.setSelectionRange(...ed.sel);
  input.scrollIntoView({ block: 'nearest' });
  input.onkeydown = e => {
    e.stopPropagation(); // the tree's own keys (Delete removes the selected row) stay out of it
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    endTreeEdit(e.key === 'Enter' ? input.value.trim() || null : null);
    $('#tree').focus({ preventScroll: true }); // the keys carry on in the tree
  };
  // The icon follows the ending as it is typed, and an open file's tab follows the whole name.
  const row = input.parentElement!;
  if (!ed.folder && !row.dataset.dir) {
    input.oninput = () => {
      const name = input.value.trim() || baseName(ed.rename ?? 'untitled');
      $('.ico', row)!.innerHTML = fileIcon(name);
      if (ed.rename) showTabName(ed.rename, name);
    };
    input.dispatchEvent(new Event('input')); // typed before this redraw
  }
  // Clicking away keeps what was typed, as in VS Code; an empty box just goes.
  input.onblur = () => { if (!treeRendering) endTreeEdit(input.value.trim() || null); };
}
function showTabName(path: string, name: string): void {
  const tab = $$<HTMLElement>('#tabs [data-tab]').find(t => t.dataset.tab === path);
  if (!tab) return;
  $('.ico', tab)!.innerHTML = fileIcon(name);
  $('.nm', tab)!.innerHTML = fileNameHtml(name);
  placeTabInk();
}
function endTreeEdit(name: string | null): void {
  const ed = treeEdit;
  if (!ed) return;
  treeEdit = null;
  const finish = () => { if (ed.rename) showTabName(ed.rename, baseName(ed.rename)); renderTree(); ed.done(name); };
  const input = $<HTMLInputElement>('#treeEditIn');
  const ms = input ? growTreeEdit(input, ed, true) : 0;
  if (ms) setTimeout(finish, ms); else finish(); // a timer, since a redraw meanwhile drops the animation
}
// A new entry's row opens up from nothing (and closes back); a rename is typed over the name where it stands. Returns how
// long it runs.
function growTreeEdit(input: HTMLInputElement, ed: TreeEdit, out: boolean): number {
  const row = input.closest<HTMLElement>('.tree-item');
  if (ed.rename != null || !row) return 0;
  const timing: KeyframeAnimationOptions = { duration: out ? 150 : 300, easing: SPRING, direction: out ? 'reverse' : 'normal', fill: out ? 'forwards' : 'none' };
  const cs = getComputedStyle(row);
  row.style.overflow = 'hidden';
  row.animate([
    { height: '0px', paddingBlock: '0px', borderBlockWidth: '0px', opacity: 0, transform: 'scale(.96)' },
    { height: cs.height, paddingBlock: cs.paddingTop, borderBlockWidth: cs.borderTopWidth, opacity: 1, transform: 'none' },
  ], timing).onfinish = () => { if (!out) row.style.overflow = ''; };
  return timing.duration as number;
}
function nameInTab(p: string, initial: string): Promise<string | null> {
  const tab = $$<HTMLElement>('#tabs [data-tab]').find(t => t.dataset.tab === p);
  if (!tab) return askName('Rename', initial, 'Rename');
  return new Promise(done => {
    renameInline($('.nm', tab)!, initial, name => { $('.ico', tab)!.innerHTML = fileIcon(p); done(name); }, 'File name');
    const input = $<HTMLInputElement>('.rename-input', tab)!, dot = initial.lastIndexOf('.');
    input.maxLength = 255;
    input.setSelectionRange(0, dot > 0 ? dot : initial.length);
    input.oninput = () => { $('.ico', tab)!.innerHTML = fileIcon(input.value.trim() || p); placeTabInk(); };
  });
}
// The name is typed in the tree (opening the Explorer, and the folders it sits in). The dialog is only for when there is
// no tree to type in.
async function nameInTree(edit: { dir: string; folder: boolean; rename?: string }, title: string, initial: string, okLabel: string): Promise<string | null> {
  const p = edit.rename, untitled = isUntitled(p), shared = p != null && collabRelOf(p) != null;
  // A new file is in the tree only while no folder is open; with one open it is named on its tab.
  if (untitled && (rootInfo || $('#tree [data-collab]'))) return nameInTab(p!, initial);
  const showing = () => $('#tree').checkVisibility({ visibilityProperty: true }); // a closed side bar is only hidden
  if (!showing() && (rootInfo || untitled || shared)) showView('files', true);
  if (!(rootInfo || untitled || shared) || !showing()) return askName(title, initial, okLabel);
  endTreeEdit(null); // a box already open gives way
  const dirs: string[] = [];
  if (!untitled && !shared) for (let d = edit.rename != null ? dirName(edit.rename) : edit.dir; d; d = dirName(d)) dirs.push(d);
  dirs.forEach(d => expanded.add(d));
  await Promise.all(dirs.filter(d => !dirCache.has(d)).map(loadDir));
  const dot = initial.lastIndexOf('.');
  return new Promise(done => {
    treeEdit = { ...edit, value: initial, sel: [0, dot > 0 ? dot : initial.length], done };
    renderTree();
  });
}

function captureTreePositions(): Map<string, number> {
  const map = new Map<string, number>();
  const rows = $$<HTMLElement>('#tree .tree-item[data-path]');
  for (const r of rows) {
    const p = r.dataset.path;
    if (p) map.set(p, r.getBoundingClientRect().top);
  }
  return map;
}

function playTreeAnimation(oldPositions: Map<string, number>): void {
  const rows = $$<HTMLElement>('#tree .tree-item[data-path]');
  for (const r of rows) {
    const p = r.dataset.path;
    if (!p) continue;
    if (oldPositions.has(p)) {
      const oldTop = oldPositions.get(p)!;
      const newTop = r.getBoundingClientRect().top;
      const dy = oldTop - newTop;
      if (Math.abs(dy) > 1) {
        r.animate([
          { transform: `translateY(${dy}px)` },
          { transform: 'translateY(0)' },
        ], {
          duration: 330,
          easing: SPRING,
        });
      }
    } else if (!r.classList.contains('enter')) {
      r.animate([
        { opacity: 0, transform: 'scale(0.96) translateY(-4px)' },
        { opacity: 1, transform: 'scale(1) translateY(0)' },
      ], {
        duration: 270,
        easing: SPRING,
      });
    }
  }
}

function renderTreeAnimated(): void {
  const oldPositions = captureTreePositions();
  renderTree();
  playTreeAnimation(oldPositions);
}

// The folder whose children should animate in on the next render.
let justExpanded: string | null = null;
async function renderRecent(): Promise<void> {
  const recent = await api.fs.recent().catch(() => []);
  const el = document.getElementById('recentList');
  if (!el || !recent.length) return;
  const rows = recent.map(r => `<div class="tree-item" data-recent="${escAttr(r.path)}"${showPathTips ? ` title="${escAttr(r.path)}"` : ''}><span class="ico">${folderIcon(r.name, false)}</span><span class="nm">${esc(r.name)}</span></div>`);
  el.innerHTML = '<div class="side-head pl-8">Recent</div>' + rows.join('');
}
$('#tree').addEventListener('click', e => {
  if ((e.target as HTMLElement).closest('.tree-input')) return; // clicking into a name box
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-path],[data-recent],[data-act]');
  if (!t || t.dataset.act) return; // data-act buttons are handled by the global listener
  if (t.dataset.recent) { void openRecentFolder(t.dataset.recent); return; }
  const p = t.dataset.path as string;
  if (t.dataset.collab != null) { collabTreeClick(t.dataset.collab, !!t.dataset.dir); return; } // a session guest's shared file
  treeSel = p;
  if (t.dataset.dir) void toggleDir(p); else openFile(p);
});
$('#tree').addEventListener('dblclick', e => {
  const p = (e.target as HTMLElement).closest<HTMLElement>('[data-path]')?.dataset.path;
  if (isUntitled(p) && !(e.target as HTMLElement).closest('.tree-input')) background(renameEntry(p!));
});
// The arrow keys, as in other file trees: up and down move, right opens a folder or goes into it, left closes it or goes
// to the folder it is in, Enter and Space do what a click does.
function treeKey(key: string): boolean {
  const el = $('#tree');
  // A session guest's shared files aren't in treeLines; their rows are all in the page.
  const list = treeLines.length ? treeLines.filter(l => l.e).map(l => ({ p: l.p, depth: l.depth, dir: l.e!.dir }))
    : $$('.tree-item[data-path]', el).map(r => ({ p: r.dataset.path!, depth: Number(r.dataset.depth), dir: !!r.dataset.dir }));
  if (!list.length) return false;
  const i = list.findIndex(l => l.p === (treeSel ?? active)), at = list[i];
  const open = !!at?.dir && list[i + 1]?.depth > at.depth;
  let to = i;
  if (key === 'ArrowDown') to = Math.min(list.length - 1, i + 1);
  else if (key === 'ArrowUp') to = Math.max(0, i - 1);
  else if (key === 'Home') to = 0;
  else if (key === 'End') to = list.length - 1;
  else if (key === 'ArrowRight' && open) to = i + 1;
  else if (key === 'ArrowLeft' && at && !open) { to = i - 1; while (to >= 0 && list[to].depth >= at.depth) to--; }
  else if (key === 'Enter' || key === ' ' || ((key === 'ArrowRight' || key === 'ArrowLeft') && at?.dir)) {
    if (!at) return false;
    scrollTreeTo(at.p);
    treeRowEl(at.p)?.click();
    return true;
  } else return false;
  el.classList.add('by-key');
  if (to < 0) return true;
  treeSel = list[to].p;
  if (treeLines.length) drawTree(el); else markTreeCursor(el);
  scrollTreeTo(treeSel);
  markTreeCursor(el);
  return true;
}
$('#tree').addEventListener('focus', e => { const el = e.currentTarget as HTMLElement, byKey = el.matches(':focus-visible'); el.classList.toggle('by-key', byKey); if (byKey && !$('#treeCursor')) treeKey('Home'); });
$('#tree').addEventListener('blur', e => (e.currentTarget as HTMLElement).classList.remove('by-key'));
$('#tree').addEventListener('pointerdown', e => (e.currentTarget as HTMLElement).classList.remove('by-key'));
// The row last clicked in the explorer (a file or a folder); Delete removes it while the explorer has focus.
let treeSel: string | null = null;
$('#tree').addEventListener('keydown', e => {
  if (e.target === e.currentTarget && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey && treeKey(e.key)) { e.preventDefault(); return; }
  // Ctrl+X / Ctrl+C / Ctrl+V on the selected row, like the right-click menu. Not while renaming (an input has focus).
  if (e.ctrlKey && !e.altKey && !e.shiftKey && rootInfo && !(e.target as HTMLElement).closest('input')) {
    const k = e.key.toLowerCase();
    if (k === 'x' || k === 'c' || k === 'v') {
      const p = treeSel ?? active;
      if (p && collabRelOf(p) != null) return; // the host's files can't be cut or pasted from here
      const row = treeLines.find(l => l.e && l.p === p)?.e;
      if (k !== 'v' && (!p || !row)) return;
      e.preventDefault();
      if (k === 'v') background(pasteEntry(p && row ? (row.dir ? p : dirName(p)) : ''));
      else setTreeClip(p as string, k === 'x');
      return;
    }
  }
  if (e.key !== 'Delete' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !rootInfo) return;
  const p = treeSel ?? active;
  const row = p ? treeRowEl(p) : null; // a session guest's files are only in the page
  const dir = treeLines.find(l => l.e && l.p === p)?.e?.dir ?? (row ? !!row.dataset.dir : null);
  if (!p || dir == null) return;
  e.preventDefault();
  deleteEntry(p, dir);
});
$('#tree').addEventListener('dragstart', e => {
  const row = (e.target as HTMLElement).closest<HTMLElement>('[data-path][draggable="true"]');
  if (!row) return;
  draggedTreePath = row.dataset.path as string;
  draggedTreeIsDir = !!row.dataset.dir;
  row.classList.add('dragging');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'all';
    e.dataTransfer.setData('text/plain', draggedTreePath);
    e.dataTransfer.setData('application/x-breeze-tree-path', draggedTreePath);
    e.dataTransfer.setData('application/x-breeze-is-dir', draggedTreeIsDir ? '1' : '0');

    const name = draggedTreePath.split('/').pop() || draggedTreePath;
    const iconHtml = draggedTreeIsDir ? folderIcon(name, false) : fileIcon(name);
    showDragGhost(e, `<span class="ico">${iconHtml}</span><span class="nm">${esc(name)}</span>`);
  }
});
// The browser's own drag image is a flat bitmap, so it can't blur what's behind it. It is swapped for an
// empty image and a real element follows the pointer instead, with a backdrop blur. Board chips use it too (board.ts),
// `flat`: solid, without the blur (breeze.css .drag-file-ghost.flat says why).
function showDragGhost(e: DragEvent, html: string, flat = false): void {
  let ghost = document.getElementById('breezeDragGhost');
  if (!ghost) {
    ghost = document.createElement('div');
    ghost.id = 'breezeDragGhost';
    ghost.className = 'drag-file-ghost';
    document.body.appendChild(ghost);
  }
  ghost.innerHTML = html;
  ghost.classList.toggle('flat', flat);
  e.dataTransfer?.setDragImage(emptyDragImage, 0, 0);
  // Measured once per drag: every dragover moves it, and a measure there forced a layout of the page each time.
  const r = ghost.getBoundingClientRect();
  ghostOffset = { x: Math.min(28, r.width / 2), y: r.height / 2 };
  moveDragGhost(e.clientX, e.clientY);
  ghost.classList.add('on');
}
let ghostOffset = { x: 28, y: 16 };
const emptyDragImage = new Image();
emptyDragImage.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
function moveDragGhost(x: number, y: number): void {
  const ghost = document.getElementById('breezeDragGhost');
  if (!ghost) return;
  ghost.style.transform = `translate(${x - ghostOffset.x}px, ${y - ghostOffset.y}px)`;
}
function hideDragGhost(): void {
  document.getElementById('breezeDragGhost')?.classList.remove('on');
}
document.addEventListener('dragover', e => {
  if (draggedTreePath) moveDragGhost(e.clientX, e.clientY);
  // The wheel doesn't scroll during a drag, so the explorer scrolls itself while the pointer is near its top or
  // bottom edge, faster the closer it gets (dragover keeps firing while the pointer rests).
  const tree = $('#tree');
  const r = tree.getBoundingClientRect();
  const EDGE = 48;
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top - EDGE || e.clientY > r.bottom + EDGE) return;
  const d = e.clientY < r.top + EDGE ? e.clientY - (r.top + EDGE) : Math.max(0, e.clientY - (r.bottom - EDGE));
  if (d) tree.scrollTop += clamp(d, -EDGE, EDGE) / 3;
}, true);
document.addEventListener('drop', hideDragGhost, true);
$('#tree').addEventListener('dragend', e => {
  hideDragGhost();
  (e.target as HTMLElement).closest<HTMLElement>('[data-path]')?.classList.remove('dragging');
  draggedTreePath = null;
  draggedTreeIsDir = false;
  markDrop(null);
  clearTreeDropMarks();
  clearAgentDropMarks();
});
document.addEventListener('dragend', () => {
  for (const el of $$<HTMLElement>('#tree .tree-item.dragging')) el.classList.remove('dragging');
  draggedTreePath = null;
  draggedTreeIsDir = false;
  markDrop(null);
  clearTreeDropMarks();
  clearAgentDropMarks();
});
$('#tree').addEventListener('contextmenu', e => {
  e.preventDefault();
  if ((e.target as HTMLElement).closest('.tree-input')) return; // right-clicking a name box keeps it open
  const fresh = (e.target as HTMLElement).closest<HTMLElement>('[data-path]')?.dataset.path;
  if (isUntitled(fresh)) { popupMenu(e.clientX, e.clientY, [{ label: 'Rename', key: 'F2', run: () => background(renameEntry(fresh!)) }, { label: 'Close', run: () => closeTab(fresh!) }]); return; }
  if (!rootInfo) return;
  // The menu key: the row the arrow keys are on.
  const byKey = e.target === e.currentTarget && e.button !== 2 ? $('#treeCursor') : null;
  const t = byKey ?? (e.target as HTMLElement).closest<HTMLElement>('[data-path]');
  const box = byKey?.getBoundingClientRect(), x = box ? box.left + 24 : e.clientX, y = box ? box.bottom : e.clientY;
  const p = t?.dataset.path ?? '';
  const isDir = !t || !!t.dataset.dir;
  if (t?.dataset.collab != null) { collabTreeMenu(x, y, t.dataset.collab, isDir); return; }
  ctxPath = p || null; renderTree();
  const dir = isDir ? p : dirName(p);
  // The project root keeps the OS's own separators (backslashes on Windows), so the full path uses them too.
  const sep = rootInfo.root.includes('\\') ? '\\' : '/';
  const absPath = rootInfo.root.replace(/[\\/]+$/, '') + sep + p.replaceAll('/', sep);
  const fileItems: MenuItem[] = p ? [
    ...(isDir ? [] : [{ label: 'Open in Split View', run: () => background(openFileInSplit(p)) }]),
    { label: 'Reveal in File Explorer', run: () => background(api.fs.reveal(p)) },
    { sep: true },
    { label: 'Cut', run: () => setTreeClip(p, true) },
    { label: 'Copy', run: () => setTreeClip(p, false) },
  ] : [];
  const pasteItem: MenuItem[] = [{ label: treeClip ? `Paste ${baseName(treeClip.path)}` : 'Paste', enabled: () => !!treeClip, run: () => background(pasteEntry(dir)) }];
  const restItems: MenuItem[] = p ? [
    { sep: true },
    { label: 'Rename', key: 'F2', run: () => background(renameEntry(p)) },
    { label: 'Delete', key: 'Delete', run: () => deleteEntry(p, isDir) },
    { sep: true },
    { label: 'Copy Absolute Path', run: () => background(navigator.clipboard.writeText(absPath).then(() => toast('Path copied'))) },
    { label: 'Copy Relative Path', run: () => background(navigator.clipboard.writeText(p).then(() => toast('Path copied'))) },
    { sep: true },
    { label: 'Add to .gitignore', run: () => background(addToGitignore(p, isDir)) },
    { label: 'Remove from .gitignore', enabled: () => isIgnoredPath(p, gitDecor().ignored), run: () => background(removeFromGitignore(p)) },
    ...(isDir ? [] : [{ label: 'Git History', run: () => background(showFileHistory(p)) }]),
    { sep: true },
    { label: 'Attach to Agent Chat', run: () => background(attachToAgentChat(p, isDir)) },
  ] : [];
  popupMenu(x, y, [
    { label: 'New File', run: () => background(newEntry(dir, false)) },
    { label: 'New Folder', run: () => background(newEntry(dir, true)) },
    ...fileItems,
    ...(p ? [] : [{ sep: true }]),
    ...pasteItem,
    ...restItems,
    { sep: true },
    { label: 'Show Generated Files', checked: () => showGenerated, run: toggleGenerated },
  ], () => { ctxPath = null; renderTree(); });
});
async function toggleDir(p: string): Promise<void> {
  const rowEl = $(`#tree .tree-item[data-path="${escAttr(p)}"]`);
  const isClosing = expanded.has(p);
  if (rowEl) {
    forgetRow(rowEl);
    const chevEl = rowEl.querySelector('.chev');
    const icoEl = rowEl.querySelector('.ico');
    if (chevEl) chevEl.classList.toggle('open', !isClosing);
    if (icoEl) {
      const name = p.split('/').pop() || p;
      icoEl.innerHTML = folderIcon(name, !isClosing);
    }
  }

  if (isClosing) {
    const prefix = p + '/';
    const childRows = $$<HTMLElement>('#tree .tree-item', $('#tree')).filter(r => (r.dataset.path ?? '').startsWith(prefix));
    if (childRows.length > 0) {
      childRows.forEach(r => { forgetRow(r); r.classList.add('leaving'); });
      await new Promise(r => setTimeout(r, 130));
    }
    expanded.delete(p);
  } else {
    expanded.add(p);
    if (!dirCache.has(p)) await loadDir(p);
    justExpanded = p;
  }
  renderTreeAnimated(); saveSession();
}
async function refreshTree(): Promise<void> {
  if (!rootInfo) return;
  await Promise.all(['', ...expanded].map(loadDir));
  renderTreeAnimated();
}
// The folder new files go into: right-clicked folder, else the active file's folder, else the root.
const targetDir = () => (active ? dirName(active) : '');

// Wraps a promise's resolve so only the first answer counts (a dialog can be confirmed and then closed).
function settleOnce<T>(resolve: (v: T) => void): (v: T) => void {
  let done = false;
  return v => {
    if (done) return;
    done = true;
    resolve(v);
  };
}
function askName(title: string, initial: string, okLabel: string): Promise<string | null> {
  return new Promise(res => {
    const finish = settleOnce(res);
    openModal(`<h3>${esc(title)}</h3><input class="input name-input" id="nameIn" aria-label="${escAttr(title)}" spellcheck="false" value="${escAttr(initial)}">
      <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="nameOk">${okLabel}</button></div>`, m => {
      const input = $<HTMLInputElement>('#nameIn', m);
      input.focus();
      const dot = initial.lastIndexOf('.');
      input.setSelectionRange(0, dot > 0 ? dot : initial.length);
      const ok = () => { const v = input.value.trim(); if (v) { finish(v); closeModal(); } };
      $('#nameOk', m).onclick = ok;
      // Kept from the default action: focus may have moved to an editor by then, which would take the Enter as a line.
      input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ok(); } };
    }, () => finish(null));
  });
}
async function newEntry(dir: string, folder: boolean): Promise<void> {
  if (!rootInfo) { toast('Open a folder first'); return; }
  const name = await nameInTree({ dir, folder }, folder ? 'New folder' : 'New file', '', 'Create');
  if (!name) return;
  const rel = joinPath(dir, name.replaceAll('\\', '/').replace(/^\/+/, ''));
  try {
    if (folder) await api.fs.createDir(rel); else await api.fs.createFile(rel);
  } catch (e) { toastError(errMsg(e)); return; }
  for (let d = dirName(rel); d; d = dirName(d)) expanded.add(d);
  if (folder) expanded.add(rel);
  await refreshTree(); saveSession();
  if (!folder) openFile(rel);
}
async function renameEntry(p: string): Promise<void> {
  if (collabRelOf(p) != null) { await collabRename(collabRelOf(p)!); return; } // a session guest's shared file
  const name = await nameInTree({ dir: dirName(p), folder: false, rename: p }, 'Rename', baseName(p), 'Rename');
  if (!name || name === baseName(p)) return;
  if (/[\\/]/.test(name)) { toast('Names cannot contain slashes'); return; }
  if (bigMoveRefused(p)) return;
  const to = joinPath(dirName(p), name);
  const dir = dirName(p);
  if (treeOrder[dir]) {
    treeOrder[dir] = treeOrder[dir].map(n => n === baseName(p) ? name : n);
    saveTreeOrder(dir, treeOrder[dir]);
  }
  await moveEntry(p, to);
}
async function moveEntry(p: string, to: string): Promise<void> {
  if (p === to || bigMoveRefused(p)) return;
  if (!isUntitled(p)) try { await api.fs.rename(p, to); } catch (e) { toastError(errMsg(e)); return; }
  const move = (x: string) => {
    if (x === p) return to;
    return x.startsWith(p + '/') ? to + x.slice(p.length) : x;
  };
  renameMarks(move);
  renameBreakpoints(move);
  const moved = [...buffers.values()].filter(b => move(b.path) !== b.path);
  // A document is closed as its path changes, so no save in the awaits below writes the old path (and makes that
  // file again); a save meanwhile opens one at the new path. Each reopens at the end.
  const reopen = moved.filter(b => b.doc != null);
  for (const b of moved) {
    const from = b.path;
    if (b.doc != null) docClose(b);
    buffers.delete(b.path); b.path = move(b.path); buffers.set(b.path, b);
    scheduleLint(b, 0); lspRenamed(from, b);
  }
  await Promise.all(moved.filter(b => b.kind === 'image' || b.kind === 'video').map(async b => { b.url = await api.fs.fileUrl(b.path).catch(() => ''); }));
  await Promise.all(moved.filter(b => b.kind === 'pdf').map(async b => { b.url = await api.fs.previewUrl(b.path).catch(() => ''); }));
  await Promise.all(moved.filter(b => b.big).map(bigMoved)); // clean ones only: dirty ones were refused above
  // The engine's text at the new path is read (it may have changed on disk), and the page's, unsaved edits and all,
  // synced onto it. One a save already opened is left alone.
  await Promise.all(reopen.filter(b => b.doc == null && !b.docSkip && buffers.get(b.path) === b).map(b => docOpen(b, null)));
  openTabs = openTabs.map(move);
  if (active) active = move(active);
  const dirs = [...expanded];
  expanded.clear();
  for (const d of dirs) expanded.add(move(d));
  dirCache.clear();
  if (rootInfo) await refreshTree(); else renderTree();
  renderTabs(); renderEditor(); saveSession();
}
const binName = () => (isDesktop && navigator.userAgent.includes('Windows') ? 'Recycle Bin' : 'Trash');
// No confirm: it goes to the Recycle Bin, and Ctrl+Z puts it straight back (undoAppAction, 'tree-delete').
function deleteEntry(p: string, isDir: boolean): void {
  if (collabRelOf(p) != null) { collabDelete(collabRelOf(p)!); return; }
  background((async () => {
    const prev = treeOrder[dirName(p)];
    let stash: string | null;
    try { stash = await trashEntry(p); } catch (e) { toastError(errMsg(e)); return; }
    pushAppAction({ type: 'tree-delete', path: p, isDir, stash, prevOrder: prev && [...prev], name: baseName(p) });
    toast(`Moved ${baseName(p)} to the ${binName()} · Ctrl+Z to undo`);
  })());
}
// Moves `p` to the bin and keeps an undo copy; returns that copy's id.
async function trashEntry(p: string): Promise<string | null> {
  const stash = await api.fs.trash(p, true);
  const dir = dirName(p);
  if (treeOrder[dir]) {
    treeOrder[dir] = treeOrder[dir].filter(n => n !== baseName(p));
    saveTreeOrder(dir, treeOrder[dir]);
  }
  for (const path of openTabs.filter(x => x === p || x.startsWith(p + '/'))) dropTab(path);
  expanded.delete(p);
  if (treeSel === p || treeSel?.startsWith(p + '/')) treeSel = null;
  await refreshTree(); renderTabs(); renderEditor(); saveSession();
  return stash;
}

/* ----- Explorer menu: clipboard, git, agent ----- */
// What Cut or Copy picked, waiting for Paste. Only inside this project, so it lives here rather than on the OS clipboard.
function setTreeClip(p: string, cut: boolean): void {
  treeClip = { path: p, cut };
  renderTree(); // dims the cut row (treeRow)
  toast(`${cut ? 'Cut' : 'Copied'} ${baseName(p)}`);
}

// "a.js" → "a copy.js", then "a copy 2.js", … until it's a name `taken` (lowercased) doesn't have.
function freeName(name: string, taken: Set<string>): string {
  if (!taken.has(name.toLowerCase())) return name;
  const dot = name.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ''];
  for (let n = 1; ; n++) {
    const candidate = `${stem} copy${n > 1 ? ' ' + n : ''}${ext}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}
async function pasteEntry(dir: string): Promise<void> {
  const clip = treeClip;
  if (!clip) return;
  const src = clip.path;
  if (dir === src || dir.startsWith(src + '/')) { toast("A folder can't be pasted inside itself"); return; }
  if (clip.cut && dirName(src) === dir) { treeClip = null; renderTree(); return; } // cut and pasted back where it was
  let taken: Set<string>;
  try { taken = new Set((await api.fs.readDir(dir)).map(x => x.name.toLowerCase())); } catch (e) { toastError(errMsg(e)); return; }
  const to = joinPath(dir, freeName(baseName(src), taken));
  if (clip.cut) {
    if (bigMoveRefused(src)) return;
    treeClip = null;
    await moveEntry(src, to);
  } else {
    try { await api.fs.copy(src, to); } catch (e) { toastError(errMsg(e)); return; }
    for (let d = dir; d; d = dirName(d)) expanded.add(d);
    await refreshTree(); saveSession();
  }
  toast(`${clip.cut ? 'Moved' : 'Pasted'} ${baseName(to)}`);
}

const diffRows = (lines: string[]): string[] =>
  lines.length ? lines.map(l => `<div class="dl ${diffLineClass(l)}">${esc(l) || ' '}</div>`) : ['<div class="dl">No textual changes.</div>'];
// A long diff is drawn in parts: the first lines now, more as its end scrolls near.
function fillDiff(el: HTMLElement, rows: string[]): void {
  let n = 500;
  el.innerHTML = rows.slice(0, n).join('');
  el.onscroll = rows.length <= n ? null : () => {
    if (el.scrollHeight - el.scrollTop - el.clientHeight > 3000) return;
    const more = Math.min(n, 4000); // bigger parts further in, so the end of a huge one isn't far
    el.insertAdjacentHTML('beforeend', rows.slice(n, n + more).join(''));
    n += more;
    if (n >= rows.length) el.onscroll = null;
  };
}

async function addToGitignore(p: string, isDir: boolean): Promise<void> {
  const entry = `/${p}${isDir ? '/' : ''}`;
  let text = '';
  try { text = (await api.fs.readFile('.gitignore')).text ?? ''; } catch { /* no .gitignore yet: this makes one */ }
  const lines = text.split(/\r?\n/).map(l => l.trim());
  const listed = lines.includes(entry) || lines.includes(entry.slice(1));
  if (!listed) {
    const nl = text.includes('\r\n') ? '\r\n' : '\n';
    const next = text + (text && !text.endsWith('\n') ? nl : '') + entry + nl;
    try { await api.fs.writeFile('.gitignore', next); } catch (e) { toastError(errMsg(e)); return; }
    const open = buffers.get('.gitignore');
    if (open?.kind === 'text' && !isDirty(open)) await reloadText(open);
    if (!dirCache.has('') || !(dirCache.get('') ?? []).some(x => x.name === '.gitignore')) await refreshTree();
  }
  // git keeps tracking a committed file whatever .gitignore says, so it also leaves the index (it stays on disk).
  // Not a repository, or no git: there is nothing to untrack.
  const untracked = await api.git.untrack(p).catch(() => false);
  queueGitRefresh();
  if (listed && !untracked) { toast(`${entry} is already in .gitignore`); return; }
  toast(untracked ? `Added ${entry} to .gitignore and stopped tracking it` : `Added ${entry} to .gitignore`);
}

// Takes out the lines that name exactly this path (with or without the leading or trailing slash).
// A wildcard, a parent folder's line or another .gitignore can't be cut down to one path, so those are left and named.
async function removeFromGitignore(p: string): Promise<void> {
  let text: string;
  try { text = (await api.fs.readFile('.gitignore')).text ?? ''; } catch { toast('There is no .gitignore here'); return; }
  const names = new Set([p, `/${p}`, `${p}/`, `/${p}/`]);
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const kept = lines.filter(l => !names.has(l.trim()));
  if (kept.length === lines.length) { toast(`${p} is ignored by a pattern, not a line of its own. Edit .gitignore to change it`); return; }
  try { await api.fs.writeFile('.gitignore', kept.join(nl)); } catch (e) { toastError(errMsg(e)); return; }
  const open = buffers.get('.gitignore');
  if (open?.kind === 'text' && !isDirty(open)) await reloadText(open);
  queueGitRefresh();
  toast(`Removed ${p} from .gitignore`);
}

async function showFileHistory(p: string): Promise<void> {
  let commits: { hash: string; author: string; when: string; subject: string }[];
  try { commits = await api.git.fileLog(p); } catch (e) { toastError(/not a git repository/i.test(errMsg(e)) ? 'This folder is not a git repository' : errMsg(e)); return; }
  if (!commits.length) { toast(`${baseName(p)} has no commits yet`); return; }
  const list = commits.map(c => `<button class="fh-row" type="button" data-hash="${escAttr(c.hash)}"><span class="fh-hash">${esc(c.hash.slice(0, 7))}</span><span class="fh-subj">${esc(c.subject)}</span><span class="fh-meta">${esc(c.author)} · ${esc(c.when)}</span></button>`).join('');
  openModal(`<div class="diff-head"><span class="ico">${fileIcon(p)}</span><b>${esc(p)}</b><span class="pill" id="fhPill">${plural(commits.length, 'commit')}</span></div>
    <div class="file-history" id="fhList">${list}</div>
    <div class="diff" id="fhDiff" hidden></div>
    <div class="row end mt-12"><button class="btn" id="fhBack" hidden>Back</button><button class="btn" id="fhOpen">Open File</button><button class="btn btn-primary" data-close>Close</button></div>`, m => {
    const listEl = $('#fhList', m), diffEl = $('#fhDiff', m), back = $('#fhBack', m), pill = $('#fhPill', m);
    const showList = () => { listEl.hidden = false; diffEl.hidden = true; back.hidden = true; pill.textContent = plural(commits.length, 'commit'); };
    back.onclick = showList;
    $('#fhOpen', m).onclick = () => { closeModal(); openFile(p); };
    listEl.onclick = ev => {
      const row = (ev.target as HTMLElement).closest<HTMLElement>('[data-hash]');
      if (!row) return;
      const hash = row.dataset.hash as string;
      background((async () => {
        let text: string;
        try { text = await api.git.fileShow(hash, p); } catch (e) { toastError(errMsg(e)); return; }
        const lines = text.split('\n').filter(l => !/^(?:diff --git|index |--- |\+\+\+ |new file mode|deleted file mode|similarity index|rename (?:from|to) )/.test(l));
        fillDiff(diffEl, diffRows(lines));
        listEl.hidden = true; diffEl.hidden = false; back.hidden = false;
        diffEl.scrollTop = 0;
        pill.textContent = hash.slice(0, 7);
      })());
    };
  }, undefined, 'top');
}

// Opens the agent panel if it's closed, then attaches like dragging the item onto the chat does.
async function attachToAgentChat(p: string, isDir: boolean): Promise<void> {
  if (surface.name === 'ide' && !layout.agentsOpen) { layout.agentsOpen = true; applyLayoutAnimated(); }
  await attachPathToAgent(p, isDir, surface);
}

// Files changed on disk (by an agent, git or another editor): reload what isn't being edited.
async function reloadImage(b: EditorBuffer): Promise<void> {
  // Same file URL, new query: the viewer reloads the picture.
  const url = b.url ?? '';
  const q = url.indexOf('?');
  b.url = `${q === -1 ? url : url.slice(0, q)}?v=${Date.now()}`;
  b.size = (await api.fs.readFile(b.path).catch(() => null))?.size ?? b.size;
  if (b.path === active) renderEditor();
}
async function reloadText(b: EditorBuffer): Promise<void> {
  const r = await api.fs.readFile(b.path).catch(() => null); // deleted or unreadable: keep the buffer
  if (r?.text == null) return;
  // As readBuffer reads it: a leading byte order mark stays out of the text (the engine keeps it out too).
  const plain = stripBom(r.text);
  const bom = plain.length !== r.text.length;
  // The engine keeps the byte order mark it opened with, and the page's text doesn't show it, so a mark added or
  // removed on disk reaches the engine only by opening the file again (the page's text is then synced onto it).
  if (bom !== !!b.bom && b.doc != null) { docClose(b); void docOpen(b, null); }
  b.bom = bom;
  const text = plain.replaceAll('\r\n', '\n');
  if (typingTo.has(b.path)) { typingTo.set(b.path, text); return; } // the running animation heads for the newest text
  if (text === b.saved) { b.disk = undefined; return; }
  if (holdsUserEdits(b)) {
    // Keep the unsaved edits, but remember the disk changed so saving asks before overwriting it.
    if (text === b.text) { b.saved = text; b.disk = undefined; renderTabs(); renderTree(); return; }
    if (b.disk !== text) toast(`${baseName(b.path)} changed on disk. Your unsaved edits are kept.`);
    b.disk = text;
    return;
  }
  b.disk = undefined;
  // While an agent works, its edits are typed out instead of swapped in.
  if (hasAnyActiveRun()) { void typeAgentEdit(b, text); return; }
  remember(b, 'reload');
  const before = b.text;
  b.text = b.saved = text;
  docSync(b, before, b.text); // as edits, not doc:reload: a second read of the file could see another version
  if (b.ta) { const s = b.ta.selectionStart; b.ta.value = text; b.ta.setSelectionRange(s, s); }
  if (b.path === active) renderCode();
  scheduleLint(b, 0);
}
/* ----- Agent edits, typed out: the old text goes, the new text arrives a few characters at a time ----- */
const typingTo = new Map<string, string>();   // path -> the text the animation is heading for
const typingCaret = new Map<string, number>(); // path -> where the agent's caret is while it types
const sleepMs = (ms: number) => new Promise<void>(res => setTimeout(res, ms));
// Unsaved edits that agent changes must not overwrite. A blank "edit" (an emptied or restored-empty tab)
// holds nothing worth keeping, so while an agent works its edits still type out there.
const holdsUserEdits = (b: EditorBuffer) => isDirty(b) && !(hasAnyActiveRun() && !b.text.trim());
// Follow the agent to the file it edits, unless the person is busy typing somewhere.
function mayFollowAgent(): boolean {
  if ($('#ide').classList.contains('hidden') || modalOpen()) return false;
  if (scmPageOpen) return false; // the editor is hidden behind the Source Control page; don't switch files under it, or kick the person out of it
  return Date.now() - lastUserTypeAt > 3000;
}
function followAgentTo(path: string): void {
  if (active === path || !mayFollowAgent()) return;
  if (!openTabs.includes(path)) openTabs.push(path);
  setActive(path);
}
// The agent's file changes are shown one at a time, in the order they came: each switches the editor to its file and
// only then types the change, so no file is changed off screen while another one is still typing out.
let agentTurn: Promise<unknown> = Promise.resolve();
function inAgentTurn<T>(job: () => Promise<T> | T): Promise<T> {
  const run = agentTurn.then(job, job);
  agentTurn = run.catch(() => { /* the next one still runs */ });
  return run;
}
async function typeAgentEdit(b: EditorBuffer, text: string): Promise<void> {
  typingTo.set(b.path, text); // a newer write while it waits for its turn only moves the target
  await inAgentTurn(() => typeAgentEditNow(b));
}
async function typeAgentEditNow(b: EditorBuffer): Promise<void> {
  const text = typingTo.get(b.path);
  if (text == null) return;
  followAgentTo(b.path);
  remember(b, 'reload');
  try {
    // Keep going while newer text arrives (the agent edited the file again meanwhile).
    for (let target = text; b.text !== target; target = typingTo.get(b.path) ?? target) {
      if (!await typeOut(b, target)) break;
    }
  } finally {
    typingTo.delete(b.path);
    typingCaret.delete(b.path);
    if (b.path === active) renderCode();
    if (b.path === splitPath) renderSplit();
    scheduleLint(b, 0);
    // The new lines stay lit for a moment, then fade back to normal.
    setTimeout(() => { if (!typingTo.has(b.path)) { delete added[b.path]; if (b.path === active) renderCode(); } }, 2500);
  }
}
// A file the agent is still creating: its tab opens while it is empty and its text types in as it arrives.
// False when there is nothing to type into (a path Breeze won't show, or a tab the person is editing).
function typeAgentDraft(path: string, text: string): boolean {
  const b = buffers.get(path) ?? blankBuffer(path);
  if (b?.kind !== 'text' || holdsUserEdits(b)) return false;
  // Its tab is opened and shown when its turn comes (typeAgentEditNow), then the text types in.
  if (typingTo.has(path)) typingTo.set(path, text);
  else void typeAgentEdit(b, text);
  return true;
}
// Types `after` into the buffer; false when the person started editing it (the rest then lands at once).
async function typeOut(b: EditorBuffer, after: string): Promise<boolean> {
  const before = b.text;
  let s = 0;
  while (s < before.length && s < after.length && before[s] === after[s]) s++;
  let e = 0;
  while (e < before.length - s && e < after.length - s && before[before.length - 1 - e] === after[after.length - 1 - e]) e++;
  const head = after.slice(0, s), mid = after.slice(s, after.length - e), tail = after.slice(after.length - e);
  // An insertion that starts with a line break begins on the next line; the line above stays unlit.
  const firstLine = lineAt(after, s) + (mid.startsWith('\n') ? 1 : 0);
  // Short edits type at a natural pace; long ones speed up so none takes more than ~2.5 s.
  // Very large files would re-highlight every frame, so they change at once.
  const step = after.length > 150000 ? mid.length : Math.max(3, Math.ceil(mid.length / 150));
  followAgentTo(b.path);
  // Text that is being replaced or deleted shows first as struck-through red lines; then the new text takes their place.
  const oldEnd = before.length - e;
  if (oldEnd > s && after.length <= 150000 && b.path === active) {
    const from = lineAt(before, s);
    const to = lineAt(before, oldEnd) - (before[oldEnd - 1] === '\n' ? 1 : 0);
    removed[b.path] = new Set(Array.from({ length: to - from + 1 }, (_, n) => from + n));
    renderCode(); revealOffset(b, s);
    await sleepMs(650);
    delete removed[b.path];
  }
  let shown = before, frames = 0;
  for (let i = 0; ; i = Math.min(mid.length, i + step)) {
    // Typed over by the person: stop animating; their edit now differs from the disk.
    // Any other change (no keystroke just now) is taken over by the animation.
    if (b.text !== shown && Date.now() - lastUserTypeAt < 1500) {
      b.saved = after;
      return false;
    }
    const text = head + mid.slice(0, i) + tail;
    const caret = s + i;
    shown = text;
    setBuffer(b, text);
    const last = lineAt(text, caret);
    added[b.path] = new Set(Array.from({ length: last - firstLine + 1 }, (_, n) => firstLine + n));
    typingCaret.set(b.path, caret);
    if (b.path === active) { renderCode(); revealOffset(b, caret); }
    if (b.path === splitPath) renderSplit();
    if (i >= mid.length) break;
    if (++frames % 3 === 0) sfx.play('key');
    await sleepMs(16);
  }
  if (idePreview.running && idePreview.path && /\.(html?|css|js|md|markdown)$/i.test(b.path)) autoReloadPreview();
  return true;
}
// Replaces the buffer's text as saved on disk, keeping the person's caret where it was.
function setBuffer(b: EditorBuffer, text: string): void {
  const before = b.text;
  b.text = b.saved = text;
  docSync(b, before, b.text);
  if (b.ta && b.ta.value !== text) {
    const { selectionStart: st, selectionEnd: en } = b.ta;
    b.ta.value = text;
    b.ta.setSelectionRange(Math.min(st, text.length), Math.min(en, text.length));
  }
}
function typingCaretBox(b: EditorBuffer, cw: number): HTMLElement[] {
  const off = typingCaret.get(b.path);
  if (off == null || rowOn(b, lineAt(b.text, off)) < 0) return [];
  const ls = lineStart(b.text, off);
  return [box('type-caret', rowOn(b, lineAt(b.text, off)) * LINE_H, codeX(b.text.slice(ls, lineEnd(b.text, ls)), off - ls, cw))];
}
// The agent's mouse cursor, drawn like the crew that rebuilds the window for the debugger, riding just behind its caret.
// One element kept outside the boxes that are redrawn every frame, so its arrow is only painted when the agent changes.
let typeHand: CrewHand | null = null;
function placeTypeHand(b: EditorBuffer, cw: number): void {
  const off = typingCaret.get(b.path);
  if (off == null || rowOn(b, lineAt(b.text, off)) < 0) { if (typeHand) typeHand.el.hidden = true; return; }
  if (!typeHand) {
    typeHand = crewHand();
    hlBoxes.after(typeHand.el);
  }
  const hand = typeHand;
  dressCrewHand(hand, locks[b.path]?.agent ?? '');
  const ls = lineStart(b.text, off);
  const x = visualCol(b.text.slice(ls, lineEnd(b.text, ls)), off - ls) * cw, y = rowOn(b, lineAt(b.text, off)) * LINE_H;
  hand.el.hidden = false;
  // Its tip rests just after the caret, near the bottom of the line, so the letters being typed stay in view.
  hand.el.style.transform = `translate(${x + 3}px, ${y + 13}px)`;
}

api.fs.onChange(paths => background((async () => {
  // Files git ignores (logs, build output) can't change its status.
  const ignored = new Set(gitState.ignored ?? []);
  if (paths.some(p => p.startsWith('.git') || !isIgnoredPath(p, ignored))) queueGitRefresh();
  // Reload changed folders, and changed paths that are themselves cached folders (e.g. created then filled). A file that
  // was only written to leaves the listing, and so the tree, as it is.
  const dirs = [...new Set([...paths.map(dirName), ...paths])].filter(d => dirCache.has(d));
  const listing = () => JSON.stringify(dirs.map(d => dirCache.get(d)));
  const was = listing();
  await Promise.all(dirs.map(loadDir));
  if (listing() !== was) renderTreeAnimated();
  const changed = paths.map(p => buffers.get(p)).filter((b): b is EditorBuffer => !!b);
  await Promise.all(changed.map(b => {
    if ((b.kind === 'image' || b.kind === 'video') && b.url?.startsWith('file:') || b.kind === 'pdf' && b.url) return reloadImage(b);
    if (b.kind === 'text' && !holdsUserEdits(b)) return reloadText(b);
    return Promise.resolve();
  }));
  if (paths.some(path => path === 'index.html' || path.endsWith('/index.html'))) await refreshLiveShare();
})()));

// The main process stopped watching the folder: changes made outside Breeze won't show until a refresh.
api.fs.onWatchLost(() => toast('Breeze stopped noticing outside file changes. Reopen the folder to watch it again.'));

