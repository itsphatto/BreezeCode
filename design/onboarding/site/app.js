// Cut from the app (src/renderer/breeze/*.ts) by build.mjs: change it there, not here.

const ESCAPES                         = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

const esc = (s        )         => s.replaceAll(/[&<>]/g, c => ESCAPES[c]);

const escAttr = (s        )         => esc(s).replaceAll('"', '&quot;');

const wait = (ms        ) => new Promise      (r => setTimeout(r, ms));

const SPRING = 'linear(0, .024, .084, .169, .268, .372, .476, .575, .665, .746, .816, .875, .923, .962, .991, 1.013, 1.029, 1.039, 1.044, 1.046, 1.045, 1.043, 1.039, 1.035, 1.03, 1.025, 1.021, 1.016, 1.012, 1.009, 1.006, 1.004, 1.002, 1.001, 1, .999, .998, .998, .998, .998, 1)';
const errMsg = (e         )         => {
  const text = e instanceof Error ? e.message : String(e);
  return text.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/, '');
};

const BRAND_ICONS                         = {
  codex: 'codex.svg',
  claude: 'claude-mark.svg', // the orange mark alone, no tile behind it
  antigravity: 'antigravity.png',
  opencode: 'opencode.svg',
  copilot: 'githubcopilot_white.png', // light theme swaps in githubcopilot.png (breeze.css)
  local: 'ollama.svg',
  ollama: 'ollama.svg',
  gemini: 'gemini.svg',
  deepseek: 'deepseek.svg',
  dsh: 'deepseek.svg',
  openrouter: 'openrouter_mark.png', // light theme swaps in openrouter_mark_dark.svg (breeze.css)
};


const MONO_MARKS = new Set(['claude', 'codex', 'antigravity', 'opencode', 'copilot', 'local', 'gemini', 'openrouter', 'deepseek', 'dsh']);

const monoMark = (id                           , cls = '')         => id && MONO_MARKS.has(id) ? `<span class="board-mark board-mark-${id}${cls}" aria-hidden="true"></span>` : '';
const LINE_ICONS = {
  obCheck: [['path', { d: 'M5 13.2592L7.58583 15.9568C8.2525 16.6523 8.58583 17 9.00004 17C9.41425 17 9.74759 16.6523 10.4143 15.9568L19 7' }]],
  obAlert: [['path', { d: 'M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z' }], ['path', { d: 'M12 9V13' }], ['path', { d: 'M12.125 16.75H12' }], ['path', { d: 'M12.25 16.75C12.25 16.8881 12.1381 17 12 17C11.8619 17 11.75 16.8881 11.75 16.75C11.75 16.6119 11.8619 16.5 12 16.5C12.1381 16.5 12.25 16.6119 12.25 16.75Z' }]],
  obCopy: [['path', { d: 'M7.5 14.5C7.5 11.2002 7.5 9.55025 8.52513 8.52513C9.55025 7.5 11.2002 7.5 14.5 7.5C17.7998 7.5 19.4497 7.5 20.4749 8.52513C21.5 9.55025 21.5 11.2002 21.5 14.5C21.5 17.7998 21.5 19.4497 20.4749 20.4749C19.4497 21.5 17.7998 21.5 14.5 21.5C11.2002 21.5 9.55025 21.5 8.52513 20.4749C7.5 19.4497 7.5 17.7998 7.5 14.5Z' }], ['path', { d: 'M7.5 16.5C6.10355 16.5 5.40533 16.5 4.84402 16.3036C3.83866 15.9518 3.0482 15.1613 2.69641 14.156C2.5 13.5947 2.5 12.8964 2.5 11.5V9.5C2.5 6.20017 2.5 4.55025 3.52513 3.52513C4.55025 2.5 6.20017 2.5 9.5 2.5H11.5C12.8964 2.5 13.5947 2.5 14.156 2.69641C15.1613 3.0482 15.9518 3.83866 16.3036 4.84402C16.5 5.40533 16.5 6.10355 16.5 7.5' }]],
  obExternal: [['path', { d: 'M9 6.65032C9 6.65032 15.9383 6.10759 16.9154 7.08463C17.8924 8.06167 17.3496 15 17.3496 15M16.5 7.5L6.5 17.5' }]],
};
const formatAttr = ([k, v]                           )         => `${k}="${v}"`;
const iconBody = (name        )         =>
  (LINE_ICONS[name] ?? LINE_ICONS.dot)
    .map(([tag, a]) => {
      const attrs = Object.entries(a).map(formatAttr).join(' ');
      return `<${tag} ${attrs}/>`;
    })
    .join('');

function svgIcon(name        , size = 16)         {
  return `<svg class="ico-svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" data-icon="${name}" aria-hidden="true">${iconBody(name)}</svg>`;
}
function paintIcons(root             = document)       {
  root.querySelectorAll               ('svg[data-i]').forEach(s => {
    const name = s.dataset.i ?? 'dot';
    const size = s.dataset.size ?? '16';
    s.classList.add('ico-svg');
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    s.dataset.icon = name;
    s.innerHTML = iconBody(name);
    delete s.dataset.i;
  });
}
const MORPH_MS = 510;
const MORPH_EASE = 'cubic-bezier(.23, 1, .32, 1)'; // strong ease-out: a word arriving
const MORPH_MOVE = 'cubic-bezier(.65, 0, .35, 1)'; // ease-in-out: dots moving from one place on screen to another

const stillQuery = matchMedia('(prefers-reduced-motion: reduce)');
const stillMotion = ()          => stillQuery.matches;
const smoothScroll = ()                 => (stillMotion() ? 'instant' : 'smooth');
const animateEl = Element.prototype.animate;
Element.prototype.animate = function (frames, options) {
  if (!stillMotion()) return animateEl.call(this, frames, options);
  return animateEl.call(this, frames, { ...(typeof options === 'number' ? {} : options), duration: 1, delay: 0, endDelay: 0, iterations: 1 });
};

const textMorphs = new WeakMap                         ();
function stopTextMorph(el             )       { textMorphs.get(el)?.(); }
// Each letter's place inside `el`, from its text nodes (code points, so an emoji stays one letter).
function charBoxes(el             )            {
  const o = el.getBoundingClientRect(), r = document.createRange(), out            = [];
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    let i = 0;
    for (const ch of n.textContent ?? '') {
      r.setStart(n, i); r.setEnd(n, i += ch.length);
      const b = r.getBoundingClientRect();
      out.push({ ch, x: b.left - o.left, y: b.top - o.top });
    }
  }
  return out;
}
// For each new letter, the index of the old letter it came from (-1: new). Spaces never pair.
function pairLetters(a          , b          )           {
  const n = a.length, m = b.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] && a[i].trim() ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const to = new Array        (m).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[i] === b[j] && a[i].trim() && L[i][j] === L[i + 1][j + 1] + 1) to[j++] = i++;
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  return to;
}
// `width: false` keeps the box at its new width from the start (a heading in a centred row: easing its width slides
// the row and rewraps the new words mid-morph); the old letters then start from where they stood on screen.
// `apart: true` for a line whose words slide past each other: the old letters leave together first, and the new ones come
// in once the kept ones have made room, so none is drawn over another.
function morphText(el             , text        , layout             , { width = true, apart = false } = {})       {
  stopTextMorph(el);
  if (el.textContent === text) return;
  // Out of sight it is a plain swap. Under the power saver a fade (one layer on the compositor) stands in for the
  // letter-by-letter blur, which lays out and filters every letter for half a second.
  const shown = decorVisible(el);
  const still = stillMotion() || powerSaver();
  const was = shown && !still ? charBoxes(el) : [], r0 = el.getBoundingClientRect();
  el.textContent = text;
  layout?.();
  if (!shown) return;
  if (still) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MORPH_MS, easing: MORPH_EASE }); return; }
  const r1 = el.getBoundingClientRect(), w0 = r0.width, w1 = r1.width;
  const dx = width ? 0 : r0.left - r1.left, dy = width ? 0 : r0.top - r1.top;
  const before = was.map(c => ({ ch: c.ch, x: c.x + dx, y: c.y + dy }));
  // Where each letter lands as plain text: letter spans lose kerning (up to ~3px over a line), so each aims here instead.
  const land = charBoxes(el).filter(c => c.ch.trim());
  // Those wider letters can wrap a line that only just fits: the box keeps the plain text's height meanwhile, so
  // nothing around it (a centred column, the prompt under it) moves. Each letter still aims at `land`.
  const { height: heightWas, width: widthWas, textAlign: alignWas } = el.style, plain = getComputedStyle(el);
  el.style.height = plain.height;
  // Its width too, or the box slips to the letters' width once it has eased and back at the end. Centred text would
  // also slide with the box as it eases; from the left, only the letters' own moves carry them.
  el.style.width = plain.width;
  el.style.textAlign = 'left';
  // One line stays one line: wider letters wrapped the last word while the box was still easing open, and it flew in
  // from the line below.
  const { whiteSpace: wrapWas } = el.style;
  if (land.every(c => Math.abs(c.y - land[0].y) < 1)) el.style.whiteSpace = 'nowrap';
  // The new text as letters, a word to a nowrap span, so they can move on their own and lines still break at spaces.
  // Letters that stay side by side move in one piece: drawn one by one their spacing differs a hair from the plain text.
  const old = before.map(c => c.ch), from = pairLetters(old, land.map(c => c.ch)), kept = new Set(from);
  const letters                                  = []; // j: its (first) letter's place in the text, spaces left out
  let j = 0;
  el.textContent = '';
  for (const part of text.split(/(\s+)/)) {
    if (!part) continue;
    if (/^\s/.test(part)) { el.append(part); continue; }
    const word = el.appendChild(document.createElement('span'));
    word.className = 'tm-w';
    [...part].forEach((ch, i) => {
      if (i && from[j] >= 0 && from[j] === from[j - 1] + 1) letters[letters.length - 1].c.textContent += ch;
      else {
        const c = word.appendChild(document.createElement('span'));
        c.className = 'tm-c'; c.textContent = ch;
        letters.push({ c, j });
      }
      j++;
    });
  }
  el.classList.add('tm-run');
  const after = charBoxes(el).filter(c => c.ch.trim());
  const anims              = [], ghosts                = [], soft = 'blur(4px)';
  const move = { duration: MORPH_MS, easing: MORPH_MOVE };
  // Letters that leave roll up and out, new ones roll up in from below, left to right a beat apart (capped for long text).
  const roll = (i        ) => (apart ? 0 : Math.min(i, 24) * 12);
  // Each letter sits at its landing spot until the plain text takes over at the end. They travel by left/top, not a
  // transform: a letter moved by a transform keeps the picture Chrome drew of it where it started, so it came to rest
  // up to a pixel off and popped into place when its animation ended.
  letters.forEach(({ c, j }) => {
    const k = from[j], x = land[j].x - after[j].x, y = land[j].y - after[j].y;
    c.style.left = `${x}px`; c.style.top = `${y}px`;
    if (k >= 0) anims.push(c.animate([{ left: `${before[k].x - after[j].x}px`, top: `${before[k].y - after[j].y}px` }, { left: `${x}px`, top: `${y}px` }], move));
    else anims.push(c.animate([{ opacity: 0, filter: soft, top: `calc(${y}px + .8em)` }, { opacity: 1, filter: 'blur(0)', top: `${y}px` }], { duration: MORPH_MS, delay: MORPH_MS * (apart ? .55 : .15) + roll(j), easing: MORPH_EASE, fill: 'backwards' }));
  });
  // Letters that leave: a copy where each stood, blurring away.
  before.forEach((b, i) => {
    if (kept.has(i) || !b.ch.trim()) return;
    const g = el.appendChild(document.createElement('span'));
    g.className = 'tm-ghost';
    g.textContent = b.ch;
    g.style.left = `${b.x}px`; g.style.top = `${b.y}px`;
    // Where its letter landed may be off by the border and line box: move it by the difference.
    const o = el.getBoundingClientRect(), r = document.createRange();
    r.selectNodeContents(g);
    const p = r.getBoundingClientRect();
    g.style.left = `${2 * b.x - (p.left - o.left)}px`; g.style.top = `${2 * b.y - (p.top - o.top)}px`;
    ghosts.push(g);
    anims.push(g.animate([{ opacity: 1, filter: 'blur(0)', transform: 'none' }, { opacity: 0, filter: soft, transform: 'translateY(-.8em)' }], { duration: MORPH_MS * (apart ? .4 : .6), delay: roll(i), easing: MORPH_EASE, fill: 'both' }));
  });
  if (width && Math.abs(w1 - w0) > .5) anims.push(el.animate([{ width: `${w0}px` }, { width: `${w1}px` }], move));
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    anims.forEach(a => a.cancel());
    ghosts.forEach(g => g.remove());
    el.classList.remove('tm-run');
    el.style.height = heightWas;
    el.style.width = widthWas;
    el.style.textAlign = alignWas;
    el.style.whiteSpace = wrapWas;
    el.textContent = text;
    if (textMorphs.get(el) === end) textMorphs.delete(el);
  };
  textMorphs.set(el, end);
  Promise.all(anims.map(a => a.finished)).then(end, () => {});
}


