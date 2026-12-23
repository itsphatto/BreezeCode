/* ================= Opening, tabs & saving ================= */
type Spot = { line: number; col: number; len?: number };
function openFile(path: string, at?: Spot): void {
  void actuallyOpen(path, at);
}
// A session guest opening one of their own files that the host shares too gets the shared one (collab.ts sets this).
let collabOpenHook: ((path: string) => boolean) | null = null;
async function actuallyOpen(path: string, at?: Spot): Promise<void> {
  if (collabOpenHook?.(path)) return;
  const b = await loadBuffer(path);
  if (!b) return;
  if (scmPageOpen) scmEmptyDetail(); // a diff or pull request on the Source Control page covers the editor: the file must show
  if (!openTabs.includes(path)) openTabs.push(path);
  setActive(path);
  if (at && b.ta) {
    const off = offsetOf(b.text, at.line, at.col);
    b.ta.focus();
    b.ta.setSelectionRange(off, off + (at.len ?? 0));
    revealOffset(b, off);
  }
}
// Opens a file on the right side of the split; the left keeps its file (or shows this one too if it had none).
async function openFileInSplit(path: string): Promise<void> {
  const b = await loadBuffer(path);
  if (!b) return;
  if (b.kind !== 'text') {
    // A huge file loaded just for this has no tab to close it: let its engine document go again.
    if (b.big && !openTabs.includes(path)) { closeBig(b); buffers.delete(path); }
    toast('Only text files open in the split view');
    return;
  }
  closeScmPage();
  if (!openTabs.includes(path)) openTabs.push(path);
  if (!active) setActive(path); else renderEditor();
  openSplit(path, true);
  renderTabs();
}
// A session tells the others which file this side is in (collab.ts sets this).
let collabActiveHook: (() => void) | null = null;
function setActive(path: string | null): void {
  const changed = active !== path;
  if (changed && autoSave === 'focus') autoSaveNow();
  if (changed && path) ghostEditor();
  if (changed && typeof closeExplain === 'function') closeExplain(); // an explanation belongs to the file it was asked in
  active = path;
  if (path) noteVisit(path);
  if (changed && path) sfx.play('tab');
  renderTabs(); renderEditor(); renderTree(); saveSession();
  if (changed) collabActiveHook?.();
  if (changed) outlineSoon(0);
  if (changed) queueDiscord();
  if (changed) renderToolStatus();
  if (changed) fadeInEditor();
  if (idePreview.running && path && /\.(html?|css|js|md|markdown)$/i.test(path)) $('#urlText').title = path;
}
// Switching files cross-fades: ghostEditor (just before the switch) leaves an opaque copy of what was on screen where
// it was, and fadeInEditor (just after) fades one layer only, so the two files never show through each other. New
// code is drawn under the copy, which fades away off it; a new image or note sits above the copy and fades in over it.
let editorGhosts: HTMLElement[] = [];
function fadeInEditor(): void {
  const ghosts = editorGhosts;
  editorGhosts = [];
  const gone = () => ghosts.forEach(g => g.remove());
  const b = activeBuf();
  const empty = $('#editorEmpty');
  const over = !empty.classList.contains('hidden') ? [empty] : !ghosts.length && b?.kind === 'text' ? [$('#hl'), $('#gutter')] : [];
  const ease: KeyframeAnimationOptions = { duration: 220, easing: 'ease-out' };
  if (over.length || !ghosts.length) {
    for (const el of over) el.animate([{ opacity: 0 }, { opacity: 1 }], ease);
    setTimeout(gone, 240);
    return;
  }
  for (const g of ghosts) g.animate([{ opacity: 1 }, { opacity: 0 }], { ...ease, fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove());
  setTimeout(gone, 400); // a hidden window pauses animations
}
// A video or an embedded PDF isn't copied (the copy would load it again); the new file just fades in then.
function ghostEditor(): void {
  for (const g of editorGhosts) g.remove(); // a switch made before the last one finished
  editorGhosts = [];
  if (!activeBuf()) return;
  const copy = (src: HTMLElement): HTMLElement => {
    const g = src.cloneNode(true) as HTMLElement;
    g.removeAttribute('id');
    g.classList.remove('enter', 'editor-blur-out');
    g.classList.add('editor-xfade'); // not .editor-ghost: that's the autofill suggestion (autofill.ts)
    g.setAttribute('aria-hidden', 'true');
    return g;
  };
  const ghosts: HTMLElement[] = [];
  const empty = $('#editorEmpty');
  if (!empty.classList.contains('hidden')) {
    if (empty.querySelector('video, iframe, embed, object')) return;
    const g = copy(empty);
    empty.before(g); // under the pane, so a new image or note covers it as it fades in
    ghosts.push(g);
  } else if (activeBuf()?.kind === 'text') {
    const hl = $('#hl'), gut = $('#gutter');
    const h = copy(hl);
    hl.after(h);
    const g = copy(gut); // the gutter is laid out in the editor's row, so its copy is placed over it by hand
    Object.assign(g.style, { position: 'absolute', left: `${gut.offsetLeft}px`, top: `${gut.offsetTop}px`, width: `${gut.offsetWidth}px`, height: `${gut.offsetHeight}px` });
    $('#editor').append(g);
    ghosts.push(h, g);
  }
  editorGhosts = ghosts;
}
const seenTabs = new Set<string>();
// Tabs that share a file name show as much of the folder as tells them apart: src/main.ts, renderer/main.ts.
function tabDir(n: string): string {
  const name = baseName(n);
  const twins = openTabs.filter(p => p !== n && baseName(p) === name);
  if (!twins.length || isUntitled(n)) return '';
  const parts = n.split('/');
  let keep = 2;
  while (keep < parts.length && twins.some(p => `/${p}`.endsWith(`/${parts.slice(-keep).join('/')}`))) keep++;
  return parts.slice(-keep, -1).join('/');
}
/* ----- Back and Forward: the files you have been in, in order (the arrows beside the search, Alt+Left / Right) ----- */
const navStack: string[] = [];
let navAt = -1;
let navRoot = ''; // paths belong to one folder: another folder starts over
function navSync(): void {
  const root = rootInfo?.root ?? '';
  if (root !== navRoot) { navRoot = root; navStack.length = 0; navAt = -1; }
}
function noteVisit(path: string): void {
  navSync();
  if (navStack[navAt] === path) return; // goNav moves navAt first, so going back keeps what is ahead
  navStack.splice(navAt + 1, Infinity, path);
  if (navStack.length > 50) navStack.shift();
  navAt = navStack.length - 1;
}
// With every file closed, or another page over the last one, Back first returns to where you were.
const navTarget = (step: number): number => step < 0 && active !== navStack[navAt] ? navAt : navAt + step;
async function goNav(step: -1 | 1): Promise<void> {
  navSync();
  const to = navTarget(step), path = navStack[to];
  if (!path) return;
  navAt = to;
  await actuallyOpen(path); // a closed file opens again
  // Gone since (deleted, renamed, or an untitled tab that was closed): it drops out of the list.
  if (active !== path) { navStack.splice(to, 1); if (navAt >= to) navAt--; }
  paintNav();
}
function paintNav(): void {
  navSync();
  $<HTMLButtonElement>('#navBack').disabled = !navStack[navTarget(-1)];
  $<HTMLButtonElement>('#navForward').disabled = !navStack[navTarget(1)];
}
$('#navBack').onclick = () => background(goNav(-1));
$('#navForward').onclick = () => background(goNav(1));
// The search pill in the title bar has a red dot while the open file has errors.
function paintSearchErr(): void {
  const bad = !!(active && buffers.get(active)?.diags?.length);
  $('#cmdCenter').classList.toggle('has-err', bad);
  $('#cmdLabel').setAttribute('aria-label', `Search files and commands${bad ? ' (the open file has errors)' : ''}`);
}
function tabHtml(n: string): string {
  const lock = locks[n];
  const b = buffers.get(n);
  const cls = ['tab', n === active ? 'on' : '', isDirty(b) ? 'dirty' : '', b?.diags?.length ? 'has-err' : ''].filter(Boolean).join(' ');
  const dot = lock ? `<span class="dot tint-ink-${lock.agent}" title="${escAttr(`${agentNameOf(lock.agent)} is editing this`)}"></span>` : '';
  const f = gitState.files?.find(x => x.path === n);
  const st = f && statusOf(f);
  const gitTag = st ? `<span class="gst ${st.cls}" title="${st.title}">${st.letter}</span>` : '';
  const nameHtml = fileNameHtml(baseName(n));
  const dir = tabDir(n);
  const dirHtml = dir ? `<span class="tab-dir">${esc(dir)}/</span>` : '';
  const title = isUntitled(n) ? `${baseName(n)} · not saved yet (Ctrl+S to pick where)` : n;
  const note = isUntitled(n) ? '<span class="tab-note">- Not in a Directory</span>' : '';
  return `<div class="${cls}" data-tab="${escAttr(n)}" title="${escAttr(title)}">${dot}<span class="ico">${fileIcon(n)}</span>${dirHtml}<span class="nm">${nameHtml}</span>${note}${gitTag}<span class="x" data-close-tab="1" title="Close (Ctrl+W)">${svgIcon('x', 12)}</span></div>`;
}
function renderTabs(): void {
  paintSearchErr(); // every change of open file or of its errors comes through here
  paintNav();
  // Re-rendering mid-drag would drop the tab being dragged; catch up when it lands.
  if (tabDrag?.moved) { tabDrag.stale = true; return; }
  const tabsEl = $('#tabs');
  // A tab is still folding shut (closeTab): rebuilding now would put it back at full width mid-fold, and a second
  // Ctrl+W, a click or a save during the fold made the strip jump. Only the open tab is marked; the fold's own end
  // rebuilds the strip from the state as it is then.
  if (tabsEl.querySelector('.tab.closing')) {
    for (const t of $$<HTMLElement>('[data-tab]:not(.closing)', tabsEl)) t.classList.toggle('on', t.dataset.tab === active);
    placeTabInk();
    return;
  }
  const hasTabs = openTabs.length > 0;
  let growNew: HTMLElement | null = null;
  tabsEl.classList.toggle('hidden', !hasTabs);
  if (!hasTabs) {
    tabsEl.innerHTML = '';
  } else {
    let runBtn = '';
    let runKind = '';
    if (runnable(active)) {
      runKind = 'run';
      runBtn = `<button class="tab-run${tabRunCompact ? ' compact' : ''}" data-run-file="1" data-kind="run" title="Run File (F5)">${svgIcon('play', 12)}<span>Run</span></button>`;
    } else if (isPage(active)) {
      runKind = 'preview';
      runBtn = `<button class="tab-run tab-preview${tabRunCompact ? ' compact' : ''}" data-preview-file="1" data-kind="preview" title="Preview this page (F5)">${svgIcon('play', 12)}<span>Preview</span></button>`;
    }
    const splitTitle = `${splitPath ? 'Close Split' : 'Split Editor Right'} (Ctrl\\)`;
    const splitBtn = `<button class="icon-btn tab-split" data-split="1">${svgIcon('columns', 14)}</button>`;
    const oldRun = tabsEl.querySelector<HTMLElement>('.tab-run:not(.ghost)');
    // Kind, not title: the tooltip code takes a hovered button's title away, and the button then read as a new one.
    const oldKind = oldRun?.dataset.kind ?? '';
    // The same Run / Preview, and any old one still narrowing shut, stay put rather than being rebuilt: the strip
    // re-renders often (git status, saves), and a fresh button would cut its grow, fold or shrink short.
    const keep = oldRun && oldKind === runKind ? oldRun : null;
    // The split button stays too: rebuilt under the pointer that just clicked it, it replayed its hover bounce.
    const oldSplit = tabsEl.querySelector<HTMLElement>('.tab-split');
    // A tab that looks the same stays as it is; a save or a git change remakes only the tabs it shows on.
    const old = new Map($$<HTMLElement>('[data-tab]', tabsEl).map(t => [t.dataset.tab as string, t]));
    const tabs = openTabs.map(n => {
      const html = tabHtml(n), was = old.get(n);
      if (was && drawnHtml.get(was) === html) return was;
      rowMaker.innerHTML = html;
      const t = rowMaker.content.firstElementChild as HTMLElement;
      drawnHtml.set(t, html);
      if (!seenTabs.has(n)) t.classList.add('enter');
      seenTabs.add(n);
      return t;
    });
    const stay = new Set<Element | null>([...tabs, keep, oldSplit]);
    for (const c of [...tabsEl.children]) if (!stay.has(c) && !c.classList.contains('ghost')) c.remove();
    tabs.forEach((t, i) => { if (tabsEl.children[i] !== t) tabsEl.insertBefore(t, tabsEl.children[i] ?? null); });
    if (!oldSplit) tabsEl.insertAdjacentHTML('beforeend', splitBtn);
    const split = $('.tab-split', tabsEl);
    split.classList.toggle('on', !!splitPath);
    split.title = splitTitle;
    split.setAttribute('aria-label', splitTitle);
    if (!keep) split.insertAdjacentHTML('beforebegin', runBtn);
    // Run / Preview grows open when a file that has one opens, and narrows shut in place when it no longer does.
    const newRun = tabsEl.querySelector<HTMLElement>('.tab-run:not(.ghost)');
    if (oldRun && oldKind !== runKind) narrowAway(tabsEl, oldRun);
    if (newRun && oldKind !== runKind) growNew = newRun;
  }
  // Run / Preview first: hiding it widens the tabs, so the line under the open tab is placed after.
  fitTabRunBtn();
  if (growNew) growTabRun(growNew); // after the fit, so it grows to its folded or unfolded size
  placeTabInk();
  markCutTabNames();
  if (!idePreview.running) renderPreviewEmpty();
  renderSplit();
}
// Run / Preview is sticky at the right edge, so on a narrow editor it would cover the file name. Tabs shrink to make
// room for it; once they can't shrink any more, it folds to just its play icon (its tooltip still names it), its
// label sliding away. The state outlives re-renders, so switching tabs doesn't replay the fold.
let tabRunCompact = false;
function fitTabRunBtn(): void {
  const tabs = $('#tabs');
  const btn = tabs.querySelector<HTMLElement>('.tab-run:not(.ghost)');
  if (!btn) return;
  // Measured with an unfolded stand-in in the button's place. Unfolding the live button to measure would cancel its
  // fold every frame of a window or panel resize (this runs on each one), and the fold would snap instead of animate.
  const probe = btn.cloneNode(true) as HTMLElement;
  probe.classList.remove('compact');
  probe.classList.add('probe');
  btn.style.position = 'absolute'; btn.style.visibility = 'hidden'; // out of the flow; its transitions keep running
  btn.after(probe);
  tabs.classList.add('measuring');
  const compact = tabs.scrollWidth > tabs.clientWidth + 1;
  tabs.classList.remove('measuring');
  probe.remove();
  btn.style.position = ''; btn.style.visibility = '';
  if (compact === tabRunCompact) return;
  tabRunCompact = compact;
  btn.classList.toggle('compact', compact);
  followTabRunFold();
}
// Grow, not pop: the button's width opens from nothing (or closes to nothing) and the tabs beside it make room as it
// does, with no scaling or overshoot.
// An even ease-in-out: a strong ease-out opened most of the width in the first frame, so the grow read as a pop.
const TAB_RUN_GROW = { duration: 480, easing: SPRING };
function tabRunBox(btn: HTMLElement): Keyframe {
  const cs = getComputedStyle(btn);
  return { width: `${btn.getBoundingClientRect().width}px`, paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, borderLeftWidth: cs.borderLeftWidth, borderRightWidth: cs.borderRightWidth };
}
// No margin here: the auto margin that pushes the button right must stay live, or a strip that changes mid-animation
// leaves the button where it was measured and it snaps when the animation ends.
const TAB_RUN_SHUT: Keyframe = { width: '0px', paddingLeft: '0px', paddingRight: '0px', borderLeftWidth: '0px', borderRightWidth: '0px' };
function growTabRun(btn: HTMLElement): void {
  const open = tabRunBox(btn);
  btn.animate([{ ...TAB_RUN_SHUT, overflow: 'hidden', boxSizing: 'border-box' }, { ...open, overflow: 'hidden', boxSizing: 'border-box' }], TAB_RUN_GROW);
  followTabRunFold();
}
// The old button stays in the strip, in its place before the split button, and narrows shut.
function narrowAway(strip: HTMLElement, btn: HTMLElement): void {
  btn.setAttribute('aria-hidden', 'true');
  btn.removeAttribute('data-run-file'); btn.removeAttribute('data-preview-file');
  btn.classList.add('ghost'); // still styled as the button, but skipped wherever the live one is looked up
  btn.style.pointerEvents = 'none';
  strip.insertBefore(btn, strip.querySelector('.tab-split'));
  const out = btn.animate([{ ...tabRunBox(btn), overflow: 'hidden', boxSizing: 'border-box' }, { ...TAB_RUN_SHUT, overflow: 'hidden', boxSizing: 'border-box' }], { ...TAB_RUN_GROW, fill: 'forwards' });
  out.onfinish = () => { btn.remove(); placeTabInk(true); };
  setTimeout(() => { btn.remove(); placeTabInk(true); }, 560); // a hidden window runs no animations
  followTabRunFold();
}
// While the button folds or unfolds the tabs beside it resize, so the line under the open tab follows each frame.
function followTabRunFold(): void {
  const until = performance.now() + 400;
  const step = () => { placeTabInk(true); markCutTabNames(); if (performance.now() < until) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
// Resizing the window or a panel squeezes the tabs, so the line under the open one follows at once (no glide).
// Not while another page hides the strip: with no width to measure, Run would unfold there and fold again, frame by
// frame, as the editor comes back.
const fitTabs = () => { if (!$('#tabs').clientWidth) return; fitTabRunBtn(); placeTabInk(true); markCutTabNames(); };
new ResizeObserver(() => { if (!sashDragging()) fitTabs(); }).observe($('#tabs'));
addEventListener('sashdragend', fitTabs);
// A squeezed tab name is clipped with a fade rather than an ellipsis: an ellipsis drops whole letters, leaving a gap
// before the extension that jumps about as the strip is resized. Only names that don't fit get the fade.
function markCutTabNames(): void {
  // Every width is read before any class changes: toggling between reads forced a fresh layout per tab.
  const names = $$<HTMLElement>('#tabs .tab .nm-base');
  const cut = names.map(b => b.scrollWidth > b.clientWidth + 0.5);
  names.forEach((b, i) => b.classList.toggle('cut', cut[i]));
}
// The blue line under the open tab is one element that glides from the last tab to the new one.
// Tabs are re-rendered, so the line restarts from where it was drawn last and then moves.
let inkAt: { x: number; y: number; w: number } | null = null;
function placeTabInk(instant = false): void {
  const tabs = $('#tabs');
  const on = tabs.querySelector<HTMLElement>('.tab.on');
  const old = tabs.querySelector<HTMLElement>('.tab-ink');
  if (!on) { old?.remove(); inkAt = null; return; }
  const ink = old ?? tabs.appendChild(Object.assign(document.createElement('span'), { className: 'tab-ink' }));
  const next = { x: on.offsetLeft + 10, y: on.offsetTop + on.offsetHeight - 1, w: Math.max(0, on.offsetWidth - 20) };
  const draw = (p: { x: number; y: number; w: number }) => { ink.style.transform = `translate(${p.x}px, ${p.y}px)`; ink.style.width = `${p.w}px`; };
  if (instant) {
    ink.style.transition = 'none';
    draw(next);
    const _reflow = ink.offsetWidth;
    ink.style.transition = '';
    inkAt = next;
    return;
  }
  if (inkAt) {
    ink.style.transition = 'none';
    draw(inkAt);
    const _reflow = ink.offsetWidth; // commit the old spot so the move animates
    ink.style.transition = '';
  }
  draw(next);
  inkAt = next;
}
// A new tab grows in; the line follows its final width once it has.
$('#tabs').addEventListener('animationend', e => { if ((e.target as HTMLElement).classList.contains('tab')) { (e.target as HTMLElement).classList.remove('enter'); placeTabInk(); markCutTabNames(); } });
$('#tabs').addEventListener('click', e => {
  if ((e.target as HTMLElement).closest('[data-run-file]')) { run('run.file'); return; }
  if ((e.target as HTMLElement).closest('[data-preview-file]')) { if (active) { void startPreview(active); } return; }
  if ((e.target as HTMLElement).closest('[data-split]')) { run('view.splitEditor'); return; }
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (!tab || justDragged) return;
  const p = tab.dataset.tab as string;
  if ((e.target as HTMLElement).closest('[data-close-tab]')) closeTab(p); else setActive(p);
});
$('#tabs').addEventListener('wheel', e => {
  const t = e.currentTarget as HTMLElement;
  if (!e.deltaX && e.deltaY) { t.scrollLeft += e.deltaY; e.preventDefault(); }
}, { passive: false });
$('#tabs').addEventListener('auxclick', e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (tab && e.button === 1) closeTab(tab.dataset.tab as string);
});

// Closing tabs: the blue line glides straight to the tab that will be open once they have folded away, the same
// slide as picking a tab, instead of vanishing and reappearing. Call before the closing tabs start to shrink.
function slideInkOnClose(closing: string[]): void {
  const tabs = $('#tabs');
  const ink = tabs.querySelector<HTMLElement>('.tab-ink');
  const tabEl = (p: string | null) => (p ? tabs.querySelector<HTMLElement>(`[data-tab="${CSS.escape(p)}"]`) : null);
  // The tab that ends up open, picked the way dropTab picks it.
  const left = [...openTabs];
  let next = active;
  for (const p of closing) {
    const i = left.indexOf(p);
    if (i === -1) continue;
    left.splice(i, 1);
    if (next === p) next = left[Math.min(i, left.length - 1)] ?? null;
  }
  const target = tabEl(next);
  if (!ink || !target || closing.includes(next as string)) return;
  // Tabs to its left that close slide it over by their width plus the gap after them.
  let shift = 0;
  for (const p of closing) {
    const c = tabEl(p);
    if (!c || c.offsetLeft >= target.offsetLeft) continue;
    const after = c.nextElementSibling as HTMLElement | null;
    shift += after?.classList.contains('tab') ? after.offsetLeft - c.offsetLeft : c.offsetWidth;
  }
  const to = { x: target.offsetLeft - shift + 10, y: target.offsetTop + target.offsetHeight - 1, w: Math.max(0, target.offsetWidth - 20) };
  ink.style.transform = `translate(${to.x}px, ${to.y}px)`;
  ink.style.width = `${to.w}px`;
  inkAt = to; // the redraw after the close starts from here, so the line doesn't jump back
  for (const p of closing) tabEl(p)?.classList.remove('on');
  target.classList.add('on');
}
// Closing tabs are dropped once they have folded shut (their width transition, .tab.closing), not at a fixed time:
// a timer shorter than the fold rebuilt the strip mid-fold, and the tabs beside it snapped the last third of the way.
// The timer stays for a fold that never runs (a hidden window, or the power saver ending transitions at once).
function afterTabsFold(els: HTMLElement[], done: () => void): void {
  let fired = false;
  const go = () => { if (fired) return; fired = true; done(); };
  for (const el of els) el.addEventListener('transitionend', e => { if (e.target === el && e.propertyName === 'width') go(); });
  setTimeout(go, 340);
}
// The explorer and the saved session catch up once the tab is gone, in an idle moment rather than the closing frame.
function catchUpAfterClose(): void {
  requestIdleCallback(() => { renderTree(); saveSession(); }, { timeout: 300 });
}
/* ----- Reopen Closed Editor: the files closed here, last first, each back in its place in the strip ----- */
let closedTabs: { path: string; at: number }[] = [];
function noteClosed(paths: string[]): void {
  closedTabs.push(...paths.filter(p => openTabs.includes(p) && !isUntitled(p)).map(path => ({ path, at: openTabs.indexOf(path) })));
  closedTabs = closedTabs.slice(-30);
}
const lastClosed = () => [...closedTabs].reverse().find(c => !openTabs.includes(c.path));
async function reopenClosed(): Promise<void> {
  const c = lastClosed();
  if (!c) return;
  closedTabs = closedTabs.slice(0, closedTabs.lastIndexOf(c));
  await actuallyOpen(c.path);
  const i = openTabs.indexOf(c.path);
  if (i < 0) return; // deleted since: opening it said so
  openTabs.splice(i, 1);
  openTabs.splice(c.at, 0, c.path);
  renderTabs(); saveSession();
}
// Closes several tabs at once, asking once about any unsaved ones.
function closeTabs(paths: string[]): void {
  const dirty = paths.map(p => buffers.get(p)).filter((b): b is EditorBuffer => isDirty(b));
  const finish = () => {
    noteClosed(paths);
    const tabEls = paths.map(p => $(`#tabs [data-tab="${CSS.escape(p)}"]`)).filter((el): el is HTMLElement => !!el);
    const isClosingAll = paths.length >= openTabs.length;
    if (tabEls.length) {
      if (!isClosingAll) slideInkOnClose(paths);
      tabEls.forEach(el => {
        if (el.classList.contains('closing')) return;
        const w = el.getBoundingClientRect().width;
        el.style.width = `${w}px`;
        el.style.maxWidth = `${w}px`;
        const _reflow = el.offsetWidth;
        el.classList.add('closing');
      });
      if (isClosingAll) {
        const ink = $('#tabs .tab-ink');
        if (ink) {
          ink.style.opacity = '0';
          ink.style.transition = 'opacity .12s ease-out';
        }
        $$('#editor .gutter, #editor .code').forEach(el => el.classList.add('editor-blur-out'));
        const empty = $('#editorEmpty');
        if (empty && !empty.classList.contains('hidden')) empty.classList.add('editor-blur-out');
      }
      afterTabsFold(tabEls, () => {
        $$('#editor .gutter, #editor .code, #editorEmpty').forEach(el => el.classList.remove('editor-blur-out'));
        const switching = !isClosingAll && !!active && paths.includes(active);
        if (switching) ghostEditor();
        for (const el of tabEls) el.remove(); // folded shut: gone before the rebuild (renderTabs waits while any is closing)
        for (const p of paths) dropTab(p);
        renderTabs(); renderEditor();
        if (switching) fadeInEditor();
        catchUpAfterClose();
      });
    } else {
      for (const p of paths) dropTab(p);
      renderTabs(); renderEditor(); renderTree(); saveSession();
    }
  };
  if (!dirty.length) { finish(); return; }
  openModal(`<h3>Save changes to ${plural(dirty.length, 'file')}?</h3><p class="sub">${dirty.map(b => esc(shownPath(b.path))).join('<br>')}</p>
    <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn" id="tabsDontSave">Don't Save</button><button class="btn btn-primary" id="tabsSave">Save</button></div>`, m => {
    $('#tabsDontSave', m).onclick = () => { closeModal(); finish(); };
    $('#tabsSave', m).onclick = () => {
      closeModal();
      background(saveBuffers(dirty).then(ok => { if (ok) finish(); }));
    };
  });
}
// Shows a file in the explorer, opening the folders above it.
function revealInTree(p: string): void {
  for (let d = dirName(p); d; d = dirName(d)) expanded.add(d);
  showView('files', true);
  background(refreshTree().then(() => scrollTreeTo(p)));
}
// Right-clicking a tab: close it, the others, the ones to its right, the saved ones or all of them.
$('#tabs').addEventListener('contextmenu', e => {
  const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
  if (!tab) return;
  e.preventDefault();
  const p = tab.dataset.tab as string;
  const others = openTabs.filter(x => x !== p);
  const right = openTabs.slice(openTabs.indexOf(p) + 1);
  const saved = openTabs.filter(x => !isDirty(buffers.get(x)));
  popupMenu(e.clientX, e.clientY, [
    { label: 'Close', key: 'Ctrl+W', run: () => closeTab(p) },
    { label: 'Close Other Tabs', enabled: () => others.length > 0, run: () => closeTabs(others) },
    { label: 'Close Tabs to the Right', enabled: () => right.length > 0, run: () => closeTabs(right) },
    { label: 'Close Saved Tabs', enabled: () => saved.length > 0, run: () => closeTabs(saved) },
    { label: 'Close All Tabs', run: () => closeTabs([...openTabs]) },
    { label: 'Reopen Closed Editor', key: keyOf('file.reopenEditor') || undefined, enabled: () => !!lastClosed(), run: () => run('file.reopenEditor') },
    { sep: true },
    { label: 'Open in Split Right', enabled: () => buffers.get(p)?.kind === 'text', run: () => { openSplit(p, true); renderTabs(); } },
    { sep: true },
    { label: 'Copy Relative Path', enabled: () => !isUntitled(p), run: () => background(navigator.clipboard.writeText(p).then(() => toast('Path copied'))) },
    { label: 'Reveal in Explorer', enabled: () => !isUntitled(p), run: () => revealInTree(p) },
  ]);
});

/* ----- Dragging tabs to reorder them ----- */
// The dragged tab follows the pointer; once its middle passes a neighbour's middle the two swap,
// and the neighbour slides into its new place.
interface TabDrag { el: HTMLElement; path: string; startX: number; moved: boolean; stale: boolean; }
let tabDrag: TabDrag | null = null;
let justDragged = false;
const middle = (el: Element) => { const r = el.getBoundingClientRect(); return r.left + r.width / 2; };
function slideFrom(el: Element, fromLeft: number): void {
  const dx = fromLeft - el.getBoundingClientRect().left;
  if (dx) el.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 240, easing: SPRING });
}
// Moves `other` to the far side of the dragged tab, keeping the dragged tab under the pointer.
function swapTab(d: TabDrag, other: Element, clientX: number): void {
  const before = d.el.offsetLeft, otherLeft = other.getBoundingClientRect().left;
  if (other === d.el.nextElementSibling) d.el.before(other); else d.el.after(other);
  d.startX += d.el.offsetLeft - before;
  d.el.style.transform = `translateX(${clientX - d.startX}px)`;
  slideFrom(other, otherLeft);
}
function dragTabMove(e: PointerEvent): void {
  const d = tabDrag;
  if (!d) return;
  const dx = e.clientX - d.startX;
  if (!d.moved && Math.abs(dx) < 5) return;
  if (!d.moved) { d.moved = true; d.el.classList.add('dragging'); $('#tabs').classList.add('drag-active'); }
  d.el.style.transform = `translateX(${dx}px)`;
  const mid = middle(d.el);
  const next = d.el.nextElementSibling, prev = d.el.previousElementSibling;
  if (next && mid > middle(next)) swapTab(d, next, e.clientX);
  else if (prev && mid < middle(prev)) swapTab(d, prev, e.clientX);
}
function dragTabEnd(e: PointerEvent): void {
  removeEventListener('pointermove', dragTabMove);
  removeEventListener('pointerup', dragTabEnd);
  const d = tabDrag;
  tabDrag = null;
  if (!d?.moved) return;
  // The click that follows a drag must not activate or close anything.
  justDragged = true;
  setTimeout(() => { justDragged = false; }, 0);
  $('#tabs').classList.remove('drag-active');
  forgetRow(d.el); // drawn afresh, without the drag's classes and place
  openTabs = $$('#tabs [data-tab]').map(t => t.dataset.tab as string);
  const rest = e.clientX - d.startX;
  setActive(d.path);
  const landed = $$('#tabs [data-tab]').find(t => t.dataset.tab === d.path);
  if (landed && rest) landed.animate([{ transform: `translateX(${rest}px)` }, { transform: 'none' }], { duration: 240, easing: SPRING });

  const dropEl = document.elementFromPoint(e.clientX, e.clientY);
  if (dropEl?.closest('#agents')) {
    void attachPathToAgent(d.path, false, SURFACES.ide);
  }
}
$('#tabs').addEventListener('pointerdown', e => {
  const t = e.target as HTMLElement;
  const el = t.closest<HTMLElement>('[data-tab]');
  if (!el || e.button !== 0 || t.closest('[data-close-tab]')) return;
  tabDrag = { el, path: el.dataset.tab as string, startX: e.clientX, moved: false, stale: false };
  addEventListener('pointermove', dragTabMove);
  addEventListener('pointerup', dragTabEnd);
});

