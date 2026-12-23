/* ----- Loading a workspace: its folders, its files and the tabs from last time ----- */
// A collaborative session's host brings a shared file it opens up to the session's text (collab.ts collabAdopt).
let collabLoadHook: ((b: EditorBuffer) => Promise<void>) | null = null;
// Puts back a tab's unsaved text and caret from the last session.
function restoreBuffer(b: EditorBuffer, s: Session, dirty: Record<string, string>): void {
  if (b.kind === 'text' && dirty[b.path] != null) {
    const before = b.text;
    b.text = dirty[b.path];
    docSync(b, before, b.text);
    if (b.ta) b.ta.value = b.text;
  }
  const pos = s.pos[b.path];
  if (b.ta && pos) { b.ta.setSelectionRange(pos[0], pos[0]); b.ta.scrollTop = pos[1]; pendingScroll.set(b, pos[1]); }
}
// A hidden (display:none) surface ignores scrollTop, so a restored offset waits until the surface is laid out.
const pendingScroll = new WeakMap<EditorBuffer, number>();
function applyPendingScroll(b: EditorBuffer & { ta: CodeSurface }): void {
  const top = pendingScroll.get(b);
  if (top == null || !b.ta.clientHeight) return;
  b.ta.scrollTop = top;
  pendingScroll.delete(b);
}
// Changing from one folder to another while the IDE is showing morphs it: a file or folder at the same path in both glides
// from its old row to its new one, and the rest of the window cross-fades (.folder-morph, breeze.css).
async function loadWorkspace(info: RootInfo): Promise<void> {
  try {
    if (rootInfo && $('#projectName').checkVisibility()) await morphFolder(() => swapWorkspace(info));
    else await swapWorkspace(info);
  } finally { sessionLoading = false; }
}
async function morphFolder(swap: () => Promise<void>): Promise<void> {
  const root = document.documentElement;
  root.classList.add('folder-morph');
  nameTreeRows();
  const morph = startMorph(async () => {
    // The window can't paint until the new folder has loaded, so a slow one drops the morph rather than looking stuck.
    const slow = setTimeout(() => morph.skipTransition(), 600);
    try { await swap(); } finally { clearTimeout(slow); }
    nameTreeRows();
  });
  const done = () => {
    root.classList.remove('folder-morph');
    $$<HTMLElement>('#tree .tree-item').forEach(r => r.style.viewTransitionName = '');
  };
  morph.finished.then(done, done);
  await morph.updateCallbackDone;
}
// Only rows fully in view: a named row is drawn above the tree, so the tree's scrolling wouldn't clip it.
function nameTreeRows(): void {
  const { top, bottom } = $('#tree').getBoundingClientRect();
  for (const r of $$<HTMLElement>('#tree .tree-item[data-path]')) {
    const box = r.getBoundingClientRect();
    if (box.top >= top && box.bottom <= bottom) r.style.viewTransitionName = `fm-${CSS.escape(r.dataset.path as string)}`;
  }
}
async function swapWorkspace(info: RootInfo): Promise<void> {
  if (rootInfo) { flushChats(); flushSession(); resetWorkspace(); }
  // Renamed or moved since it was last open: what was saved under the old path comes along before anything is read.
  for (const from of info.movedFrom ?? []) moveFolderStorage(from, info.root);
  rootInfo = info;
  sessionLoading = true;
  gitLoaded = false;
  loadTreeOrder();
  loadMarks();
  loadBreakpoints();
  background(holdStartup(loadNpmScripts()));
  for (const el of $$('.cmd-label .project')) { swapText(el, `Search ${info.name}`); el.title = info.root; } // the IDE's pill and the board's
  document.title = `${info.name} — Breeze Code`;
  const s = store.get<Session>(sessionKey(), { tabs: [], active: null, expanded: [], pos: {} });
  const dirty = store.get<Record<string, string>>(hotExitKey(), {});
  expanded.clear();
  for (const d of s.expanded) expanded.add(d);
  // The files are asked for along with the folders, not after them.
  const files = Promise.all(s.tabs.map(loadBuffer));
  files.catch(() => undefined); // awaited below, once the tree is up
  const cwd = api.term.cwd(); // asked now: the main process is busy starting git by the time it is needed
  cwd.catch(() => undefined);
  await Promise.all(['', ...s.expanded].map(loadDir));
  renderTree();
  const loaded = await files;
  for (const b of loaded) {
    if (!b) continue;
    restoreBuffer(b, s, dirty);
    openTabs.push(b.path);
  }
  active = s.active && openTabs.includes(s.active) ? s.active : openTabs[0] ?? null;
  sessionLoading = false;
  renderTabs(); renderEditor(); renderTree();
  restoreChat(SURFACES.ide);
  if (boardPageShowing() && boardFolder !== info.root) openBoard(); // its boxes are the last folder's
  void refreshLiveShare();
  void refreshGit(); // the window doesn't wait for it: git takes a few hundred ms, and Source Control has its placeholder
  term.cwd = await cwd; renderPs();
}
function resetWorkspace(): void {
  for (const b of buffers.values()) { b.ta?.remove(); b.big?.surface.remove(); }
  lspOn.clear(); // the main process stops the servers with the folder
  closedTabs = []; // another folder's
  buffers.clear(); dirCache.clear(); expanded.clear(); loadingBuffers.clear();
  treeOrder = {};
  openTabs = []; active = null; rootInfo = null;
  stopPreview();
  for (const el of $$('.cmd-label .project')) swapText(el, 'Search files and commands');
  document.title = 'Breeze Code';
  gitState = { repo: false }; gitLog = { head: null, commits: [] };
  renderScm(); renderBranch(); emptyChat();
  resetPrState(); // the pull request list and detail, and any conflict being resolved, were the last folder's
  void refreshLiveShare();
}

