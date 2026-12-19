/* The steps and what they show. How one step turns into the next is motion.js, from the app. */
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const win = $('#onboard');
/* Sample data: what a scan of this computer might find. */
const AGENTS = [
  { id: 'claude', name: 'Claude Code', sub: 'Version 3.1', found: true },
  { id: 'antigravity', name: 'Antigravity', sub: 'Version 1.4', found: true },
  { id: 'codex', name: 'Codex' }, { id: 'opencode', name: 'OpenCode' }, { id: 'copilot', name: 'GitHub Copilot' },
];
const TOOLS = [
  { id: 'java', name: 'Java JDK', sub: 'Builds Java projects' },
  { id: 'maven', name: 'Maven', sub: 'Needs the Java JDK' },
  { id: 'dotnet', name: 'C# (.NET SDK)', sub: 'Builds C# projects' },
  ...[['Git', '2.51'], ['Node.js', '24.1'], ['Rust compiler', '1.94'], ['Cargo', '1.94'], ['rust-analyzer', '0.4'], ['C/C++ compiler', '15.2'], ['Python', '3.14']]
    .map(([name, v]) => ({ id: name, name, sub: 'Version ' + v, found: true })),
];
const FOUND = new Map([...AGENTS, ...TOOLS].map(t => [t, { found: t.found, sub: t.sub }])); // to start over from
let user = null, agent = 'claude', kind = 'Agents', moreOpen = false, scanning = false;
let signin = { view: 'choices' }, signTimers = [];
const installing = new Set(), failed = new Map();
const icon = n => `<span class="ico" data-i="${n}"></span>`, mark = m => `<span class="mark ${m}"></span>`;
const fill = (el, html) => { el.innerHTML = html; Breeze.drawIcons(el); };
const note = ([what, fix]) => `<div class="note err" role="alert">${icon('alert')}<div><p>${what}</p><p>${fix}</p></div></div>`;
const willFail = () => { const f = $('#fail').checked; $('#fail').checked = false; return f; };
let toastTimer = 0;
function toast(text) {
  fill($('#toasts'), `<div class="toast ok">${icon('check')}<span>${esc(text)}</span></div>`);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    $('.toast').classList.add('out');
    toastTimer = setTimeout(() => { $('#toasts').innerHTML = ''; }, 200);
  }, 2600);
}