function decorVisible(el         )          {
  if (!el.isConnected || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
}
const STEP = { welcome: 0, name: 1, signIn: 2, agent: 3, tools: 4, home: 5 };
let step = Math.min(appState.step, STEP.home);
let user              = appState.user;
// Who to greet: the name they gave us wins over the one their account came with.
const displayName = () => appState.name || user?.name || null;
// The line above a user's message: their picture and name.
const userWhoHtml = () => `<div class="who">${avatarHtml(user, '')}<b>${esc(displayName() ?? 'You')}</b></div>`;
const nameInput = $                     ('#obName');
const termsBox = $                  ('#obTerms'), accountNext = $                   ('#obAccountNext');
function goStep(n        )       {
  const prev = step;
  $$('.ob-prewarm').forEach(s => { s.classList.remove('ob-prewarm'); s.inert = false; });
  // Clicked on mid-flight: pieces still waiting under their ghosts are shown first, or their copies would be invisible.
  obBtnGhosts.forEach(g => g.remove());
  obBtnGhosts = [];
  const held = $$('.ob-held');
  instantly(held, () => held.forEach(e => e.classList.remove('ob-held')));
  $$('.ob-start > span').forEach(stopTextMorph); // whole words again before the button is copied
  const moving = prev !== n && !appState.onboarded && !motionOff() && !reducedMotion();
  const fromEls = moving ? stepButtons(prev) : [];
  const fromButtons = fromEls.map(b => shootButton(b));
  const oldHeading = moving && n < prev ? stepHeading(prev) : null;
  const fromHeading = oldHeading?.getClientRects().length ? [shootText(oldHeading)] : [];
  stopObMotion();
  // The old step leaves on screen: pinned where it is and faded out under the new one (playStep), not cut away.
  const leaving = moving && !stepEl(prev).classList.contains('hidden') ? stepEl(prev) : null;
  if (leaving) pinLeaving(leaving);
  step = n; appState.step = n; saveApp();
  $$('.ob-step').forEach(s => s.classList.toggle('hidden', Number(s.dataset.step) !== n && s !== leaving));
  if (n === STEP.name) { nameInput.value = (displayName() ?? '').slice(0, 40).replace(/[\uD800-\uDBFF]$/, ''); } // the cut mustn't split an emoji
  if (n === STEP.signIn) { renderConnected(); termsBox.checked = !!appState.termsAcceptedAt; syncAccountNext(); }
  // The tool scan starts on the name step, so its lists (and so the steps' heights) are usually final before the agent
  // step shows; a scan landing mid-flight re-centred the whole step in one frame.
  if (n === STEP.name || n === STEP.agent || n === STEP.tools) detectTools().catch(() => { /* the step shows the error */ });
  if (n === STEP.home && Date.now() - homeReadyAt > 15_000) renderHome();
  // Once set up, Home covers the sky with a panel of its own, so the sky goes (breeze.css).
  $('#onboard').classList.toggle('settled', appState.onboarded);
  syncTitleBar(); // Home's title bar is the theme's, setup's is the sky
  playStep(prev, n, fromButtons, fromHeading, fromEls, leaving);
}
$$('[data-next]').forEach(b => b.onclick = () => goStep(step + 1));
// Home is built while the tools step is up, at idle, so the click that opens it doesn't also have to build it; then it
// stays drawn, nearly invisible and still .hidden, behind that step (.ob-prewarm), so its fade-in starts from a finished
// picture instead of waiting a few frames for one and jumping to catch up. Only once the tools step has landed
// (playStep), so its first draw can't cost the flight frames.
let homeReadyAt = 0;
function prepareHome()       {
  const build = () => {
    if (step !== STEP.tools) return;
    renderHome();
    homeReadyAt = Date.now();
    const home = stepEl(STEP.home);
    home.classList.add('ob-prewarm');
    home.inert = true;
  };
  if ('requestIdleCallback' in window) requestIdleCallback(build, { timeout: 1500 }); else setTimeout(build, 300);
}

/* ----- Motion between setup steps. One clock: everything that travels (the morphing pieces, the logo, the
   heading going back) takes OB_D on OB_EASE, so pieces that move together stay together. The old step fades
   out where it was while the new one comes in; going forward the new heading's letters hop in, going back its parts
   fade in once the pieces have passed. ----- */
const OB_MOVE = SPRING; // reshaping in place (the launch's logo morph, a step's column changing height)
const OB_PACE = 1.3; // stretches every step transition (durations and delays) evenly; 1 is the original pace
const OB_D = 760 * OB_PACE; // one flight
// SPRING, but exactly at rest for its last stretch (about 15%): an animation still a hair off 1 when it ends is redrawn
// at its rest position a frame later, so text shimmered as it settled and a ghost landed one device pixel off its piece
// and flicked as it took over.
const OB_RISE = SPRING.replace(/((?:, \.99\d)+), 1\)$/, (_m, g        ) => `${g.replace(/\.99\d/g, '1')}, 1)`);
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
const stepEl = (n        ) => $(`.ob-step[data-step="${n}"]`);
const stepLogo = (n        ) => stepEl(n).querySelector             ('.ob-logo');
const motionOff = () => document.documentElement.classList.contains('win-jump');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let obAnims              = [], obBtnGhosts                = [];
function stopObMotion()       {
  obAnims.forEach(a => a.cancel());
  obAnims = [];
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
function instantly(els           , change            )       {
  if (!els.length) { change(); return; }
  els.forEach(e => e.classList.add('ob-settle'));
  change();
  void getComputedStyle(els[0]).opacity;
  els.forEach(e => e.classList.remove('ob-settle'));
}
// The step being left stays exactly where it is while it fades: every step shares the same grid cell (breeze.css), so
// it and the new one overlap without either moving. (Lifting it out of the flow instead changed its layout, so all of
// it had to be drawn again; the screen held the old picture until that was done, and the fade jumped to catch up.)
function pinLeaving(el             )       {
  el.classList.add('ob-leaving');
  el.inert = true; // whatever had focus in it lets go, and nothing in it takes the keys meanwhile
}
function unpinLeaving(el             )       {
  el.classList.add('hidden');
  el.classList.remove('ob-leaving');
  el.inert = false;
  const held = [...el.querySelectorAll('.ob-held')];
  instantly(held, () => held.forEach(e => e.classList.remove('ob-held')));
}
// Animations that pace themselves (base ms × OB_PACE) and ones on the shared clock (ms as given).
const obAnim = (el         , frames            , options                          ) => {
  const paced = { ...options, duration: Number(options.duration ?? 0) * OB_PACE, delay: (options.delay ?? 0) * OB_PACE };
  const a = el.animate(frames, { fill: 'backwards', ...paced });
  obAnims.push(a);
  return a;
};
const obRun = (el         , frames            , options                          ) => {
  const a = el.animate(frames, { fill: 'backwards', ...options });
  obAnims.push(a);
  return a;
};
const riseIn = (el         , delay = 0) => obAnim(el, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay, easing: OB_RISE });
// A rise on the shared clock: starts at `at` ms into the flight, lasts `dur` ms.
const riseAt = (el         , at        , dur = OB_D * .55) => obRun(el, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: dur, delay: at, easing: OB_RISE });
const fadeAt = (el         , at        , dur = OB_D * .45) => obRun(el, [{ opacity: 0 }, { opacity: 1 }], { duration: dur, delay: at, easing: OB_FADE });
// Splits a heading into one box per letter (once), words kept whole so it wraps as before; the heading keeps its
// text for screen readers and the letters are hidden from them.
function letterBoxes(h             )                {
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
  return [...h.querySelectorAll             ('.ob-ch')];
}
// Each letter in turn hops in from the left along a downward parabola: rising, over the top, and down into place. On
// the spring, its overshoot carries the last stretch of the arc on past the baseline, so each letter lands with a
// small dip and settles.
// Spaced so the last letter lands with the rest of the flight (about OB_D), and close enough that neighbours don't
// collide on the way.
const LETTER_FRAMES             = Array.from({ length: 25 }, (_, k) => {
  const t = k / 24;
  return { transform: `translate(${-44 * (1 - t)}px, ${-26 * 4 * t * (1 - t)}px)`, opacity: Math.min(1, t * 2.5) };
});
function lettersIn(h             , at = 0)       {
  const boxes = letterBoxes(h), dur = OB_D * .5;
  const stagger = boxes.length > 1 ? Math.max(6, (OB_D * 1.05 - at - dur) / (boxes.length - 1)) : 0;
  boxes.forEach((s, i) => obRun(s, LETTER_FRAMES, { duration: dur, delay: at + i * stagger, easing: OB_RISE }));
}
/* ----- The step's pieces grow out of the last step's: the sign-in choices merge
   back into one. A ghost per new piece carries a copy of the old piece to the
   new one's place and shape, cross-fading into a copy of the new one, and the real piece takes over where it lands. ----- */