async function loadDir(rel: string): Promise<void> {
  try { dirCache.set(rel, sortDirEntries(rel, await api.fs.readDir(rel))); }
  catch { dirCache.delete(rel); expanded.delete(rel); } // gone or unreadable: show it collapsed
}

function kindOf(r: FileRead): EditorBuffer['kind'] {
  if (r.image) return 'image';
  if (r.video) return 'video';
  if (r.pdf) return 'pdf';
  if (r.binary) return 'binary';
  return r.tooLarge ? 'large' : 'text';
}
// Loads in flight, by path: a second call while one is still reading (a double-click; a huge file takes seconds to
// open in the engine) gets the same buffer instead of building another.
const loadingBuffers = new Map<string, Promise<EditorBuffer | null>>();
function loadBuffer(path: string): Promise<EditorBuffer | null> {
  const existing = buffers.get(path);
  if (existing) return Promise.resolve(existing);
  const pending = loadingBuffers.get(path);
  if (pending) return pending;
  const p = readBuffer(path).finally(() => { if (loadingBuffers.get(path) === p) loadingBuffers.delete(path); });
  loadingBuffers.set(path, p);
  return p;
}
async function readBuffer(path: string): Promise<EditorBuffer | null> {
  let r: FileRead;
  try { r = await api.fs.readFile(path); } catch (e) { toastError(`Couldn't open ${baseName(path)}: ${errMsg(e)}`); return null; }
  const kind = kindOf(r), read = r.text ?? '';
  // The engine keeps a leading byte order mark out of its text (and writes it back), so line 1 matches the page's.
  const raw = kind === 'text' ? stripBom(read) : read;
  const b: EditorBuffer = {
    path, size: r.size, kind,
    eol: raw.includes('\r\n') ? '\r\n' : '\n',
    text: raw.replaceAll('\r\n', '\n'), saved: '', ta: null,
    undo: [], redo: [], lastEdit: null,
  };
  b.saved = b.text;
  if (raw.length !== read.length) b.bom = true;
  // A Word/PowerPoint/Excel/PDF file's text is made from the file (main/officefile.ts), so the engine, which edits the
  // file's own bytes, can't hold it: it saves through fs:writeFile, which turns the text back into the file.
  if (r.docFile) b.docSkip = true;
  // Opens in the engine while the rest of the buffer is built; its own eol replaces the guess above.
  const opening = kind === 'text' && !r.docFile ? docOpenFirst(b, r.size) : null;
  if (b.kind === 'image' || b.kind === 'video') b.url = await api.fs.fileUrl(path).catch(() => '');
  if (b.kind === 'pdf') b.url = await api.fs.previewUrl(path).catch(() => ''); // file: frames are blocked by the CSP
  if (b.kind === 'large') await openBig(b);
  if (b.kind === 'text') b.ta = createSurface(b);
  // The engine replayed its crash journal: its text holds unsaved edits from before, so the tab shows as unsaved.
  const recovered = await opening;
  if (recovered != null && b.ta) { b.text = recovered; b.ta.value = recovered; }
  buffers.set(path, b);
  if (b.kind === 'text') scheduleLint(b, 0); // after the set: a check of a buffer not in `buffers` is skipped
  void lspOpen(b);
  if (collabLoadHook) await collabLoadHook(b);
  return b;
}

