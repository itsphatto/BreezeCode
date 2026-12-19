/* Behaviour shared by every preview. build.mjs puts ICONS and ICON_MOTION above this and wraps it into window.Breeze. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const spring = () => getComputedStyle(document.documentElement).getPropertyValue('--spring').trim();

/* ----- icons: Hugeicons drawn in place, Animate UI motion on hover ----- */
const draw = n => (ICONS[n] ?? []).map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
const svg = n => `<svg viewBox="0 0 24 24" data-icon="${n}" aria-hidden="true">${draw(n)}</svg>`;
const drawIcons = (r = document) => $$('.ico[data-i]', r).forEach(e => { if (!e.firstChild) e.innerHTML = svg(e.dataset.i); });
const NUDGE = { t: [{ f: [{ scale: '1' }, { scale: '1.14' }, { scale: '1' }], d: 400, e: 'ease-in-out' }] };
function playIcon(el) {
  const move = ICON_MOTION[el.dataset.icon] ?? { g: NUDGE };
  const play = (e, part) => {
    e.style.transformBox = 'fill-box'; e.style.transformOrigin = part.o ?? '50% 50%';
    for (const t of part.t) e.animate(t.f, { duration: t.d, delay: t.w ?? 0, easing: t.e });
  };
  if (el.getAnimations({ subtree: true }).length) return; // let the run finish
  if (move.g) play(el, move.g);
  move.p?.forEach((part, i) => {
    if (!part || !el.children[i]) return;
    if (part.t.some(t => t.f.some(f => 'strokeDasharray' in f))) el.children[i].setAttribute('pathLength', '1');
    play(el.children[i], part);
  });
}

/* ----- the gray block and the blue bar: the edge in front leaves first, so they stretch, then spring ----- */
function slide(block, parent, on, pad = 0) {
  const to = { left: on.offsetLeft + pad, right: parent.clientWidth - on.offsetLeft - on.offsetWidth + pad };
  const from = { left: parseFloat(block.style.left), right: parseFloat(block.style.right) };
  for (const s of ['left', 'right']) block.style[s] = to[s] + 'px';
  if (isNaN(from.left) || calm.matches || !on.offsetWidth) return;
  const ahead = to.left > from.left ? 'right' : 'left';
  for (const s of ['left', 'right']) block.animate([{ [s]: from[s] + 'px' }, { [s]: to[s] + 'px' }], { duration: s === ahead ? 380 : 520, easing: spring() });
}
function sliders() {
  const all = [];
  for (const [sel, cls, attr, pad] of [['.seg', 'thumb', 'aria-pressed', 0], ['.tabs', 'bar', 'aria-selected', 10]]) for (const p of $$(sel)) {
    if ($('.' + cls, p)) continue;
    const b = document.createElement('span'); b.className = cls; p.append(b);
    const place = () => { const on = $(`[${attr}="true"]`, p); if (on) slide(b, p, on, pad); };
    const pick = btn => {
      $$(`[${attr}]`, p).forEach(x => {
        x.setAttribute(attr, x === btn);
        if (cls === 'bar') x.tabIndex = x === btn ? 0 : -1;
        if (x.dataset.tab) $('#' + x.dataset.tab).hidden = x !== btn;
      });
      place();
    };
    p.addEventListener('click', e => { const t = e.target.closest(`[${attr}]`); if (t) pick(t); });
    if (cls === 'bar') p.addEventListener('keydown', e => {
      const tabs = $$('[role="tab"]', p), i = tabs.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); pick(n); }
    });
    all.push([p, () => { b.style.left = b.style.right = ''; place(); }]);
  }
  const fit = new ResizeObserver(() => all.forEach(a => a[1]()));
  all.forEach(a => fit.observe(a[0]));
  document.fonts.ready.then(() => all.forEach(a => a[1]()));
}

/* ----- rows: one gray block glides under the pointer, arrow keys walk the list ----- */
function glide(list) {
  if (list.classList.contains('gliding') || !$(':scope > button.row', list)) return;
  list.classList.add('gliding');
  const g = document.createElement('span'); g.className = 'glide'; list.prepend(g);
  list.addEventListener('pointerover', e => {
    const r = e.target.closest('button.row'); if (!r) return;
    g.classList.toggle('move', g.classList.contains('on'));
    g.style.transform = `translateY(${r.offsetTop}px)`; g.style.height = r.offsetHeight + 'px'; g.classList.add('on');
  });
  list.addEventListener('pointerleave', () => g.classList.remove('on', 'move'));
}

/* ----- dropdowns ----- */
const shut = (pop, focus) => {
  if (!pop?.classList.contains('open') || pop.classList.contains('still')) return;
  pop.classList.replace('open', 'closing');
  const b = $('[data-pop]', pop.parentElement);
  b?.setAttribute('aria-expanded', 'false'); if (focus) b?.focus();
  setTimeout(() => pop.classList.remove('closing'), calm.matches ? 0 : 320);
};
const open = pop => { $$('.pop.open').forEach(p => p !== pop && shut(p)); pop.classList.remove('closing'); pop.classList.add('open'); };