function dropTab(path: string): void {
  const i = openTabs.indexOf(path);
  if (i === -1) return;
  openTabs.splice(i, 1);
  buffers.get(path)?.ta?.remove();
  const gone = buffers.get(path);
  if (gone?.big) closeBig(gone);
  if (gone?.doc != null) docClose(gone);
  buffers.delete(path);
  lspClosed(path);
  nbClosed(path);
  dfClosed(path);
  if (active === path) active = openTabs[Math.min(i, openTabs.length - 1)] ?? null;
  if (gone?.diags?.length) renderTree(); // its red dot (and its folders') goes with it
}
function closeTab(path: string): void {
  const b = buffers.get(path);
  const finish = () => {
    const tabEl = $(`#tabs [data-tab="${CSS.escape(path)}"]`);
    // Tabs closed a moment ago are still folding (and still in openTabs until they have): they don't count as open,
    // so a quick second Ctrl+W neither opens one of them next nor misses that this is the last tab.
    const folding = new Set($$<HTMLElement>('#tabs .tab.closing').map(el => el.dataset.tab as string));
    const staying = openTabs.filter(p => p !== path && !folding.has(p));
    const isLastTab = !staying.length;
    if (!tabEl?.classList.contains('closing')) sfx.play('remove');
    if (!tabEl?.classList.contains('closing')) noteClosed([path]);
    if (tabEl) {
      if (tabEl.classList.contains('closing')) return;
      if (!isLastTab) slideInkOnClose([...folding, path]);
      const w = tabEl.getBoundingClientRect().width;
      tabEl.style.width = `${w}px`;
      tabEl.style.maxWidth = `${w}px`;
      const _reflow = tabEl.offsetWidth;
      tabEl.classList.add('closing');
      // The next file shows (and fades in) right away; the tab itself folds away meanwhile.
      const drawnNow = !isLastTab && active === path;
      if (drawnNow) {
        const i = openTabs.indexOf(path);
        ghostEditor();
        const after = openTabs.slice(i + 1).find(p => !folding.has(p));
        active = after ?? openTabs.slice(0, i).reverse().find(p => !folding.has(p)) ?? null;
        renderEditor();
        fadeInEditor();
      }
      if (isLastTab) {
        const ink = $('#tabs .tab-ink');
        if (ink) {
          ink.style.opacity = '0';
          ink.style.transition = 'opacity .12s ease-out';
        }
        $$('#editor .gutter, #editor .code').forEach(el => el.classList.add('editor-blur-out'));
        const empty = $('#editorEmpty');
        if (empty && !empty.classList.contains('hidden')) empty.classList.add('editor-blur-out');
      }
      afterTabsFold([tabEl], () => {
        $$('#editor .gutter, #editor .code, #editorEmpty').forEach(el => el.classList.remove('editor-blur-out'));
        // Drawn when the tab was clicked: not again now (unless closing it changed what shows).
        const was = active;
        tabEl.remove(); // folded shut: gone before the rebuild, which waits while any tab is still closing
        dropTab(path);
        renderTabs();
        if (!drawnNow || active !== was) renderEditor();
        catchUpAfterClose();
      });
    } else {
      const wasActive = active === path;
      if (wasActive) ghostEditor();
      dropTab(path);
      renderTabs(); renderEditor(); renderTree(); saveSession();
      if (wasActive) fadeInEditor();
    }
  };
  if (!isDirty(b)) { finish(); return; }
  openModal(`<h3>Save changes to ${esc(baseName(path))}?</h3><p class="sub">Your changes will be lost if you don't save them.</p>
    <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn" id="dontSave">Don't Save</button><button class="btn btn-primary" id="doSave">Save</button></div>`, m => {
    $('#dontSave', m).onclick = () => { closeModal(); finish(); };
    $('#doSave', m).onclick = () => { closeModal(); background(saveFile(path).then(ok => { if (ok) finish(); })); };
  });
}
async function saveFile(path: string | null = active): Promise<boolean> {
  const b = path ? buffers.get(path) : undefined;
  if (b?.big) return saveBig(b);
  if (b?.kind !== 'text') return false;
  if (collabSave(b)) return true; // a session guest's file: the host saves it
  nbFlush(b);
  dfFlush(b);
  if (b.untitled) return saveUntitled(b);
  if (b.disk != null) {
    const choice = await askDiskConflict(b);
    if (choice === 'reload') { loadDiskVersion(b); return false; }
    if (choice !== 'overwrite') return false;
  }
  let text: string;
  try {
    // No document yet (an agent's draft, or one the engine dropped): the file is made if it isn't there, opened in
    // the engine (which reads what it holds now) and brought to this text, then saved through it.
    if (!b.doc && !b.docSkip && !engineOff) {
      try { await api.fs.createFile(b.path); } catch (e) { if (!/EEXIST/.test(errMsg(e))) throw e; }
      if (!b.doc) await docOpen(b, null);
    }
    // Through the engine, or the old way without a document; either way the text the file now holds, which is what
    // counts as saved (typing during the save may have moved b.text on from when it began).
    text = await docSave(b);
  } catch (e) { toastError(`Couldn't save ${baseName(b.path)}: ${errMsg(e)}`); return false; }
  b.saved = text;
  b.disk = undefined;
  renderTabs(); renderTree(); flushSession();
  if (idePreview.running) autoReloadPreview(b.path);
  return true;
}
// An untitled file has nowhere to go yet, so saving it (or running it) asks where first, in the Windows Save dialog
// with its name filled in. The saved file then takes the untitled tab's place, caret and all; saved outside the open
// folder, its own folder opens as the project, as when a file is opened from Explorer.
async function saveUntitled(b: EditorBuffer): Promise<boolean> {
  const name = baseName(b.path);
  toast(`Choose where to save ${name}`);
  const text = b.eol === '\r\n' ? b.text.replaceAll('\n', '\r\n') : b.text;
  let r: LaunchInfo | null;
  try { r = await api.fs.newFile(name, text); } catch (e) { toastError(`Couldn't save ${name}: ${errMsg(e)}`); return false; }
  if (!r?.open) return false;
  const at = openTabs.indexOf(b.path);
  const caret = b.ta ? [b.ta.selectionStart, b.ta.selectionEnd] : [0, 0];
  dropTab(b.path);
  if (rootInfo?.root !== r.root) await loadWorkspace(r);
  else await refreshTree();
  const file = r.open;
  // A tab for this file that was already open shows the old text: the saved one replaces it.
  if (buffers.has(file)) dropTab(file);
  await actuallyOpen(file);
  const i = openTabs.indexOf(file);
  if (at >= 0 && i >= 0 && at < openTabs.length) { openTabs.splice(i, 1); openTabs.splice(at, 0, file); renderTabs(); }
  const nb = buffers.get(file);
  if (nb?.ta) { nb.ta.focus(); nb.ta.setSelectionRange(caret[0], caret[1]); }
  saveSession();
  toast(`Saved ${file}`);
  return true;
}
// The file changed on disk while it had unsaved edits: keep this version, or take the one on disk.
function askDiskConflict(b: EditorBuffer): Promise<'overwrite' | 'reload' | null> {
  return new Promise(resolve => {
    let picked: 'overwrite' | 'reload' | null = null;
    openModal(`<h3>${esc(baseName(b.path))} changed on disk</h3><p class="sub">Something else changed this file after you started editing it. Saving now replaces that change with yours.</p><div class="row end"><button class="btn" data-close>Cancel</button><button class="btn" id="diskReload">Use disk version</button><button class="btn btn-primary" id="diskOverwrite">Overwrite</button></div>`,
      m => {
        $('#diskReload', m).onclick = () => { picked = 'reload'; closeModal(); };
        $('#diskOverwrite', m).onclick = () => { picked = 'overwrite'; closeModal(); };
      },
      () => resolve(picked));
  });
}
// Drops the unsaved edits for the text on disk (undo brings them back).
function loadDiskVersion(b: EditorBuffer): void {
  if (b.disk == null) return;
  remember(b, 'reload');
  const before = b.text;
  b.text = b.saved = b.disk;
  docSync(b, before, b.text);
  b.disk = undefined;
  if (b.ta) { const s = Math.min(b.ta.selectionStart, b.text.length); b.ta.value = b.text; b.ta.setSelectionRange(s, s); }
  if (b.path === active) renderCode();
  renderTabs(); renderTree(); flushSession();
  scheduleLint(b, 0);
}
// Saves several buffers; true when every one was saved. Files changed on disk ask in turn, so their questions
// don't replace one another.
async function saveBuffers(list: EditorBuffer[]): Promise<boolean> {
  const asks = (b: EditorBuffer) => b.disk != null || !!b.big?.changedOnDisk;
  const saved = await Promise.all(list.filter(b => !asks(b)).map(b => saveFile(b.path)));
  for (const b of list.filter(asks)) saved.push(await saveFile(b.path));
  return saved.every(Boolean);
}
/* ----- Auto save (Settings → General) ----- */
// 'delay' saves a second after typing stops; 'focus' saves when the window loses focus or another tab is picked.
// Both also save on leaving the window. Untitled files (nowhere to go yet), files changed on disk (that needs a
// choice) and files an agent is editing are left for a manual save.
type AutoSave = 'off' | 'delay' | 'focus';
const AUTO_SAVE_MODES: AutoSave[] = ['off', 'delay', 'focus'];
const AUTO_SAVE_MS = 1000;
const savedAutoSave = store.get<string>('breeze.autoSave', 'delay');
let autoSave: AutoSave = AUTO_SAVE_MODES.find(m => m === savedAutoSave) ?? 'delay';
let autoSaveTimer: TimeoutId | undefined;
function setAutoSave(mode: AutoSave): void {
  autoSave = mode;
  store.set('breeze.autoSave', mode);
  clearTimeout(autoSaveTimer);
  if (mode !== 'off') autoSaveNow();
}
// Huge files never auto-save (each save writes the whole file); the engine's crash journal keeps their edits.
const autoSavable = (b: EditorBuffer) => isDirty(b) && !b.untitled && b.disk == null && !b.big && !locks[b.path];
function autoSaveNow(): void {
  clearTimeout(autoSaveTimer);
  if (autoSave === 'off') return;
  const list = [...buffers.values()].filter(autoSavable);
  if (list.length) background(saveBuffers(list));
}
// Called on every edit.
function autoSaveSoon(): void {
  if (autoSave !== 'delay') return;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(autoSaveNow, AUTO_SAVE_MS);
}
window.addEventListener('blur', autoSaveNow);

async function saveAll(): Promise<boolean> {
  const dirty = [...buffers.values()].filter(isDirty);
  const ok = await saveBuffers(dirty);
  const n = dirty.filter(b => !isDirty(b)).length;
  if (n) toast(`Saved ${plural(n, 'file')}`);
  return ok;
}