// A text tab for a file an agent is about to create (empty) or change (`text`: the file as it is before the change),
// so its new text can type in. Null for a path outside the open folder or one that holds secrets.
function blankBuffer(path: string, text = ''): EditorBuffer | null {
  if (!rootInfo || /^(?:[a-z]:|[\\/])/i.test(path) || path.split('/').includes('..') || baseName(path).startsWith('.env')) return null;
  // As readBuffer reads it: a leading byte order mark stays out of the text (the engine keeps it out too).
  const raw = stripBom(text);
  const plain = raw.replaceAll('\r\n', '\n');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const b: EditorBuffer = { path, size: text.length, kind: 'text', eol, text: plain, saved: plain, ta: null, undo: [], redo: [], lastEdit: null };
  if (raw.length !== text.length) b.bom = true;
  b.ta = createSurface(b);
  buffers.set(path, b);
  if (text) { scheduleLint(b, 0); void lspOpen(b); }
  return b;
}

// An empty text tab for a new file from Home: named, but not on disk until saving asks where to put it.
let untitledCount = 0;
function untitledBuffer(name: string): EditorBuffer {
  const path = `${UNTITLED_DIR}${++untitledCount}/${name}`;
  const b: EditorBuffer = { path, size: 0, kind: 'text', eol: '\n', text: '', saved: '', ta: null, undo: [], redo: [], lastEdit: null, untitled: true };
  b.ta = createSurface(b);
  buffers.set(path, b);
  return b;
}