/* ----- moving between steps ----- */
function goStep(n) {
  if (n === step) return;
  const prev = step, moving = !reducedMotion(), old = stepEl(prev), oldLogo = stepLogo(prev);
  const from = oldLogo?.getClientRects().length ? { rect: oldLogo.getBoundingClientRect(), color: getComputedStyle(oldLogo).color } : null;
  const fromEls = moving ? stepButtons(prev) : [], fromButtons = fromEls.map(e => shootButton(e));
  const fromHeading = moving && n < prev ? [shootText(stepHeading(prev))] : [];
  stopObMotion();
  stepEl(STEP.welcome).classList.remove('rise', 'parked');
  if (prev === STEP.account && signin.view === 'wait') cancelSignin();
  if (moving) pinLeaving(old); else old.classList.add('hidden');
  step = n;
  const el = stepEl(n);
  el.classList.remove('hidden');
  if (n === STEP.account) drawSignin();
  if (n === STEP.tools) drawTools();
  if (n === STEP.home) fillHome();
  const land = () => {
    win.classList.remove('ob-flying');
    win.classList.toggle('at-home', n === STEP.home);
    if (n !== STEP.name && !el.contains(document.activeElement)) (n === STEP.home ? $('#homeTitle') : stepHeading(n)).focus({ preventScroll: true });
  };
  if (n === STEP.name) $('#name').focus({ preventScroll: true }); // at once, so the first keys aren't lost to the animation
  if (!moving) { [...el.children].forEach(c => c.animate([{ opacity: 0 }, { opacity: 1 }], 200)); land(); return; }
  win.classList.add('ob-flying');
  const logo = stepLogo(n), carried = [...fromEls];
  if (logo && from) { glideMark(logo, from); carried.push(oldLogo); } else if (logo) fadeAt(logo, OB_D * .2);
  if (n === STEP.home) {
    obRun(el, [{ opacity: 0 }, { opacity: 1 }], { duration: OB_D * .72, easing: OB_FADE });
    obRun($('main', el), [{ transform: 'translateY(16px) scale(.985)' }, { transform: 'none' }], { duration: OB_D * .72, easing: OB_EASE });
  } else {
    const heading = stepHeading(n), back = fromHeading.length > 0;
    const morphed = [...morphButtons(n, fromButtons), ...(back ? morphPieces(fromHeading, [heading], true) : [])];
    if (back) carried.push(stepHeading(prev));
    // What didn't travel comes in part by part, so nothing fades a group that a travelling piece sits in.
    const GROUPS = '.words, form, .field, #signin, #toolList';
    const open = c => c.matches(GROUPS) ? [...c.children].flatMap(open) : [c];
    const parts = [...(n === STEP.welcome ? el : $('.sheet', el)).children].flatMap(open)
      .filter(c => c !== logo && c !== heading && !morphed.includes(c));
    if (back) parts.forEach(c => fadeAt(c, OB_D * .25));
    else { lettersIn(heading, OB_D * .12); parts.forEach((c, k) => riseAt(c, OB_D * (.28 + k * .04))); }
  }
  instantly(carried, () => carried.forEach(e => e.classList.add('ob-held')));
  // The old step fades where it was, drifting a little the way the flow goes.
  const away = n > prev ? -10 : 10, gone = { duration: OB_D * .36, fill: 'forwards' };
  const exits = [...old.children].map(c => {
    obRun(c, [{ translate: '0 0' }, { translate: `0 ${away}px` }], { ...gone, easing: OB_RISE });
    return obRun(c, [{ opacity: 1 }, { opacity: 0 }], { ...gone, easing: OB_FADE });
  });
  exits[0].onfinish = () => { if (step !== prev) unpinLeaving(old); }; // it can arrive after the user is already back here
  Promise.all(obAnims.map(a => a.finished)).then(land, () => { /* a newer step took over */ });
}
// The swirl travels from its old place to the new one, and from one step's size to the next's.
function glideMark(logo, from) {
  const to = logo.getBoundingClientRect(), a = from.rect;
  const dx = a.left + a.width / 2 - to.left - to.width / 2, dy = a.top + a.height / 2 - to.top - to.height / 2;
  obRun(logo, [{ transform: `translate(${dx}px, ${dy}px) scale(${a.width / to.width})`, color: from.color }, { transform: 'none', color: getComputedStyle(logo).color }], { duration: OB_D, easing: OB_EASE });
}
// What a step shows changing: its column's height glides.
function glide(change) {
  const sheet = $('.sheet', stepEl(step));
  if (!sheet || reducedMotion() || win.classList.contains('ob-flying')) { change(); return; }
  const from = sheet.getBoundingClientRect().height;
  change();
  const to = sheet.getBoundingClientRect().height;
  if (Math.abs(to - from) < 1) return;
  sheet.style.overflow = 'clip';
  sheet.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 560 * OB_PACE, easing: OB_MOVE }).onfinish = () => { sheet.style.overflow = ''; };
}
const fadeNew = el => { if (!reducedMotion()) [...el.children].forEach(c => c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 * OB_PACE, easing: OB_FADE })); };

/* ----- name ----- */
const nameOf = () => $('#name').value.trim();
$('#nameForm').onsubmit = e => { e.preventDefault(); if (nameOf()) goStep(STEP.account); };
// A Thai vowel written before its consonant is not an initial
const initials = n => n.split(/\s+/).slice(0, 2).map(w => [...w.replace(/^[เ-ไ](?=.)/, '')][0]).join('').toUpperCase();

