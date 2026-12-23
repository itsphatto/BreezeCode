/* Behaviour of the Settings dialog. Controls come alive through Breeze.mount(); this file reads their state and draws what follows from it. */
{
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const root = document.documentElement, dlg = $('#settings'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const css = v => getComputedStyle(root).getPropertyValue(v).trim();
const by = label => $(`[aria-label="${label}"]`, dlg);
const isOn = label => by(label).ariaChecked === 'true';
const chosen = label => $('[data-val]', by(label)).textContent;
const pressed = label => $('[aria-pressed="true"]', by(label)).textContent;
const text = (sel, t) => { const e = $(sel, dlg); if (e.textContent !== t) e.textContent = t; };
const enter = (el, from, ms = 300) => { if (!calm.matches) el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: ms, easing: css('--ease-out') }); };

/* ----- toasts: green for done, red says what failed, why, and the fix ----- */
function toast(title, sub = '', bad) {
  const t = document.createElement('div'); t.className = `toast ${bad ? 'err' : 'ok'}`;
  t.innerHTML = `<span class="ico" data-i="${bad ? 'alert' : 'check'}"></span><div><b></b><div class="t-small"></div></div>`;
  $('b', t).textContent = title; $('.t-small', t).textContent = sub;
  $('.toasts').replaceChildren(t); Breeze.drawIcons(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 180); }, bad ? 6000 : 3200);
}

/* ----- open and close ----- */
const JOKES = ['Dracula asked for sunglasses.', 'Batman went back to the dark side.', 'Gollum filed a glare complaint.', 'Gandalf just squinted at this.', 'Shrek asked for sunglasses.'];
function openSettings() {
  if (dlg.open) return;
  text('[data-joke]', JOKES[Math.floor(Math.random() * JOKES.length)]);
  dlg.showModal(); fades(); $('[data-go][aria-current="true"]').focus({ preventScroll: true });
  $('#gear').ariaPressed = 'true';
}
function closeSettings() {
  if (dlg.classList.contains('closing')) return;
  stopKey(); dlg.classList.add('closing');
  setTimeout(() => { dlg.classList.remove('closing'); dlg.close(); }, calm.matches ? 0 : 320);
}
dlg.addEventListener('close', () => { $('#gear').ariaPressed = 'false'; $('#gear').focus(); });
dlg.addEventListener('cancel', e => { if (e.target === dlg) { e.preventDefault(); closeSettings(); } });
dlg.addEventListener('pointerdown', e => { if (e.target !== dlg) return; const r = dlg.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeSettings(); });
$('#close').onclick = closeSettings; $('#gear').onclick = openSettings;

/* ----- sections: the page slides the way you moved, and the gray block stretches to the new row ----- */
const navList = $('nav .list'), rows = $$('[data-go]'), thumb = document.createElement('span');
thumb.className = 'thumb'; navList.append(thumb);
let sec = '';
function placeThumb(on, animate) {
  const to = { top: on.offsetTop, bottom: navList.clientHeight - on.offsetTop - on.offsetHeight }, from = { top: parseFloat(thumb.style.top), bottom: parseFloat(thumb.style.bottom) };
  for (const s of ['top', 'bottom']) thumb.style[s] = to[s] + 'px';
  if (!animate || calm.matches || isNaN(from.top)) return;
  const ahead = to.top > from.top ? 'bottom' : 'top';
  for (const s of ['top', 'bottom']) thumb.animate([{ [s]: from[s] + 'px' }, { [s]: to[s] + 'px' }], { duration: s === ahead ? 380 : 520, easing: css('--spring') });
}
function go(id, part) {
  const old = rows.findIndex(r => r.dataset.go === sec), at = rows.findIndex(r => r.dataset.go === id), s = $(`[data-sec="${id}"]`), searching = !$('#results').hidden;
  if ($('#find').value) $('#find').value = '';
  $('#results').hidden = true; thumb.hidden = false;
  if (part) $$('.parts button', s).find(x => x.textContent === part)?.click();
  if (id !== sec || searching) {
    $$('[data-sec]').forEach(x => { x.hidden = x !== s; });
    rows.forEach((r, n) => r.setAttribute('aria-current', n === at));
    if (dlg.open) { placeThumb(rows[at], true); enter(s, `translateY(${at < old ? -18 : 18}px)`); }
    sec = id; stopKey(); history.replaceState(null, '', '#' + id);
  }
  fades();
}
navList.addEventListener('click', e => { const r = e.target.closest('[data-go]'); if (r) go(r.dataset.go); });
new ResizeObserver(() => { const on = $('[data-go][aria-current="true"]'); if (on?.offsetHeight) placeThumb(on); }).observe(navList);