/* ----- Syntax errors for a buffer ----- */
function scheduleLint(b: EditorBuffer, delay = 450): void {
  clearTimeout(b.lintTimer);
  b.lintTimer = setTimeout(() => void lintBuffer(b), delay);
}
// V8 has the final word on JavaScript/TypeScript: it is exact, and clean code clears any false alarm.
// When both find something, the structural messages win on shared lines (they say more). 
function mergeSyntax(diags: Diag[], r: SyntaxResult): Diag[] {
  if (!r) return diags;
  if ('ok' in r) return [];
  if (diags.length && (r.eof || diags.some(d => d.line === r.line))) return diags;
  return [...diags, { line: r.line, col: r.col, len: r.len, msg: r.msg }].sort((x, y) => x.line - y.line);
}
async function lintBuffer(b: EditorBuffer): Promise<void> {
  if (b.kind !== 'text' || buffers.get(b.path) !== b) return;
  const seq = b.lintSeq = (b.lintSeq ?? 0) + 1;
  const ext = extOf(b.path);
  let text = b.text, diags: Diag[] = [];
  if (text.length <= LINT_MAX) {
    const got = await engineLint(b, seq);
    if (seq !== b.lintSeq) return; // a newer check is on its way
    if (got) ({ text, diags } = got);
    else { text = b.text; diags = toDiags(text, lintStructure(text, b.path)); }
    if (V8_EXT.has(ext)) {
      const r = await api.lint.check(text, ext).catch(() => null);
      if (seq !== b.lintSeq) return; // a newer check is on its way
      diags = mergeSyntax(diags, r);
    }
  }
  b.lint = { diags, lines: text.split('\n').length };
  b.runDiags = undefined;
  setDiags(b);
}
// The structural checks run by the engine (Rust) for a file it holds, so a big file isn't scanned on the page's
// thread. Asked once every edit sent so far has reached it, so it checks exactly b.text as of the request; returns that
// text with its problems. Null (and the page checks the file itself) with no document, no check for the file, a
// failed request, a text the engine skipped, or a line count that says the engine's copy isn't the page's.
async function engineLint(b: EditorBuffer, seq: number): Promise<{ text: string; diags: Diag[] } | null> {
  const kind = lintKind(b.path);
  if (!kind) return null;
  for (let q = b.docQ; q && b.doc != null; q = b.docQ) {
    await q.flush();
    if (seq !== b.lintSeq) return null;
    if (b.docQ !== q || !q.idle || b.doc == null) continue; // reopened, or edits pushed during the wait
    const text = b.text;
    let r: DocState & { diags: Diag[]; skipped?: true };
    try { r = await api.doc.lint(b.doc, kind); } catch { return null; }
    if (r.skipped || r.lines !== lineStartsOf(text).length) return null;
    return { text, diags: r.diags };
  }
  return null;
}
// What the editor shows: its own findings plus the language server's, each only while it matches the line count
// of the text on screen. The editor's own messages win on shared lines (they're written for beginners).
function setDiags(b: EditorBuffer): void {
  const lines = b.text.split('\n').length;
  const own = b.lint?.lines === lines ? b.lint.diags : [];
  const lsp = b.lspDiags?.lines === lines ? b.lspDiags.diags.filter(d => !own.some(o => o.line === d.line)) : [];
  const diags = lsp.length ? [...own, ...lsp].sort((x, y) => x.line - y.line || x.col - y.col) : own;
  const had = !!b.diags?.length;
  b.diags = b.runDiags ? [...diags, ...b.runDiags.filter(r => !diags.some(d => d.line === r.line))].sort((x, y) => x.line - y.line) : diags;
  b.diagLines = lines;
  if (had !== !!b.diags.length) { renderTabs(); renderTree(); } // the tree's red dots follow too
  if (b.path === active) renderCode();
}

// Each open file keeps its own surface (and history) across tab switches.
function createSurface(b: EditorBuffer): CodeSurface {
  // Measure against the surface's own text: mid-edit it is ahead of b.text (the input handler updates that after).
  // The constructor paints before `ta` is assigned, hence the empty text then.
  let self: CodeSurface | null = null;
  const ta = self = new CodeSurface($('#editor .code'), {
    get lineHeight() { return LINE_H; }, charWidth: measureChar, pad: { top: 10, left: 4, right: 24, bottom: 10 }, label: `Editing ${b.untitled ? baseName(b.path) : b.path}`,
    ...lineMeasurer(hlLines, () => winFirst, () => self?.value ?? '', line => self?.folds.row(line) ?? line),
  });
  ta.classList.add('hidden');
  ta.value = b.text;
  textareaOwner.set(ta.input, b);
  ta.addEventListener('beforeinput', e => beforeEdit(b, e as InputEvent));
  ta.addEventListener('input', () => {
    lastUserTypeAt = Date.now();
    const wasDirty = isDirty(b);
    shiftMarks(b.path, b.text, ta.value, ta.lastEdits);
    shiftBreakpoints(b.path, b.text, ta.value, ta.lastEdits);
    const before = b.text;
    b.text = ta.value;
    docSync(b, before, b.text, ta.lastEdits); // undo and redo come through here too (stepHistory dispatches 'input')
    if (wasDirty !== isDirty(b)) { renderTabs(); renderTree(); }
    if (b.path === splitPath) renderSplit();
    if (findOpen) void runFind(false);
    queueRender(); saveSession(); scheduleLint(b); lspChanged(b); autoSaveSoon();
    // Suggest words while typing one; any other edit closes the list.
    if (b.lastEdit?.kind === 'type' && Date.now() - b.lastEdit.at < 100) editorSuggest(b); else hideSuggest();
    aiCompleteSoon(b); // AI code suggestions: asks again once typing pauses (aicomplete.ts)
  });
  ta.addEventListener('input', e => linkTagAfter(ta, e)); // after the handler above has taken the text
  ta.addEventListener('blur', hideSuggest);
  ta.addEventListener('mousedown', hideSuggest);
  ta.addEventListener('scroll', () => { if (suggest?.owner === ta.input) scrollSuggest(ta); else { placeLineHint(); placeAiHint(); } }); // follow the caret
  ta.addEventListener('scroll', syncScroll);
  ta.addEventListener('keydown', e => editorKeys(e as KeyboardEvent));
  ta.addEventListener('selectionchange', updateCaret); // also fires on focus
  return ta;
}

