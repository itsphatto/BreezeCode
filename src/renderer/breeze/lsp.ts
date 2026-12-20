/* ================= Language servers ================= */
// Completions, hover, go to definition, find references and rename, from the file's language server (main/lsp.js).
const lspOn = new Set<string>();          // open files whose server is running
const lspTimers = new Map<string, TimeoutId>();
const lspHinted = new Set<string>();      // install hints already shown, by command
let lspAsk = 0;                           // the newest completion request; older answers are dropped

const lspSent = new Map<string, string>(); // the text each server has, to send it only what changed since

function lspSend(b: EditorBuffer): Promise<void> {
  const before = lspSent.get(b.path), text = b.text;
  lspSent.set(b.path, text);
  return api.lsp.change(b.path, before == null ? text : textEdit(before, text));
}

async function lspOpen(b: EditorBuffer): Promise<void> {
  if (b.kind !== 'text') return;
  lspSent.set(b.path, b.text);
  const startup = launching; // tabs coming back with the app: nobody just opened this file, so no install hint
  const r = await api.lsp.open(b.path, b.text).catch(() => ({ available: false }) as LspOpen);
  if (!buffers.has(b.path)) { void api.lsp.close(b.path); return; } // closed while the server started
  if (r.available) { lspOn.add(b.path); if (b.path === active) outlineSoon(0); typeHintsSoon(b, 0); return; }
  if (r.install && !startup && !lspHinted.has(r.install)) {
    lspHinted.add(r.install);
    toast(`For autocomplete and go to definition in .${extOf(b.path)} files, install a language server: ${r.install}. It's also in Settings → Help & About → Language servers.`);
  }
}
// The server gets the whole text, a moment after typing stops.
function lspChanged(b: EditorBuffer): void {
  if (!lspOn.has(b.path)) return;
  clearTimeout(lspTimers.get(b.path));
  lspTimers.set(b.path, setTimeout(() => { lspTimers.delete(b.path); void lspSend(b).catch(() => undefined); }, 150));
  if (b.path === active) outlineSoon();
  typeHintsSoon(b);
  signatureTyped(b);
}
// Before asking anything, the server must have what's on screen.
async function lspFlush(b: EditorBuffer): Promise<void> {
  if (!lspTimers.has(b.path)) return;
  clearTimeout(lspTimers.get(b.path));
  lspTimers.delete(b.path);
  await lspSend(b).catch(() => undefined);
}
// Errors and warnings from the server land next to the editor's own (setDiags).
api.lsp.onDiagnostics((rel, diags, lines) => {
  const b = buffers.get(rel);
  if (b?.kind !== 'text' || !lspOn.has(rel) && !lspSent.has(rel)) return;
  b.lspDiags = { diags, lines };
  setDiags(b);
});
function lspClosed(path: string): void {
  clearTimeout(lspTimers.get(path));
  lspTimers.delete(path);
  lspSent.delete(path);
  if (lspOn.delete(path)) void api.lsp.close(path);
}
function lspRenamed(from: string, b: EditorBuffer): void {
  lspClosed(from);
  void lspOpen(b);
}
// Offsets ↔ LSP positions (line and UTF-16 column, which is what JavaScript strings count).
const lspPosOf = (text: string, off: number) => ({ line: lineAt(text, off), ch: off - lineStart(text, off) });

/* ----- Completions, merged into the editor's word list ----- */
// LSP CompletionItemKind, shown as the hint.
const LSP_KINDS = ['', 'text', 'method', 'function', 'constructor', 'field', 'variable', 'class', 'interface', 'module', 'property', 'unit', 'value', 'enum', 'keyword', 'snippet', 'color', 'file', 'reference', 'folder', 'enum member', 'constant', 'struct', 'event', 'operator', 'type'];
async function lspCompletions(b: EditorBuffer, pos: number, prefix: string): Promise<Suggestion[]> {
  await lspFlush(b);
  const p = lspPosOf(b.text, pos);
  const items = await api.lsp.completion(b.path, p.line, p.ch, prefix).catch(() => [] as LspCompletion[]);
  const low = prefix.toLowerCase();
  return items
    .filter(i => i.filter.toLowerCase().startsWith(low) && i.insert !== prefix)
    .sort((a, c) => Number(c.filter.startsWith(prefix)) - Number(a.filter.startsWith(prefix)) || a.sort.localeCompare(c.sort))
    .slice(0, 12)
    .map(i => ({
      text: i.label, hint: LSP_KINDS[i.kind] ?? '', insert: i.insert,
      from: i.from ? offsetOf(b.text, i.from.line, i.from.character) : undefined,
    }));
}