const OB_BUTTONS = '.ob-start, [data-signin]';
// A piece as it looks right now: its layout box (where it sits, untransformed), the transform it shows (a hover lift),
// and a deep copy with the properties that draw it written onto it. The rules that styled the piece depend on where it
// sits (.ob-sheet .ob-start, .ob-choices .ob-btn...), so a copy of just its markup would look different elsewhere;
// written out like this it looks exactly like the piece wherever it goes, and the ghost lands on it pixel for pixel.
// `inset`: for a heading, where its text starts inside its box (the ghost carries the text, not the full-width box).

const stepButtons = (n        ) => n === STEP.home ? [] : [...stepEl(n).querySelectorAll             (OB_BUTTONS)].filter(b => b.getClientRects().length);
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
  // Continue is always its own layer (.ob-start), which sits on the device-pixel grid apart from
  // a painted copy: at 125% the copy landed a pixel narrower and the button snapped wider as it took over.
  'will-change',
  // Squircle corners, and the logos drawn as masks.
  'corner-shape', 'mask-image', 'mask-size', 'mask-position', 'mask-repeat'];
// A heading's letter boxes (letterBoxes) all style alike, so theirs is read once per class: read one by one, they were
// most of the click's work going back to the name step (30ms).
function copyStyles(src         , dst         , memo = new Map                ())       {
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
  (dst               ).style.cssText = `${css}animation:none;transition:none;backdrop-filter:none;`;
  // Unique ids stay unique, and no class rule (a hover, an icon's loop) reaches the copy.
  for (const a of ['id', 'for', 'class']) dst.removeAttribute(a);
  if (src instanceof HTMLInputElement) (dst                    ).value = src.value;
  [...src.children].forEach((c, i) => { if (dst.children[i]) copyStyles(c, dst.children[i], memo); });
}
// The box a piece takes in the layout, centred where it shows: a hover lift (scale about the centre) doesn't move its
// centre, and the copy carries the lift itself.
// The size is the shown one undone by the lift's scale, not offsetWidth: that rounds to whole pixels, so the ghost
// landed up to half a pixel off the real piece and the piece snapped as it took over.
function layoutBox(b             , [sx, sy]                  )          {
  const r = b.getBoundingClientRect(), w = r.width / sx, h = r.height / sy;
  return new DOMRect(r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2, w, h);
}
// `settled`: where a piece is landing, its look once its own transitions finish (the name box was just focused and its
// lift shadow is still on the way in); otherwise the ghost lands on one look and the real piece shows another.
function shootButton(b             , settled = false)             {
  if (settled) b.classList.add('ob-settle'); // ends running transitions at their end values; the piece is hidden meanwhile
  const copy = b.cloneNode(true)               ;
  copyStyles(b, copy);
  const t = getComputedStyle(b).transform, m = new DOMMatrixReadOnly(t === 'none' ? undefined : t);
  const scale                   = [m.a || 1, m.d || 1];
  if (b.matches('.ob-held')) copy.style.opacity = '1'; // still landing: on screen it is its ghost, not hidden
  const rect = layoutBox(b, scale);
  if (settled) b.classList.remove('ob-settle');
  return { rect, copy, scale };
}
// A heading: the ghost is the size of its text (a Range over its contents), not of its box, which may be the column's
// full width; the copy keeps its letter boxes, so its letters sit exactly as the real heading's do.
function shootText(h             )             {
  const copy = h.cloneNode(true)               ;
  copyStyles(h, copy);
  const box = h.getBoundingClientRect(), range = document.createRange();
  range.selectNodeContents(h);
  const t = range.getBoundingClientRect();
  return { rect: t, copy, scale: [1, 1], inset: [t.left - box.left, t.top - box.top] };
}
// One copy in a ghost. A button or text box fills the ghost and lays itself out at the ghost's size as it changes (its
// words keep their size and place); a heading keeps its own size, placed so its text fills the ghost, and is scaled.
// Returns the layer and the parts of it that are words (they change over on their own, so labels never overlap).
function ghostLayer(s            , text         , keepLift         )                                           {
  const layer = document.createElement('div');
  layer.className = 'ob-layer';
  const c = s.copy.cloneNode(true)               ; // one shot can feed several ghosts (a merge)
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
    if (c.querySelector('input')) c.querySelectorAll             ('input').forEach(i => Object.assign(i.style, { width: '100%', height: '100%' }));
    else c.style.overflow = 'hidden';
  }
  layer.append(c);
  let words           ;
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
const stepHeading = (n        ) => n === STEP.home ? null : stepEl(n).querySelector             ('h1, h2');
// Returns the elements that arrived this way, so playStep leaves them out of its own rise and fades.
function morphButtons(n        , from              )                {
  return morphPieces(from, stepButtons(n));
}
function morphPieces(from              , to               , text = false)                {
  if (!from.length || !to.length) return [];
  // In order: each new piece grows out of the old one in its place (the last old one when there are more new ones),
  // and old ones left over merge into the last new one.
  const pairs                              = [
    ...to.map((b, i)                            => [from[Math.min(i, from.length - 1)], b]),
    ...from.slice(to.length).map((f)                            => [f, to[to.length - 1]]),
  ];
  const timing = { duration: OB_D, easing: OB_EASE, fill: 'forwards'             };
  const box = (r         )           => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const shots = new Map(to.map(b => [b, text ? shootText(b) : shootButton(b, true)]));
  // The real pieces stay hidden under their ghosts (.ob-held: unseen, and deaf to the pointer).
  instantly(to, () => to.forEach(b => b.classList.add('ob-held')));
  const landsAs = new Set             (), splitFrom = new Set            ();
  const flights                                                                                                                   = [];
  for (const [f, b] of pairs) {
    const t = shots.get(b)              ;
    // Several old pieces merging into one: one lands as it; the others fade out under it while they converge. One old
    // piece splitting into several: one leaves as it; the others fade in under it as they separate. Copies of one piece
    // stacked at full strength would add up their shadows and edges.
    const mergeFollower = landsAs.has(b), splitFollower = splitFrom.has(f);
    landsAs.add(b);
    splitFrom.add(f);
    const ghost = document.createElement('div');
    ghost.className = 'ob-ghost';
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true; // the copies are buttons and a text box too; nothing in here takes focus
    const was = ghostLayer(f, text, true), now = ghostLayer(t, text, false);
    if (splitFollower) was.layer.querySelectorAll('input').forEach(i => { i.value = ''; }); // what was typed stays in one of them
    ghost.append(was.layer, now.layer);
    $('#onboard').append(ghost);
    obBtnGhosts.push(ghost);
    const move = ghost.animate([box(f.rect), box(t.rect)], { ...timing, endDelay: OB_TAIL });
    // The hand-over is one change in one task: the ghost goes and the real piece shows, so they reach the screen in
    // the same frame. (Ended by separate animations, the compositor dropped the ghost a frame before the page showed
    // the piece, and it blinked out as it landed.)
    move.onfinish = () => {
      ghost.remove();
      if (mergeFollower) return;
      instantly([b], () => b.classList.remove('ob-held'));
    };
    obAnims.push(move);
    flights.push({ ghost, move, b, to: t.rect, shift: [0, 0] });
    if (mergeFollower) obRun(ghost, [{ opacity: 1 }, { opacity: 1, offset: .2 }, { opacity: 0, offset: .5 }, { opacity: 0 }], { duration: OB_D, fill: 'forwards' });
    else if (splitFollower) obRun(ghost, [{ opacity: 0 }, { opacity: 1, offset: .25 }, { opacity: 1 }], { duration: OB_D, fill: 'backwards' });
    // The two copies cross-fade additively (plus-lighter, onboarding.css) over one window on one curve, so the shape never
    // dips or turns see-through and coverage goes straight from the old piece's to the new one's. Words change over
    // apart from it: the old words leave before the new ones come. What arrives holds nothing past the flight
    // (OB_TAIL); what leaves stays gone. Once the cross-fade is over (70% of the flight) the old copy goes and the new
    // one stops adding: drawn additively its words took other anti-aliasing than the
    // real piece's, and changed as it took over.
    const xf = { duration: OB_D, fill: 'forwards'             }, xfIn = { duration: OB_D, fill: 'backwards'             };
    obRun(was.layer, [{ opacity: 1 }, { opacity: 1, offset: 3 / 7 }, { opacity: 0 }], { duration: OB_D * .7, fill: 'forwards' }).onfinish = () => {
      was.layer.style.display = 'none';
      now.layer.style.mixBlendMode = 'normal';
      ghost.style.isolation = 'auto';
    };
    obRun(now.layer, [{ opacity: 0 }, { opacity: 0, offset: 3 / 7 }, { opacity: 1 }], { duration: OB_D * .7, fill: 'backwards' });
    if (!text) {
      was.words.forEach(w => obRun(w, [{ opacity: 1 }, { opacity: 0, offset: .42 }, { opacity: 0 }], xf));
      now.words.forEach(w => obRun(w, [{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1, offset: .8 }, { opacity: 1 }], xfIn));
      if (f.scale[0] !== 1 || f.scale[1] !== 1) obRun(was.layer.firstChild           , [{ transform: `scale(${f.scale[0]}, ${f.scale[1]})` }, { transform: 'none', offset: .3 }, { transform: 'none' }], xf);
    } else {
      // A heading's text scales from the old size to the new with its ghost; the spring is at rest for its last
      // stretch, so the last frames draw the words unscaled, as the real heading's are.
      const k = t.rect.width / f.rect.width;
      obRun(was.layer.firstChild           , [{ transform: 'none' }, { transform: `scale(${k})` }], timing);
      obRun(now.layer.firstChild           , [{ transform: `scale(${1 / k})` }, { transform: 'none' }], { ...timing, fill: 'backwards' });
    }
  }
  // A piece can move while its ghost is on the way (the tools list grows when its scan comes back, pushing Continue
  // down). The ghost eases over to where the piece is now over the time left, rather than jumping onto its new path or
  // landing on nothing. Only the agent and build tools steps lay out again mid-flight, so only there is it watched.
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
// What a step is made of, for its parts to come in one by one: nothing fades a group that a travelling piece sits in.
const OB_GROUPS = '.ob-sheet, .ob-words, form, #obAccount, #obSignin, .ob-choices';
const stepParts = (c         )            => c.matches(OB_GROUPS) ? [...c.children].flatMap(stepParts) : [c];
function playStep(prev        , n        , fromButtons               = [], fromHeading               = [], fromEls                = [], leaving                     = null)       {
  const el = stepEl(n), logo = stepLogo(n);
  const settled = () => {
    $('#onboard').classList.remove('ob-flying');
    if (n === STEP.tools) prepareHome();
    // What had focus just went away with the old screen; a keyboard or screen reader user lands on the new one.
    if (n !== STEP.name && !el.contains(document.activeElement)) el.querySelector             ('h1, h2')?.focus({ preventScroll: true });
  };
  // Focus the name box now, not when the animations end: the heading's stagger would otherwise eat the first keystrokes.
  if (n === STEP.name) { nameInput.focus({ preventScroll: true }); nameInput.setSelectionRange(nameInput.value.length, nameInput.value.length); nameSize = 0; placeName(); }
  if (prev !== n && !appState.onboarded && !motionOff()) {
    $('#onboard').classList.add('ob-flying');
    // Coming back to the welcome replays its intro otherwise; each step's own entrance is below, not its CSS rise and
    // (Home's) view fade on top of it.
    el.getAnimations({ subtree: true }).filter(a => a instanceof CSSAnimation && ['rise', 'fade'].includes(a.animationName)).forEach(a => a.cancel());
    if (reducedMotion()) {
      // Reduced motion: the new screen fades in, nothing travels.
      if (n !== STEP.home) [...el.children].forEach(c => obAnim(c, [{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease' }));
    } else {
      // The leaving step's pieces that ghosts carry are hidden in it.
      const carried = [...fromEls];
      if (logo) fadeAt(logo, OB_D * .2); // back on the welcome, the one step with a logo
      const heading = stepHeading(n);
      if (heading) {
        const back = fromHeading.length > 0, oldHeading = stepHeading(prev);
        const morphed = [...morphButtons(n, fromButtons), ...(back ? morphPieces(fromHeading, [heading], true) : [])];
        if (back && oldHeading) carried.push(oldHeading);
        const parts = [...el.children].flatMap(stepParts).filter(c => c !== logo && c !== heading && c.getClientRects().length && !morphed.some(m => m === c));
        // Going back, what didn't travel fades in once the travelling pieces are under way; going forward the
        // heading's letters hop in and the rest rises in under it.
        if (back) parts.forEach(c => fadeAt(c, OB_D * .25));
        else { lettersIn(heading, OB_D * .12); parts.forEach((c, i) => riseAt(c, OB_D * (.28 + i * .04))); }
      } else if (prev < n) {
        // Setup's last Continue: Home fades up under the tools step as that fades away, and its panel settles in, all
        // on one clock with a gentle start (Home's first frame is a heavy one; a late frame mustn't jump far).
        obRun(el, [{ opacity: 0 }, { opacity: 1 }], { duration: OB_D * .72, easing: OB_FADE });
        obRun($('.home-main', el), [{ transform: 'translateY(16px) scale(.985)' }, { transform: 'none' }], { duration: OB_D * .72, easing: OB_EASE });
        obRun($('.home-head', el), [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: OB_D * .62, delay: 90, easing: OB_EASE });
      }
      instantly(carried, () => carried.forEach(e => e.classList.add('ob-held')));
      if (leaving) {
        // The old step fades out where it was, drifting a little the way the flow goes, over the start of the flight.
        const away = n > prev ? -10 : 10;
        const gone = { duration: OB_D * .36, fill: 'forwards'             };
        const exits = [...leaving.children].map(c => {
          obRun(c, [{ translate: '0 0' }, { translate: `0 ${away}px` }], { ...gone, easing: OB_RISE });
          return obRun(c, [{ opacity: 1 }, { opacity: 0 }], { ...gone, easing: OB_FADE });
        });
        exits[0].onfinish = () => { if (step !== prev) unpinLeaving(leaving); }; // it can arrive after the user is already back here
      }
    }
  }
  if (leaving && !obAnims.length) unpinLeaving(leaving);
  if (obAnims.length) Promise.all(obAnims.map(a => a.finished)).then(settled, () => { /* a newer step took over */ });
  else settled();
}
/* ----- What a step shows changing while it is up ----- */
// Its column's height glides, and with it everything on the step (it is centred).
let sheetGliding = false;
function glideSheet(change            )       {
  const sheet = stepEl(step).querySelector             ('.ob-sheet');
  if (sheetGliding || !sheet?.getClientRects().length || $('#onboard').classList.contains('ob-flying') || motionOff() || reducedMotion()) { change(); return; }
  const from = sheet.getBoundingClientRect().height;
  sheetGliding = true;
  try { change(); } finally { sheetGliding = false; }
  const to = sheet.getBoundingClientRect().height;
  if (Math.abs(to - from) < 1) return;
  sheet.style.overflow = 'clip';
  sheet.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 560 * OB_PACE, easing: OB_MOVE }).onfinish = () => { sheet.style.overflow = ''; };
}
const fadeNew = (els                   )       => { if (!motionOff() && !reducedMotion()) for (const e of els) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 * OB_PACE, easing: OB_FADE }); };
// The first draw of each screen makes the GPU build its shader programs (20-40ms, a stall at the start of that step's
// first transition). Once the welcome has settled (init.ts reveal), each hidden step is drawn for a few frames, nearly invisible behind
// it, along with the morph's own effects (an additive cross-fade, an animated clip), so those programs exist before
// it goes on to the name.
let prewarmed = false;
function prewarmSteps()       {
  if (prewarmed || step !== STEP.welcome || appState.onboarded || motionOff() || reducedMotion() || $('#onboard').classList.contains('ob-flying')) return;
  prewarmed = true;
  const steps = $$('.ob-step').filter(s => s.classList.contains('hidden'));
  steps.forEach(s => { s.classList.add('ob-prewarm'); s.inert = true; });
  const probe = document.createElement('div');
  probe.className = 'ob-prewarm-probe';
  probe.setAttribute('aria-hidden', 'true');
  probe.innerHTML = '<i></i><i></i>';
  $('#onboard').append(probe);
  probe.animate([{ clipPath: 'inset(0 round 1px)' }, { clipPath: 'inset(4px round 12px)' }], { duration: 120 });
  let frames = 0;
  const done = () => {
    if (++frames < 4) { requestAnimationFrame(done); return; }
    // Home stays drawn ahead if the tools step is up by now (prepareHome).
    steps.forEach(s => { if (s.classList.contains('ob-prewarm') && !(step === STEP.tools && s.classList.contains('home-step'))) { s.classList.remove('ob-prewarm'); s.inert = false; } });
    probe.remove();
  };
  requestAnimationFrame(done);
}

/* ----- Name ----- */
$('#obNameForm').onsubmit = e => {
  e.preventDefault();
  const name = nameInput.value.trim();
  if (!name) return;
  appState.name = name;
  goStep(STEP.signIn);
};
// The name is as large as fits. One that would come out larger over two lines, broken at a space, gets two; at 40
// letters at most, it never has to be cut off. The typewriter line stands in for the box's own caret, which can't be
// drawn thicker; where it goes is read off the ruler, an unseen copy of the text.
const nameField = nameInput.parentElement               , nameAsk = $('#nameHeading'), nameRuler = $('#obRuler'), nameCaret = $('#obCaret');
const nameInk = document.createElement('canvas').getContext('2d')                            ;
let nameSize = 0, askRest = 0, nameZoom              = [];
function placeName()       {
  if (!nameField.clientWidth) return; // the step is hidden
  if (nameInput.value.includes('\n')) nameInput.value = nameInput.value.replace(/\s*\n\s*/g, ' '); // pasted
  const { value, selectionStart, selectionEnd } = nameInput, W = nameField.clientWidth * .95, H = Math.min(330, innerHeight * .45) / 1.14, askTop = nameAsk.getBoundingClientRect().top;
  const zoomAt = nameZoom[0]?.currentTime ?? null;
  nameZoom.forEach(a => a.finish()); // it would scale what is measured
  nameInk.font = `500 100px ${getComputedStyle(nameField).fontFamily}`;
  nameInk.letterSpacing = '-3px';
  const fit = (s        ) => W / Math.max(1, nameInk.measureText(s).width) * 100;
  // Thai, Lao, Khmer and Burmese would break inside a word, so they keep to one line.
  const text = value.trimEnd(), breaks = [...text.matchAll(/[\u0E00-\u0EFF\u1000-\u109F\u1780-\u17FF]/.test(text) ? /$^/g : / /g)].map(b => Math.min(fit(text.slice(0, b.index)), fit(text.slice(b.index + 1))));
  const size = Math.floor(Math.max(Math.min(fit(text), H), Math.min(Math.max(0, ...breaks), H / 2)));
  nameField.style.fontSize = `${size}px`;
  nameRuler.textContent = value;
  const box = nameField.getBoundingClientRect(), at = document.createRange();
  let x = box.width / 2, y = box.height / 2;
  if (nameRuler.firstChild) {
    at.setStart(nameRuler.firstChild, selectionEnd);
    const r = at.getBoundingClientRect();
    x = r.left - box.left;
    y = r.top - box.top + r.height / 2;
    if (selectionEnd === value.length) x += size * (getComputedStyle(nameInput).direction === 'rtl' ? -.09 : .055); // clear of the last letter
  }
  nameCaret.style.left = `${x}px`;
  nameCaret.style.top = `${y}px`;
  nameCaret.hidden = selectionStart !== selectionEnd;
  nameCaret.getAnimations().forEach(a => { if (a instanceof CSSAnimation) a.currentTime = 0; }); // solid while you type
  const rest = nameAsk.getBoundingClientRect().top;
  if (nameSize === size && askRest === rest) nameZoom.forEach(a => { a.currentTime = zoomAt; }); // only the typing line moved: carry on
  else if (nameSize && !motionOff() && !reducedMotion()) {
    const ease = { duration: 180, easing: 'cubic-bezier(.23, 1, .32, 1)' };
    nameZoom = [nameField.animate([{ scale: nameSize / size }, { scale: 1 }], ease),
      nameAsk.animate([{ translate: `0 ${askTop - rest}px` }, { translate: '0 0' }], ease)]; // stays right above the name
  }
  nameSize = size;
  askRest = rest;
}
for (const type of ['input', 'selectionchange']) nameInput.addEventListener(type, placeName);
addEventListener('resize', placeName);
nameInput.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  $                 ('#obNameForm').requestSubmit();
});