/* ----- account ----- */
function signinHtml({ view, provider, code, error }) {
  if (view === 'done') return `<div class="acct"><span class="person lg">${esc(initials(user.name))}</span><div>Connected as <b>${esc(user.name)}</b><small>${user.provider}</small></div></div>`;
  if (view === 'wait') {
    const cancel = '<button class="btn quiet sm" data-si="cancel">Cancel</button>';
    return `<div class="wait"><span class="line" style="gap:8px"><span class="spin"></span><span class="shimmer">Waiting for your browser</span></span>${code
      ? `<p class="muted">The code is copied. Paste it on the GitHub page that opened.</p><span class="t-code">${code}</span><span class="line" style="gap:8px"><button class="btn sm" data-si="copy">${icon('copy')}Copy</button><button class="btn sm" data-si="open">${icon('external')}Open page</button>${cancel}</span>`
      : `<p class="muted">Finish signing in with ${provider} there.</p>${cancel}`}</div>`;
  }
  return `${error ? note(error) : ''}<button class="btn lg" data-signin="GitHub">${mark('github')}Continue with GitHub</button><button class="btn lg" data-signin="Google">${mark('google')}Continue with Google</button>`;
}
function drawSignin() {
  fill($('#signin'), signinHtml(signin));
  $('#accountLabel').textContent = user ? 'Continue' : 'Continue as guest';
  $('#accountNext').disabled = !$('#terms').checked;
}
const setSignin = s => { signin = s; glide(drawSignin); fadeNew($('#signin')); };
function cancelSignin() { signTimers.forEach(clearTimeout); signTimers = []; signin = { view: user ? 'done' : 'choices' }; }
function startSignin(provider) {
  const bad = willFail(), later = (f, ms) => signTimers.push(setTimeout(f, ms));
  setSignin({ view: 'wait', provider });
  $('[data-si="cancel"]').focus();
  if (provider === 'GitHub') later(() => { setSignin({ view: 'wait', provider, code: 'WDJB-MJHT' }); $('[data-si="copy"]').focus(); }, 1100);
  later(() => {
    if (bad) {
      setSignin({ view: 'choices', error: provider === 'GitHub'
        ? ["Couldn't sign in with GitHub. The code ran out before it was used.", 'To fix: press Continue with GitHub and enter the new code within 15 minutes.']
        : ["Couldn't sign in with Google. The browser page was closed before you finished.", 'To fix: press Continue with Google and stay on the page until it says you can close it.'] });
      $(`[data-signin="${provider}"]`).focus();
      return;
    }
    user = { name: nameOf(), provider };
    setSignin({ view: 'done' });
    ($('#terms').checked ? $('#accountNext') : $('#terms')).focus();
  }, provider === 'GitHub' ? 6500 : 3800);
}
$('#terms').onchange = () => { $('#accountNext').disabled = !$('#terms').checked; };
$('#accountNext').onclick = () => goStep(STEP.tools);
$('#signin').onclick = e => {
  const p = e.target.closest('[data-signin]'), s = e.target.closest('[data-si]')?.dataset.si;
  if (p) startSignin(p.dataset.signin);
  else if (s === 'cancel') { cancelSignin(); setSignin(signin); $('[data-signin]').focus(); }
  else if (s === 'copy') navigator.clipboard.writeText(signin.code).then(() => toast('Code copied'), () => toast(`The code is ${signin.code}`));
  else if (s === 'open') toast('In the app, this opens the GitHub page again');
};