/* ----- Hover: the type and docs of what the mouse rests on ----- */
const hoverEl = document.createElement('div');
hoverEl.className = 'lsp-hover hidden';
hoverEl.setAttribute('role', 'tooltip');
document.body.append(hoverEl);
let hoverTimer: TimeoutId | undefined;
let hoverPoint: { x: number; y: number } | null = null;
function hideHover(): void {
  clearTimeout(hoverTimer);
  hoverPoint = null;
  hoverEl.classList.add('hidden');
}
async function showHover(x: number, y: number): Promise<void> {
  const b = activeText();
  if (!b || !lspOn.has(b.path) || suggest) return;
  const off = b.ta.offsetAt(x, y);
  if (!/[\w$]/.test(b.text[off] ?? '')) return;
  await lspFlush(b);
  const p = lspPosOf(b.text, off);
  const text = await api.lsp.hover(b.path, p.line, p.ch).catch(() => null);
  if (!text || activeText() !== b) return;
  hoverEl.textContent = text;
  hoverEl.classList.remove('hidden');
  hoverPoint = { x, y };
  const h = hoverEl.offsetHeight, w = hoverEl.offsetWidth;
  hoverEl.style.left = `${Math.max(8, Math.min(x - 8, innerWidth - w - 8))}px`;
  hoverEl.style.top = `${y - h - 10 > 8 ? y - h - 10 : y + 18}px`;
}
const editorCode = $('#editor .code');
editorCode.addEventListener('mousemove', e => {
  clearTimeout(hoverTimer);
  if (hoverPoint && Math.hypot(e.clientX - hoverPoint.x, e.clientY - hoverPoint.y) > 24) hideHover();
  if (e.buttons) return; // selecting
  hoverTimer = setTimeout(() => void showHover(e.clientX, e.clientY), 500);
});
editorCode.addEventListener('mouseleave', hideHover);
editorCode.addEventListener('keydown', hideHover, true);
editorCode.addEventListener('wheel', hideHover, { passive: true });
// Ctrl+click goes to the definition, like F12.
editorCode.addEventListener('click', e => {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  const b = activeText();
  if (b && lspOn.has(b.path)) void goToDefinition(b, b.ta.offsetAt(e.clientX, e.clientY));
});

/* ----- Parameter hints: the signature of the call being typed, above the caret ----- */
const sigEl = document.createElement('div');
sigEl.className = 'lsp-hover sig-help hidden';
sigEl.setAttribute('role', 'tooltip');
document.body.append(sigEl);
let sigFor: EditorBuffer | null = null; // the buffer whose call is showing, or being asked about
let sigAsk = 0;
function hideSignature(): void {
  sigAsk++;
  sigFor = null;
  sigEl.classList.add('hidden');
}
function placeSignature(): void {
  const ta = sigFor?.ta;
  if (!ta) return;
  const r = ta.getBoundingClientRect(), pos = ta.selectionStart, ls = lineStart(ta.value, pos);
  const x = r.left + 4 + visualCol(ta.value.slice(ls, pos), pos - ls) * measureChar() - ta.scrollLeft;
  const y = r.top + 10 + ta.folds.row(lineAt(ta.value, pos)) * LINE_H - ta.scrollTop;
  if (y < r.top - LINE_H || y > r.bottom) { hideSignature(); return; } // the call scrolled out of the editor
  const h = sigEl.offsetHeight, w = sigEl.offsetWidth;
  sigEl.style.left = `${Math.max(8, Math.min(x - 8, innerWidth - w - 8))}px`;
  sigEl.style.top = `${y - h - 4 > 8 ? y - h - 4 : y + LINE_H + 4}px`;
}
async function showSignature(b: EditorBuffer): Promise<void> {
  const ta = b.ta;
  if (!ta || !lspOn.has(b.path)) return;
  sigFor = b;
  const id = ++sigAsk;
  await lspFlush(b);
  const p = lspPosOf(b.text, ta.selectionStart);
  const s = await api.lsp.signature(b.path, p.line, p.ch).catch(() => null);
  if (id !== sigAsk) return; // typed on, moved or closed meanwhile
  if (!s || activeText() !== b || document.activeElement !== ta.input) { hideSignature(); return; }
  sigEl.innerHTML = `${esc(s.label.slice(0, s.start))}<b>${esc(s.label.slice(s.start, s.end))}</b>${esc(s.label.slice(s.end))}${s.more ? `<small>+${plural(s.more, 'overload')}</small>` : ''}${s.doc ? `<p>${esc(s.doc)}</p>` : ''}`;
  sigEl.classList.remove('hidden');
  placeSignature();
}
// Typing "(" or "," opens it; once open it follows the typing until the server says the caret is outside the call.
function signatureTyped(b: EditorBuffer): void {
  const ta = b.ta;
  if (!ta || ta.multi || b.lastEdit?.kind !== 'type') { if (sigFor === b) hideSignature(); return; }
  if (sigFor === b || '(,'.includes(b.text[ta.selectionStart - 1] || ' ')) void showSignature(b);
}
editorCode.addEventListener('keydown', e => {
  if (!sigFor) return;
  if (e.key === 'Escape') hideSignature();
  else if (/^(Arrow|Home|End|Page)/.test(e.key)) { const b = sigFor; setTimeout(() => { if (sigFor === b) void showSignature(b); }); } // the caret has moved by then
}, true);
editorCode.addEventListener('mousedown', hideSignature);
editorCode.addEventListener('focusout', hideSignature);
editorCode.addEventListener('scroll', placeSignature, true);