const initialsOf = (name        ) => name.trim().split(/\s+/).slice(0, 2).map(w => [...w.replace(/^[เ-ไ](?=.)/, '')][0] ?? '').join('').toUpperCase(); // by code point: w[0] splits an emoji. A Thai vowel written before its consonant is not an initial
// A guest (no account signed in) gets the classic gray silhouette, head and shoulders cut off by the circle (styles
// under ".avatar.guest" in breeze.css); an account without a picture gets its initials.
const GUEST_FACE = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="15.5" r="7.5"/><path d="M4 41c0-9.4 7.2-15.5 16-15.5S36 31.6 36 41z"/></svg>';
const guestAvatarHtml = (title        ) => `<span class="avatar guest" title="${escAttr(title)}">${GUEST_FACE}</span>`;
function avatarHtml(u             , title        )         {
  if (!u) return guestAvatarHtml(title);
  if (u.avatar) return `<img class="avatar" src="${escAttr(u.avatar)}" alt="" title="${escAttr(title)}">`;
  return `<span class="avatar tint-host" title="${escAttr(title)}">${esc(initialsOf(u.name))}</span>`;
}

const onboardSignin = $('#obSignin');
let signinRoot = onboardSignin;
const si = (part        ) => $(`[data-si="${part}"]`, signinRoot);
// The panel changing (buttons, waiting, device code, connected) glides the step's height, and whatever just appeared
// fades in.
function glideAccount(change            )       {
  const shown = () => $$('#obConnected, .ob-choices > *, .ob-wait > *, .ob-code > *').filter(e => e.getClientRects().length);
  if (sheetGliding || signinRoot !== onboardSignin || step !== STEP.signIn) { change(); return; }
  const before = new Set(shown());
  glideSheet(change);
  if (!$('#onboard').classList.contains('ob-flying')) fadeNew(shown().filter(e => !before.has(e)));
}
function signinView(waiting         )       {
  const hadFocus = signinRoot.contains(document.activeElement); // the part that has it is about to hide
  glideAccount(() => {
    si('choices').classList.toggle('hidden', waiting);
    si('wait').classList.toggle('hidden', !waiting);
    if (waiting) { si('error').classList.add('hidden'); si('code').classList.add('hidden'); }
  });
  if (hadFocus) (waiting ? si('cancel') : $('[data-signin]', signinRoot)).focus();
}
// What failed and why, then how to fix it.
function signinError(provider        , why        , fix = `press Continue with ${provider} and finish on the page that opens.`)       {
  if (/^[a-z_]+$/.test(why)) why = why[0].toUpperCase() + why.slice(1).replaceAll('_', ' '); // a bare code from the provider (access_denied)
  glideAccount(() => {
    signinView(false);
    si('errorText').innerHTML = `<p>${esc(`Couldn't sign in with ${provider}. ${why.replace(/\.? Try again\.?$/, '').replace(/([^.!?])$/, '$1.')}`)}</p><p>${esc(`To fix: ${fix}`)}</p>`;
    si('error').classList.remove('hidden');
  });
}
let signinProvider = 'GitHub'; // the one asked for last, for an error that doesn't say
async function startSignIn(provider        )                {
  signinProvider = provider;
  signinView(true);
  si('msg').textContent = `Finish signing in with ${provider} there.`;
  const r = await api.auth.start(provider).catch((e         ) => ({ error: errMsg(e) })                      );
  if (r.error === 'not-configured') signinError(provider, 'This copy of Breeze has no client ID for it.', 'add one to .env or breeze.config.json and restart Breeze, or continue as a guest.');
  else if (r.error) signinError(provider, r.error);
}
function bindSignin(root             )       {
  $$('[data-signin]', root).forEach(b => b.onclick = () => void startSignIn(b.dataset.signin ?? 'GitHub'));
  $('[data-si="cancel"]', root).onclick = () => { background(api.auth.cancel()); signinView(false); };
  $('[data-si="copy"]', root).onclick = () => background(navigator.clipboard.writeText(si('codeText').textContent ?? '').then(() => toast('Code copied')));
}
bindSignin(onboardSignin);
// Signed in, the account screen's buttons give way to who they're signed in as.
function renderConnected()       {
  const row = $('#obConnected');
  const html = user ? `${avatarHtml(user, '')}<span>Connected as <b>${esc(user.name)}</b><small>${esc(user.provider)}</small></span>` : '';
  if (row.classList.contains('hidden') === !user && row.innerHTML === html) return; // nothing changed: nothing to glide
  glideAccount(() => {
    $('#obSignin').classList.toggle('hidden', !!user);
    row.classList.toggle('hidden', !user);
    row.innerHTML = html;
  });
  syncAccountNext();
}
function syncAccountNext()       {
  accountNext.disabled = !termsBox.checked;
  $('#obAccountNextLabel').textContent = user ? 'Continue' : 'Continue as guest';
  for (const c of ['ob-guest', 'ob-link']) accountNext.classList.toggle(c, !user); // a guest gets a quiet link under the sign-in pills
}
termsBox.onchange = syncAccountNext;
$$                   ('.ob-terms a').forEach(a => a.onclick = e => { e.preventDefault(); background(api.sys.openExternal(a.href)); });
// Both ways on need the box ticked, with or without an account. Leaving mid sign-in drops that sign-in.
function leaveAccount()       {
  if (!termsBox.checked) return;
  if (!si('wait').classList.contains('hidden')) { background(api.auth.cancel()); signinView(false); }
  appState.termsAcceptedAt ??= Date.now();
  goStep(STEP.agent);
}
accountNext.onclick = leaveAccount;