/* ----- switch and slider ----- */
function dragSwitch(s) {
  const knob = $('i', s); let from = null, was = 0, x = 0, last = 0, moved = false;
  s.addEventListener('pointerdown', e => { from = last = e.clientX; was = x = +(s.ariaChecked === 'true'); moved = false; s.setPointerCapture(e.pointerId); });
  s.addEventListener('pointermove', e => {
    if (from === null || (!moved && Math.abs(e.clientX - from) < 3)) return;
    moved = true; s.dataset.drag = 1;
    x = Math.min(1, Math.max(0, was + (e.clientX - from) / 14)); s.style.setProperty('--x', x);
    knob.style.boxShadow = `${last > e.clientX ? 3 : -3}px 0 3px rgb(255 255 255 / .5)`; last = e.clientX;
  });
  const end = () => { from = null; delete s.dataset.drag; s.style.removeProperty('--x'); knob.style.boxShadow = ''; };
  s.addEventListener('pointerup', () => { if (moved) s.ariaChecked = x > .5; end(); });
  s.addEventListener('pointercancel', end);
  s.addEventListener('click', () => { if (moved) moved = false; else s.ariaChecked = s.ariaChecked !== 'true'; });
}

function mount() {
  drawIcons(); sliders(); $$('.list').forEach(glide); $$('.switch').forEach(dragSwitch);
  for (const r of $$('.range input')) {
    const draw = () => { r.style.setProperty('--v', (r.value - r.min) / (r.max - r.min)); const o = $('output', r.closest('.range')); if (o) o.textContent = (r.dataset.steps?.split('|')[r.value]) ?? r.value + (r.dataset.unit ?? ''); };
    r.addEventListener('input', draw); draw();
  }
}

document.addEventListener('pointerover', e => {
  const host = e.target.closest?.('button, label.input');
  if (!host || host.disabled || host.contains(e.relatedTarget) || host.closest('.winbtns') || calm.matches || e.pointerType === 'touch') return;
  $$('svg[data-icon]', host).slice(0, 2).forEach(playIcon);
});
const skipIntro = () => $$('.intro.playing').forEach(el => el.getAnimations({ subtree: true }).forEach(a => a.finish()));
document.addEventListener('keydown', e => {
  skipIntro();
  if (e.key === 'Escape') $$('.pop.open').forEach(p => shut(p, true));
  const d = { ArrowDown: 1, ArrowUp: -1 }[e.key], list = d && document.activeElement.closest?.('.list');
  if (!list) return;
  const rows = $$('button.row', list), i = rows.indexOf(document.activeElement);
  if (i >= 0) { e.preventDefault(); rows[(i + d + rows.length) % rows.length].focus(); }
});
document.addEventListener('click', e => {
  const hit = s => e.target.closest(s);
  skipIntro();
  const pb = hit('[data-pop]');
  if (pb) {
    const pop = $('.pop', pb.parentElement);
    if (pop.classList.contains('open')) shut(pop);
    else { open(pop); pb.setAttribute('aria-expanded', 'true'); if (!e.detail) setTimeout(() => $('.row', pop)?.focus(), 60); }
  } else if (!hit('.pop')) $$('.pop.open').forEach(p => shut(p));
  /* a picked row: in a dropdown it also fills the button */
  const r = hit('[role="option"], [role="radio"]');
  if (r) {
    const attr = r.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-selected', box = r.closest('[data-one]') ?? r.parentElement;
    $$(`[role="${r.getAttribute('role')}"]`, box).forEach(x => x.setAttribute(attr, x === r));
    const out = r.closest('.dd') && $('[data-val]', r.closest('.dd'));
    if (out) { out.textContent = $('.grow', r).textContent; shut(r.closest('.pop'), true); }
  }
  const t = hit('[data-toggle]'); if (t) t.ariaPressed = t.ariaPressed !== 'true';
  if (hit('[data-intro]')) { // plays the first start, shows setup for two seconds, then rests on the sky again
    const el = $('.intro'); if (el.classList.contains('playing') || calm.matches) return;
    el.classList.add('playing'); setTimeout(() => el.classList.remove('playing'), 6500);
  }
  const again = hit('[data-replay]'); // closes and opens the sheet again, to show its motion
  if (again) {
    const el = $(again.dataset.replay), pop = el.classList.contains('pop');
    el.classList.add('closing'); if (pop) el.classList.remove('open');
    setTimeout(() => { el.classList.remove('closing'); if (pop) el.classList.add('open'); else { el.classList.add('playing'); setTimeout(() => el.classList.remove('playing'), 700); } }, 480);
  }
});