/* ----- Inline types: what the server worked out for names without one, at the end of their line ----- */
const TYPE_HINT_LINES = 10_000; // shortcut: no types in a longer file, until they are asked for by screenful
let typeHintsOn = store.get<boolean>('breeze.typeHints', false) === true;
const typeHintTimers = new WeakMap<EditorBuffer, TimeoutId>();
function typeHintsSoon(b: EditorBuffer, wait = 600): void {
  clearTimeout(typeHintTimers.get(b));
  if (typeHintsOn) typeHintTimers.set(b, setTimeout(() => void loadTypeHints(b), wait));
}
async function loadTypeHints(b: EditorBuffer): Promise<void> {
  if (!lspOn.has(b.path)) return;
  await lspFlush(b);
  const text = b.text, lines = lineStartsOf(text).length;
  if (lines > TYPE_HINT_LINES) return;
  const list = await api.lsp.typeHints(b.path).catch(() => []);
  if (b.text !== text) return; // the edit that changed it asks again
  b.typeHints = { at: new Map(list.map(h => [h.line, h.text])), lines };
  if (activeText() === b) renderCode();
}
function setTypeHints(on: boolean): void {
  typeHintsOn = on;
  store.set('breeze.typeHints', on);
  for (const b of buffers.values()) { b.typeHints = undefined; typeHintsSoon(b, 0); }
  if (activeText()) renderCode();
}

/* ----- Go to definition, find references ----- */
// The symbol at the caret of the focused editor, when its server is running (a toast says why not otherwise).
function lspTarget(): { b: EditorBuffer & { ta: CodeSurface }; off: number } | null {
  const b = activeText();
  if (!b) { toast('Open a file first'); return null; }
  if (!lspOn.has(b.path)) { toast(`No language server for .${extOf(b.path)} files`); return null; }
  return { b, off: b.ta.selectionStart };
}
function openLocation(l: LspLocation): void {
  if (!l.path) { toast(`Defined in ${baseName(l.file)}, outside this folder`); return; }
  openFile(l.path, { line: l.line, col: l.col, len: l.len });
}
async function goToDefinition(b: EditorBuffer, off: number): Promise<void> {
  hideHover();
  await lspFlush(b);
  const p = lspPosOf(b.text, off);
  let defs: LspLocation[];
  try { defs = await api.lsp.definition(b.path, p.line, p.ch); } catch (e) { toastError(errMsg(e)); return; }
  if (!defs.length) { toast('No definition found'); return; }
  openLocation(defs[0]);
}
async function findReferences(): Promise<void> {
  const t = lspTarget();
  if (!t) return;
  await lspFlush(t.b);
  const p = lspPosOf(t.b.text, t.off);
  let refs: LspLocation[];
  try { refs = await api.lsp.references(t.b.path, p.line, p.ch); } catch (e) { toastError(errMsg(e)); return; }
  if (!refs.length) { toast('No references found'); return; }
  const rows = refs.map((r, i) => `<div class="qo-item" data-i="${i}"><span>${fileIcon(r.path ?? '')}&nbsp; ${esc(baseName(r.path ?? ''))}<small>:${r.line + 1}</small></span><small class="ref-text">${esc((r.text ?? '').trim())}</small></div>`);
  openModal(`<h3>${plural(refs.length, 'reference')}</h3><div class="qo-list">${rows.join('')}</div>`, m => {
    $$('[data-i]', m).forEach(el => el.onclick = () => { closeModal(); openLocation(refs[Number(el.dataset.i)]); });
  }, undefined, 'top');
}