api.auth.onEvent(ev => {
  if (ev.t === 'code') {
    glideAccount(() => {
      si('msg').textContent = 'The code is copied. Paste it on the GitHub page that opened.';
      si('codeText').textContent = ev.code ?? '';
      si('code').classList.remove('hidden');
    });
    if (document.activeElement === si('cancel')) si('copy').focus();
    si('openPage').onclick = () => background(api.sys.openExternal(ev.uri ?? 'https://github.com/login/device'));
  } else if (ev.t === 'waiting') {
    si('msg').textContent = `Finish signing in with ${ev.provider} there.`;
  } else if (ev.t === 'done' && ev.user) {
    setUser(ev.user);
    signinView(false);
    // On the account screen the row that replaces the buttons says it; the box to tick is what's next.
    if (signinRoot === onboardSignin) { if (!appState.onboarded && step === STEP.signIn) (termsBox.checked ? accountNext : termsBox).focus(); }
    else { toast(`Signed in as ${ev.user.name}`); closeModal(); }
  } else if (ev.t === 'error') signinError(ev.provider ?? signinProvider, ev.text ?? 'The sign-in stopped.');
});


const CLAUDE_ALIAS_LABELS                         = { fable: 'Fable 5.2', opus: 'Opus 5.5', sonnet: 'Sonnet 5.5', haiku: 'Haiku 5.5' };
function versionLabel(v                           )         {
  if (!v) return '';
  if (CLAUDE_ALIAS_LABELS[v.toLowerCase()]) return CLAUDE_ALIAS_LABELS[v.toLowerCase()];
  if (/^\d/.test(v)) return `v${v}`;
  // "gpt-6.1-sol" reads "GPT 6.1 Sol".
  if (/^gpt-[\w.-]+$/i.test(v)) return v.split('-').map((p, i) => (i === 0 ? 'GPT' : p[0].toUpperCase() + p.slice(1))).join(' ');
  return /^[a-z]+$/.test(v) ? v[0].toUpperCase() + v.slice(1) : v;
}

