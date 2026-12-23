/* ================= Layout: resizable, collapsible panels ================= */
// termDock: the IDE's terminal under the editor ('bottom') or beside it as a side bar ('side', termW wide).
interface Layout { side: number; agents: number; term: number; termW: number; termDock: 'bottom' | 'side'; preview: number; scmLeft: number; sideOpen: boolean; agentsOpen: boolean; termOpen: boolean; previewOpen: boolean; view: string; }
type SashKind = 'side' | 'agents' | 'preview' | 'term' | 'scm';
const DEFAULT_LAYOUT: Layout = { side: 240, agents: 340, term: 200, termW: 420, termDock: 'bottom', preview: 460, scmLeft: 320, sideOpen: true, agentsOpen: false, termOpen: false, previewOpen: false, view: 'files' }; // a first launch shows the file explorer and the editor only
const layout: Layout = { ...DEFAULT_LAYOUT, ...store.get<Partial<Layout>>('breeze.layout', {}) };
// The terminal's own window while it is popped out (popOutTerminal, below).
let termPopup: Window | null = null;
function termPopped(): boolean { return !!termPopup && !termPopup.closed; }
// One terminal panel, at home in the IDE. A popped-out one comes back here, keeping its sessions and what they've printed.
const termHome = $('#terminal').parentElement as HTMLElement;
function terminalTo(parent: HTMLElement): void {
  const t = $('#terminal');
  if (t.parentElement === parent || termPopped()) return; // a popped-out terminal stays in its window until it closes
  parent.append(t);
  // It arrives closed and laid out, so opening slides it in even if it was open where it came from.
  t.classList.remove('open');
  void t.offsetWidth;
}
function terminalBack(): void {
  if ($('#terminal').parentElement === termHome || termPopped()) return;
  terminalTo(termHome);
  applyLayout();
}
const terminalHere = () => terminalTo(termHome);
// Sets a layout variable only when its value changes: writing one, even unchanged, has the browser restyle everything
// that inherits it, and applyLayout runs every frame of a sash drag.
function setVar(el: HTMLElement, name: string, value: string): void {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}
// save: false while a sash is being dragged, so the layout is written to storage once, when the drag ends.
function applyLayout(save: unknown = true): void {
  endCardSlide(); // a window resize or a sash drag mid-slide takes over from it
  const main = $('#main'), work = $('#work'), t = $('#terminal');
  if (!layout.previewOpen && document.fullscreenElement) void document.exitFullscreen(); // a closed preview can't stay fullscreen
  // On a narrow window the side bar and agents panel shrink together so the editor keeps 300px; the saved widths
  // stay in `layout` and come back as the window widens. 50: the activity bar and the window-edge gap.
  const sideW = layout.sideOpen ? layout.side : 0, agentsW = layout.agentsOpen ? layout.agents : 0;
  const fit = Math.min(1, Math.max(0, innerWidth - 50 - 300) / (sideW + agentsW || 1));
  setVar(main, '--side-w', `${Math.round(sideW * fit)}px`);
  setVar(main, '--agents-w', `${Math.round(agentsW * fit)}px`);
  // The Source Control page's left column (prs.ts); the editor beside it is pushed over by as much. A layout saved
  // before it existed has no scmLeft.
  setVar(main, '--scm-left', `${clamp(layout.scmLeft, 240, 560)}px`);
  main.classList.toggle('no-side', !layout.sideOpen);
  main.classList.toggle('no-agents', !layout.agentsOpen);
  // The work area is hidden while the Source Control page shows a diff or pull request, so it has no width to size the
  // preview from; it's sized again once it shows (an unclamped width left in it would squeeze the editor out).
  if (!main.classList.contains('scm-detail-on')) {
    const maxPreview = work.clientWidth ? work.clientWidth - 220 : layout.preview;
    // The inline width beats the .no-preview rule, so a closed preview has to be zeroed here or its column stays as a blank gap.
    setVar(work, '--preview-w',layout.previewOpen ? `${clamp(layout.preview, 220, Math.max(220, maxPreview))}px` : '0px');
    work.classList.toggle('no-preview', !layout.previewOpen);
  }
  setVar(t, '--term-h', `${clamp(layout.term, 80, Math.max(80, innerHeight - 220))}px`);
  termHome.classList.toggle('term-side', layout.termDock === 'side');
  setVar(termHome, '--term-w',`${clamp(layout.termW, 260, Math.max(260, innerWidth - 560))}px`);
  t.classList.toggle('open', layout.termOpen || termPopped());
  // Beside the editor it points right, the way the panel folds away; below it, down when open.
  void setIcon($('#termTitle'), layout.termOpen && !(layout.termDock === 'side' && t.parentElement === termHome) ? 'chevronDown' : 'chevronRight');
  const icon = (id: string, sym: string, on: boolean) => $(`#${id} use`).setAttribute('href', `#i-${sym}${on ? '-on' : ''}`);
  icon('tglSide', 'left', layout.sideOpen); icon('tglTerm', 'bottom', layout.termOpen); icon('tglAgents', 'right', layout.agentsOpen);
  if (save !== false) store.set('breeze.layout', layout);
  syncScroll();
  updateActIndicator();
  setTimeout(placeSashes); // after this script has set the sash layer up
}
/* ----- Panels opening and closing ----- */
// The new layout is applied at once, then every card slides from where it was by a transform and a clip, at the larger
// of its two sizes. So what's inside is laid out once or twice, not on each frame: easing the columns themselves laid the
// editor, the chat and the terminal out again every time.
type CardBox = [x: number, y: number, w: number, h: number];
interface CardSlide { el: HTMLElement; from: CardBox; to: CardBox; anim: Animation }
const CARD_SLIDE: KeyframeAnimationOptions = { duration: 420, easing: 'cubic-bezier(.32, .72, 0, 1)', fill: 'both' };
let cardSlides: CardSlide[] = [];
let cardSlideTimer: TimeoutId | undefined;
const layoutSliding = (): boolean => cardSlides.length > 0;
const cardBox = (el: HTMLElement): CardBox => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; };
function endCardSlide(): void {
  clearTimeout(cardSlideTimer);
  if (!cardSlides.length) return;
  for (const { el, anim } of cardSlides) {
    anim.cancel();
    el.classList.remove('sliding', 'shutting');
    Object.assign(el.style, { width: '', height: '', marginBottom: '' });
  }
  cardSlides = [];
  setTimeout(placeSashes);
}
function applyLayoutAnimated(): void {
  // Where each card is seen now; one still sliding is part of the way there.
  const was = new Map($$<HTMLElement>('#sidebar, #editorPane, #previewPane:not(.full), #agents, #terminal').map(el => {
    const s = cardSlides.find(c => c.el === el), p = s?.anim.effect?.getComputedTiming().progress ?? 1;
    return [el, s ? s.from.map((v, i) => v + (s.to[i] - v) * p) as CardBox : cardBox(el)];
  }));
  applyLayout();
  if (powerSaver() || stillMotion()) return;
  const moved = [...was].map(([el, from]) => ({ el, from, to: cardBox(el) }))
    .filter(c => c.el.getClientRects().length && Math.max(c.from[2], c.to[2]) > 1 && c.from.some((v, i) => Math.abs(v - c.to[i]) > 1));
  const size = moved.map(({ from, to }) => [Math.max(from[2], to[2]), Math.max(from[3], to[3])]);
  moved.forEach(({ el, to }, i) => {
    const [w, h] = size[i];
    el.classList.add('sliding'); // shown while it closes (breeze.css)
    if (h - to[3] > 1 || !to[2]) el.classList.add('shutting');
    if (w - to[2] > 1) el.style.width = `${w}px`;
    if (h - to[3] > 1) Object.assign(el.style, { height: `${h}px`, marginBottom: `${to[3] - h}px` }); // its row keeps its new height
  });
  const placed = moved.map(c => cardBox(c.el));
  cardSlides = moved.map(({ el, from, to }, i) => {
    const at = ([x, y, w, h]: CardBox): Keyframe => ({
      transform: `translate(${x - placed[i][0]}px, ${y - placed[i][1]}px)`,
      clipPath: `inset(0 ${Math.max(0, placed[i][2] - w)}px ${Math.max(0, placed[i][3] - h)}px 0 round var(--r))`,
    });
    return { el, from, to, anim: el.animate([at(from), at(to)], CARD_SLIDE) };
  });
  if (cardSlides.length) cardSlideTimer = setTimeout(endCardSlide, 430);
}
// Resizing the window (maximize, restore, dragging its edge) reflows everything at once: the panels and rewrapped text
// take their new sizes straight away instead of each easing on its own while the screen grows (breeze.css, mentions.ts),
// which read as the layout glitching. Set before applyLayout below runs, so its new widths don't ease either.
// Also called by the window's size observer (platform.ts), which hears of a maximize a frame before the event does.
let winResizeTimer: TimeoutId | undefined;
function markWinResizing(): void {
  document.documentElement.classList.add('win-resizing');
  clearTimeout(winResizeTimer);
  winResizeTimer = setTimeout(() => document.documentElement.classList.remove('win-resizing'), 500);
}
window.addEventListener('resize', markWinResizing);
window.addEventListener('resize', () => applyLayout(false)); // false: the event was passed as `save`, so each resize frame wrote the unchanged layout to storage
// Dragging below a threshold collapses the panel; dragging back out reopens it.
const SASH_DRAG: Record<SashKind, (start: Layout, dx: number, dy: number) => void> = {
  side: (start, dx) => { const w = start.side + dx; layout.sideOpen = w >= 120; if (layout.sideOpen) layout.side = clamp(w, 170, 640); },
  agents: (start, dx) => { const w = start.agents - dx; layout.agentsOpen = w >= 180; if (layout.agentsOpen) layout.agents = clamp(w, 260, 720); },
  preview: (start, dx) => { const w = start.preview - dx; layout.previewOpen = w >= 140; if (layout.previewOpen) layout.preview = clamp(w, 220, $('#work').clientWidth - 220); },
  scm: (start, dx) => { layout.scmLeft = clamp(start.scmLeft + dx, 240, 560); },
  term: (start, dx, dy) => {
    if (layout.termDock === 'side') { const w = start.termW - dx; layout.termOpen = w >= 160; if (layout.termOpen) layout.termW = clamp(w, 260, innerWidth - 560); return; }
    const h = start.term - dy; layout.termOpen = h >= 60; if (layout.termOpen) layout.term = clamp(h, 80, innerHeight - 220);
  },
};
// Sashes sit in the middle of the gap between two cards: both the grab area and the line it lights.
// The cards clip their contents, so the sashes are lifted out into one fixed layer and placed from their card's box.
const sashLine = document.body.appendChild(document.createElement('div'));
sashLine.className = 'sash-line';
const sashLayer = document.body.appendChild(document.createElement('div'));
sashLayer.className = 'sash-layer';
const sashCards = new Map<HTMLElement, HTMLElement>();
$$<HTMLElement>('[data-sash]').forEach(sash => { sashCards.set(sash, sash.parentElement as HTMLElement); sashLayer.append(sash); });
const SASH_GRAB = 8;
// Where a sash's gap is: [left, top, width, height] of the gap's centre line, or null while its card isn't shown.
function sashGap(sash: HTMLElement): [number, number, number, number] | null {
  const cardEl = sashCards.get(sash);
  if (!cardEl?.offsetParent) return null;
  const kind = sash.dataset.sash;
  if (kind === 'term' && (!cardEl.classList.contains('open') || termPopped())) return null;
  // A closed preview keeps its (zero-width) card in the layout; its sash would sit on the editor's edge and resize
  // nothing useful, since the editor and agents already share the sash beside the agents panel.
  if (kind === 'preview' && !layout.previewOpen) return null;
  if (kind === 'side' && $('#main').classList.contains('scm-page')) return null; // the page replaces the side bar
  const card = cardEl.getBoundingClientRect();
  const half = (Number.parseFloat(getComputedStyle($('#main')).getPropertyValue('--gap')) || 6) / 2;
  return kind === 'term' && layout.termDock !== 'side'
    ? [card.left, card.top - half, card.width, 0]
    : [kind === 'side' || kind === 'scm' ? card.right + half : card.left - half, card.top, 0, card.height];
}
function placeSashes(): void {
  // Every card is measured before any sash moves: a move between two reads lays the page out again.
  for (const [sash, g] of Array.from(sashCards.keys(), s => [s, sashGap(s)] as const)) {
    sash.hidden = !g;
    if (!g) continue;
    const [x, y, w, h] = g;
    const box = w ? [x, y - SASH_GRAB / 2, w, SASH_GRAB] : [x - SASH_GRAB / 2, y, SASH_GRAB, h];
    Object.assign(sash.style, { left: `${box[0]}px`, top: `${box[1]}px`, width: `${box[2]}px`, height: `${box[3]}px` });
  }
}
// Not while a panel slides: the cards are still on their way, and endCardSlide places them.
const sashWatch = new ResizeObserver(() => { if (!layoutSliding()) placeSashes(); });
new Set(sashCards.values()).forEach(c => sashWatch.observe(c));
[document.body, $('#main'), $('#work')].forEach(el => sashWatch.observe(el));
// Panels slide when they open, close or reset; settle the sashes once the slide ends.
[$('#main'), $('#work')].forEach(el => el.addEventListener('transitionend', e => { if (e.target === el) placeSashes(); }));
placeSashes();
addEventListener('load', placeSashes);
// The app's intro scales the whole window in; boxes measured mid-intro are off, so settle again when it ends.
$('#ide').addEventListener('animationend', e => { if (e.target === e.currentTarget) placeSashes(); });
$('#main').addEventListener('pointerenter', placeSashes); // a cheap re-check whenever the pointer comes back to the panels
void document.fonts.ready.then(placeSashes);
function placeSashLine(sash: HTMLElement | null): void {
  sashLine.classList.toggle('on', !!sash);
  const g = sash && sashGap(sash);
  if (!g) return;
  const [x, y, w, h] = g;
  const box = w ? [x, y - 1, w, 2] : [x - 1, y, 2, h];
  Object.assign(sashLine.style, { left: `${box[0]}px`, top: `${box[1]}px`, width: `${box[2]}px`, height: `${box[3]}px` });
}
// Dragging a sash resizes the panels live, but at most once a frame (pointer moves can come several times a frame), and
// without the per-move extras: the layout is saved and the undo step recorded only when the mouse is released, and
// rewrapped text takes its new height at once instead of starting grow animations every frame (win-resizing,
// mentions.ts). Those per-pixel extras made the drag lag behind the pointer in a big project.
function startSashDrag(sash: HTMLElement, kind: SashKind, e: PointerEvent): void {
  const sx = e.clientX, sy = e.clientY, start = { ...layout };
  if (kind === 'preview') start.preview = $('#previewPane').getBoundingClientRect().width;
  document.body.classList.add(kind === 'term' && layout.termDock !== 'side' ? 'resizing-h' : 'resizing');
  document.documentElement.classList.add('win-resizing', 'sash-dragging'); // sashDragging() (core.ts)
  sash.classList.add('active');
  placeSashLine(sash);
  let frame = 0, last = e;
  const draw = () => {
    frame = 0;
    SASH_DRAG[kind](start, last.clientX - sx, last.clientY - sy);
    applyLayout(false); placeSashes(); placeSashLine(sash);
  };
  const move = (ev: PointerEvent) => { last = ev; if (!frame) frame = requestAnimationFrame(draw); };
  const up = (ev: PointerEvent) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up);
    if (frame) cancelAnimationFrame(frame);
    SASH_DRAG[kind](start, ev.clientX - sx, ev.clientY - sy);
    document.documentElement.classList.remove('sash-dragging');
    applyLayout(); placeSashes(); // saves it; still marked resizing, so the last step doesn't ease
    dispatchEvent(new Event('sashdragend')); // the fitting held back during the drag runs once now
    requestAnimationFrame(() => { document.body.classList.remove('resizing', 'resizing-h'); markWinResizing(); });
    sash.classList.remove('active');
    placeSashLine((ev.target as HTMLElement)?.closest?.<HTMLElement>('[data-sash]') === sash ? sash : null);
    if (layout.side !== start.side || layout.agents !== start.agents || layout.preview !== start.preview || layout.scmLeft !== start.scmLeft || layout.term !== start.term || layout.termW !== start.termW || layout.sideOpen !== start.sideOpen || layout.agentsOpen !== start.agentsOpen || layout.previewOpen !== start.previewOpen || layout.termOpen !== start.termOpen) {
      pushAppAction({ type: 'layout', prev: start, next: { ...layout } });
    }
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
}
$$<HTMLElement>('[data-sash]').forEach(sash => {
  const kind = sash.dataset.sash as SashKind;
  sash.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    startSashDrag(sash, kind, e);
  });
  sash.addEventListener('pointerenter', () => { if (!document.querySelector('.sash.active')) { placeSashes(); placeSashLine(sash); } });
  sash.addEventListener('pointerleave', () => { if (!sash.classList.contains('active')) placeSashLine(null); });
  sash.addEventListener('dblclick', () => {
    const prev = { ...layout };
    const key = kind === 'scm' ? 'scmLeft' : kind === 'term' && layout.termDock === 'side' ? 'termW' : kind;
    layout[key] = DEFAULT_LAYOUT[key];
    pushAppAction({ type: 'layout', prev, next: { ...layout } });
    applyLayoutAnimated();
  });
});
$('#tglSide').onclick = () => run('view.toggleSide');
$('#tglTerm').onclick = () => run('term.toggle');
$('#tglAgents').onclick = () => run('view.toggleAgents');
$('#cmdAgent').onclick = () => run('view.toggleAgents');