/* ----- Rename symbol ----- */
function renameSymbol(): void {
  const t = lspTarget();
  if (!t) return;
  const [ws, we] = wordAt(t.b.text, t.off);
  const old = t.b.text.slice(ws, we);
  if (!old) { toast('Put the caret on a name to rename it'); return; }
  // Asked in the title bar's search field, which opens with the old name selected.
  const asked = openCmdAsk({
    placeholder: `Rename ${old} to…`, value: old, icon: 'pencil',
    row: name => (name && name !== old ? `Rename ${old} to ${name}` : null),
    submit: name => { if (name && name !== old) void doRename(t.b, ws, name); },
  });
  if (asked) return;
  openModal(`<input class="input w-full" id="renIn" aria-label="New name" value="${escAttr(old)}" spellcheck="false">`, m => {
    const input = $<HTMLInputElement>('#renIn', m);
    input.focus(); input.select();
    input.onkeydown = e => {
      if (e.key !== 'Enter') return;
      const name = input.value.trim();
      closeModal();
      if (name && name !== old) void doRename(t.b, ws, name);
    };
  }, undefined, 'top');
}
async function doRename(b: EditorBuffer, off: number, name: string): Promise<void> {
  await lspFlush(b);
  const p = lspPosOf(b.text, off);
  let edits: Record<string, LspEdit[]>;
  try { edits = await api.lsp.rename(b.path, p.line, p.ch, name); } catch (e) { toastError(errMsg(e)); return; }
  const files = Object.keys(edits);
  if (!files.length) { toast("That can't be renamed"); return; }
  const count = await applyFileEdits({ edits, create: [], skipped: 0 }, 'rename');
  b.ta?.focus();
  toast(`Renamed ${plural(count, 'place')} in ${plural(files.length, 'file')}`);
}
// Makes a server's edits: new files first, then open files change in the editor (one undo step each, saved by the
// user) and the rest are written to disk. Returns how many edits were made. `what` names the job in error toasts.
async function applyFileEdits(fe: LspFileEdits, what: string): Promise<number> {
  for (const path of fe.create) {
    try { await api.fs.createFile(path); } catch { /* already there: its edits still apply */ }
  }
  let count = 0;
  for (const [path, list] of Object.entries(fe.edits)) {
    const open = buffers.get(path);
    if (open?.kind === 'text' && open.ta) {
      const caret = open.ta.selectionStart;
      replaceRange(open.ta, 0, open.text.length, applyPosEdits(open.text, list), caretAfterEdits(open.text, list, caret));
      count += list.length;
      continue;
    }
    try {
      const r = await api.fs.readFile(path);
      if (r.text == null) continue;
      await api.fs.writeFile(path, applyPosEdits(r.text, list));
      count += list.length;
    } catch (e) { toastError(`Couldn't ${what} in ${baseName(path)}: ${errMsg(e)}`); }
  }
  return count;
}
/* ----- Format Document ----- */
let formatOnSave = store.get<boolean>('breeze.formatOnSave', false) === true;
// `quiet` (formatting on save): a file that can't be formatted, or a server that takes too long, is just saved as it is.
async function formatDocument(b: EditorBuffer | undefined, quiet = false): Promise<void> {
  const ta = b?.ta;
  if (!b || !ta || !lspOn.has(b.path) || locks[b.path]) {
    if (!quiet) toast(!ta || !b ? 'Open a file first' : locks[b.path] ? 'An agent is working on this file' : `No language server for .${extOf(b.path)} files`);
    return;
  }
  await lspFlush(b);
  const before = b.text, style = indentStyle(before, INDENT.length);
  let edits: LspEdit[] | null;
  try {
    const asked = api.lsp.format(b.path, style.tabSize, style.insertSpaces);
    edits = quiet ? await Promise.race([asked, new Promise<null>(res => setTimeout(res, 2000, null))]) : await asked;
  } catch (e) { if (!quiet) toastError(errMsg(e)); return; }
  if (!edits || b.text !== before || b.ta !== ta) return; // typed on meanwhile: those edits are for older text
  const out = applyPosEdits(before, edits);
  if (out === before) { if (!quiet) toast('Already formatted'); return; }
  const e = textEdit(before, out), top = ta.scrollTop, had = focused();
  replaceRange(ta, e.start, e.end, e.text, caretAfterEdits(before, edits, ta.selectionStart), caretAfterEdits(before, edits, ta.selectionEnd));
  ta.scrollTop = top;
  if (had && had !== ta.input) had.focus(); // saved from the split view
}