function toolInstall(t              )                                  {
  const cmd = t.cmd || (t.hint && /^(?:winget|brew|xcode-select)\b/.test(t.hint) ? t.hint : null);
  if (cmd) return { attrs: `data-run-cmd="${escAttr(cmd)}"`, does: `Installs ${t.name} in a terminal: ${cmd}` };
  if (t.url) return { attrs: `data-get="${escAttr(t.url)}"`, does: `Opens the ${t.name} download page: ${t.url}` };
  return { attrs: '', does: t.hint ?? '' };
}

const svg16 = (body        ) => `<svg viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;
const badge = (bg        , fg        , label        , size = 6.4) =>
  svg16(`<rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="${bg}"/><text x="8" y="11.2" text-anchor="middle" font-family="Instrument Sans,Segoe UI,sans-serif" font-weight="800" font-size="${size}" fill="${fg}">${label}</text>`);

const ICONS = {

  git: svg16('<path d="M8 1.6 14.4 8 8 14.4 1.6 8z" fill="#f05033"/><path d="M6.4 5.2v5.6M6.4 6.6 9.6 9.4" stroke="#fff" stroke-width="1.1" stroke-linecap="round"/><circle cx="6.4" cy="10.6" r="1" fill="#fff"/><circle cx="9.6" cy="9.4" r="1" fill="#fff"/><circle cx="6.4" cy="5" r="1" fill="#fff"/>'),
  node: svg16('<path d="M8 1.3 13.8 4.6v6.8L8 14.7 2.2 11.4V4.6z" fill="#8cc84b" fill-opacity=".2" stroke="#8cc84b" stroke-width="1.2" stroke-linejoin="round"/><path d="M6 6.2v3.6M10 6.2v3.6M6 6.2l4 3.6" stroke="#8cc84b" stroke-width="1.2" stroke-linecap="round"/>'),
  py: svg16('<path d="M8 1.5c-3 0-3 1.3-3 2.3V6h3.2v.6H3.6C2.3 6.6 1.5 7.6 1.5 9.4s.8 2.9 2 2.9H5V10.5c0-1.2 1-2.2 2.2-2.2h3.3c1 0 1.8-.8 1.8-1.8V3.8c0-1.2-1.2-2.3-4.3-2.3z" fill="#3776ab"/><path d="M8 14.5c3 0 3-1.3 3-2.3V10H7.8v-.6h4.6c1.3 0 2.1-1 2.1-2.8s-.8-2.9-2-2.9H11v1.8c0 1.2-1 2.2-2.2 2.2H5.5c-1 0-1.8.8-1.8 1.8v2.7c0 1.2 1.2 2.3 4.3 2.3z" fill="#ffd43b"/>'),
  cpp: '<svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-lang-cpp" width="16" height="16"/></svg>',
  cs: badge('#68217a', '#ffffff', 'C#'),
  java: '<svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-lang-java" width="16" height="16"/></svg>',
  rust: '<svg viewBox="0 0 16 16" aria-hidden="true"><use href="#i-lang-rust" width="16" height="16"/></svg>',
  go: badge('#00add8', '#ffffff', 'GO', 5.4),
  lua: svg16('<circle cx="7.5" cy="8.5" r="6" fill="#000080"/><circle cx="7.5" cy="8.5" r="6" fill="none" stroke="#7a7aff" stroke-width=".8"/><circle cx="10" cy="6" r="1.6" fill="#fff"/><circle cx="13.5" cy="2.5" r="1.4" fill="#7a7aff"/>'),
  php: badge('#777bb4', '#ffffff', 'PHP', 4.6),
  sql: svg16('<ellipse cx="8" cy="4" rx="5" ry="2" fill="#42a5f5" fill-opacity=".25" stroke="#42a5f5" stroke-width="1.2"/><path d="M3 4v8c0 1.1 2.2 2 5 2s5-.9 5-2V4M3 8c0 1.1 2.2 2 5 2s5-.9 5-2" fill="none" stroke="#42a5f5" stroke-width="1.2"/>'),
  rb: svg16('<path d="M4 2.5h8l2.5 3.5L8 14 1.5 6z" fill="#cc342d" fill-opacity=".25" stroke="#cc342d" stroke-width="1.2" stroke-linejoin="round"/><path d="M1.5 6h13M5.5 6 8 14l2.5-8M4 2.5 5.5 6 8 2.5 10.5 6 12 2.5" fill="none" stroke="#cc342d" stroke-width=".9" stroke-linejoin="round"/>'),
  kt: badge('#7f52ff', '#ffffff', 'KT', 5.4),
  swift: badge('#f05138', '#ffffff', 'SW', 5.4),
  dart: svg16('<path d="M4 1.5 1.5 4v7l3.2 3.5h7l2.8-2.8V6.5L9 1.5z" fill="#0175c2" fill-opacity=".25"/><path d="M4 1.5h5l5.5 5v5.2L4.7 1.9zM1.5 4l9 9.5h-5.8L1.5 11z" fill="#0175c2"/>'),
  zig: badge('#f7a41d', '#1e1e1e', 'ZIG', 4.4),
  scala: svg16('<path d="M4 2.5c3 .8 8 1 8 1v2.5s-5-.2-8-1zM4 6.8c3 .8 8 1 8 1v2.5s-5-.2-8-1zM4 11c3 .8 8 1 8 1v2.5s-5-.2-8-1z" fill="#dc322f"/>'),
  elixir: svg16('<path d="M8.2 1.5c-2.5 2.6-4.7 6-4.7 8.6 0 2.4 2 4.4 4.5 4.4s4.5-1.8 4.5-4.3c0-3-2.6-4.3-2.6-6.6-1 1.3-1.5 2.3-1.7 3.4-.6-1.6-.4-3.7 0-5.5z" fill="#6e4a7e"/><path d="M6.2 9.5c-.3 1.5.4 3 1.8 3.3" fill="none" stroke="#c3a0d6" stroke-width=".9" stroke-linecap="round"/>'),
  haskell: svg16('<path d="M1.5 13.5 5 8 1.5 2.5h2.6L7.6 8l-3.5 5.5z" fill="#5e5086"/><path d="M5.1 13.5 8.6 8 5.1 2.5h2.6l7 11h-2.6l-2.2-3.4-2.2 3.4z" fill="#8f4e8b"/><path d="M11.4 6.2h3.1v1.5h-2.2zM12.3 8.5h2.2V10h-1.2z" fill="#5e5086"/>'),
  r: badge('#276dc3', '#ffffff', 'R'),
  perl: badge('#39457e', '#ffffff', 'PL', 5.4),
  groovy: badge('#4298b8', '#ffffff', 'GR', 5.4),
  shell: svg16('<rect x="1.5" y="2.5" width="13" height="11" rx="2" fill="#4caf50" fill-opacity=".14" stroke="#4caf50" stroke-width="1.2"/><path d="m4.3 6 2.2 2-2.2 2M8 10.5h3.5" fill="none" stroke="#4caf50" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  powershell: svg16('<path d="M3.4 2.5h11.1l-1.9 11H1.5z" fill="#012456" stroke="#2d7dd2" stroke-width="1" stroke-linejoin="round"/><path d="m5 5.4 3.1 2.6-3.7 2.6M8.3 10.6h2.9" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>'),
  html: svg16('<path d="M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5" fill="none" stroke="#f16529" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><path d="m9 3.5-2 9" stroke="#f9a77d" stroke-width="1.4" stroke-linecap="round"/>'),
};
/* ----- Setup's agent and build tools steps: rows of logos. A gray one isn't on this computer; picking it turns the
   step's button into its install ----- */
// Every build tool and language server Settings lists (main.ts sys:detect, lsp.ts INSTALL): what each is for, and its logo (ICONS).
const OB_TOOLS                                                               = {
  git: { name: 'Git', what: 'Saves versions of your work', icon: 'git' },
  node: { name: 'Node.js', what: 'Runs JavaScript, and installs most agents', icon: 'node' },
  python: { name: 'Python', what: 'Runs Python projects', icon: 'py' },
  cc: { name: 'C/C++', what: 'Builds C, C++ and Rust projects', icon: 'cpp' },
  dotnet: { name: 'C#', what: 'Builds C# projects', icon: 'cs' },
  java: { name: 'Java', what: 'Builds Java projects', icon: 'java' },
  maven: { name: 'Maven', what: 'Builds bigger Java projects, and needs Java too', icon: 'java' },
  rust: { name: 'Rust', what: 'Builds Rust projects', icon: 'rust' },
  cargo: { name: 'Cargo', what: 'Builds Rust projects, and comes with Rust', icon: 'rust' },
  go: { name: 'Go', what: 'Builds Go projects', icon: 'go' },
  dlv: { name: 'Delve', what: 'Debugs Go projects, and needs Go too', icon: 'go' },
  lua: { name: 'Lua', what: 'Runs Lua scripts', icon: 'lua' },
  php: { name: 'PHP', what: 'Runs PHP projects', icon: 'php' },
  sqlite: { name: 'SQLite', what: 'Runs SQL files', icon: 'sql' },
  ruby: { name: 'Ruby', what: 'Runs Ruby projects', icon: 'rb' },
  kotlin: { name: 'Kotlin', what: 'Builds Kotlin projects', icon: 'kt' },
  swift: { name: 'Swift', what: 'Builds Swift projects', icon: 'swift' },
  dart: { name: 'Dart', what: 'Runs Dart projects', icon: 'dart' },
  zig: { name: 'Zig', what: 'Builds Zig projects', icon: 'zig' },
  scala: { name: 'Scala', what: 'Builds Scala projects', icon: 'scala' },
  elixir: { name: 'Elixir', what: 'Runs Elixir projects', icon: 'elixir' },
  haskell: { name: 'Haskell', what: 'Builds Haskell projects', icon: 'haskell' },
  r: { name: 'R', what: 'Runs R scripts', icon: 'r' },
  perl: { name: 'Perl', what: 'Runs Perl scripts', icon: 'perl' },
  groovy: { name: 'Groovy', what: 'Runs Groovy scripts', icon: 'groovy' },
  bash: { name: 'Bash', what: 'Runs shell scripts', icon: 'shell' },
  zsh: { name: 'Zsh', what: 'Runs Zsh scripts', icon: 'shell' },
  powershell: { name: 'PowerShell', what: 'Runs PowerShell scripts', icon: 'powershell' },
  'lsp-python': { name: 'Python checks', what: 'Checks Python code as you type, and needs Node.js to install', icon: 'py' },
  'lsp-rust': { name: 'Rust checks', what: 'Checks Rust code as you type, and needs Rust to install', icon: 'rust' },
  'lsp-go': { name: 'Go checks', what: 'Checks Go code as you type, and needs Go to install', icon: 'go' },
  'lsp-clangd': { name: 'C/C++ checks', what: 'Checks C/C++ code as you type', icon: 'cpp' },
  'lsp-csharp': { name: 'C# checks', what: 'Checks C# code as you type, and needs the .NET SDK to install', icon: 'cs' },
  'lsp-css': { name: 'Web checks', what: 'Checks CSS, HTML and JSON code as you type, and needs Node.js to install', icon: 'html' },
  'lsp-java': { name: 'Java checks', what: 'Checks Java code as you type', icon: 'java' },
  'lsp-php': { name: 'PHP checks', what: 'Checks PHP code as you type, and needs Node.js to install', icon: 'php' },
  'lsp-ruby': { name: 'Ruby checks', what: 'Checks Ruby code as you type, and needs Ruby to install', icon: 'rb' },
  'lsp-kotlin': { name: 'Kotlin checks', what: 'Checks Kotlin code as you type', icon: 'kt' },
  'lsp-swift': { name: 'Swift checks', what: 'Checks Swift code as you type, and comes with Swift', icon: 'swift' },
  'lsp-dart': { name: 'Dart checks', what: 'Checks Dart code as you type, and comes with Dart', icon: 'dart' },
  'lsp-zig': { name: 'Zig checks', what: 'Checks Zig code as you type', icon: 'zig' },
  'lsp-scala': { name: 'Scala checks', what: 'Checks Scala code as you type, and needs Coursier to install', icon: 'scala' },
  'lsp-elixir': { name: 'Elixir checks', what: 'Checks Elixir code as you type', icon: 'elixir' },
  'lsp-haskell': { name: 'Haskell checks', what: 'Checks Haskell code as you type, and needs GHCup to install', icon: 'haskell' },
  'lsp-r': { name: 'R checks', what: 'Checks R code as you type, and needs R to install', icon: 'r' },
  'lsp-perl': { name: 'Perl checks', what: 'Checks Perl code as you type, and needs Node.js to install', icon: 'perl' },
  'lsp-groovy': { name: 'Groovy checks', what: 'Checks Groovy code as you type', icon: 'groovy' },
};
let obLooking = false, obScanError = '';
let obAgentPick                = null; // an agent that isn't here yet, picked to install; it becomes the main one once found
const obToolPicks = new Set        ();
// An install runs in a terminal of its own, so Breeze only learns how it went by looking again: 'running' until the next
// scan, then 'unseen' if that didn't find it. One that couldn't start keeps its command, to run by hand.
const obInstalls = new Map                                                             ();
const obNote = (what        , fix        ) => `<div class="ob-note" role="alert">${svgIcon('obAlert')}<div><p>${what}</p><p>To fix: ${fix}</p></div></div>`;
const obVersion = (t                            ) => versionLabel(t.version).replace(/^v(?=\d)/, 'Version ') || 'Installed';
const OB_COLOR_LOGOS = new Set(['codex', 'antigravity', 'gemini', 'deepseek', 'dsh']); // shown in their own colours; the rest take the text's
const obAgents = ()                 => (appState.detect?.agents ?? []).filter(a => a.found || !a.api) // API agents show once connected
  .map(a => ({ id: a.id, name: a.name.replace(/ \(.*/, ''), found: a.found, version: a.version, cmd: a.install, url: a.url }));
function obTools()                 {
  const d = appState.detect;
  if (!d) return [];
  const byId = new Map                      ([...d.tools, ...(d.servers ?? [])].map(t => [t.id, t]));
  return Object.entries(OB_TOOLS).flatMap(([id, { name }]) => {
    const t = byId.get(id);
    return t ? [{ ...t, name }] : [];
  });
}
// How the installs started from this step are doing.
function obInstallNotes(tools                )         {
  const missing = tools.filter(t => !t.found), named = (s        ) => esc(missing.filter(t => obInstalls.get(t.id) === s).map(t => t.name).join(', '));
  const running = named('running'), unseen = named('unseen');
  return (running ? `<p class="ob-small">Finish installing ${running} in the terminal that opened.</p>` : '')
    + (unseen ? `<p class="ob-small">Still waiting for ${unseen}. Finish the install, then come back here.</p>` : '')
    + missing.map(t => {
      const s = obInstalls.get(t.id);
      return typeof s === 'object' ? obNote(esc(`Couldn't install ${t.name}. ${s.why}`), `run <code>${esc(s.cmd)}</code> in a terminal, then come back here.`) : '';
    }).join('');
}
function obAgentsHtml()         {
  const agents = obAgents();
  return `<div class="ob-logos">${agents.map(a => {
    const mark = OB_COLOR_LOGOS.has(a.id) ? `<img src="assets/icons/${BRAND_ICONS[a.id]}" alt="">` : monoMark(a.id) || `<b>${esc(a.name[0])}</b>`;
    return `<button class="ob-pick" type="button" data-pick="${escAttr(a.id)}" aria-label="${escAttr(a.found ? a.name : `${a.name}, not installed yet`)}">${mark}</button>`;
  }).join('')}</div>${obInstallNotes(agents)}`;
}
function obBuildToolsHtml()         {
  const tools = obTools();
  const group = (label        , id        , list                ) => !list.length ? '' : `<div class="ob-group" data-part="${list.length / tools.length}" role="group" aria-labelledby="${id}"><p class="ob-small" id="${id}">${label}</p><div class="ob-logos">${list.map(t => {
    const { icon, what } = OB_TOOLS[t.id], body = `${ICONS[icon]}<span>${esc(t.name)}</span>`;
    return t.found ? `<span class="ob-have" title="${escAttr(obVersion(t))}">${body}</span>`
      : `<button class="ob-pick" type="button" data-pick="${escAttr(t.id)}" title="${escAttr(what)}">${body}</button>`;
  }).join('')}</div></div>`;
  return `<div class="ob-groups">${group('You have', 'obHave', tools.filter(t => t.found))}${group('You can get', 'obCanGet', tools.filter(t => !t.found))}</div>${obInstallNotes(tools)}`;
}
const obDrawn = new Map                     ();
function drawObTools()       {
  for (const [list, body, what] of [[$('#obAgentList'), obAgentsHtml, 'agents'], [$('#obToolList'), obBuildToolsHtml, 'tools']]         ) {
    const html = obLooking ? `<div class="ob-busy"><span class="ob-spin"></span><span class="ob-shimmer">Looking for your ${what}</span></div>`
      : (obScanError ? `${obNote(esc(`Couldn't look for your ${what}. ${obScanError}`), 'press Scan again.')}<button class="ob-btn sm" type="button" data-rescan>Scan again</button>` : '') + (appState.detect ? body() : '');
    if (html === obDrawn.get(list)) continue; // a scan that changed nothing leaves the list, and the focus in it, alone
    obDrawn.set(list, html);
    const focused = list.contains(document.activeElement) ? (document.activeElement               ).dataset.pick : undefined;
    list.innerHTML = html;
    if (focused) list.querySelector             (`[data-pick="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }
  syncObPicks();
}
// New words morph out of the old ones. Mid-flight the button is a copy, so there they just change. The button keeps
// its size, so the words' box stays put too: one that slid under the letters left them a fraction of a pixel off.
function sayOb(el             , text        )       {
  if (!$('#onboard').classList.contains('ob-flying')) { morphText(el, text, undefined, { width: false }); return; }
  stopTextMorph(el);
  el.textContent = text;
}
// Lights up what is picked, and says on each step's button what it will do.
function syncObPicks()       {
  const agents = obAgents(), wanted = agents.find(a => a.id === obAgentPick), main = agents.find(a => a.id === appState.agent && a.found);
  const lit = wanted ?? main, picked = obTools().filter(t => obToolPicks.has(t.id));
  $$('[data-pick]', $('#obAgentList')).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pick === lit?.id)));
  $$('[data-pick]', $('#obToolList')).forEach(b => b.setAttribute('aria-pressed', String(obToolPicks.has(b.dataset.pick ?? ''))));
  const get = wanted && obInstalls.get(wanted.id) !== 'running';
  $('#obAgentNext').classList.toggle('ob-get', !!get);
  $('#obToolsNext').classList.toggle('ob-get', !!picked.length);
  sayOb($('#obAgentNext > span'), get ? `Get ${wanted.name}` : main ? `Continue with ${main.name}` : 'Continue');
  sayOb($('#obToolsNext > span'), !picked.length ? 'Continue' : `Get ${picked.length === 1 ? picked[0].name : `${picked.length} tools`} and continue`);
  if (picked.length) sayOb($('#obToolsSkip > span'), `Continue without ${picked.length === 1 ? 'it' : 'them'}`); // unpicked, it fades out as it was
  $('#obToolsSkip').classList.toggle('off', !picked.length);
}
// The lists after a scan or an install: the step's height glides, and what replaces "Looking" fades in.
function refreshObTools()       {
  for (const t of obTools()) if (t.found) obToolPicks.delete(t.id);
  const landed = appState.detect?.agents.find(a => a.id === obAgentPick && a.found);
  if (landed) { obAgentPick = null; makeDefaultAgent(landed); }
  const list = stepEl(step).querySelector             ('.ob-tool-list'), looking = !!list?.querySelector('.ob-busy');
  glideSheet(drawObTools);
  if (list && looking && !list.querySelector('.ob-busy') && !$('#onboard').classList.contains('ob-flying')) fadeNew(list.children);
}
// True once it is under way: in a terminal of its own, or on its download page.
async function startObInstall(t              )                   {
  const cmd = /^data-run-cmd/.test(toolInstall(t).attrs) ? t.cmd || t.hint : null;
  if (!cmd) { if (t.url) background(api.sys.openExternal(t.url)); return true; }
  obInstalls.set(t.id, 'running');
  const why = await api.sys.runCommand(cmd).then(ok => ok ? '' : "Breeze couldn't open a terminal for it.", errMsg);
  if (why) obInstalls.set(t.id, { why, cmd }); else installStarted = Date.now();
  return !why;
}
function scanAgain()       {
  if (obLooking) return;
  obLooking = true;
  refreshObTools();
  detectTools(true).catch(() => { /* the step shows the error */ });
}
$('#obAgentList').onclick = e => {
  const b = (e.target           ).closest             ('[data-pick], [data-rescan]');
  if (!b) return;
  if (b.dataset.pick === undefined) { scanAgain(); return; }
  const agent = appState.detect?.agents.find(a => a.id === b.dataset.pick);
  if (!agent) return;
  obAgentPick = agent.found ? null : agent.id;
  if (agent.found) makeDefaultAgent(agent);
  syncObPicks();
};
$('#obToolList').onclick = e => {
  const b = (e.target           ).closest             ('[data-pick], [data-rescan]');
  if (!b) return;
  const id = b.dataset.pick;
  if (id === undefined) { scanAgain(); return; }
  if (!obToolPicks.delete(id)) obToolPicks.add(id);
  syncObPicks();
};
$('#obAgentNext').onclick = () => {
  const wanted = obAgents().find(a => a.id === obAgentPick);
  if (!wanted || obInstalls.get(wanted.id) === 'running') { goStep(STEP.tools); return; }
  background(startObInstall(wanted).then(refreshObTools));
  refreshObTools();
};
// Installs carry on in their own terminals, so this goes on to Home; one that can't start keeps the step up to say why.
let obStarting = false;
$('#obToolsNext').onclick = () => {
  if (obStarting) return;
  const picked = obTools().filter(t => obToolPicks.has(t.id));
  if (!picked.length) { goStep(STEP.home); return; }
  obStarting = true;
  // Some come in one install (Rust and Cargo, Git and Bash): it runs once.
  const from = (t              ) => t.cmd || t.url, installs = picked.filter((t, i) => picked.findIndex(o => from(o) === from(t)) === i);
  background(Promise.all(installs.map(startObInstall)).then(ok => {
    installs.forEach((t, i) => { if (ok[i]) picked.filter(o => from(o) === from(t)).forEach(o => obToolPicks.delete(o.id)); });
    if (ok.every(Boolean) && step === STEP.tools) goStep(STEP.home); else refreshObTools();
  }).finally(() => { obStarting = false; }));
};

const popReady = () => new Promise(done => {
  const t0 = performance.now();
  let last = t0, good = 0, stalled = false;
  requestAnimationFrame(function frame() {
    const now = performance.now();
    good = now - last < 40 ? good + 1 : 0;
    stalled ||= now - last > 120;
    last = now;
    if (good < (stalled ? 2 : 10) && now - t0 < 1500) { requestAnimationFrame(frame); return; }
    document.documentElement.classList.add('go');
    done();
  });
});
function settleFrames(cap        )                {
  return new Promise(done => {
    const end = performance.now() + cap;
    let last = performance.now(), quick = 0;
    const tick = (t        ) => {
      quick = t - last < 34 ? quick + 1 : 0;
      last = t;
      if (quick >= 3 || t > end) done(); else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    setTimeout(done, cap + 100);
  });
}

const launch = $('#launch'), welcome = $('.ob-step[data-step="0"]');
launch.hidden = false; // the desktop app takes it off the page below, before it is ever drawn
// The app comes out of hiding and the welcome rises in. It has no button: once it has landed (about a second) it stays
// for a second and a half, then goes on to the name.
const WELCOME_LANDS = 1100, WELCOME_STAYS = 1500; // ms
let welcomeTimers           = [];
const reveal = () => {
  document.documentElement.removeAttribute('data-launching');
  welcome.classList.remove('ob-await');
  welcomeTimers.forEach(clearTimeout); // a replay starts the wait again
  if (welcome.getClientRects().length) {
    welcome.classList.add('ob-intro');
    welcomeTimers = [
      window.setTimeout(prewarmSteps, WELCOME_LANDS),
      window.setTimeout(() => { if (step === STEP.welcome && !appState.onboarded) goStep(STEP.name); }, WELCOME_LANDS + WELCOME_STAYS),
    ];
  }
  if (step === STEP.name && !appState.onboarded) nameInput.focus({ preventScroll: true }); // goStep couldn't, the app was hidden
};
// The welcome's logo parks exactly where the launch left the swirl (middle of the window, launch.css's size);
// play() then morphs it into its place on the page. null when Home is up, or for reduced motion: there's nothing to morph.
const parkLogo = ()                   => {
  if (!welcome.getClientRects().length || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const logo = $('.ob-logo', welcome), r = logo.getBoundingClientRect();
  const morph = logo.animate([
    {
      opacity: 1,
      transform: `translate(${innerWidth / 2 - r.left - r.width / 2}px, ${innerHeight / 2 - r.top - r.height / 2}px) scale(${150 / r.width})`,
    },
    { opacity: 1, transform: 'none' },
  ], { duration: 900, easing: 'cubic-bezier(.45, 0, .1, 1)' }); // no spring: overshooting its place read as a rough landing
  morph.pause();
  welcome.classList.add('ob-morph');
  return morph;
};
const driftOf = (sky        ) => $(sky).getAnimations({ subtree: true }).filter(a => (a                ).animationName === 'launch-drift');
// The launch playing in the page lifts as soon as the swirl is at rest; animations only advance while the page
// draws frames, so a clock-time cap makes sure it never stays up for good.
async function liftLaunch(intro             )                {
  const logoIn = $('.launch-logo', intro).getAnimations()[0]?.finished.catch(() => undefined) ?? wait(1200); // reduced motion: no pop, just shown
  await Promise.race([logoIn, wait(6000)]);
  const morph = parkLogo();
  // The welcome's sky draws behind the launch first: drawn as the logo sets off, it froze the first tenths of its move.
  document.documentElement.removeAttribute('data-launching');
  await settleFrames(500);
  reveal();
  // The welcome's sky matches the launch's, its drifting light too, so the parked logo takes over from it without a seam.
  const now = driftOf('.launch-sky')[0]?.currentTime;
  if (now != null) driftOf('.ob-sky').forEach(a => { a.currentTime = now; });
  if (morph) { morph.play(); intro.remove(); return; }
  intro.classList.add('done');
  intro.addEventListener('animationend', e => { if (e.target === intro) intro.remove(); });
  setTimeout(() => intro.remove(), 1500); // the lift-off never got a frame to play in
}
// Settings' "onboarding" code: the launch again, over the page, then setup from the welcome.
async function replayLaunch()                {
  if ($('#launch', document)) return;
  const intro = launch.cloneNode(true)               ;
  intro.classList.remove('done');
  welcomeTimers.forEach(clearTimeout);
  document.body.prepend(intro);
  await wait(800); // the sky has popped open over the page and the swirl all but rests (launch.css)
  document.documentElement.setAttribute('data-launching', '');
  welcome.classList.remove('ob-intro', 'ob-morph');
  welcome.classList.add('ob-await');
  backToOnboarding(STEP.welcome);
  stopObMotion(); // the swirl is what moves to the welcome, not the pieces of the step it came from
  await liftLaunch(intro);
}
