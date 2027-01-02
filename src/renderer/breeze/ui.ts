/* ================= Modal & misc ================= */
// Resolves once the page draws smoothly (three quick frames in a row), so a transition started after it doesn't
// stutter on a slow machine still painting a fresh screen. Gives up after `cap` ms (also when no frames come at all).
function settleFrames(cap: number): Promise<void> {
  return new Promise(done => {
    const end = performance.now() + cap;
    let last = performance.now(), quick = 0;
    const tick = (t: number) => {
      quick = t - last < 34 ? quick + 1 : 0;
      last = t;
      if (quick >= 3 || t > end) done(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(done, cap + 100);
  });
}
let modalOnClose: (() => void) | null = null;
const modalOpen = () => !!document.querySelector('#modalRoot .scrim:not(.closing)');
const topScrim = () => $$('#modalRoot .scrim:not(.closing)').pop();
// Pop-ups come in Apple-style: the panel settles first and its parts follow one after another (and leave in reverse).
// Elements already running their own animation (spinners and the like) are left alone.
function staggerIn(items: Iterable<Element>, from = 0): void {
  let i = from;
  for (const el of items) {
    if (!(el instanceof HTMLElement) || el.classList.contains('stagger-item')) continue;
    if (getComputedStyle(el).animationName !== 'none') continue;
    el.style.setProperty('--i', String(i++));
    el.classList.add('stagger-item');
  }
}
// A new pick in a list (an agent row): the selected highlight slides up or down from the old row (`from`, measured
// before the list was redrawn) onto the new one, which keeps its plain look until the highlight lands.
function slideSelected(el: HTMLElement | null, from: DOMRect | undefined): void {
  const list = el?.parentElement;
  if (!el || !list || !from) return;
  const to = el.getBoundingClientRect();
  if (Math.abs(to.top - from.top) < 1 && Math.abs(to.left - from.left) < 1) return;
  // The glide is placed inside the list, so the list must be what it is positioned against.
  if (getComputedStyle(list).position === 'static') list.style.position = 'relative';
  const box = list.getBoundingClientRect();
  // Screen boxes are in on-screen pixels; under a scaled parent (Home is drawn larger) the glide's CSS pixels differ.
  const k = box.width / list.offsetWidth || 1;
  const on = getComputedStyle(el);
  const plainRow = [...list.children].find(c => c !== el && c.classList.contains(el.classList[0]) && !c.classList.contains('missing'));
  const plain = plainRow ? getComputedStyle(plainRow) : null;
  const ease = SPRING;
  const ms = 510;
  const glide = document.createElement('div');
  glide.className = 'select-glide';
  Object.assign(glide.style, {
    left: `${(to.left - box.left) / k + list.scrollLeft}px`, top: `${(to.top - box.top) / k + list.scrollTop}px`,
    width: `${to.width / k}px`, height: `${to.height / k}px`,
    borderRadius: on.borderRadius, border: `1px solid ${on.borderTopColor}`, background: on.backgroundColor,
  });
  list.append(glide);
  glide.animate([
    { transform: `translate(${(from.left - to.left) / k}px, ${(from.top - to.top) / k}px)`, height: `${from.height / k}px` },
    { transform: 'none', height: `${to.height / k}px` },
  ], { duration: ms, easing: ease }).onfinish = () => glide.remove();
  // Picked with the pointer, which is still on the row: its hover look is what it ends in, so the box melts into
  // that as it lands instead of landing in the plain selected look and then snapping to hover.
  const hovered = cursorX >= to.left && cursorX <= to.right && cursorY >= to.top && cursorY <= to.bottom;
  const hold = hovered ? .55 : .95;
  if (hovered) glide.animate([{ opacity: 1, offset: hold, easing: 'ease-out' }, { opacity: 0 }], { duration: ms, fill: 'forwards' });
  if (plain) el.animate([
    { borderColor: plain.borderTopColor, background: plain.background, boxShadow: plain.boxShadow, offset: 0 },
    { borderColor: plain.borderTopColor, background: plain.background, boxShadow: plain.boxShadow, offset: hold, easing: 'ease-out' },
    {},
  ], { duration: ms });
  const oldRow = [...list.children].find(c => c !== el && Math.abs(c.getBoundingClientRect().top - from.top) < 1 && Math.abs(c.getBoundingClientRect().left - from.left) < 1);
  // Home's "Default ·" label opens up in front of the text, unblurring as it comes; on the old row the gap it
  // leaves closes up instead of the text jumping back.
  const label = el.querySelector<HTMLElement>('.sub .def');
  if (label) {
    const w = label.offsetWidth;
    label.animate([{ width: '0px', opacity: 0, filter: 'blur(4px)' }, { width: `${w}px`, opacity: 1, filter: 'none' }], { duration: ms + 60, easing: ease });
    oldRow?.querySelector('.sub')?.animate([{ paddingLeft: `${w}px` }, { paddingLeft: '0px' }], { duration: ms + 60, easing: ease });
  }
  // The two status pills (Selected and Detected) trade looks: each eases from the other's colours while its
  // new word fades in.
  const pills = [el.querySelector('.pill'), oldRow?.querySelector('.pill')];
  if (!pills[0] || !pills[1]) return;
  const looks = pills.map(p => { const s = getComputedStyle(p as Element); return { backgroundColor: s.backgroundColor, borderColor: s.borderTopColor }; });
  pills.forEach((p, i) => p?.animate(
    [{ ...looks[1 - i], color: 'transparent' }, { color: 'transparent', offset: .3 }, {}],
    { duration: ms, easing: 'ease-out' }));
}
// A part arriving grows in where it lands; one going shrinks away first. Shared by flip and morphClass.
const MORPH_GONE: Keyframe = { opacity: 0, transform: 'scale(.6)', filter: 'blur(2px)' };
const motionReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
// Changes a row or list without a snap: what stays slides from where it was to where it lands, and what's new grows in.
// `items` lists the parts to follow; `key` matches them across a redraw (innerHTML), else each element is itself.
// Nothing moved, nothing plays, so a redraw that changes nothing stays still.
function flip(items: () => HTMLElement[], change: () => void, key: (el: HTMLElement) => unknown = el => el): void {
  if (motionReduced()) { change(); return; }
  const before = new Map(items().filter(el => el.checkVisibility()).map(el => [key(el), el.getBoundingClientRect()]));
  change();
  if (!before.size) return; // nothing was showing (the page is hidden, or the list was empty): it just appears
  for (const el of items()) {
    if (!el.checkVisibility()) continue;
    const was = before.get(key(el)), now = el.getBoundingClientRect();
    if ((now.bottom < 0 || now.top > innerHeight) && (!was || was.bottom < 0 || was.top > innerHeight)) continue; // out of sight: a long list animates only what shows
    if (!was) { el.animate([MORPH_GONE, {}], { duration: 360, easing: SPRING }); continue; }
    const dx = was.left - now.left, dy = was.top - now.top;
    if (Math.abs(dx) >= 1 || Math.abs(dy) >= 1) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 420, easing: SPRING });
  }
}
// A searched list redrawn as a morph. Call it before the redraw, and what it returns after (with the new box, if that was
// replaced too): rows that stay slide to their new place, new ones grow in, and the ones that go shrink away in a layer
// over the list. Each starts from how it looks now, so typing on mid-way never snaps. For wide rows: flip's .6 scale is
// for small parts, and there what goes is just gone.
const ROW_GONE: Keyframe = { opacity: 0, scale: '.96', translate: '0 0' };
function morphRows(box: HTMLElement, key: (el: HTMLElement) => string): (to?: HTMLElement) => void {
  if (motionReduced()) return () => {};
  const showing = (list: HTMLElement, view: DOMRect) => ([...list.children] as HTMLElement[]).filter(el => !el.matches('.row-ghosts, .hover-glide, .menu-search'))
    .map(el => ({ el, r: el.getBoundingClientRect() })).filter(({ r }) => r.height && r.bottom > view.top && r.top < view.bottom);
  const was = box.getBoundingClientRect();
  const going = new Map(showing(box, was).map(({ el, r }) => {
    const { opacity, scale } = getComputedStyle(el);
    return [key(el), { el, r, w: el.offsetWidth, look: { opacity, scale } }];
  }));
  const ghosts = box.querySelector<HTMLElement>(':scope > .row-ghosts') ?? Object.assign(document.createElement('div'), { className: 'row-ghosts', inert: true });
  return (to = box) => {
    const top = to.scrollTop; // read before the layer is back in, which would hold a shorter list open
    for (const { el, r } of showing(to, to.getBoundingClientRect())) {
      const old = going.get(key(el));
      going.delete(key(el));
      if (!old) { el.animate([ROW_GONE, {}], { duration: 360, easing: SPRING }); continue; }
      const dy = (old.r.top + old.r.bottom - r.top - r.bottom) / 2; // middles, which a row still growing in keeps
      if (Math.abs(dy) >= 1 || old.look.opacity !== '1') el.animate([{ ...old.look, translate: `0 ${dy}px` }, {}], { duration: 420, easing: SPRING });
    }
    if (!going.size && !ghosts.childElementCount) return;
    Object.assign(ghosts.style, { top: `${top}px`, height: `${Math.max(was.height, to.clientHeight)}px` });
    to.append(ghosts);
    const at = ghosts.getBoundingClientRect();
    for (const { el, r, w, look } of going.values()) {
      el.classList.remove('stagger-item'); // back in the page, its rise would play again
      el.removeAttribute('data-mi'); // no longer a row the arrow keys can find
      Object.assign(el.style, { position: 'absolute', margin: '0', left: `${(r.left + r.right - w) / 2 - at.left}px`, top: `${r.top - at.top}px`, width: `${w}px` });
      ghosts.append(el);
      el.animate([{ ...look, translate: '0 0' }, ROW_GONE], { duration: 140, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' })
        .onfinish = () => { el.remove(); if (!ghosts.childElementCount) ghosts.remove(); };
    }
  };
}
// Turns a class on or off that brings `part` in or out (.hidden on the part itself, a row's .busy for its dot): coming,
// it grows in; going, it shrinks away first. Either way the rest of its row slides over (flip). Asked again before it
// has gone, it stays.
const goingOut = new WeakMap<HTMLElement, Animation>(); // kept here: getAnimations() lays the page out on every call
function morphClass(el: HTMLElement, cls: string, on: boolean, part: HTMLElement = el): void {
  const going = goingOut.get(part);
  if (going && going.playState !== 'idle') { if (el.classList.contains(cls) === on) going.cancel(); return; }
  if (el.classList.contains(cls) === on) return;
  if (part.parentElement?.closest('.hidden')) { el.classList.toggle(cls, on); return; } // on a page that is out of sight
  const row = () => [...(part.parentElement?.children ?? [])] as HTMLElement[];
  const toggle = () => flip(row, () => el.classList.toggle(cls, on));
  const was = part.checkVisibility();
  el.classList.toggle(cls, on);
  const leaves = was && !part.checkVisibility();
  el.classList.toggle(cls, !on);
  if (!leaves || motionReduced()) { toggle(); return; }
  const out = part.animate([{}, MORPH_GONE], { duration: 140, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' });
  goingOut.set(part, out);
  out.onfinish = () => { toggle(); out.cancel(); };
}
const morphShow = (el: HTMLElement, show: boolean) => morphClass(el, 'hidden', !show);
// New content in place (a panel's other view, a label): it settles in, as swapText does for words.
const settleIn = (el: Element) => motionReduced() || el.animate([{ opacity: 0, filter: 'blur(3px)', transform: 'translateY(2px)' }, {}], { duration: 360, easing: SPRING });
// Search in a chats side bar opens into its field and closes back as one row: the highlight carries over, and the
// placeholder morphs out of the word "Search": the word stays put and dims, " chats" comes in letter by letter after it
// (closing, the letters go and the word brightens back). A stand-in drawn over the field does it, since a placeholder
// can't be animated in parts; typing removes it at once.
function searchGhost(box: HTMLElement, input: HTMLInputElement, word: string): { word: HTMLElement; tail: HTMLElement[]; end: () => void } | null {
  box.querySelector('.search-ghost')?.remove();
  if (!word || !input.placeholder.startsWith(word) || input.value) return null;
  const el = document.createElement('span');
  el.className = 'search-ghost';
  el.setAttribute('aria-hidden', 'true');
  el.style.left = `${input.offsetLeft}px`;
  const w = el.appendChild(document.createElement('span'));
  w.textContent = word;
  const tail = [...input.placeholder.slice(word.length)].map(ch => Object.assign(el.appendChild(document.createElement('span')), { textContent: ch }));
  box.append(el);
  box.classList.add('morphing');
  const end = () => { el.remove(); if (!box.querySelector('.search-ghost')) box.classList.remove('morphing'); input.removeEventListener('input', end); };
  input.addEventListener('input', end);
  return { word: w, tail, end };
}
function morphSearchRow(btn: HTMLElement, box: HTMLElement, open: boolean): void {
  const input = box.querySelector('input') as HTMLInputElement;
  const swap = () => { box.classList.toggle('hidden', !open); btn.classList.toggle('hidden', open); };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const label = btn.querySelector('span');
  const word = label?.textContent?.trim() ?? '';
  if (open) {
    const glow = getComputedStyle(btn, '::before');
    const from = { opacity: glow.opacity, transform: glow.transform };
    const color = label ? getComputedStyle(label).color : '';
    swap();
    if (still) return;
    box.animate([from, {}], { pseudoElement: '::before', duration: 510, easing: SPRING });
    const g = searchGhost(box, input, word);
    if (!g) return;
    g.word.animate([{ color }, {}], { duration: 320, easing: 'ease' });
    const last = g.tail.map((c, i) => c.animate([{ opacity: 0, filter: 'blur(4px)', transform: 'translateX(-6px)' }, {}], { duration: 320, delay: 40 + i * 24, easing: SPRING, fill: 'backwards' })).at(-1);
    if (last) last.finished.then(g.end, g.end); else g.end();
    return;
  }
  if (still || !box.checkVisibility()) { box.querySelector('.search-ghost')?.remove(); box.classList.remove('morphing'); swap(); return; }
  const g = searchGhost(box, input, word);
  const done = () => { g?.end(); swap(); btn.animate([{ opacity: 1, transform: 'none' }, {}], { pseudoElement: '::before', duration: 260, easing: 'ease' }); };
  if (!g) { done(); return; }
  const n = g.tail.length;
  g.word.animate([{}, { color: 'var(--text-2)' }], { duration: 180, easing: 'ease', fill: 'forwards' });
  const last = g.tail.map((c, i) => c.animate([{}, { opacity: 0, filter: 'blur(4px)', transform: 'translateX(-4px)' }], { duration: 140, delay: (n - 1 - i) * 14, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'both' }))[0];
  if (last) last.finished.then(done, done); else done();
}
// One hover highlight for a list of rows, instead of each row lighting up on its own: it fades in where the pointer
// comes in, glides from row to row as it moves, and fades out where it leaves. Rows matching `skip` (disabled ones)
// let it go. The block is the box's first child; CSS gives it its look (.hover-glide).
function hoverGlide(box: HTMLElement, rows: string, skip = ':disabled'): void {
  const pill = document.createElement('div');
  pill.className = 'hover-glide';
  pill.setAttribute('aria-hidden', 'true');
  box.prepend(pill);
  let on: HTMLElement | null = null, leftAt = 0;
  const leave = () => { if (on) { on = null; leftAt = performance.now(); pill.classList.remove('on'); } };
  box.addEventListener('pointerover', e => {
    const row = (e.target as HTMLElement).closest<HTMLElement>(rows);
    if (!row || !box.contains(row) || row === on) return; // in the gap between rows: it stays where it is
    if (row.matches(skip)) { leave(); return; }
    // Measured by layout, not on screen: a menu opens under the pointer while its rows are still rising in, and the
    // highlight must land where they settle. Rows in a scrolled box inside are measured where they show.
    let x = 0, y = 0;
    for (let el: HTMLElement | null = row; el && el !== box; el = el.offsetParent as HTMLElement | null) { x += el.offsetLeft; y += el.offsetTop; }
    for (let el = row.parentElement; el && el !== box; el = el.parentElement) { x -= el.scrollLeft; y -= el.scrollTop; }
    // Moving on from a row, or back in before it has faded: it glides there. Otherwise it appears in place.
    pill.classList.toggle('glide', !!on || performance.now() - leftAt < 160);
    Object.assign(pill.style, { left: `${x}px`, top: `${y}px`, width: `${row.offsetWidth}px`, height: `${row.offsetHeight}px` });
    on = row;
    pill.classList.add('on');
  });
  box.addEventListener('pointerleave', leave);
  box.addEventListener('scroll', leave, { capture: true, passive: true }); // the rows moved out from under it
}
// The same highlight for every other list of rows, which are redrawn while the pointer is on them: one listener, and the
// block is the list's own ::before ([data-glide] in breeze.css). Each pair is the rows, then the list they glide in.
const GLIDE_LISTS: [rows: string, list: string][] = [
  ['.tree-item:not(.tree-edit)', '#tree'], ['.home-list button', '.home-list'], ['.set-item', '.set-nav-list'],
  ['button.set-agent', '.set-agents'], ['.qo-item:not(.cmd-row)', '.qo-list'], ['.scm-row', '.scm-list'],
  ['.sub-row', '.sub-list'], [':is(.collab-tree summary, .collab-file)', '.collab-tree'],
  // Rows right inside their list.
  [':is(.commit, .commit-detail .file, .outline-row, .skill-row, .result-line, .fh-row, .review-file, .re-file, .dbg-row, .pr-row, .bb-item, .brain-row, .ppl-row)', ''],
];
function rowGlide(): void {
  let row: HTMLElement | null = null, box: HTMLElement | null = null;
  const leave = () => {
    const was = box;
    row = box = null;
    if (!was) return;
    was.dataset.glide = 'out';
    // Gone once faded: back in before then, it glides; later, it appears in place.
    setTimeout(() => { if (was.dataset.glide === 'out') delete was.dataset.glide; }, 160);
  };
  document.addEventListener('pointerover', e => {
    const t = e.target as Element;
    let to: HTMLElement | null = null, list: HTMLElement | null = null;
    for (const [rows, inside] of GLIDE_LISTS) {
      to = t.closest<HTMLElement>(rows);
      if (to) { list = (inside && to.closest<HTMLElement>(inside)) || to.parentElement; break; }
    }
    if (to && to === row) return;
    if (!to || !list || to.matches(':disabled')) {
      if (!to && row?.isConnected && box?.contains(t)) return; // in the gap between rows: it stays where it is
      leave();
      return;
    }
    if (list !== box) leave();
    row = to; box = list;
    list.dataset.glide = 'on'; // first, as it makes the list the one the rows are measured from
    // By layout, not on screen, as rows may still be moving in; that is in whole pixels, so a row at rest takes its exact place.
    const cs = getComputedStyle(to), at = to.getBoundingClientRect(), from = list.getBoundingClientRect(), edge = parseFloat(cs.borderTopWidth);
    let x = 0, y = 0;
    for (let el: HTMLElement | null = to; el && el !== list; el = el.offsetParent as HTMLElement | null) { x += el.offsetLeft; y += el.offsetTop; }
    const exact = at.top - from.top - list.clientTop + list.scrollTop;
    if (Math.abs(exact - y) < 1) y = exact;
    // Inside the border, which the Explorer's rows keep clear.
    const place = { x: `${x + to.clientLeft}px`, y: `${y + edge}px`, w: `${to.clientWidth}px`, h: `${parseFloat(cs.height) - 2 * edge}px`, r: cs.borderRadius, c: cs.getPropertyValue('corner-shape') };
    for (const [k, v] of Object.entries(place)) list.style.setProperty(`--glide-${k}`, v);
  });
  document.documentElement.addEventListener('pointerleave', leave);
  document.addEventListener('dragstart', leave);
}
rowGlide();
function staggerModal(m: HTMLElement): void {
  const settings = m.querySelector('.settings-modal');
  // Row by row, as a dropdown's rows come in, not the side list in one block.
  if (settings) { staggerIn(settings.querySelectorAll('.set-nav > .set-search, .set-item')); staggerIn(settings.querySelectorAll('.set-head > *, .set-pane > *'), 2); return; }
  const kids = [...m.children];
  staggerIn(kids.length === 1 ? kids[0].children : kids);
}
// The button a dialog swelled out of, so closing can shrink it back onto that button.
let modalGrowOwner: HTMLElement | null = null;
// A dialog opened while Settings is up sits on top of it: Settings stays open underneath, waiting with what it needs
// when closed, and closing the dialog (Esc, a button, a click outside) just uncovers it.
let modalUnder: { onClose: (() => void) | null; owner: HTMLElement | null } | null = null;
function openModal(html: string, bind?: (m: HTMLElement) => void, onClose?: () => void, place: 'center' | 'top' = 'center'): void {
  const isSettings = html.includes('settings-modal');
  if (isSettings || !topScrim()?.querySelector('.settings-modal')) closeModal();
  $$('#modalRoot .scrim.closing').forEach(x => x.remove());
  const under = isSettings ? undefined : topScrim(); // only Settings can still be open
  if (under) {
    modalUnder = { onClose: modalOnClose, owner: modalGrowOwner };
    under.classList.add('under');
    under.inert = true;
  }
  const top = place === 'top';
  $('#modalRoot').insertAdjacentHTML('beforeend', `<div class="scrim ${top ? 'top' : ''} ${under ? 'over' : ''}"><div class="modal ${top ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div></div>`);
  const scrim = topScrim() as HTMLElement;
  const m = $('.modal', scrim);
  modalOnClose = onClose ?? null;
  scrim.onmousedown = e => { if ((e.target as HTMLElement).classList.contains('scrim')) closeModal(); };
  $$('[data-close]', m).forEach(b => b.onclick = closeModal);
  const owner = popOwner();
  bind?.(m);
  // Measured once filled in: a dialog centred on screen moves as its content arrives.
  if (owner) growFrom(m, owner);
  // A dialog opened by a button swells out of it and shrinks back into it, not just a nudge from there.
  modalGrowOwner = owner;
  if (modalGrowOwner) m.classList.add('grow-from');
  staggerModal(m);
}
// Shrink onto the button's own box (place, size and rounded ends), not just toward its centre, so it lands there.
function shrinkOnto(m: HTMLElement, owner: HTMLElement): void {
  const o = owner.getBoundingClientRect(), p = m.getBoundingClientRect();
  const sx = o.width / m.offsetWidth, sy = o.height / m.offsetHeight;
  const r = parseFloat(getComputedStyle(owner).borderTopLeftRadius) || 0;
  m.style.transformOrigin = '0 0';
  m.style.setProperty('--back', `translate(${o.left - p.left}px, ${o.top - p.top}px) scale(${sx}, ${sy})`);
  m.style.setProperty('--back-r', `${r / sx}px / ${r / sy}px`);
}
function closeModal(): void {
  const scrim = topScrim();
  if (!scrim) return;
  const m = scrim.querySelector<HTMLElement>('.modal.grow-from');
  if (m && modalGrowOwner?.isConnected) shrinkOnto(m, modalGrowOwner);
  modalGrowOwner = null;
  // Play the closing animation on a detached copy so a new modal can open immediately.
  scrim.classList.add('closing');
  setTimeout(() => scrim.remove(), scrim.querySelector('.settings-shell') ? 340 : 380);
  const cb = modalOnClose; modalOnClose = null;
  const under = modalUnder && topScrim();
  if (modalUnder && under) {
    under.classList.remove('under');
    under.inert = false;
    modalOnClose = modalUnder.onClose;
    modalGrowOwner = modalUnder.owner;
    modalUnder = null;
    refreshSettings(); // the dialog may have changed what it shows (a new account, the feeds)
  }
  cb?.();
}
function bindToasts(root: ParentNode = document): void {
  $$('[data-toast]', root).forEach(b => b.onclick = () => toast(b.dataset.toast ?? ''));
}

/* ================= Custom Tooltip UI ================= */
// It shows, changes and goes at once: no animation, by the user's choice.
let tooltipEl: HTMLElement | null = null;
let tooltipTimer: TimeoutId | undefined;
let cursorX = 0;
let cursorY = 0;
let lastTooltipTime = 0;
const TOOLTIP_DELAY = 800; // ms of hover before a tip shows
const GRAPH_TOOLTIP_DELAY = 100; // on Home's contribution graph, where the tip is the only way to read a day

function initTooltip(): void {
  tooltipEl = document.createElement('div');
  tooltipEl.className = 'breeze-tooltip';
  tooltipEl.setAttribute('aria-hidden', 'true');
  document.body.appendChild(tooltipEl);

  let hideTimer: TimeoutId | undefined;
  const hideTooltip = () => {
    clearTimeout(tooltipTimer);
    clearTimeout(hideTimer);
    if (tooltipEl?.classList.contains('visible')) {
      lastTooltipTime = Date.now();
      tooltipEl.classList.remove('visible');
    }
  };

  const updateTooltipPos = () => {
    if (!tooltipEl?.classList.contains('visible')) return;
    const tipW = tooltipEl.offsetWidth;
    const tipH = tooltipEl.offsetHeight;
    let left = cursorX + 10;
    let top = cursorY + 14;

    // Flip horizontally if tooltip would overflow right edge
    if (left + tipW > window.innerWidth - 8) {
      left = cursorX - tipW - 8;
    }
    // Flip vertically if tooltip would overflow bottom edge
    if (top + tipH > window.innerHeight - 8) {
      top = cursorY - tipH - 8;
    }
    // Keep within viewport boundaries
    left = Math.max(6, Math.min(left, window.innerWidth - tipW - 6));
    top = Math.max(6, Math.min(top, window.innerHeight - tipH - 6));

    // translate, not left/top: following the cursor then skips layout on every move (breeze.css pins it at 0,0).
    tooltipEl.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
  };

  document.addEventListener('pointermove', (e) => {
    cursorX = e.clientX;
    cursorY = e.clientY;
    if (tooltipEl?.classList.contains('visible')) {
      updateTooltipPos();
    }
  }, { passive: true });

  document.addEventListener('pointerover', (e) => {
    cursorX = e.clientX;
    cursorY = e.clientY;
    const target = (e.target as HTMLElement).closest<HTMLElement>('[title], [data-tooltip], [alt]:not([alt=""]), button[aria-label]:not(.ob-pick), [role="button"][aria-label]'); // alt="": decoration inside a control, whose own tip shows. .ob-pick: setup's button names the agent
    if (!target) {
      hideTooltip();
      return;
    }

    // Tips show on every icon-only control (it has no words of its own, so the tip is its only visible name), and
    // anywhere in the file manager (the Explorer's buttons and file tree), the debugger's toolbar, Home's contribution
    // graph and the setup steps before Home. Anywhere else the title is taken off so the system tip doesn't pop up
    // either; the control keeps it as its aria-label. Iframe titles stay: they name the frame for screen readers.
    // A switch is named by the label beside it, so it never gets a tip of its own.
    const iconOnly = target.tagName !== 'IFRAME' && target.getAttribute('role') !== 'switch' && !target.textContent?.trim();
    if (iconOnly && !target.dataset.tooltip && !target.hasAttribute('title') && !target.hasAttribute('alt')) {
      const label = target.getAttribute('aria-label')?.trim();
      if (label) target.dataset.tooltip = label;
    }
    if (!iconOnly && !target.closest('[data-panel="files"], .dbg-tools, .contrib-graph, .ob-step:not(.home-step)')) {
      if (target.hasAttribute('title') && target.tagName !== 'IFRAME') {
        const val = target.getAttribute('title')?.trim() ?? '';
        target.removeAttribute('title');
        if (val && !target.hasAttribute('aria-label') && !target.textContent?.trim()) target.setAttribute('aria-label', val);
      }
      hideTooltip();
      return;
    }

    if (target.hasAttribute('title')) {
      const val = target.getAttribute('title') || '';
      target.removeAttribute('title');
      if (val.trim()) target.dataset.tooltip = val.trim();
      if (val.trim() && iconOnly && !target.hasAttribute('aria-label')) target.setAttribute('aria-label', val.trim());
    } else if (target.hasAttribute('alt') && !target.dataset.tooltip) {
      const val = target.getAttribute('alt') || '';
      if (val.trim()) target.dataset.tooltip = val.trim();
    }
    const tip = target.classList.contains('no-tip') ? '' : target.dataset.tooltip;
    if (!tip || !tooltipEl) {
      hideTooltip();
      return;
    }
    clearTimeout(tooltipTimer);
    clearTimeout(hideTimer);
    // Already showing (moving from one tab to the next): the same tip stays up with the new text.
    if (tooltipEl.classList.contains('visible')) {
      tooltipEl.textContent = tip;
      updateTooltipPos();
      lastTooltipTime = Date.now();
      return;
    }
    // A tip waits for 0.8s of hover (less on the contribution graph), so passing over controls shows nothing; one that just closed (moving along a
    // toolbar) comes back at once.
    const warmDelay = (Date.now() - lastTooltipTime < 600) ? 0 : target.closest('.contrib-graph') ? GRAPH_TOOLTIP_DELAY : TOOLTIP_DELAY;
    tooltipTimer = setTimeout(() => {
      if (!target.isConnected || !tooltipEl) return;
      tooltipEl.textContent = tip;
      tooltipEl.classList.add('visible');
      updateTooltipPos();
      lastTooltipTime = Date.now();
    }, warmDelay);
  }, true);

  document.addEventListener('pointerout', (e) => {
    const related = e.relatedTarget as HTMLElement | null;
    const current = (e.target as HTMLElement).closest<HTMLElement>('[data-tooltip]');
    if (current && related && current.contains(related)) return;
    // A beat of grace, so stepping straight onto the next item keeps the tip up instead of blinking it.
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideTooltip, 70);
  }, true);

  document.addEventListener('pointerdown', hideTooltip, true);
  window.addEventListener('scroll', hideTooltip, true);
}