/* ----- Outline (under the Explorer) and Go to Symbol ----- */
const SYMBOL_KINDS = ['', 'file', 'module', 'namespace', 'package', 'class', 'method', 'property', 'field', 'constructor', 'enum', 'interface', 'function', 'variable', 'constant', 'string', 'number', 'boolean', 'array', 'object', 'key', 'null', 'enum member', 'struct', 'event', 'operator', 'type parameter'];
let outlineOpen = store.get<boolean>('breeze.outline', false) === true;
let outlineFor = '', outlineRows: LspSymbol[] = [], outlineTimer: TimeoutId | undefined;
const outlineEl = $('#outlineBody');
function outlineSoon(wait = 400): void {
  clearTimeout(outlineTimer);
  if (outlineOpen) outlineTimer = setTimeout(() => void renderOutline(), wait);
}
async function renderOutline(): Promise<void> {
  const b = activeBuf();
  const note = (t: string) => { outlineFor = ''; outlineRows = []; outlineEl.innerHTML = `<p class="side-note">${esc(t)}</p>`; };
  if (b?.kind !== 'text') { note('Open a code file to see its outline.'); return; }
  if (!lspOn.has(b.path)) { note(`No outline for ${baseName(b.path)}.`); return; }
  await lspFlush(b);
  const list = await api.lsp.symbols(b.path).catch(() => null);
  if (activeBuf() !== b) return;
  if (!list?.length) { note(list ? 'Nothing to list in this file yet.' : `No outline for ${baseName(b.path)}.`); return; }
  outlineFor = b.path;
  outlineRows = list;
  // Redrawn only when it reads differently, so typing in a function doesn't rebuild the list.
  const html = list.slice(0, 2000).map((s, i) => `<button class="outline-row" type="button" data-i="${i}" data-depth="${Math.min(s.depth, 8)}"><span class="outline-name">${esc(s.name)}</span><span class="outline-kind">${SYMBOL_KINDS[s.kind] ?? ''}</span></button>`).join('');
  if (outlineEl.dataset.html !== html || !outlineEl.querySelector('.outline-row')) {
    outlineEl.innerHTML = html;
    outlineEl.dataset.html = html;
    // Set from here: the page's policy blocks style attributes in HTML.
    outlineEl.querySelectorAll<HTMLElement>('[data-depth]').forEach(r => r.style.setProperty('--depth', r.dataset.depth!));
  }
}
outlineEl.addEventListener('click', e => {
  const s = outlineRows[Number((e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i)];
  if (s) openFile(outlineFor, { line: s.line, col: s.col, len: s.len });
});
function showOutline(open: boolean): void {
  outlineOpen = open;
  store.set('breeze.outline', open);
  $('#outline').classList.toggle('open', open);
  $('#outlineHead').setAttribute('aria-expanded', String(open));
  outlineSoon(0);
}
$('#outlineHead').onclick = () => showOutline(!outlineOpen);
showOutline(outlineOpen);
async function goToSymbol(): Promise<void> {
  const t = lspTarget();
  if (!t) return;
  await lspFlush(t.b);
  let list: LspSymbol[];
  try { list = await api.lsp.symbols(t.b.path); } catch (e) { toastError(errMsg(e)); return; }
  if (!list.length) { toast('No symbols in this file'); return; }
  const items: CmdPickItem[] = list.map(s => ({
    label: s.name, detail: [SYMBOL_KINDS[s.kind], s.parent].filter(Boolean).join(' in '), icon: 'code',
    run: () => openFile(t.b.path, { line: s.line, col: s.col, len: s.len }),
  }));
  if (cmdCenters().some(c => c.checkVisibility())) openCmdCenter('', { placeholder: `Go to a symbol in ${baseName(t.b.path)}`, items });
  else popupMenu(innerWidth / 2 - 150, 80, items.slice(0, 40).map(i => ({ label: i.label, run: i.run })));
}

/* ----- Refactor (Ctrl+Shift+R) and Organize Imports (Shift+Alt+O) ----- */
// The server's code actions for the selection (or the caret), of the kinds in `only`. Null when it couldn't ask.
async function lspActions(b: EditorBuffer & { ta: CodeSurface }, only: string[]): Promise<LspAction[] | null> {
  await lspFlush(b);
  const s = lspPosOf(b.text, b.ta.selectionStart), e = lspPosOf(b.text, b.ta.selectionEnd);
  try { return await api.lsp.codeActions(b.path, s.line, s.ch, e.line, e.ch, only); } catch (err) { toastError(errMsg(err)); return null; }
}
async function runLspAction(b: EditorBuffer & { ta: CodeSurface }, a: LspAction, done: (count: number) => string): Promise<void> {
  let fe: LspFileEdits;
  try { fe = await api.lsp.applyCodeAction(a.id); } catch (e) { toastError(errMsg(e)); return; }
  if (!Object.keys(fe.edits).length && !fe.create.length) { toast(`${a.title}: nothing to change`); return; }
  const count = await applyFileEdits(fe, a.title.toLowerCase());
  b.ta.focus();
  toast(done(count) + (fe.skipped ? `. Left out ${plural(fe.skipped, 'change')} outside this folder or to rename files` : ''));
}
// Refactorings grouped by what they do, in this order; the server's own order within each group.
const REFACTOR_GROUPS: [string, string][] = [['refactor.extract', 'Extract'], ['refactor.inline', 'Inline'], ['refactor.move', 'Move'], ['refactor.rewrite', 'Rewrite']];
const refactorGroup = (kind: string): number => {
  const i = REFACTOR_GROUPS.findIndex(([k]) => kind === k || kind.startsWith(k + '.'));
  return i < 0 ? REFACTOR_GROUPS.length : i;
};
// Lists what the server can do with the selection in the title bar's search field; picking one applies it.
async function refactorMenu(): Promise<void> {
  const t = lspTarget();
  if (!t) return;
  const list = await lspActions(t.b, ['refactor']);
  if (!list) return;
  const ready = list.filter(a => !a.disabled);
  if (!ready.length) {
    toast(list[0]?.disabled ? `Can't refactor here: ${list[0].disabled}` : t.b.ta.selectionStart === t.b.ta.selectionEnd
      ? 'No refactorings here. Select some code to extract it' : 'No refactorings for this selection');
    return;
  }
  const items: CmdPickItem[] = ready
    .map((a, n) => ({ a, n, g: refactorGroup(a.kind) }))
    .sort((x, y) => x.g - y.g || x.n - y.n)
    .map(({ a, g }) => ({
      label: a.title, section: REFACTOR_GROUPS[g]?.[1] ?? 'Other', icon: 'pencil',
      run: () => void runLspAction(t.b, a, n => `${a.title}: ${plural(n, 'change')}`),
    }));
  if (cmdCenters().some(c => c.checkVisibility())) openCmdCenter('', { placeholder: 'Refactor: type to filter', items });
  else popupMenu(innerWidth / 2 - 150, 80, items.map(i => ({ label: i.label, run: i.run })));
}
async function organizeImports(): Promise<void> {
  const t = lspTarget();
  if (!t) return;
  const list = await lspActions(t.b, ['source.organizeImports']);
  if (!list) return;
  const a = list.find(x => !x.disabled && x.kind.startsWith('source.organizeImports')) ?? list.find(x => !x.disabled);
  if (!a) { toast(`The language server for .${extOf(t.b.path)} files can't organize imports`); return; }
  await runLspAction(t.b, a, () => 'Imports organized');
}

commands['go.definition'] = () => { const t = lspTarget(); if (t) void goToDefinition(t.b, t.off); };
commands['go.references'] = () => void findReferences();
commands['go.rename'] = renameSymbol;
commands['go.refactor'] = () => void refactorMenu();
commands['go.organizeImports'] = () => void organizeImports();
commands['go.format'] = () => formatDocument(activeBuf());
commands['go.symbol'] = () => void goToSymbol();
commands['go.signature'] = () => { const t = lspTarget(); if (t) void showSignature(t.b); };
commands['view.toggleTypes'] = () => setTypeHints(!typeHintsOn);