/* The edges of a page fade only where there is more to scroll */
const fade = p => { p.style.setProperty('--t', p.scrollTop > 2 ? '20px' : '0px'); p.style.setProperty('--b', p.scrollHeight - p.clientHeight - p.scrollTop > 2 ? '28px' : '0px'); };
const fades = () => $$('.part').forEach(p => p.clientHeight && fade(p));
$$('.part').forEach(p => p.addEventListener('scroll', () => fade(p), { passive: true }));
addEventListener('resize', fades);

/* ----- everything that follows from a control's state ----- */
const SYN = { // the app's own sets, SYN_PRESETS in settings.ts: keywords, strings, numbers
  Default: null,
  Ocean: { dark: ['#7dd3fc', '#5eead4', '#a5b4fc'], light: ['#0369a1', '#0f766e', '#4338ca'] },
  Sunset: { dark: ['#fb7185', '#fcd34d', '#fb923c'], light: ['#be123c', '#a16207', '#c2410c'] },
  Forest: { dark: ['#86efac', '#bef264', '#6ee7b7'], light: ['#15803d', '#4d7c0f', '#047857'] },
  Lavender: { dark: ['#c4b5fd', '#f0abfc', '#93c5fd'], light: ['#6d28d9', '#a21caf', '#1d4ed8'] },
  'High contrast': { dark: ['#ffffff', '#fde68a', '#67e8f9'], light: ['#000000', '#854d0e', '#155e75'] },
};
const SLOTS = ['--syn-key', '--syn-text', '--syn-num'];
let ownColours = null, hostOpen = false, braveOpen = false, sirenWas = false, shown = {};
const setOf = name => SYN[name]?.[root.dataset.theme] ?? SLOTS.map(css);
const colours = () => ownColours ?? setOf(chosen('Code colours'));
function reveal(key, on) {
  $$(`[data-when="${key}"]`).forEach(e => { if (e.hidden === !on) return; e.hidden = !on; if (on && shown.ready) enter(e, 'translateY(-6px)', 260); });
}
function sync() {
  for (const s of $$('[data-sec]')) {
    const tabs = $$('.parts button', s), at = tabs.findIndex(x => x.ariaPressed === 'true'); if (at < 0) continue;
    const panes = $$('.part', s), was = panes.findIndex(p => !p.hidden);
    if (was !== at) { panes.forEach((p, n) => { p.hidden = n !== at; }); enter(panes[at], `translateX(${at > was ? 18 : -18}px)`, 260); }
  }
  // General
  text('[data-power]', { Automatic: 'On now, because you are on battery', 'Always on': 'On now. Looping motion is off', Off: 'Off now' }[chosen('Power saver')]);
  reveal('breaks', isOn('Remind me to take a break')); tick();
  const siren = isOn('Super Error Alert');
  if (siren && !sirenWas) { $('#siren').hidden = false; dlg.append($('#siren')); setTimeout(() => { $('#siren').hidden = true; }, 3000); }
  sirenWas = siren;
  // Look
  const bg = pressed('Background'), img = $('.view img'), mini = $('.view .mini');
  reveal('picture', bg === 'Picture'); reveal('glass', bg === 'Glass');
  text('[data-bg]', { Plain: 'Only the colours of your theme', Picture: 'Your own picture behind the window', Glass: 'See your desktop through the window' }[bg]);
  img.style.opacity = { Plain: 0, Picture: by('Picture strength').value / 100, Glass: 1 }[bg];
  img.style.filter = `blur(${bg === 'Glass' ? 22 : by('Picture blur').value}px)`;
  mini.style.setProperty('--w', bg === 'Glass' ? `color-mix(in srgb, var(--bg) ${by('Panel strength').value}%, transparent)` : bg === 'Plain' ? 'var(--bg)' : 'transparent');
  mini.style.setProperty('--p', bg === 'Plain' ? 'var(--bg-2)' : 'color-mix(in srgb, var(--bg-1) 60%, transparent)');
  const c = colours(), sample = $('.sample');
  SLOTS.forEach((s, n) => ownColours || SYN[chosen('Code colours')] ? sample.style.setProperty(s, c[n]) : sample.style.removeProperty(s));
  $$('[data-own] .swatch').forEach((s, n) => s.style.setProperty('--c', c[n]));
  $$('.dots').forEach(d => setOf(d.dataset.p).forEach((x, n) => d.children[n].style.setProperty('--c', x)));
  $('[data-act="colours"]').disabled = !ownColours && chosen('Code colours') === 'Default';
  sample.style.setProperty('--code-font', chosen('Code font') === 'Google Sans Code' ? 'var(--font-code)' : `"${chosen('Code font')}", var(--font-code)`);
  sample.style.setProperty('--code-size', by('Text size').value + 'px');
  const ui = chosen('Interface font');
  document.body.style.fontFamily = ui === 'Instrument Sans' ? '' : ui === 'System default' ? 'system-ui' : `"${ui}", var(--font-ui)`;
  $('.map').hidden = !isOn('Minimap'); $('[data-types]').hidden = !isOn('Inline types');
  // Agents
  const main = $('#agents [aria-selected="true"]').dataset.agent; $('[data-main]').className = 'mark ' + main;
  text('[data-count]', `${$('#instructions').value.length.toLocaleString('en')} of 8,000`);
  const agent = chosen('Agent for suggestions');
  reveal('ai', isOn('AI code suggestions')); reveal('copilot', /Automatic|Copilot/.test(agent)); reveal('brave', braveOpen);
  text('[data-aiagent]', agent === 'Automatic' ? 'Uses GitHub Copilot, because it is installed' : 'Used only for suggestions');
  text('[data-full]', isOn('Full access') ? 'Agents can change any file and run any command without asking' : 'Each agent keeps its own limits');
  // Connections
  const dc = isOn('Show activity on Discord'), names = isOn('Show project and file names');
  reveal('discord', dc); text('[data-dc]', dc ? 'Connected' : 'Off'); reveal('host', hostOpen); $('[data-addrow]').hidden = hostOpen;
  text('[data-dc1]', names ? 'Editing form.ts' : 'Writing TypeScript'); text('[data-dc2]', names ? 'In my-website' : '');
  fades();
}
/* Classes and hidden don't trigger this, only the state a person changed */
const watch = new MutationObserver(sync);
dlg.addEventListener('input', sync);