// Updates download, install and restart on their own. The restart waits for a moment that loses nothing: no unsaved
// file, no agent or debug run, and no key or click for half a minute (main also waits for terminal commands).
// Until then it installs when Breeze closes. macOS can't install over an unsigned build, so only there do the
// titlebar buttons (IDE and Home bars) show, and they open the releases page.
let lastInputAt = Date.now();
for (const type of ['keydown', 'pointerdown', 'wheel']) addEventListener(type, () => { lastInputAt = Date.now(); }, { capture: true, passive: true });
let restartTimer: number | undefined;
function restartWhenSafe(): void {
  if (Date.now() - lastInputAt < 30_000 || debugState !== 'stopped' || hasAnyActiveRun() || [...buffers.values()].some(isDirty)) return;
  background(api.update.install());
}
function renderUpdate(u: UpdateState): void {
  if (u.state === 'ready' && restartTimer === undefined) restartTimer = window.setInterval(restartWhenSafe, 5_000);
  for (const btn of $$<HTMLButtonElement>('[data-update]')) {
    const appearing = btn.hidden && !!u.manual;
    btn.hidden = !u.manual;
    if (appearing) btn.animate([{ opacity: 0, transform: 'scale(.6)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 500, easing: SPRING_BOUNCE });
    btn.title = u.version ? `Breeze Code ${u.version} is available` : '';
    btn.onclick = () => background(api.update.download());
  }
}
api.update.onState(renderUpdate);
api.update.get().then(renderUpdate, () => {});


/* ----- The terminal's "..." menu: under the editor, beside it, or in a window of its own ----- */
// Popping out moves the terminal itself (its sessions, what they've printed, the running commands) into a blank
// window the IDE opens (main.js allows just this one). It comes back to the IDE when that window closes.
// The window wears the IDE's stylesheets and theme, and keeps the theme in step while it is open.
function syncPopupLook(d: Document): void {
  const src = document.documentElement;
  for (const a of [...d.documentElement.attributes]) if (!src.hasAttribute(a.name)) d.documentElement.removeAttribute(a.name);
  for (const a of [...src.attributes]) d.documentElement.setAttribute(a.name, a.value);
  d.body.className = `${document.body.className} term-popout`;
}
let popupLookWatch: MutationObserver | null = null;
async function popOutTerminal(): Promise<void> {
  if (termPopped()) { termPopup?.focus(); return; }
  const w = window.open('about:blank', 'breeze-terminal');
  if (!w) { toastError('Couldn\'t open a window for the terminal'); return; }
  termPopup = w;
  const d = w.document;
  // A standards-mode page (about:blank has no doctype), so the IDE's styles lay it out as they do the IDE.
  d.open();
  d.write('<!doctype html><html><head><meta charset="utf-8"><title>Terminal - Breeze Code</title></head><body></body></html>');
  d.close();
  const loads: Promise<unknown>[] = [];
  for (const el of document.head.querySelectorAll('link[rel="stylesheet"], style')) {
    const copy = d.importNode(el, true);
    if (el instanceof HTMLLinkElement) {
      (copy as HTMLLinkElement).href = el.href; // absolute: about:blank has no folder
      loads.push(new Promise(done => { copy.addEventListener('load', done, { once: true }); copy.addEventListener('error', done, { once: true }); }));
    }
    d.head.append(copy);
  }
  syncPopupLook(d);
  popupLookWatch = new MutationObserver(() => { if (termPopped()) syncPopupLook(d); });
  popupLookWatch.observe(document.documentElement, { attributes: true });
  popupLookWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  // The terminal moves over once the styles are in, so it never shows unstyled.
  await Promise.race([Promise.all(loads), wait(1500)]);
  if (w.closed) { termPopup = null; popupLookWatch?.disconnect(); return; }
  elsewhere.push(d);
  const t = $('#terminal');
  w.addEventListener('pagehide', dockTerminalBack, { once: true });
  layout.termOpen = false; // nothing is left of it in the IDE
  morphTerminal(() => {
    d.body.append(t);
    t.classList.add('open');
    if (document.documentElement.classList.contains('own-win-controls')) $('#termToggle').append(popupWinControls(d));
    closeBlankTerms();
    t.animate([{ opacity: 0, transform: 'translateY(8px) scale(.97)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 510, easing: SPRING });
    w.focus();
    termInput.focus();
  });
}
// The popped-out window has no title bar of its own (main.js): the IDE's minimize, maximize and close buttons sit at the
// end of the terminal's header, which drags the window.
function popupWinControls(d: Document): HTMLElement {
  const box = d.createElement('div');
  box.className = 'win-controls term-win-controls';
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'Window');
  box.innerHTML = `<button class="win-btn" type="button" title="Minimize" aria-label="Minimize">${svgIcon('winMinimize')}</button>`
    + `<button class="win-btn win-max" type="button" title="Maximize" aria-label="Maximize">${svgIcon('winMaximize')}</button>`
    + `<button class="win-btn win-close" type="button" title="Close" aria-label="Close">${svgIcon('winClose')}</button>`;
  const [min, max, close] = [...box.children] as HTMLElement[];
  min.onclick = () => background(api.win.termPopup('minimize'));
  max.onclick = () => background(api.win.termPopup('toggleMaximize'));
  close.onclick = () => termPopup?.close();
  return box;
}
api.win.onTermMaximized(on => {
  const max = termPopup?.document.querySelector<HTMLElement>('.term-win-controls .win-max');
  if (!max) return;
  max.innerHTML = svgIcon(on ? 'winRestore' : 'winMaximize');
  max.title = on ? 'Restore' : 'Maximize';
  max.setAttribute('aria-label', max.title);
});
// Moving the terminal (below or beside the editor, out to its own window and back) morphs it from where it was to where
// it lands: a view transition of the panel and the editor next to it (.term-morph, breeze.css). Layout changes are made
// by the caller first; `change` moves the panel and runs once the old look has been captured.
function morphTerminal(change: () => void): void {
  if (!document.startViewTransition) { change(); applyLayoutAnimated(); return; }
  const root = document.documentElement;
  root.classList.add('term-morph');
  const done = () => root.classList.remove('term-morph');
  startMorph(() => { change(); applyLayout(); }).finished.then(done, done);
}
function dockTerminalBack(): void {
  const w = termPopup;
  if (!w) return;
  termPopup = null;
  popupLookWatch?.disconnect();
  popupLookWatch = null;
  const i = elsewhere.indexOf(w.document);
  if (i >= 0) elsewhere.splice(i, 1);
  // Brought home now, while its window still exists, but kept out of sight until the morph has captured the IDE without it.
  const t = w.document.getElementById('terminal');
  if (t) { t.querySelector('.term-win-controls')?.remove(); t.getAnimations().forEach(a => a.cancel()); termHome.append(t); t.classList.remove('open'); t.style.display = 'none'; }
  if (!w.closed) w.close();
  layout.termOpen = true;
  morphTerminal(() => {
    if (t) t.style.display = '';
    terminalHere();
    closeBlankTerms();
    termInput.focus();
  });
}
function dockTerminal(dock: Layout['termDock']): void {
  const prev = { ...layout };
  layout.termDock = dock;
  if (termPopped()) { dockTerminalBack(); return; }
  layout.termOpen = true;
  pushAppAction({ type: 'layout', prev, next: { ...layout } });
  morphTerminal(() => { terminalBack(); closeBlankTerms(); termInput.focus(); });
}
const TERM_DOCKS: [Layout['termDock'] | 'window', string][] = [['bottom', 'Panel Below the Editor'], ['side', 'Side Bar Beside the Editor'], ['window', 'Pop out Terminal']];
function termMoreItems(): MenuItem[] {
  const where = termPopped() ? 'window' : layout.termDock;
  return [
    ...TERM_DOCKS.map(([dock, label]): MenuItem => ({
      label, checked: () => where === dock,
      run: () => (dock === 'window' ? background(popOutTerminal()) : dockTerminal(dock)),
    })),
    { sep: true },
    { label: 'Toggle Terminal', act: 'term.toggle', key: 'Ctrl+`' },
  ];
}
// In the popped-out window the IDE's menus (drawn on the IDE's own page) can't show, so it gets a small one of its own.
function termWindowMenu(btn: HTMLElement): void {
  const d = btn.ownerDocument;
  const open = d.querySelector('.menu.term-win-menu');
  if (open) { open.remove(); return; }
  const items = termMoreItems().filter(it => !it.act && !it.sep);
  const m = d.createElement('div');
  m.className = 'menu term-win-menu';
  m.setAttribute('role', 'menu');
  for (const it of items) {
    const b = d.createElement('button');
    b.className = `menu-item${it.checked?.() ? ' checked' : ''}`;
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `${it.checked?.() ? `<span class="menu-check">${svgIcon('check', 12)}</span>` : ''}<span>${esc(it.label ?? '')}</span>`;
    b.onclick = () => { close(); it.run?.(); };
    m.append(b);
  }
  const view = d.defaultView as Window;
  d.body.append(m);
  const r = btn.getBoundingClientRect();
  m.style.left = `${Math.max(8, Math.min(r.right - m.offsetWidth, view.innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${r.bottom + 4}px`;
  btn.setAttribute('aria-expanded', 'true');
  const outside = (e: Event) => { if (!m.contains(e.target as Node) && !btn.contains(e.target as Node)) close(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
  function close(): void {
    m.remove();
    btn.setAttribute('aria-expanded', 'false');
    d.removeEventListener('mousedown', outside, true);
    d.removeEventListener('keydown', key, true);
  }
  d.addEventListener('mousedown', outside, true);
  d.addEventListener('keydown', key, true);
}
$('#termMore').onclick = e => {
  e.stopPropagation();
  const btn = e.currentTarget as HTMLElement;
  if (btn.ownerDocument !== document) { termWindowMenu(btn); return; }
  if (menuWasOpen(btn)) { closeMenu(); return; }
  closeMenu();
  const r = btn.getBoundingClientRect();
  popupMenu(Math.max(8, r.right - 230), r.bottom + 4, termMoreItems(), undefined, btn);
};
