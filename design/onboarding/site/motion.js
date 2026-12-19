/* The motion between setup steps, taken from the app (src/renderer/breeze/onboarding.ts) with its types removed.
   Changed here: which pieces travel (OB_BUTTONS; no panel grows, as there is none) and squircle corners in COPY_PROPS. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const STEP = { welcome: 0, name: 1, account: 2, tools: 3, home: 4 };
let step = STEP.welcome;
const SPRING = 'linear(0, .024, .084, .169, .268, .372, .476, .575, .665, .746, .816, .875, .923, .962, .991, 1.013, 1.029, 1.039, 1.044, 1.046, 1.045, 1.043, 1.039, 1.035, 1.03, 1.025, 1.021, 1.016, 1.012, 1.009, 1.006, 1.004, 1.002, 1.001, 1, .999, .998, .998, .998, .998, 1)';
/* ----- Motion between setup steps. One clock: everything that travels (the morphing pieces, the logo, the surface's
   clip, the heading going back) takes OB_D on OB_EASE, so pieces that move together stay together. The old step fades
   out where it was while the new one comes in; going forward the new heading's letters hop in, going back its parts
   fade in once the pieces have passed. ----- */
const OB_MOVE = SPRING; // reshaping in place (the launch's logo morph, the account form's glide)
const OB_PACE = 1.3; // stretches every step transition (durations and delays) evenly; 1 is the original pace
const OB_D = 760 * OB_PACE; // one flight
// SPRING, but exactly at rest for its last stretch (about 15%): an animation still a hair off 1 when it ends is redrawn
// at its rest position a frame later, so text shimmered as it settled and a ghost landed one device pixel off its piece
// and flicked as it took over.
const OB_RISE = SPRING.replace(/((?:, \.99\d)+), 1\)$/, (_m, g) => `${g.replace(/\.99\d/g, '1')}, 1)`);
// Everything that travels, resizes or scales settles on that spring: off the mark at once (a slow start reads as a
// stall after the click), a little past its place, and back to rest before the hand-off. Only opacity keeps a fade
// curve (OB_FADE): a spring's overshoot does nothing to it but cut the fade short.
const OB_EASE = OB_RISE;
// A ghost hands over to its real piece this long after it lands. Its copies' own animations have ended by then and
// hold nothing (fill 'backwards'): an animation still in effect draws its element through a transform, unsnapped to
// the pixel grid, so the hand-off shifted the picture a fraction of a pixel; for these last frames it already draws
// exactly as the piece will.
const OB_TAIL = 50;
// Fades: a gentle start, so one late frame can't jump far.
const OB_FADE = 'cubic-bezier(.4, 0, .2, 1)';
const stepEl = (n) => $(`.ob-step[data-step="${n}"]`);
const stepLogo = (n) => stepEl(n).querySelector('.ob-logo');
const motionOff = () => document.documentElement.classList.contains('win-jump');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let obAnims = [], obGhost = null, obBtnGhosts = [];
function stopObMotion() {
  obAnims.forEach(a => a.cancel());
  obAnims = [];
  obGhost?.remove();
  obGhost = null;
  obBtnGhosts.forEach(g => g.remove());
  obBtnGhosts = [];
  $$('.ob-leaving').forEach(unpinLeaving);
  const held = $$('.ob-held'); // a step left mid-flight shows its pieces as they are
  instantly(held, () => held.forEach(e => e.classList.remove('ob-held')));
  $('#onboard').classList.remove('ob-flying');
}
// A class change that mustn't transition. Hiding a button that has an opacity transition (Continue's .25s) faded it out
// and, on release, back in: a phantom at the start of a flight and a blink after it landed. .ob-settle turns
// transitions off; once the change has applied, it comes off again with nothing left to animate.
function instantly(els, change) {
  if (!els.length) { change(); return; }
  els.forEach(e => e.classList.add('ob-settle'));
  change();
  void getComputedStyle(els[0]).opacity;
  els.forEach(e => e.classList.remove('ob-settle'));
}
// The step being left stays exactly where it is while it fades: every step shares the same grid cell (breeze.css), so
// it and the new one overlap without either moving. (Lifting it out of the flow instead changed its layout, so all of
// it, the glass card included, had to be drawn again; the screen held the old picture until that was done, and the
// fade jumped to catch up.)
function pinLeaving(el) {
  el.classList.add('ob-leaving');
  el.inert = true; // whatever had focus in it lets go, and nothing in it takes the keys meanwhile
}
function unpinLeaving(el) {
  el.classList.add('hidden');
  el.classList.remove('ob-leaving');
  el.inert = false;
  const held = [...el.querySelectorAll('.ob-held')];
  instantly(held, () => held.forEach(e => e.classList.remove('ob-held')));
}
// Animations that pace themselves (base ms × OB_PACE) and ones on the shared clock (ms as given).
const obAnim = (el, frames, options) => {
  const paced = { ...options, duration: Number(options.duration ?? 0) * OB_PACE, delay: (options.delay ?? 0) * OB_PACE };
  const a = el.animate(frames, { fill: 'backwards', ...paced });
  obAnims.push(a);
  return a;
};
const obRun = (el, frames, options) => {
  const a = el.animate(frames, { fill: 'backwards', ...options });
  obAnims.push(a);
  return a;
};
const riseIn = (el, delay = 0) => obAnim(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay, easing: OB_RISE });
// A rise on the shared clock: starts at `at` ms into the flight, lasts `dur` ms.
const riseAt = (el, at, dur = OB_D * .55) => obRun(el, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: dur, delay: at, easing: OB_RISE });
const fadeAt = (el, at, dur = OB_D * .45) => obRun(el, [{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay: at, easing: OB_FADE });
// Splits a heading into one box per letter (once), words kept whole so it wraps as before; the heading keeps its
// text for screen readers and the letters are hidden from them.
function letterBoxes(h) {
  if (!h.dataset.split) {
    const text = h.textContent ?? '';
    h.setAttribute('aria-label', text);
    h.textContent = '';
    text.split(/(\s+)/).forEach(part => {
      if (!part) return;
      if (/^\s+$/.test(part)) { h.append(part); return; }
      const word = document.createElement('span');
      word.className = 'ob-word';
      word.setAttribute('aria-hidden', 'true');
      for (const { segment: ch } of new Intl.Segmenter().segment(part)) { // a Thai letter keeps its vowel and tone marks
        const s = document.createElement('span');
        s.className = 'ob-ch';
        s.textContent = ch;
        word.append(s);
      }
      h.append(word);
    });
    h.dataset.split = '1';
  }
  return [...h.querySelectorAll('.ob-ch')];
}
// Each letter in turn hops in from the left along a downward parabola: rising, over the top, and down into place. On
// the spring, its overshoot carries the last stretch of the arc on past the baseline, so each letter lands with a
// small dip and settles.
// Spaced so the last letter lands with the rest of the flight (about OB_D), and close enough that neighbours don't
// collide on the way.
const LETTER_FRAMES = Array.from({ length: 25 }, (_, k) => {
  const t = k / 24;
  return { transform: `translate(${-44 * (1 - t)}px, ${-26 * 4 * t * (1 - t)}px)`, opacity: Math.min(1, t * 2.5) };
});
function lettersIn(h, at = 0) {
  const boxes = letterBoxes(h), dur = OB_D * .5;
  const stagger = boxes.length > 1 ? Math.max(6, (OB_D * 1.05 - at - dur) / (boxes.length - 1)) : 0;
  boxes.forEach((s, i) => obRun(s, LETTER_FRAMES, { duration: dur, delay: at + i * stagger, easing: OB_RISE }));
}
/* ----- The step's pieces grow out of the last step's: Get started splits into the name box and Continue, those split
   into the sign-in choices, several merge back into one. A ghost per new piece carries a copy of the old piece to the
   new one's place and shape, cross-fading into a copy of the new one, and the real piece takes over where it lands. ----- */
const OB_BUTTONS = '.field .input, .ob-start, [data-signin]';
// A piece as it looks right now: its layout box (where it sits, untransformed), the transform it shows (a hover lift),
// and a deep copy with the properties that draw it written onto it. The rules that styled the piece depend on where it
// sits (.ob-form .signin-btns .btn, #obAccountNext...), so a copy of just its markup would look different elsewhere;
// written out like this it looks exactly like the piece wherever it goes, and the ghost lands on it pixel for pixel.
// `inset`: for a heading, where its text starts inside its box (the ghost carries the text, not the full-width box).

const stepButtons = (n) => n === STEP.home ? [] : [...stepEl(n).querySelectorAll(OB_BUTTONS)].filter(b => b.getClientRects().length);
// What draws a button, a text box, its label and icons, a heading's letters. (All ~540 computed properties, written
// one by one, cost 15-60ms on the click; this list is what these pieces actually vary.)
const COPY_PROPS = ['display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'box-sizing', 'width', 'height', 'min-width', 'min-height',
  'max-width', 'max-height', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom',
  'padding-left', 'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style',
  'border-bottom-style', 'border-left-style', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color',
  'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius', 'outline-style', 'outline-width',
  'outline-color', 'outline-offset', 'background-color', 'background-image', 'background-size', 'background-position', 'background-repeat',
  'background-clip', 'background-origin', 'box-shadow', 'opacity', 'visibility', 'overflow-x', 'overflow-y', 'transform', 'transform-origin',
  'filter', 'color', 'caret-color', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-feature-settings',
  'font-variation-settings', 'font-kerning', 'font-optical-sizing', 'line-height', 'letter-spacing', 'word-spacing', 'text-align', 'text-indent',
  'text-transform', 'text-decoration-line', 'text-decoration-color', 'text-decoration-style', 'text-shadow', 'text-rendering',
  '-webkit-font-smoothing', 'white-space', 'text-overflow', 'vertical-align', 'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink',
  'flex-basis', 'align-items', 'align-self', 'align-content', 'justify-content', 'justify-items', 'justify-self', 'row-gap', 'column-gap', 'order',
  'grid-template-columns', 'grid-template-rows', 'grid-auto-flow', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-linecap',
  'stroke-linejoin', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-opacity', 'object-fit', 'object-position', 'image-rendering', 'isolation',
  'mix-blend-mode', 'direction', 'unicode-bidi',
  // Get started and Continue are always their own layer (.btn.ob-start), which sits on the device-pixel grid apart from
  // a painted copy: at 125% the copy landed a pixel narrower and the button snapped wider as it took over.
  'will-change',
  // squircle corners, and the logos drawn as masks
  'corner-shape', 'mask-image', 'mask-size', 'mask-position', 'mask-repeat'];
// A heading's letter boxes (letterBoxes) all style alike, so theirs is read once per class: read one by one, they were
// most of the click's work going back to the name step (30ms).
function copyStyles(src, dst, memo = new Map()) {
  const key = src.matches('.ob-ch, .ob-word') ? src.className : '';
  let css = memo.get(key) ?? '';
  if (!css) {
    const cs = getComputedStyle(src);
    // Shared across a class, so no size: every letter took the first one's width and the heading spread apart mid-flight.
    for (const p of COPY_PROPS) if (!key || (p !== 'width' && p !== 'height')) css += `${p}:${cs.getPropertyValue(p)};`;
    if (key) memo.set(key, css);
  }
  // No animation or transition of its own, and no blur: the pieces carry it over opaque white, where it shows nothing,
  // but a blurring copy over the sky changed how the sky was drawn under it.
  (dst).style.cssText = `${css}animation:none;transition:none;backdrop-filter:none;`;
  // Unique ids stay unique, and no class rule (a hover, an icon's loop) reaches the copy.
  for (const a of ['id', 'for', 'class']) dst.removeAttribute(a);
  if (src instanceof HTMLInputElement) (dst).value = src.value;
  [...src.children].forEach((c, i) => { if (dst.children[i]) copyStyles(c, dst.children[i], memo); });
}
// The box a piece takes in the layout, centred where it shows: a hover lift (scale about the centre) doesn't move its
// centre, and the copy carries the lift itself.
// The size is the shown one undone by the lift's scale, not offsetWidth: that rounds to whole pixels, so the ghost
// landed up to half a pixel off the real piece and the piece snapped as it took over.
function layoutBox(b, [sx, sy]) {
  const r = b.getBoundingClientRect(), w = r.width / sx, h = r.height / sy;
  return new DOMRect(r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2, w, h);
}
// `settled`: where a piece is landing, its look once its own transitions finish (the name box was just focused and its
// lift shadow is still on the way in); otherwise the ghost lands on one look and the real piece shows another.
function shootButton(b, settled = false) {
  if (settled) b.classList.add('ob-settle'); // ends running transitions at their end values; the piece is hidden meanwhile
  const copy = b.cloneNode(true);
  copyStyles(b, copy);
  const t = getComputedStyle(b).transform, m = new DOMMatrixReadOnly(t === 'none' ? undefined : t);
  const scale = [m.a || 1, m.d || 1];
  const rect = layoutBox(b, scale);
  if (b.matches('.ob-held')) copy.style.opacity = '1'; // still landing: on screen it is its ghost, not hidden
  if (settled) b.classList.remove('ob-settle');
  return { rect, copy, scale };
}
// A heading: the ghost is the size of its text (a Range over its contents), not of its box, which may be the column's
// full width; the copy keeps its letter boxes, so its letters sit exactly as the real heading's do.
function shootText(h) {
  const copy = h.cloneNode(true);
  copyStyles(h, copy);
  const box = h.getBoundingClientRect(), range = document.createRange();
  range.selectNodeContents(h);
  const t = range.getBoundingClientRect();
  return { rect: t, copy, scale: [1, 1], inset: [t.left - box.left, t.top - box.top] };
}
// One copy in a ghost. A button or text box fills the ghost and lays itself out at the ghost's size as it changes (its
// words keep their size and place); a heading keeps its own size, placed so its text fills the ghost, and is scaled.
// Returns the layer and the parts of it that are words (they change over on their own, so labels never overlap).
function ghostLayer(s, text, keepLift) {
  const layer = document.createElement('div');
  layer.className = 'ob-layer';
  const c = s.copy.cloneNode(true); // one shot can feed several ghosts (a merge)
  const box = { margin: '0', translate: 'none', rotate: 'none', position: 'absolute' };
  if (text) {
    const [x, y] = s.inset ?? [0, 0];
    Object.assign(c.style, box, { left: `${-x}px`, top: `${-y}px`, transform: 'none', transformOrigin: `${x}px ${y}px` });
  } else {
    // The old piece starts with the lift it had (a hovered button is a little larger) and settles out of it.
    const [sx, sy] = s.scale;
    Object.assign(c.style, box, { left: '0', top: '0', width: '100%', height: '100%', whiteSpace: 'nowrap', transformOrigin: '50% 50%', transform: keepLift && (sx !== 1 || sy !== 1) ? `scale(${sx}, ${sy})` : 'none' });
    // A button clips its words while it's narrower than them; a text box's own input does that, and clipping the field
    // would cut off the input's lift shadow.
    if (c.querySelector('input')) c.querySelectorAll('input').forEach(i => Object.assign(i.style, { width: '100%', height: '100%' }));
    else c.style.overflow = 'hidden';
  }
  layer.append(c);
  let words;
  if (text) words = [c];
  else if (c.querySelector('input')) words = [...c.querySelectorAll('label')];
  else {
    // Bare words straight in the button get a box of their own to fade.
    [...c.childNodes].forEach(nd => { if (nd.nodeType === Node.TEXT_NODE && nd.textContent?.trim()) { const sp = document.createElement('span'); nd.replaceWith(sp); sp.append(nd); } });
    words = [...c.children];
  }
  return { layer, words };
}
// Going back, the heading travels too: the old step's title moves and resizes into the new one's, the words cross-fading.
const stepHeading = (n) => n === STEP.home ? null : stepEl(n).querySelector('h1, h2');
// Returns the elements that arrived this way, so playStep leaves them out of its own rise and fades.
function morphButtons(n, from) {
  return morphPieces(from, stepButtons(n));
}
// Pieces just landed under a pointer that hasn't moved since: no hover lift until it does (.ob-landed, breeze.css), or
// the landing would be followed at once by a second beat as the piece lifted under the resting pointer.
const obLanded = new Set();
document.addEventListener('pointermove', () => {
  if (!obLanded.size) return;
  obLanded.forEach(e => e.classList.remove('ob-landed'));
  obLanded.clear();
}, { passive: true });
function morphPieces(from, to, text = false) {
  if (!from.length || !to.length) return [];
  // In order: each new piece grows out of the old one in its place (the last old one when there are more new ones),
  // and old ones left over merge into the last new one.
  const pairs = [
    ...to.map((b, i) => [from[Math.min(i, from.length - 1)], b]),
    ...from.slice(to.length).map((f) => [f, to[to.length - 1]]),
  ];
  const timing = { duration: OB_D, easing: OB_EASE, fill: 'forwards' };
  const box = (r) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const shots = new Map(to.map(b => [b, text ? shootText(b) : shootButton(b, true)]));
  // The real pieces stay hidden under their ghosts (.ob-held: unseen, and deaf to the pointer).
  instantly(to, () => to.forEach(b => b.classList.add('ob-held')));
  const landsAs = new Set(), splitFrom = new Set();
  const flights = [];
  for (const [f, b] of pairs) {
    const t = shots.get(b);
    // Several old pieces merging into one: one lands as it; the others fade out under it while they converge. One old
    // piece splitting into several: one leaves as it; the others fade in under it as they separate. Copies of one piece
    // stacked at full strength would add up their shadows and edges.
    const mergeFollower = landsAs.has(b), splitFollower = splitFrom.has(f);
    landsAs.add(b);
    splitFrom.add(f);
    const ghost = document.createElement('div');
    ghost.className = `ob-ghost ob-btn-ghost${text ? ' ob-text-ghost' : ''}`;
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true; // the copies are buttons and a text box too; nothing in here takes focus
    const was = ghostLayer(f, text, true), now = ghostLayer(t, text, false);
    if (splitFollower) was.layer.querySelectorAll('input').forEach(i => { i.value = ''; }); // what was typed stays in one of them
    ghost.append(was.layer, now.layer);
    $('#onboard').append(ghost);
    obBtnGhosts.push(ghost);
    if (!mergeFollower) b.obGhost = ghost; // where the piece shows until it lands
    const move = ghost.animate([box(f.rect), box(t.rect)], { ...timing, endDelay: OB_TAIL });
    // The hand-over is one change in one task: the ghost goes and the real piece shows, so they reach the screen in
    // the same frame. (Ended by separate animations, the compositor dropped the ghost a frame before the page showed
    // the piece, and it blinked out as it landed.)
    move.onfinish = () => {
      ghost.remove();
      if (mergeFollower) return;
      instantly([b], () => { b.classList.remove('ob-held'); b.classList.add('ob-landed'); });
      obLanded.add(b);
    };
    obAnims.push(move);
    flights.push({ ghost, move, b, to: t.rect, shift: [0, 0] });
    if (mergeFollower) obRun(ghost, [{ opacity: 1 }, { opacity: 1, offset: .2 }, { opacity: 0, offset: .5 }, { opacity: 0 }], { duration: OB_D, fill: 'forwards' });
    else if (splitFollower) obRun(ghost, [{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 1 }], { duration: OB_D, fill: 'backwards' });
    // The two copies cross-fade additively (plus-lighter, breeze.css) over one window on one curve, so the shape never
    // dips or turns see-through and coverage goes straight from the old piece's to the new one's. Words change over
    // apart from it: the old words leave before the new ones come. What arrives holds nothing past the flight
    // (OB_TAIL); what leaves stays gone. Once the cross-fade is over (70% of the flight) the old copy goes and the new
    // one stops adding, as the logo does (glideLogo): drawn additively its words took other anti-aliasing than the
    // real piece's, and changed as it took over.
    const xf = { duration: OB_D, fill: 'forwards' }, xfIn = { duration: OB_D, fill: 'backwards' };
    obRun(was.layer, [{ opacity: 1 }, { opacity: 1, offset: 3 / 7 }, { opacity: 0 }], { duration: OB_D * .7, fill: 'forwards' }).onfinish = () => {
      was.layer.style.display = 'none';
      now.layer.style.mixBlendMode = 'normal';
      ghost.style.isolation = 'auto';
    };
    obRun(now.layer, [{ opacity: 0 }, { opacity: 0, offset: 3 / 7 }, { opacity: 1 }], { duration: OB_D * .7, fill: 'backwards' });
    if (!text) {
      was.words.forEach(w => obRun(w, [{ opacity: 1 }, { opacity: 0, offset: .42 }, { opacity: 0 }], xf));
      now.words.forEach(w => obRun(w, [{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1, offset: .8 }, { opacity: 1 }], xfIn));
      if (f.scale[0] !== 1 || f.scale[1] !== 1) obRun(was.layer.firstChild, [{ transform: `scale(${f.scale[0]}, ${f.scale[1]})` }, { transform: 'none', offset: .3 }, { transform: 'none' }], xf);
    } else {
      // A heading's text scales from the old size to the new with its ghost; the spring is at rest for its last
      // stretch, so the last frames draw the words unscaled, as the real heading's are.
      const k = t.rect.width / f.rect.width;
      obRun(was.layer.firstChild, [{ transform: 'none' }, { transform: `scale(${k})` }], timing);
      obRun(now.layer.firstChild, [{ transform: `scale(${1 / k})` }, { transform: 'none' }], { ...timing, fill: 'backwards' });
    }
  }
  // A piece can move while its ghost is on the way (the tools card grows when its scan comes back, pushing Continue
  // down). The ghost eases over to where the piece is now over the time left, rather than jumping onto its new path or
  // landing on empty card. Only the tools step lays out again mid-flight, so only there is it watched.
  if (to.some(b => b.closest('.tools'))) {
    const follow = () => {
      const live = flights.filter(x => x.move.playState === 'running');
      for (const x of live) {
        if (!x.b.isConnected) { x.ghost.remove(); continue; } // the list was drawn again meanwhile
        const r = x.b.getBoundingClientRect(); // held: unseen but laid out
        const dx = r.left - x.to.left, dy = r.top - x.to.top;
        if (Math.abs(dx) + Math.abs(dy) < .5) continue;
        x.to = r;
        x.shift = [x.shift[0] + dx, x.shift[1] + dy];
        const left = Math.max(16, OB_D - Number(x.move.currentTime ?? 0));
        const cur = getComputedStyle(x.ghost).translate;
        x.fix?.cancel();
        x.fix = obRun(x.ghost, [{ translate: cur === 'none' ? '0px 0px' : cur }, { translate: `${x.shift[0]}px ${x.shift[1]}px` }], { duration: left, easing: OB_RISE, fill: 'forwards' });
      }
      if (live.length) requestAnimationFrame(follow);
    };
    requestAnimationFrame(follow);
  }
  return to;
}