/* ----- theme ----- */
function setTheme(id) {
  const paint = () => { root.dataset.theme = id === 'light' ? 'light' : 'dark'; root.toggleAttribute('data-contrast', id === 'contrast'); sync(); };
  if (document.startViewTransition && !calm.matches) document.startViewTransition(paint); else paint();
}
$('.themes').addEventListener('click', e => { const t = e.target.closest('[data-theme-pick]'); if (t && t.ariaChecked !== 'true') setTheme(t.dataset.themePick); });

/* ----- colour picker, shared by the three swatches ----- */
const picker = $('.picker'), sv = $('.sv'), hue = $('.hue'), hex = $('#hex');
let slot = 0, hsv = [0, 0, 0];
const toHex = ([h, s, v]) => '#' + [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0'); }).join('');
const toHsv = x => { const [r, g, b] = [1, 3, 5].map(n => parseInt(x.slice(n, n + 2), 16) / 255), v = Math.max(r, g, b), d = v - Math.min(r, g, b); return [d ? 60 * ((v === r ? (g - b) / d : v === g ? 2 + (b - r) / d : 4 + (r - g) / d) + 6) % 360 : 0, v && d / v, v]; };
console.assert(toHex(toHsv('#1a6dff')) === '#1a6dff' && toHex(toHsv('#f2b54a')) === '#f2b54a', 'colour maths');
function drawPicker(typed) {
  sv.style.setProperty('--h', `hsl(${hsv[0]} 100% 50%)`); $('i', sv).style.cssText = `left:${hsv[1] * 100}%;top:${(1 - hsv[2]) * 100}%`; hue.value = hsv[0];
  if (!typed) hex.value = toHex(hsv).toUpperCase();
}
function pick(typed) { ownColours = [...colours()]; ownColours[slot] = toHex(hsv); drawPicker(typed); sync(); }
const fromPoint = e => { const r = sv.getBoundingClientRect(), at = (v, a, b) => Math.min(1, Math.max(0, (v - a) / b)); hsv[1] = at(e.clientX, r.left, r.width); hsv[2] = 1 - at(e.clientY, r.top, r.height); pick(); };
sv.addEventListener('pointerdown', e => { sv.setPointerCapture(e.pointerId); fromPoint(e); });
sv.addEventListener('pointermove', e => { if (sv.hasPointerCapture(e.pointerId)) fromPoint(e); });
sv.addEventListener('keydown', e => { const d = { ArrowRight: [1, .02], ArrowLeft: [1, -.02], ArrowUp: [2, .02], ArrowDown: [2, -.02] }[e.key]; if (d) { e.preventDefault(); hsv[d[0]] = Math.min(1, Math.max(0, hsv[d[0]] + d[1])); pick(); } });
hue.oninput = () => { hsv[0] = +hue.value; pick(); };
hex.oninput = () => { const v = hex.value.startsWith('#') ? hex.value : '#' + hex.value; if (/^#[0-9a-f]{6}$/i.test(v)) { hsv = toHsv(v); pick(true); } };

/* Before the design system opens a list: put the colour picker in place, and open upwards where there is no room below */
document.addEventListener('click', e => {
  const pb = e.target.closest('[data-pop]'); if (!pb) return;
  if (pb.dataset.own && picker.parentElement !== pb.parentElement) { picker.classList.remove('open', 'closing'); pb.parentElement.append(picker); }
  if (pb.dataset.own) { slot = +pb.dataset.own; hsv = toHsv(colours()[slot]); drawPicker(); }
  const pop = $('.pop', pb.parentElement), pane = pb.closest('.part'); if (!pane || !pop) return;
  const r = pb.getBoundingClientRect(), p = pane.getBoundingClientRect();
  pop.classList.toggle('up', p.bottom - r.bottom < pop.offsetHeight + 12 && r.top - p.top > pop.offsetHeight + 12);
}, true);

/* ----- shortcuts ----- */
let recording = null;
const keyBtns = $$('[data-key]');
const setKey = (btn, k) => { btn.textContent = k || 'None'; btn.dataset.now = k; $('[data-act="key"]', btn.parentElement).hidden = k === btn.dataset.key; };
const nameOf = btn => $('.grow', btn.closest('.set')).textContent;
function stopKey() { if (!recording) return; recording.classList.remove('wait'); setKey(recording, recording.dataset.now); recording = null; }
keyBtns.forEach(b => { b.dataset.now = b.dataset.key; b.onclick = () => { const again = recording === b; stopKey(); if (again) return; recording = b; b.classList.add('wait'); b.textContent = 'Press the new keys'; }; });
function take(btn, k) {
  const other = k && keyBtns.find(x => x !== btn && x.dataset.now === k);
  if (other) { setKey(other, ''); toast(`${k} moved here`, `It was used by ${nameOf(other)}, which has no shortcut now.`); }
  setKey(btn, k);
}
addEventListener('keydown', e => {
  if (recording) {
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.key === 'Escape') return stopKey();
    if (/^(Control|Shift|Alt|Meta|AltGraph|CapsLock)$/.test(e.key)) return;
    const b = recording;
    if (e.key === 'Backspace') { b.dataset.now = ''; return stopKey(); }
    const key = { Backquote: '`', Slash: '/', Backslash: '\\', Comma: ',', Space: 'Space' }[e.code] ?? (e.key.startsWith('Arrow') ? e.key.slice(5) : /^Key|^Digit/.test(e.code) ? e.code.at(-1) : e.key.length === 1 ? e.key.toUpperCase() : e.key);
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !/^F\d+$/.test(e.key)) { b.textContent = 'Add Ctrl or Alt'; return; }
    b.classList.remove('wait'); recording = null;
    return take(b, [(e.ctrlKey || e.metaKey) && 'Ctrl', e.shiftKey && 'Shift', e.altKey && 'Alt', key].filter(Boolean).join('+'));
  }
  if ((e.ctrlKey || e.metaKey) && e.key === ',') { e.preventDefault(); dlg.open ? closeSettings() : openSettings(); }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f' && dlg.open) { e.preventDefault(); $('#find').focus(); }
  if (e.key === 'Escape' && dlg.open) {
    if ($('.pop.open')) e.preventDefault(); // the list closes first
    else if ($('#find').value) { e.preventDefault(); go(sec); $('#find').focus(); }
  }
}, true);
document.addEventListener('pointerdown', e => { if (recording && !recording.contains(e.target)) stopKey(); }, true);
$('#key-find').oninput = () => {
  const q = $('#key-find').value.trim().toLowerCase(); let any = false;
  $$('.keygroup').forEach(g => { let n = 0; const menu = $('.group', g).textContent.toLowerCase().includes(q); $$('.set', g).forEach(s => { const b = $('[data-key]', s); s.hidden = !(menu || `${nameOf(b)} ${b.dataset.now}`.toLowerCase().includes(q)); n += !s.hidden; }); g.hidden = !n; any ||= !!n; });
  $('#no-keys').hidden = any;
};

/* ----- search: every row, one typo a word, and the words people use instead ----- */
const ALSO = { dark: 'theme', night: 'theme', white: 'light', color: 'colours', colour: 'colours', hotkey: 'shortcuts', keybind: 'shortcuts', keyboard: 'shortcuts', zoom: 'size', big: 'size', wallpaper: 'picture', image: 'picture', transparent: 'glass', noise: 'volume', mute: 'volume', battery: 'power', slow: 'power', login: 'sign', logout: 'sign', account: 'sign', timer: 'break', rest: 'break', copilot: 'suggestions', autocomplete: 'suggestions', permission: 'access', update: 'version', reset: 'reset' };
const FILLER = new Set(['the', 'a', 'an', 'to', 'my', 'how', 'change', 'setting', 'settings', 'turn', 'enable', 'disable', 'mode']);
const split = s => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
function near(a, b) { // one letter wrong, missing, extra or swapped
  if (Math.abs(a.length - b.length) > 1 || a.length < 4 || a[0] !== b[0]) return false;
  let n = 0; while (n < a.length && a[n] === b[n]) n++;
  return a.slice(n + 1) === b.slice(n + 1) || a.slice(n) === b.slice(n + 1) || a.slice(n + 1) === b.slice(n) || (a[n] === b[n + 1] && a[n + 1] === b[n] && a.slice(n + 2) === b.slice(n + 2));
}
const score = (q, words) => Math.max(0, ...words.map(x => x === q ? 4 : x.startsWith(q) ? 3 : q.length > 2 && x.includes(q) ? 2 : near(q, x) || near(q, x.slice(0, q.length)) ? 1 : 0));
console.assert(near('thmee', 'theme') && near('volum', 'volume') && !near('font', 'hint'), 'typos');
function index() {
  return $$('.set, [data-find]', $('main')).filter(e => !e.closest('#results') && !e.closest('[data-part="Developer"]:not(.unlocked)')).map(el => {
    const g = $('.grow', el), s = el.closest('[data-sec]'), part = el.closest('.part').dataset.part;
    const title = el.dataset.find ?? g?.firstChild?.textContent.trim() ?? '';
    return { el, title, sub: el.dataset.find ? '' : $('small', el)?.textContent ?? '', sec: s.dataset.sec, part, where: [$('h2', s).textContent, part].filter(Boolean).join(', '), key: $('[data-key]', el)?.dataset.now ?? '' };
  }).filter(h => h.title);
}
let hits = [];
function search() {
  const raw = $('#find').value.trim(); if (!raw) return go(sec);
  const all = split(raw), q = all.filter(w => !FILLER.has(w)), words = q.length ? q : all;
  const rank = min => index().map(h => {
    const t = split(h.title), rest = split(`${h.sub} ${h.where} ${h.key} ${h.sec === 'keys' ? 'shortcuts' : ''}`); let sum = 0;
    for (const w of words) { const own = score(w, t), s = Math.max(own > 1 ? own * 3 : own, score(w, rest), ALSO[w] ? Math.max(score(ALSO[w], t) * 2, score(ALSO[w], rest)) : 0); if (s < min) return null; sum += s; }
    return { ...h, score: sum - (h.sec === 'keys' ? 2 : 0) };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 30);
  hits = rank(2); if (!hits.length) hits = rank(1); // typos count only when nothing matches as typed
  $$('[data-sec]').forEach(s => { s.hidden = true; }); $('#results').hidden = false; thumb.hidden = true; rows.forEach(r => r.setAttribute('aria-current', 'false'));
  text('[data-found]', hits.length ? `${hits.length === 30 ? 'The first 30' : hits.length} ${hits.length === 1 ? 'setting' : 'settings'}. Press Enter for the first one.` : `Nothing matches “${raw}”. Try a simpler word, such as font or sound.`);
  const box = $('#results .list');
  $$('.row', box).forEach(r => r.remove());
  hits.forEach((h, n) => {
    const r = document.createElement('button'); r.className = 'row two'; r.dataset.hit = n;
    r.innerHTML = '<span class="grow"><span></span><small></small></span><span class="end"></span>';
    const name = $('.grow > span', r);
    h.title.split(/(\s+)/).forEach(w => { const hit = words.some(q => w.toLowerCase().startsWith(q)); const m = document.createElement(hit ? 'mark' : 'span'); m.textContent = w; name.append(m); });
    $('small', r).textContent = h.where; $('.end', r).textContent = h.key; box.append(r);
  });
  $('#results .part').scrollTop = 0; fades();
}
function openHit(h) {
  go(h.sec, h.part);
  requestAnimationFrame(() => { // after the part has been switched
    const el = h.el.closest('[data-when][hidden]') ? $('.set', h.el.closest('.part')) : h.el;
    if (h.sec === 'keys') { $('#key-find').value = h.title; $('#key-find').oninput(); }
    el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600);
    fades();
  });
}
$('#find').oninput = search;
$('#find').addEventListener('keydown', e => { if (e.key === 'Enter' && hits.length && $('#find').value) openHit(hits[0]); if (e.key === 'ArrowDown') { e.preventDefault(); ($('#results').hidden ? rows[0] : $('#results .row'))?.focus(); } });
$('#results').addEventListener('click', e => { const r = e.target.closest('[data-hit]'); if (r) openHit(hits[r.dataset.hit]); });

/* ----- break timer ----- */
let due = 0, every = 0;
function tick() {
  const min = Math.min(180, parseInt($('#brk-min').value) || 0), secs = Math.min(59, parseInt($('#brk-sec').value) || 0), n = Math.max(5, min * 60 + secs);
  if (!isOn('Remind me to take a break')) { due = 0; return text('[data-left]', 'Off'); }
  if (!due || n !== every || Date.now() > due) { every = n; due = Date.now() + n * 1000; }
  const left = Math.ceil((due - Date.now()) / 1000);
  text('[data-left]', `Next break in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);
}
setInterval(tick, 1000);

/* ----- buttons ----- */
let level = 25;
const slider = (label, v) => { const r = by(label); r.value = v; r.dispatchEvent(new Event('input', { bubbles: true })); };
const resetColours = () => { ownColours = null; $$('[aria-label="Code colours"] [role="option"]').forEach((r, n) => r.setAttribute('aria-selected', !n)); $('[data-val]', by('Code colours')).textContent = 'Default'; sync(); };
const outside = t => toast(t, 'This opens in the app.');
const ACTS = {
  sign(b) { const out = b.textContent === 'Sign out'; $('[data-who]').innerHTML = out ? 'Not signed in<small>Sign in to share sessions and sync</small>' : 'Mina Kim<small>mina@example.com</small>'; $('.who-row .person').textContent = out ? '?' : 'MK'; b.textContent = out ? 'Sign in' : 'Sign out'; },
  layout() { for (const [n, on] of [['Side bar', true], ['Agents panel', true], ['Terminal', false], ['Preview', false]]) by(n).ariaChecked = on; toast('Layout reset'); },
  mute() { const v = +by('Volume').value; if (v) level = v; slider('Volume', v ? 0 : level); },
  picture() { $('#bg-file').click(); },
  nopicture() { $$('button', by('Background'))[0].click(); },
  colours: resetColours,
  key(b) { take($('[data-key]', b.parentElement), $('[data-key]', b.parentElement).dataset.key); },
  keys() { stopKey(); keyBtns.forEach(b => setKey(b, b.dataset.key)); toast('Every shortcut is back to its default'); },
  unkey(b) { const r = b.closest('.set'), n = $('.grow', r).firstChild.textContent; r.remove(); toast(`${n} removed`); },
  brave(b) { if (b.textContent === 'Remove') { b.textContent = 'Add a key'; text('[data-brave]', 'Needs a Brave Search key'); return toast('Brave Search key removed'); } braveOpen = !braveOpen; sync(); if (braveOpen) $('#brave-key').focus(); },
  copilot(b) { b.textContent = 'Sign out' === b.textContent ? 'Sign in' : 'Sign out'; toast(b.textContent === 'Sign out' ? 'Signed in to GitHub Copilot' : 'Signed out of GitHub Copilot'); },
  addhost() { hostOpen = true; sync(); $('#h-paste').focus(); },
  nohost() { hostOpen = false; $('.hostform').reset(); delete $('.hostform').dataset.edit; sync(); },
  hostedit(b) { const r = b.closest('.host'), [u, h] = $('small', r).textContent.split('@'); $$('.host').forEach(x => delete x.dataset.editing); r.dataset.editing = 1; hostOpen = true; $('#h-name').value = $('.grow', r).firstChild.textContent; $('#h-user').value = h ? u : ''; $('#h-host').value = (h ?? u).split(':')[0]; $('#h-port').value = (h ?? u).split(':')[1] ?? ''; sync(); $('#h-name').focus(); },
  hostgone(b) { const r = b.closest('.host'), n = $('.grow', r).firstChild.textContent; r.remove(); toast(`${n} removed`); },
  hostkey() { toast('Key sign-in is set up', 'Home server no longer asks for a password.'); },
  thispc(b) { const on = b.textContent === 'Set up'; b.textContent = on ? 'Turn off' : 'Set up'; toast(on ? 'You can sign in to this PC' : 'Sign-in to this PC is off'); },
  install(b) { const s = b.closest('.set'), n = $('.grow', s).firstChild.textContent; b.outerHTML = '<span class="shimmer">Installing</span>'; setTimeout(() => { $('.shimmer', s).outerHTML = '<span class="tag ok as-btn">Ready</span>'; const m = $('small', s); if (m) m.textContent = 'Installed just now'; toast(`${n} is ready`); }, 2400); },
  gokeys() { go('keys'); }, devoff() { unlock(false); },
  usage() { outside('Usage is a page on Home'); }, connect() { outside('Connecting to the host'); }, ports() { outside('Ports is a tab beside the terminal'); }, news() { outside("What's new"); }, setup() { outside('Setup and tour'); }, memory() { outside('Memory use'); }, dev() { outside('Developer'); },
};
dlg.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b) return; ACTS[b.dataset.act](b); const pop = b.closest('.pop'); if (pop) $('[data-pop]', pop.parentElement)?.click(); });
$('#bg-file').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const img = new Image(), url = URL.createObjectURL(f);
  img.onload = () => { $('.view img').src = url; text('[data-picname]', `${f.name}, ${img.naturalWidth} × ${img.naturalHeight}`); };
  img.onerror = () => toast("Couldn't open that picture", `${f.name} isn't a picture Breeze can read. To fix: choose a PNG, JPEG or WebP file.`, true);
  img.src = url; e.target.value = '';
};

/* A missing agent installs in its own row; it must not become the main one on the same click */
$('#agents').addEventListener('click', e => {
  const r = e.target.closest('[data-missing]'); if (!r) return; e.stopPropagation();
  const s = $('small', r), b = $('.btn', r); if (!b) return;
  b.remove(); s.innerHTML = '<span class="shimmer">Installing in a terminal</span>';
  setTimeout(() => { delete r.dataset.missing; r.removeAttribute('data-missing'); s.textContent = 'Installed'; toast('OpenCode is ready', 'Click it to make it your main agent.'); }, 2600);
});

/* ----- forms ----- */
const devTab = $$('[data-sec="about"] .parts button').at(-1), devPane = $('[data-part="Developer"]');
function unlock(on) { devTab.hidden = !on; devPane.classList.toggle('unlocked', on); if (!on) $$('[data-sec="about"] .parts button')[0].click(); }
const KINDS = [[/^AIza/, 'Gemini', 'gemini'], [/^sk-or-/, 'OpenRouter', 'openrouter'], [/^sk-/, 'DeepSeek', 'deepseek']];
const FORMS = {
  api(f) {
    const k = $('#api-key').value.trim(), hit = KINDS.find(x => x[0].test(k));
    if (!k) return toast("Couldn't find a local model", "Ollama and LM Studio aren't running on this PC. To fix: start one of them, then press Add again.", true);
    if (!hit) return toast("Couldn't add the key", "It doesn't look like a Gemini, OpenRouter or DeepSeek key. To fix: copy the whole key again.", true);
    f.reset(); $$('#api .grow').find(g => g.firstChild.textContent === hit[1])?.closest('.set').remove();
    $('#api').insertAdjacentHTML('beforeend', `<div class="set"><span class="mark ${hit[2]}"></span><span class="grow">${hit[1]}<small>Connected</small></span><button class="btn sm" data-act="unkey">Remove</button></div>`);
    toast(`${hit[1]} added`); fades();
  },
  brave(f) { if (!$('#brave-key').value.trim()) return $('#brave-key').focus(); f.reset(); braveOpen = false; $('[data-act="brave"]').textContent = 'Remove'; text('[data-brave]', 'On. Local agents can search the web'); toast('Brave Search key saved'); sync(); },
  host(f) {
    const v = id => $('#h-' + id).value.trim(), old = $('.host[data-editing]'), where = `${v('user') ? v('user') + '@' : ''}${v('host')}${v('port') && v('port') !== '22' ? ':' + v('port') : ''}`, r = old ?? ($('.host') ?? hostTpl).cloneNode(true);
    $('.grow', r).firstChild.textContent = v('name') || v('host'); $('small', r).textContent = where; delete r.dataset.editing; $('.pop', r).classList.remove('open', 'closing');
    if (!old) $('#hosts').append(r);
    f.reset(); hostOpen = false; toast('Host saved'); sync();
  },
  code(f) { const c = $('#code').value.trim(); f.reset(); if (c === 'developermode') { unlock(true); devTab.click(); toast('Developer unlocked'); } else if (c === 'onboarding') outside('The launch and welcome play again'); else toast("That code didn't work", 'No code matches it. To fix: check the spelling and try again.', true); },
};
const hostTpl = $('.host').cloneNode(true);
dlg.addEventListener('submit', e => { e.preventDefault(); FORMS[e.target.dataset.form](e.target); });
$('#h-paste').oninput = () => { // ssh -p 2222 -i key user@host
  const t = $('#h-paste').value, at = /(?:^|\s)(?:([\w.-]+)@)?([\w-]+(?:\.[\w-]+)+)(?=\s|$)/.exec(t.replace(/-i\s+\S+/, ''));
  if (!at) return; $('#h-user').value = at[1] ?? ''; $('#h-host').value = at[2]; $('#h-port').value = /-p\s*(\d+)/.exec(t)?.[1] ?? ''; $('#h-key').value = /-i\s+(\S+)/.exec(t)?.[1] ?? ''; if (!$('#h-name').value) $('#h-name').value = at[2];
};

/* ----- start ----- */
Breeze.mount();
if (root.dataset.theme === 'light') $$('[data-theme-pick]').forEach(t => { t.ariaChecked = t.dataset.themePick === 'light'; });
unlock(false); sync();
watch.observe(dlg, { subtree: true, attributes: true, attributeFilter: ['aria-checked', 'aria-pressed', 'aria-selected'] });
const start = location.hash.slice(1);
go($(`[data-sec="${CSS.escape(start)}"]`) ? start : 'general');
shown.ready = true; openSettings();
}