/* ----- Undo & redo ----- */
// The editor records its own history, so edits made by commands (indent, comment, move line…) undo
// exactly like typing. Typing groups into words; a pause of a second starts a new step.
const GROUPED = new Set(['type', 'deleteContentBackward', 'deleteContentForward']);
// The editor with keyboard focus: the split's pair while its input has focus, otherwise the active file's.
function focusedEditor(): { b: EditorBuffer; ta: CodeSurface } | undefined {
  if (document.activeElement === splitTa.input) {
    const b = splitBuf();
    if (b) return { b, ta: splitTa };
  }
  const b = activeText();
  return b ? { b, ta: b.ta } : undefined;
}
function remember(b: EditorBuffer, kind: string, ta: CodeSurface | null = b.ta): void {
  if (!ta) return;
  const now = Date.now();
  const grouped = GROUPED.has(kind) && b.lastEdit?.kind === kind && now - b.lastEdit.at < 1000;
  b.lastEdit = { kind, at: now };
  if (grouped) return;
  pushSnap(b.undo, { text: ta.value, sel: [ta.selectionStart, ta.selectionEnd] });
  b.redo = [];
}
// Steps keep just what changed between them, so even a big file has a long history. The newest step is whole;
// pushing turns the one below it into the edit back to it from the new one.
const HISTORY_STEPS = 500, HISTORY_CHARS = 20_000_000;
function pushSnap(stack: Snapshot[], snap: Snapshot & { text: string }): void {
  const top = stack[stack.length - 1];
  if (top?.text != null) { top.edit = textEdit(snap.text, top.text); top.text = undefined; }
  stack.push(snap);
  let chars = snap.text.length;
  for (let i = stack.length - 2; i >= 0; i--) {
    chars += stack[i].edit?.text.length ?? 0;
    if (chars > HISTORY_CHARS || stack.length - i > HISTORY_STEPS) { stack.splice(0, i + 1); break; }
  }
}
function popSnap(stack: Snapshot[]): (Snapshot & { text: string }) | undefined {
  const snap = stack.pop();
  if (snap?.text == null) return undefined;
  const below = stack[stack.length - 1];
  if (below?.edit) { below.text = applyEdit(snap.text, below.edit); below.edit = undefined; }
  return snap as Snapshot & { text: string };
}
function beforeEdit(b: EditorBuffer, e: InputEvent, ta: CodeSurface | null = b.ta): void {
  if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
    e.preventDefault();
    stepHistory(b, e.inputType === 'historyUndo', ta);
    return;
  }
  const word = e.inputType === 'insertText' && !!e.data && !/\s/.test(e.data);
  remember(b, word ? 'type' : e.inputType, ta);
  linkTagBefore(b, ta, e);
}
function stepHistory(b: EditorBuffer, back: boolean, ta: CodeSurface | null = b.ta): void {
  const [from, to] = back ? [b.undo, b.redo] : [b.redo, b.undo];
  if (!ta || !from.length) return;
  const snap = popSnap(from);
  if (!snap) return;
  pushSnap(to, { text: ta.value, sel: [ta.selectionStart, ta.selectionEnd] });
  b.lastEdit = null;
  ta.value = snap.text;
  ta.setSelectionRange(snap.sel[0], snap.sel[1]);
  ta.dispatchEvent(new Event('input'));
  revealOffset(b, snap.sel[0], ta);
}