/* ----- tools ----- */
function toolRow(t) {
  const isAgent = AGENTS.includes(t), busy = installing.has(t.id), why = failed.get(t.id);
  const end = !t.found ? `<button class="btn sm" data-install="${t.id}" aria-label="Install ${t.name}" ${busy ? 'aria-busy="true"' : ''}>${busy ? '<span class="spin" style="width:13px;height:13px"></span><span class="shimmer">Installing</span>' : 'Install'}</button>`
    : !isAgent ? '<span class="tag ok as-btn">Ready</span>'
    : t.id === agent ? '<span class="tag on as-btn">Default</span>'
    : `<button class="btn sm" data-default="${t.id}" aria-label="Make ${t.name} the default">Set default</button>`;
  return `<div class="row two" data-tool="${t.id}">${isAgent ? mark(t.id) : ''}<span class="grow">${t.name}<small>${t.sub ?? 'Not installed'}</small></span>${end}</div>${why ? note(why) : ''}`;
}
function drawTools() {
  const box = $('#toolList');
  if (scanning) { fill(box, '<div class="row"><span class="spin"></span><span class="shimmer">Looking for your tools</span></div>'); return; }
  if (kind === 'Agents') { fill(box, AGENTS.map(toolRow).join('')); return; }
  // What was missing comes first and stays in view once installed. The rest is one row until it is opened.
  const first = TOOLS.filter(t => !FOUND.get(t).found), rest = TOOLS.filter(t => FOUND.get(t).found);
  fill(box, `${first.map(toolRow).join('')}<button class="row more" data-more aria-expanded="${moreOpen}"><span class="grow">${rest.length} more are ready</span>${icon('chevronDown')}</button>${moreOpen ? rest.map(toolRow).join('') : ''}`);
}
// Agents to Build tools and back, the way the steps change over: each row's button grows out of the one in its place
// (or splits off the last, or merges into it), the words cross-fade, and everything around the list slides over.
function morphList(change) {
  const list = $('#toolList'), sheet = list.parentElement;
  if (reducedMotion() || win.classList.contains('ob-flying')) { change(); fadeNew(list); list.scrollTop = 0; return; }
  const ends = () => {
    const r = list.getBoundingClientRect();
    return $$('.btn.sm, .as-btn', list).filter(e => { const b = e.getBoundingClientRect(); return b.top >= r.top - 1 && b.bottom <= r.bottom + 1; });
  };
  const around = [...sheet.children].filter(c => !c.matches('.tool-list')), tops = around.map(c => c.getBoundingClientRect().top);
  // Pressed again halfway: go on from where things are now.
  const old = ends(), rects = old.map(e => (e.obGhost?.isConnected ? e.obGhost : e).getBoundingClientRect());
  const shown = getComputedStyle($('.grow', list) ?? list).opacity;
  stopObMotion();
  const shots = old.map((e, i) => ({ ...shootButton(e), rect: rects[i] })), was = list.getBoundingClientRect(), scroll = list.scrollTop;
  old.forEach(e => e.classList.add('ob-held'));
  const gone = listCopy(list);
  change();
  list.scrollTop = 0;
  const dy = list.getBoundingClientRect().top - was.top;
  layCopy(gone, list, was.top, was.height, scroll);
  const move = { duration: OB_D, easing: OB_EASE };
  around.forEach((c, i) => obRun(c, [{ translate: `0 ${tops[i] - c.getBoundingClientRect().top}px` }, { translate: '0 0' }], move));
  obRun(gone, [{ translate: '0 0' }, { translate: `0 ${dy}px` }], { ...move, fill: 'both' });
  obRun(gone, [{ opacity: shown }, { opacity: 0 }], { duration: OB_D * .36, easing: OB_FADE, fill: 'both' }).onfinish = () => gone.remove();
  const morphed = morphPieces(shots, ends());
  [...list.children].forEach((row, i) => (row.matches('.row') ? [...row.children] : [row]).filter(c => !morphed.includes(c)).forEach(c => {
    obRun(c, [{ translate: `0 ${-dy}px` }, { translate: '0 0' }], move);
    fadeAt(c, OB_D * (.2 + Math.min(i, 5) * .04));
  }));
}
// The list as it was, to play out while the real one already shows what comes next.
function listCopy(list) {
  const gone = list.cloneNode(true);
  gone.removeAttribute('id');
  gone.removeAttribute('aria-live');
  for (const a of ['data-tool', 'data-install', 'data-default', 'data-more']) $$(`[${a}]`, gone).forEach(e => e.removeAttribute(a));
  gone.setAttribute('aria-hidden', 'true');
  gone.inert = true;
  return gone;
}
function layCopy(gone, list, top, height, scroll) {
  const base = list.parentElement.getBoundingClientRect(), r = list.getBoundingClientRect();
  Object.assign(gone.style, { position: 'absolute', margin: 0, left: `${r.left - base.left}px`, top: `${top - base.top}px`, width: `${r.width}px`, height: `${height}px` });
  list.before(gone);
  gone.scrollTop = scroll;
  obBtnGhosts.push(gone); // goes with the rest if something newer takes over
}
// "More are ready": the rows unfold out of it, each tag growing from its arrow, and fold back into it. What is around
// the list slides over, and the list's lower edge keeps up with Continue, so no row shows through below it.
let moreMove = null, moreFrom = 0;
function toggleMore() {
  const list = $('#toolList'), sheet = list.parentElement, opening = !moreOpen;
  const change = () => { moreOpen = opening; drawTools(); $('[data-more]').focus({ preventScroll: true }); };
  if (reducedMotion() || win.classList.contains('ob-flying')) { change(); return; }
  // How far open it is now, 0 to 1: pressed again halfway, it turns around from there.
  const was = opening ? 0 : 1, run = ['running', 'paused'].includes(moreMove?.playState) ? moreMove.effect.getComputedTiming().progress ?? 1 : 1;
  const at = moreFrom + (was - moreFrom) * run;
  moreFrom = at;
  const around = [...sheet.children].filter(c => !c.matches('.tool-list')), tops = around.map(c => c.getBoundingClientRect().top);
  const top = list.getBoundingClientRect().top, scroll = list.scrollTop;
  stopObMotion();
  const before = list.getBoundingClientRect().height, gone = opening ? null : listCopy(list);
  change();
  const now = list.getBoundingClientRect();
  if (gone) layCopy(gone, list, now.top, before, scroll);
  const rows = gone ?? list, more = $('.more', rows), all = [...rows.children], rest = all.slice(all.indexOf(more) + 1);
  const hidden = Math.abs(now.height - before), end = opening ? 1 : 0, move = { duration: OB_D * .8, easing: OB_EASE, fill: gone ? 'both' : 'backwards' };
  const go = (el, look) => obRun(el, [look(at), look(end)], move);
  around.forEach((c, i) => obRun(c, [{ translate: `0 ${tops[i] - c.getBoundingClientRect().top}px` }, { translate: '0 0' }], { ...move, fill: 'backwards' }));
  for (const l of [list, gone]) if (l) moreMove = obRun(l, [{ translate: `0 ${top - now.top}px` }, { translate: '0 0' }], move);
  go(rows, k => ({ clipPath: `inset(0 0 ${hidden * (1 - k)}px 0)` }));
  if (gone) all.slice(0, all.indexOf(more) + 1).forEach(e => { e.style.visibility = 'hidden'; }); // the real list shows these
  if (scroll && gone) [...list.children].forEach(e => obRun(e, [{ translate: `0 ${-scroll}px` }, { translate: '0 0' }], { ...move, fill: 'backwards' }));
  const fade = { duration: OB_D * (opening ? .45 : .32), easing: OB_FADE, fill: move.fill };
  rest.forEach((e, i) => {
    const folded = more.offsetTop + more.offsetHeight - e.offsetTop + (gone ? scroll : 0), tag = $('.as-btn', e);
    e.style.transformOrigin = '50% 0';
    go(e, k => ({ translate: `0 ${folded * (1 - k)}px`, scale: `1 ${k}` })); // flatter as they close up, so no two overlap
    obRun(e, [{ opacity: at }, { opacity: end }], { ...fade, delay: opening ? OB_D * .04 * Math.min(i, 4) : 0 });
    if (tag) { tag.style.transformOrigin = '100% 50%'; go(tag, k => ({ scale: `${.3 + .7 * k} 1` })); }
  });
  go($('.more .ico', list), k => ({ rotate: `${180 * k}deg` }));
  if (gone) moreMove.finished.then(() => gone.remove(), () => { /* something newer took over */ });
}
function install(id) {
  const t = [...AGENTS, ...TOOLS].find(x => x.id === id), bad = willFail();
  installing.add(id);
  failed.delete(id);
  glide(drawTools);
  setTimeout(() => {
    if (!installing.delete(id)) return; // started over meanwhile
    if (bad) failed.set(id, [`Couldn't install ${t.name}. The download stopped halfway.`, 'To fix: check your internet connection, then press Install again.']);
    else { t.found = true; t.sub = 'Installed just now'; }
    if (step !== STEP.tools || scanning) return;
    const btn = $(`[data-install="${id}"]`);
    const shot = btn && !bad && !reducedMotion() && !win.classList.contains('ob-flying') ? shootButton(btn) : null;
    glide(drawTools);
    if (shot) morphPieces([shot], [$(`[data-tool="${id}"]`).lastElementChild]); // the button grows into what replaces it
  }, 2200);
}
$('#toolList').onclick = e => {
  const d = e.target.closest('[data-install], [data-default], [data-more]')?.dataset;
  if (!d) return;
  if (d.install) install(d.install);
  else if (d.default) { agent = d.default; drawTools(); }
  else toggleMore();
};
$('#kind').onclick = e => {
  const k = e.target.closest('button')?.textContent;
  if (!k || k === kind) return;
  kind = k;
  morphList(drawTools);
};
$('#scan').onclick = () => {
  if (scanning) return;
  scanning = true;
  glide(drawTools);
  setTimeout(() => { scanning = false; if (step === STEP.tools) { glide(drawTools); fadeNew($('#toolList')); } }, 1500);
};

/* ----- home, and the two ways to start ----- */
function fillHome(hello = 'Ready when you are') {
  const name = nameOf();
  $('#homeTitle').textContent = `${hello}, ${name.split(/\s+/)[0]}`;
  $('.home .person').textContent = initials(name);
}
// Straight to a step with nothing moving: a start, or the page coming back after an update.
function showStep(n) {
  stopObMotion();
  cancelSignin();
  $$('.launch').forEach(l => l.remove()); // one may still be fading out
  step = n;
  $$('.ob-step').forEach(s => { s.classList.toggle('hidden', Number(s.dataset.step) !== n); s.inert = false; });
  win.classList.toggle('at-home', n === STEP.home);
  if (n === STEP.account) drawSignin();
  if (n === STEP.tools) drawTools();
  if (n === STEP.home) fillHome();
}
let endLaunch = () => {};
function firstStart() {
  endLaunch();
  user = null; agent = 'claude'; moreOpen = false; scanning = false;
  installing.clear(); failed.clear();
  FOUND.forEach((was, t) => Object.assign(t, was));
  $('#kind button').click();
  $('#terms').checked = false;
  $('#name').value = '';
  showStep(STEP.welcome);
  const welcome = stepEl(STEP.welcome), light = document.createElement('div'), calm = reducedMotion();
  welcome.classList.remove('rise', 'parked');
  light.className = 'launch';
  light.innerHTML = '<div class="launch-sky"></div><div class="launch-glint"></div><span class="launch-logo mark breeze"></span>';
  win.append(light);
  let over = false;
  const end = skipped => {
    if (over) return;
    over = true;
    timer.onfinish = null;
    removeEventListener('keydown', skip, true);
    endLaunch = () => {};
    if (calm || skipped) {
      if (!calm) welcome.classList.add('rise');
      light.style.pointerEvents = 'none';
      light.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, easing: OB_FADE, fill: 'forwards' }).onfinish = () => light.remove();
      return;
    }
    // The welcome's sky carries on from the launch's, and the swirl moves from the middle into its place.
    const drift = el => el.getAnimations({ subtree: true }).find(a => a.animationName === 'launch-drift');
    drift($('.ob-sky')).currentTime = drift(light).currentTime;
    welcome.classList.add('rise', 'parked');
    const logo = stepLogo(STEP.welcome), r = logo.getBoundingClientRect(), w = win.getBoundingClientRect();
    light.remove();
    logo.animate([{ transform: `translate(${w.left + w.width / 2 - r.left - r.width / 2}px, ${w.top + w.height / 2 - r.top - r.height / 2}px) scale(${150 / r.width})` }, { transform: 'none' }], { duration: 700, easing: OB_MOVE });
  };
  const skip = e => {
    if (['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return;
    if (e.key) e.preventDefault(); // that key only skips
    end(true);
  };
  // On the animations' own clock, so a slow start can't cut the launch short
  const timer = light.animate([], calm ? 1500 : 3200);
  timer.onfinish = () => end();
  endLaunch = () => end(true);
  addEventListener('keydown', skip, true);
  light.addEventListener('pointerdown', skip);
}
$('#first').onclick = firstStart;
$('#later').onclick = () => {
  endLaunch();
  if (!nameOf()) $('#name').value = 'Mina';
  showStep(STEP.home);
  fillHome('Welcome back');
};
win.addEventListener('click', e => {
  // The second half of a double-click would land on whatever the next step puts there.
  if (e.detail > 1 && step !== STEP.home) { e.preventDefault(); e.stopPropagation(); return; }
  const go = e.target.closest('[data-go]');
  if (go) goStep(Number(go.dataset.go));
}, true);

/* ----- starting, and coming back after the page is updated ----- */
// The steps look the same for everyone (data-theme="dark" on each). Only Home follows the computer's theme.
const root = document.documentElement;
if (!root.dataset.theme) root.dataset.theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
Breeze.mount();
const boot = d => {
  if (!d?.step) { firstStart(); return; }
  $('#name').value = d.name;
  $('#terms').checked = d.terms;
  user = d.user;
  agent = d.agent;
  showStep(d.step);
};
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ step, name: $('#name').value, terms: $('#terms').checked, user, agent }));
if (hot?.ready) hot.ready(boot); else boot(hot?.data);
