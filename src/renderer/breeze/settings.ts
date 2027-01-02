/* ================= Settings ================= */
// One pop-up for everything: the gear opens it (in the IDE and on Home) and turns while it is open.
// Six sections in the side list; a section with more than one part splits into them by a sliding choice under its title.
type SettingsTab = 'general' | 'look' | 'keys' | 'agents' | 'connections' | 'about';
// The controller Discord puts beside a game's elapsed time (Lucide's gamepad-2), for the Discord tab's preview.
// The same language art main.js hands Discord, so the preview shows what friends see.
const DC_ICON_URL = 'https://raw.githubusercontent.com/leonardssh/vscord/main/assets/icons/';
const DC_PAD = '<svg class="dc-pad" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 11h4M8 9v4M15 12h.01M18 10h.01"/><path d="M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258l-.017-.151A4 4 0 0 0 17.32 5z"/></svg>';
// Each section: its name, its icon ('' = the logo of the agent in use) and its parts. A part's id is its own everywhere.
const SETTINGS_TABS: [SettingsTab, string, string, [string, string][]][] = [
  ['general', 'General', 'gear', [['basics', 'Basics'], ['layout', 'Layout']]],
  ['look', 'Look', 'palette', [['theme', 'Theme'], ['background', 'Background'], ['code', 'Code']]],
  ['keys', 'Keys', 'keyboard', [['shortcuts', 'Shortcuts']]],
  ['agents', 'Agents', '', [['agents', 'Agents'], ['instructions', 'Instructions'], ['suggestions', 'Suggestions'], ['access', 'Access']]],
  ['connections', 'Connections', 'plug', [['ssh', 'SSH'], ['discord', 'Discord']]],
  ['about', 'About', 'info', [['app', 'Breeze Code'], ['tools', 'Build tools'], ['languages', 'Languages'], ['dev', 'Developer']]],
];
// Developer stays out of About until its code is entered there.
const DEV_CODE = 'developermode';
const ONBOARDING_CODE = 'onboarding';
const settingsParts = (tab: SettingsTab): [string, string][] => (SETTINGS_TABS.find(t => t[0] === tab)?.[3] ?? []).filter(([id]) => id !== 'dev' || appState.devMode);
// Developer mode shows on the app icon and the Discord logo.
function applyDevMode(): void {
  background(api.win.devIcon(appState.devMode));
  queueDiscord();
}
// Agents the user has come first, then this order; anything else keeps its place after.
const AGENT_ORDER = ['claude', 'codex', 'antigravity', 'gemini', 'opencode', 'copilot', 'local', 'openrouter', 'deepseek', 'dsh'];
const agentRank = (a: DetectedAgent) => (a.found ? 0 : 100) + (AGENT_ORDER.indexOf(a.id) + 1 || AGENT_ORDER.length + 1);
// Settings -> Agents -> API keys: each connected API agent with Remove; the field to add one is under them.
function apiKeyRowsHtml(agents: DetectedAgent[]): string {
  return agents.filter(a => a.api && a.found).map(a => settingRow(esc(a.name), esc([a.keyUrl ? 'Key saved' : a.path ?? 'Local server', a.version].filter(Boolean).join(' · ')),
    `<button class="btn btn-sm" data-llm-remove="${escAttr(a.id)}">Remove</button>`)).join('');
}
// Settings -> Agents -> Instructions: text added to every agent run's prompt (teams.ts startAgentRun).
const AGENT_INSTRUCTIONS_MAX = 8000;
let agentInstructions = String(store.get<string>('breeze.agentInstructions', '') ?? '');
function setAgentInstructions(text: string): void {
  agentInstructions = String(text ?? '').slice(0, AGENT_INSTRUCTIONS_MAX);
  store.set('breeze.agentInstructions', agentInstructions);
}
// The prompt an agent gets: the user's instructions first, when there are any, then the message.
function withAgentInstructions(prompt: string): string {
  const text = agentInstructions.trim();
  return text ? `<user-instructions>\nFollow these standing instructions from the user:\n${text}\n</user-instructions>\n\n${prompt}` : prompt;
}
// The local agent's web search runs on the user's own Brave Search API key, kept in main's secrets.
let braveKeySaved = false; // read each time Settings opens
let fullAccessOn = true; // kept by main, like the next one
let deviceControlOn = false; // kept by main, which checks it on every device tool call; read each time Settings opens
const webSearchRowHtml = () => (braveKeySaved
  ? settingRow('Web search for local agents', 'Brave Search key saved', '<button class="btn btn-sm" id="sBraveRemove">Remove key</button>')
  : settingRow('Web search for local agents', 'Needs a Brave Search key. <button class="link-btn" id="sBraveGet">Get a key</button>',
    '<div class="set-code"><input class="input" id="sBraveKey" type="password" aria-label="Brave Search API key" placeholder="Brave Search key" autocomplete="off" spellcheck="false"><button class="btn btn-sm" id="sBraveSave" disabled>Save</button></div>'));
let settingsTab: SettingsTab = 'general';
// The part each section shows; kept while Breeze runs, so a section comes back where you left it.
const settingsPart: Record<SettingsTab, string> = { general: 'basics', look: 'theme', keys: 'shortcuts', agents: 'agents', connections: 'ssh', about: 'app' };
const settingsRoot = () => document.querySelector<HTMLElement>('#modalRoot .scrim:not(.closing) .settings-modal');
// Settings is open on this part.
const settingsShows = (...parts: string[]) => !!settingsRoot() && !settingsQuery.trim() && parts.includes(settingsPart[settingsTab]);
// The on/off switch (styles under "on/off switch" in breeze.css): a rounded track and a square knob that stretches as it slides.
const switchHtml = (id: string, on: boolean, label: string) =>
  `<button class="switch ${on ? 'on' : ''}" id="${id}" role="switch" aria-checked="${on}" aria-label="${escAttr(label)}"><span class="sw-knob"></span></button>`;

// Liquid switch (breeze.css "liquid switch"): the parts that make the glass knob and the goo, put into every
// .switch as it appears. Developer → Classic switches keeps the plain track and square knob instead.
const LIQUID_PARTS = '<div class="knockout"><div class="indicator indicator--masked"><div class="mask"></div></div></div>'
  + '<div class="indicator__liquid"><div class="shadow"></div><div class="wrapper"><div class="liquids"><div class="liquid__shadow"></div><div class="liquid__track"></div></div></div><div class="cover"></div></div>';
let classicSwitch = store.get<boolean>('breeze.classicSwitch', false) === true;
function liquidSwitch(el: HTMLElement): void {
  const liquid = !classicSwitch;
  if (el.classList.contains('liquid-toggle') === liquid) return;
  el.classList.toggle('liquid-toggle', liquid);
  if (liquid) el.insertAdjacentHTML('beforeend', LIQUID_PARTS);
  else el.querySelectorAll(':scope > .knockout, :scope > .indicator__liquid').forEach(p => p.remove());
}
function setClassicSwitch(on: boolean): void {
  classicSwitch = on;
  store.set('breeze.classicSwitch', on);
  document.querySelectorAll<HTMLElement>('button.switch').forEach(liquidSwitch);
}
document.querySelectorAll<HTMLElement>('button.switch').forEach(liquidSwitch);
new MutationObserver(recs => {
  for (const r of recs) for (const n of r.addedNodes) {
    if (!(n instanceof HTMLElement)) continue;
    if (n.matches('button.switch')) liquidSwitch(n);
    n.querySelectorAll<HTMLElement>('button.switch').forEach(liquidSwitch);
  }
}).observe(document.body, { childList: true, subtree: true });

// How long a liquid switch keeps its bubble up: a tap's whole slide (breeze.css: .1s delay + .32s), or a drop's .22s.
const SETTLE_TAP = 450, SETTLE_DROP = 220;
const switchSettle = new WeakMap<HTMLElement, number>();
function settleSwitch(el: HTMLElement, ms: number): void {
  clearTimeout(switchSettle.get(el));
  switchSettle.set(el, window.setTimeout(() => {
    delete el.dataset.active; delete el.dataset.pressed; delete el.dataset.dropped;
    el.style.removeProperty('--delta');
  }, ms));
}

// Tap a switch to flip it, or drag the knob: it follows the pointer and lands on the nearer side.
// A drag that ends on the side it started from swallows the click, so it changes nothing.
// A liquid switch keeps its bubble up until the slide is done, then lets it settle back into the knob.
(() => {
  let drag: { el: HTMLButtonElement; x0: number; lastX: number; from: number; moved: boolean } | null = null;
  let swallow: HTMLElement | null = null;
  const end = (e: PointerEvent) => {
    if (!drag) return;
    const { el, from, moved } = drag;
    drag = null;
    delete el.dataset.dragging;
    if (!el.classList.contains('liquid-toggle')) delete el.dataset.active;
    el.style.removeProperty('--delta');
    if (!moved) { if (el.classList.contains('liquid-toggle')) settleSwitch(el, SETTLE_TAP); return; }
    const at = Number.parseFloat(el.style.getPropertyValue('--complete')) || 0;
    if (el.classList.contains('liquid-toggle')) { el.dataset.dropped = 'true'; settleSwitch(el, SETTLE_DROP); }
    el.style.removeProperty('--complete');   // eases from where the knob was let go
    if ((at >= 50) === (from === 100) || e.type === 'pointercancel') swallow = el;
  };
  document.addEventListener('pointerdown', e => {
    const el = (e.target as HTMLElement).closest<HTMLButtonElement>('button.switch');
    if (!el || el.disabled || e.button !== 0) return;
    drag = { el, x0: e.clientX, lastX: e.clientX, from: el.classList.contains('on') ? 100 : 0, moved: false };
    clearTimeout(switchSettle.get(el));
    delete el.dataset.dropped;
    el.dataset.active = 'true';
    if (el.classList.contains('liquid-toggle')) el.dataset.pressed = 'true';
    el.setPointerCapture(e.pointerId);
  });
  // Keys flip a liquid switch with the same bubble a tap gets.
  document.addEventListener('keydown', e => {
    const el = e.target instanceof HTMLElement ? e.target.closest<HTMLButtonElement>('button.switch.liquid-toggle') : null;
    if (!el || el.disabled || (e.key !== 'Enter' && e.key !== ' ')) return;
    el.dataset.active = 'true'; el.dataset.pressed = 'true';
    settleSwitch(el, SETTLE_TAP);
  });
  document.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x0;
    if (drag.el.classList.contains('liquid-toggle')) drag.el.style.setProperty('--delta', String(Math.min(Math.abs(e.clientX - drag.lastX), 12)));
    drag.lastX = e.clientX;
    if (!drag.moved && Math.abs(dx) < 3) return;
    drag.moved = true;
    drag.el.dataset.dragging = 'true';
    // The knob travels the switch's width less its height (one knob plus the padding on both sides).
    // A liquid switch is zoomed, so measure it as drawn; its knob is 60% of the width and swells as it's held.
    const box = drag.el.getBoundingClientRect();
    const travel = Math.max(1, drag.el.classList.contains('liquid-toggle') ? box.width * .5 : drag.el.clientWidth - drag.el.clientHeight);
    drag.el.style.setProperty('--complete', String(clamp(drag.from + dx / travel * 100, 0, 100)));
  });
  document.addEventListener('pointerup', end);
  document.addEventListener('pointercancel', end);
  document.addEventListener('click', e => {
    if (!swallow) return;
    if ((e.target as HTMLElement).closest('button.switch') === swallow) { e.stopPropagation(); e.preventDefault(); }
    swallow = null;
  }, true);
})();
const settingRow = (title: string, sub: string, control: string) =>
  `<div class="set-row"><div class="set-text"><div class="set-title">${title}</div>${sub ? `<div class="set-sub">${sub}</div>` : ''}</div><div class="set-ctl">${control}</div></div>`;
const segHtml = (id: string, opts: [string, string][], cur: string) =>
  `<div class="seg set-seg" id="${id}">${opts.map(([v, l]) => `<button type="button" data-v="${v}" class="${v === cur ? 'on' : ''}" aria-pressed="${v === cur}">${esc(l)}</button>`).join('')}</div>`;
const selectHtml = (id: string, opts: [string, string][], cur: string, aria: string) =>
  `<select class="select" id="${id}" aria-label="${escAttr(aria)}">${opts.map(([v, l]) => `<option value="${escAttr(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
// Rows that only matter while a switch (or choice) is on: always in the page, so search finds them, but out of sight
// until then. bindSettings opens and closes them.
const settingsMore = (id: string, on: boolean, rows: string) => `<div class="set-more" data-more="${id}"${on ? '' : ' hidden'}>${rows}</div>`;
// A switch with the shortcut that does the same.
const keySwitchHtml = (act: string, id: string, on: boolean, label: string) =>
  `${keyOf(act) ? `<kbd class="set-kbd">${esc(keyOf(act))}</kbd>` : ''}${switchHtml(id, on, label)}`;
const sliderHtml = (id: string, min: number, max: number, v: number, unit: string, aria: string) =>
  `<div class="set-volume"><input type="range" id="${id}" min="${min}" max="${max}" step="1" value="${v}" aria-label="${aria}"><span class="set-volume-val" id="${id}Val">${v}${unit}</span></div>`;
// A font picker: every bundled font (all the code fonts), the generic system one, the current pick, and the
// system fonts installed here.
const fontSeen = new Map<string, boolean>();
const fontOffered = ([id, , stack]: FontChoice, i: number, cur: string) => {
  if (CODE_FONTS.some(f => f[0] === id) || i < 3 || id === cur || id.startsWith('system-')) return true;
  const first = stack.split(',')[0].replace(/"/g, '').trim(); // probe the family the stack asks for first, not the label
  if (!fontSeen.has(first)) fontSeen.set(first, fontInstalled(first));
  return fontSeen.get(first);
};
const fontSelectHtml = (id: string, list: FontChoice[], cur: string, aria: string) =>
  selectHtml(id, list.filter((f, i) => fontOffered(f, i, cur)).map(([v, l]) => [v, l]), cur, aria);
const TESTERS_EMAILS = new Set([''])

// Settings → Look → Theme. Each card shows a small picture of the window in that theme.
const THEMES: [Theme, string][] = [['dark', 'Dark'], ['contrast', 'High contrast'], ['light', 'Light']];
// Light carries a (tongue-in-cheek) warning in red, a different joke each visit to Theme (picking a theme keeps it):
// 40 film and cartoon characters × 25 reactions = 1000.
const LIGHT_WHO = ['Dracula', 'Darth Vader', 'Batman', 'Gollum', 'Gandalf', 'Shrek', 'Wednesday Addams', 'Edward Cullen',
  'Maleficent', 'Voldemort', 'Sauron', 'The Grinch', 'Squidward', 'Garfield', 'Scooby-Doo', 'Nemo', 'Buzz Lightyear', 'Elsa',
  'Kylo Ren', 'Yoda', 'Neo', 'The Predator', 'Jack Skellington', 'Stitch', 'Megamind', 'Gru', 'Kevin the Minion', 'Pikachu',
  'Homer Simpson', 'Bugs Bunny', 'Wile E. Coyote', 'SpongeBob', 'Plankton', 'Shaggy', 'Mr. Burns', 'Simba', 'Scar', 'WALL-E',
  'Olaf', 'Toothless', '@itsphatto'];
const LIGHT_WHAT = ['just squinted at this.', 'asked for sunglasses.', 'went back to the dark side.', 'filed a glare complaint.',
  'thinks this is a jump scare.', 'lost a staring contest to it.', 'says the bugs love it.', 'refuses to code in this.',
  'turned it off in two seconds.', 'needs a nap after one look.', 'now codes in a cave.', 'would rather face a dragon.',
  'says even the moths showed up.', 'packed sunscreen for this.', 'thinks the screen is on fire.', 'got a tan from the editor.',
  'approves, blindfolded.', 'just saw every bug at once.', 'calls this a flashbang.', 'is still seeing spots.',
  'booked an eye exam.', 'says bugs come for the light.', 'only uses it at high noon.', 'hissed at the screen.',
  'asked who turned the sun on.'];
  
const LIGHT_JOKES = LIGHT_WHO.flatMap(who => LIGHT_WHAT.map(what => `${who} ${what}`));

let lightJoke = '';
const themeCardHtml = ([id, name]: [Theme, string]) =>
  `<button class="set-theme ${id === theme ? 'on' : ''}" data-theme-pick="${id}" aria-pressed="${id === theme}">
    <span class="theme-swatch" data-swatch="${id}" aria-hidden="true"><i></i><i></i><u></u><b></b></span>
    <span class="nm">${esc(name)}</span><span class="set-dot" aria-hidden="true"></span>${id === 'light' ? `<span class="set-sub set-warn">${esc(lightJoke ||= pickOther(LIGHT_JOKES, ''))}</span>` : ''}</button>`;
function setTheme(t: Theme): void {
  if (t === theme) return;
  theme = t;
  store.set('breeze.theme', t);
  // A view transition cross-fades a snapshot of the window, so it costs the same however big the editor is
  // (easing every element's colours made big files lag behind the click).
  // A preset has a light and a dark version; a picture's text contrast starts over from the new theme's colours.
  const apply = () => { document.documentElement.dataset.theme = t; applySyntax(); void tunePicture(); };
  if ('startViewTransition' in document) startMorph(apply);
  else apply();
  background(api.win.theme(t));
}

/* ----- Syntax colours: five presets or three colours of your own. -----
   Code is coloured by the tk-* classes (breeze.css), which read --syn-kw (keywords, tags, attributes), --syn-str (strings)
   and --syn-num (numbers, properties) from :root. Set from script, since the page's CSP blocks inline style. With none
   set, every token keeps the theme's own colour. */
type SynTriple = [kw: string, str: string, num: string];
const SYN_DEFAULTS: { dark: SynTriple; light: SynTriple } = { dark: ['#c586c0', '#ce9178', '#ef7b4f'], light: ['#be185d', '#137036', '#a8380a'] };
// Each preset has a version for the dark themes and a darker one for the light theme.
const SYN_PRESETS: { id: string; name: string; dark: SynTriple; light: SynTriple }[] = [
  { id: 'ocean', name: 'Ocean', dark: ['#7dd3fc', '#5eead4', '#a5b4fc'], light: ['#0369a1', '#0f766e', '#4338ca'] },
  { id: 'sunset', name: 'Sunset', dark: ['#fb7185', '#fcd34d', '#fb923c'], light: ['#be123c', '#a16207', '#c2410c'] },
  { id: 'forest', name: 'Forest', dark: ['#86efac', '#bef264', '#6ee7b7'], light: ['#15803d', '#4d7c0f', '#047857'] },
  { id: 'lavender', name: 'Lavender', dark: ['#c4b5fd', '#f0abfc', '#93c5fd'], light: ['#6d28d9', '#a21caf', '#1d4ed8'] },
  { id: 'mono', name: 'High contrast', dark: ['#ffffff', '#fde68a', '#67e8f9'], light: ['#000000', '#854d0e', '#155e75'] },
];
const SYN_SLOTS = [['sSynKw', 'Keywords', '--syn-kw'], ['sSynStr', 'Strings', '--syn-str'], ['sSynNum', 'Numbers', '--syn-num']] as const;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const savedSynCustom = store.get<unknown>('breeze.synCustom', null);
// A saved choice is checked on the way in: a custom triple must be three #rrggbb colours, a preset must still exist.
let synCustom: SynTriple | null = Array.isArray(savedSynCustom) && savedSynCustom.length === 3 && savedSynCustom.every(c => typeof c === 'string' && HEX_COLOR.test(c)) ? savedSynCustom as SynTriple : null;
const savedSynPreset = store.get<string>('breeze.synPreset', 'default');
let synPreset = SYN_PRESETS.some(p => p.id === savedSynPreset) ? savedSynPreset : 'default';
const themeKey = (): 'dark' | 'light' => (theme === 'light' ? 'light' : 'dark');
// The colours in use right now, or null for the theme's own.
function synColors(): SynTriple | null {
  if (synCustom) return synCustom;
  return SYN_PRESETS.find(p => p.id === synPreset)?.[themeKey()] ?? null;
}
function applySyntax(): void {
  const root = document.documentElement.style, c = synColors();
  SYN_SLOTS.forEach(([, , v], i) => { if (c) root.setProperty(v, c[i]); else root.removeProperty(v); });
  mmColors.clear(); // the minimap draws in the same colours
  queueMinimap();
}
function saveSyntax(): void {
  store.set('breeze.synPreset', synPreset);
  store.set('breeze.synCustom', synCustom);
}
function pickSynPreset(id: string): void {
  synPreset = id;
  synCustom = null;
  saveSyntax();
  applySyntax();
}
applySyntax();
const SYN_OWN: [string, string] = ['custom', 'Your own'];
// A sample in the real font, size and colours, with the types and the minimap when they are on; then the pickers.
function syntaxSettingsHtml(): string {
  const cur = synColors() ?? SYN_DEFAULTS[themeKey()];
  // Each colour is a button that opens the editor's own colour picker (colorpick.ts); its colour goes on from script.
  const picks = SYN_SLOTS.map(([id, label], i) => `<button class="btn btn-sm set-syn-pick" id="${id}" aria-label="${label} colour, ${cur[i]}" aria-haspopup="dialog"><i class="set-syn-sw"></i>${label}</button>`).join('');
  const sets: [string, string][] = [['default', 'Default'], ...SYN_PRESETS.map(p => [p.id, p.name] as [string, string]), ...(synCustom ? [SYN_OWN] : [])];
  return `<div class="set-syn-sample" aria-hidden="true"><code><span class="tk-com">// This is how your code looks</span>
<span class="tk-kw">const</span> greeting${typeHintsOn ? '<span class="set-syn-type">: string</span>' : ''} = <span class="tk-str">"Hello, Breeze"</span>;
<span class="tk-kw">return</span> greeting.<span class="tk-prop">length</span> + <span class="tk-num">42</span>;</code>${minimapOn ? '<span class="set-syn-map"><i></i><i></i><i></i></span>' : ''}</div>
      ${settingRow('Code colours', '', selectHtml('sSyn', sets, synCustom ? 'custom' : synPreset, 'Code colours'))}
      ${settingRow('Your own colours', 'Replaces the set above', `${picks}<button class="btn btn-sm btn-ghost" id="sSynReset"${!synCustom && synPreset === 'default' ? ' disabled' : ''}>Reset</button>`)}`;
}
// The colours the custom swatches last showed, so a redraw can morph from them to the new ones.
let synShown: SynTriple | null = null;
const SYN_SAMPLE_SLOT: Record<string, number> = { 'tk-kw': 0, 'tk-str': 1, 'tk-num': 2, 'tk-prop': 2 };
function bindSyntaxSettings(pane: HTMLElement): void {
  const sets = $<HTMLSelectElement>('#sSyn', pane);
  if (!sets) return;
  // A new set: the redraw morphs the colours over (showSlots). The dropdown reports a pick twice.
  const pick = (id: string) => { pickSynPreset(id); refreshSettings(); };
  sets.onchange = () => { if (sets.value !== (synCustom ? 'custom' : synPreset)) pick(sets.value); };
  const buttons = SYN_SLOTS.map(([id]) => $<HTMLButtonElement>(`#${id}`, pane));
  const current = (): SynTriple => synColors() ?? SYN_DEFAULTS[themeKey()];
  // morph: each swatch eases from its old colour and the sample's tokens fade over. Off while the picker is dragged
  // (that repaints every move).
  const showSlots = (morph: boolean) => {
    const was = synShown, now = current();
    const ease = { duration: 480, easing: SPRING };
    buttons.forEach((b, i) => {
      const sw = $('.set-syn-sw', b);
      sw.style.setProperty('--c', now[i]);
      b.setAttribute('aria-label', `${SYN_SLOTS[i][1]} colour, ${now[i]}`);
      if (!morph || !was || was[i] === now[i]) return;
      sw.animate([{ backgroundColor: was[i], transform: 'scale(.7)' }, { backgroundColor: now[i], transform: 'none' }], ease);
    });
    if (morph && was) $$<HTMLElement>('.set-syn-sample span', pane).forEach(s => {
      const slot = SYN_SAMPLE_SLOT[s.className];
      if (slot != null && was[slot] !== now[slot]) s.animate([{ color: was[slot] }, { color: now[slot] }], ease);
    });
    synShown = [...now];
  };
  showSlots(true);
  // The same picker as the editor's colour swatches, without its opacity bar. Dragging repaints the code as it goes
  // (no redraw of the pane, which would close the picker); the choice is kept as the custom colours.
  buttons.forEach((btn, i) => btn.onclick = () => !pickerWasOpen(btn) && showColorPicker(current()[i], btn.getBoundingClientRect(), {
    alpha: false,
    from: btn,
    live(next) {
      const colors = [...current()] as SynTriple;
      colors[i] = next.toLowerCase();
      synCustom = colors;
      synPreset = 'custom';
      saveSyntax();
      applySyntax();
      showSlots(false);
      if (sets.value !== 'custom') { // the added option makes the dropdown redraw its label (dropdowns.ts)
        sets.add(new Option(SYN_OWN[1], SYN_OWN[0]));
        sets.value = 'custom';
      }
      $<HTMLButtonElement>('#sSynReset', pane).disabled = false;
      return true;
    },
    commit() { /* every change is already kept */ },
  }));
  $('#sSynReset', pane).onclick = () => pick('default');
}

/* ----- Backdrops: Glass or your own picture behind the chosen theme (Settings → Look → Background). -----
   data-backdrop on <html> makes the theme's surfaces see-through (breeze.css). Glass lets the system blur the desktop
   behind the window (main.ts win:glass); a picture is drawn full-window behind the surfaces at --bd-o opacity. */
type Backdrop = 'none' | 'glass' | 'image';
const BG_OPACITY_MIN = 10, BG_OPACITY_MAX = 100, BG_OPACITY_DEFAULT = 40;
const savedBackdrop = store.get<string>('breeze.backdrop', 'none');
const savedBgImage = store.get<unknown>('breeze.bgImage', null) as { url?: unknown; name?: unknown } | null;
// A saved picture is checked on the way in: a file or data URL and a name.
let bgImage: { url: string; name: string } | null = savedBgImage && typeof savedBgImage.url === 'string' && /^(file:|data:image\/)/.test(savedBgImage.url) && typeof savedBgImage.name === 'string'
  ? { url: savedBgImage.url, name: savedBgImage.name } : null;
let backdrop: Backdrop = savedBackdrop === 'glass' || (savedBackdrop === 'image' && bgImage) ? savedBackdrop : 'none';
let bgOpacity = clamp(Math.round(Number(store.get<number>('breeze.bgOpacity', BG_OPACITY_DEFAULT)) || BG_OPACITY_DEFAULT), BG_OPACITY_MIN, BG_OPACITY_MAX);
const BG_BLUR_MAX = 40;
let bgBlur = clamp(Math.round(Number(store.get<number>('breeze.bgBlur', 0)) || 0), 0, BG_BLUR_MAX);
let bgSize = ''; // "1920 × 1080" once the picture has loaded
const bdShown = new Map<string, number>(); // each backdrop knob's value as last drawn, so a redraw can glide from it
// Settings sliders: the knob and its fill at `v`, or gliding there (mute, a click far along the track, a redraw with
// another value). The setting itself takes the new value at once; only the drawing glides. A drag cancels the glide.
const knobGlide = new WeakMap<HTMLInputElement, number>();
function setKnob(slider: HTMLInputElement, v: number, min: number, max: number): void {
  cancelAnimationFrame(knobGlide.get(slider) ?? 0);
  slider.step = '1';
  slider.value = String(v);
  slider.style.setProperty('--fill', `${(v - min) / (max - min) * 100}%`);
}
function glideKnob(slider: HTMLInputElement, from: number, to: number, min: number, max: number): void {
  setKnob(slider, from, min, max);
  if (from === to || motionOff()) { setKnob(slider, to, min, max); return; }
  slider.step = 'any'; // so the knob moves smoothly between whole steps
  const t0 = performance.now();
  const frame = (now: number) => {
    const p = clamp((now - t0) / 380, 0, 1), v = from + (to - from) * (1 - (1 - p) ** 3);
    slider.value = String(v);
    slider.style.setProperty('--fill', `${(v - min) / (max - min) * 100}%`);
    if (p < 1) knobGlide.set(slider, requestAnimationFrame(frame));
    else setKnob(slider, to, min, max);
  };
  knobGlide.set(slider, requestAnimationFrame(frame));
}
// A jump worth gliding: more than an eighth of the track at once (a drag or the wheel moves in small steps).
const knobJump = (from: number, to: number, min: number, max: number) => Math.abs(to - from) > (max - min) / 8;
// A slider's number rolls its changed digits like the usage dashboard's (rollText).
function rollLabel(label: HTMLElement, text: string): void {
  const from = label.dataset.to ?? label.textContent ?? '';
  if (from === text) return;
  label.textContent = text;
  rollText(label, from);
}
// Glass's opacity knob (percent): the least share of each surface that stays solid. null: the theme's own (GLASS_RANGE).
let glassFloor: number | null = store.get<number | null>('breeze.glassOpacity', null);
if (glassFloor !== null) glassFloor = clamp(Math.round(Number(glassFloor)) || 34, 10, 90);
let bdShownUrl = ''; // the picture on screen now, so a new one fades in rather than popping
// Loads and decodes a picture before it is shown, so it fades in whole instead of appearing after the fade.
const loadPicture = (url: string) => { const img = new Image(); img.src = url; return img.decode().catch(() => undefined); };
// The picture, its opacity and its blur (px) as the CSS variables the backdrop layer reads; none without a picture on.
// It follows the picture on screen (data-backdrop), not `backdrop`: turning it off redraws the pane at once, and
// that redraw must not drop the picture before its fade-out (applyBackdrop) has run.
function applyBackdropLook(): void {
  const root = document.documentElement.style;
  if (document.documentElement.dataset.backdrop === 'image') {
    if (!bgImage) return; // Remove: the picture stays on screen until the fade-out ends

    root.setProperty('--bd-img', `url("${bgImage.url.replace(/"/g, '%22')}")`);
    root.setProperty('--bd-o', String(bgOpacity / 100));
    root.setProperty('--bd-blur', `${bgBlur}px`);
    // A new picture (changed, or coming over from Glass) fades in; from no backdrop the bd-fade sheet already does it.
    if (bgImage.url !== bdShownUrl && !document.body.classList.contains('bd-fade') && !motionOff()) {
      document.documentElement.animate([{ opacity: 0 }, { opacity: bgOpacity / 100 }], { pseudoElement: '::before', duration: 450, easing: 'ease' });
    }
    bdShownUrl = bgImage.url;
  } else {
    bdShownUrl = '';
    for (const v of ['--bd-img', '--bd-o', '--bd-blur']) root.removeProperty(v);
  }
  void tunePicture(); // the text's contrast follows the picture, its opacity and blur (or comes back off)
}
// Turning a backdrop on or off fades the window's background, not the panels or dialogs over it: a sheet in the theme's
// own colour (breeze.css body.bd-fade::before) lies behind the see-through surfaces and fades away once the window
// has gone see-through, or fades in before they go solid again.
let bdSeq = 0;
let bdSheet: Animation | null = null;
function bdFade(to: 0 | 1, ms: number): Promise<boolean> {
  const body = document.body;
  const from = body.classList.contains('bd-fade') ? Number(getComputedStyle(body, '::before').opacity) : 1 - to;
  bdSheet?.cancel();
  body.classList.add('bd-fade');
  const a = bdSheet = body.animate([{ opacity: from }, { opacity: to }], { duration: ms * Math.abs(to - from), easing: 'ease', pseudoElement: '::before', fill: 'forwards' });
  return a.finished.then(() => true, () => false);
}
function bdFadeDone(): void {
  bdSheet?.cancel();
  bdSheet = null;
  document.body.classList.remove('bd-fade');
}
function applyBackdrop(fade = false): void {
  const root = document.documentElement, seq = ++bdSeq, on = backdrop !== 'none';
  const show = () => {
    if (on) root.dataset.backdrop = backdrop; else delete root.dataset.backdrop;
    applyBackdropLook();
    startGlassTune();
  };
  // The window itself goes see-through for Glass only. If this system can't, Glass switches back off.
  const glass = () => api.win.glass(backdrop === 'glass').then(ok => {
    if (ok || backdrop !== 'glass') return;
    setBackdrop('none');
    toast('Glass isn’t available on this system');
    refreshSettings();
  }).catch(() => undefined);
  if (!fade) { show(); void glass().then(tuneGlass); return; }
  if (on) {
    // The sheet goes up at once and stays until the window is see-through (on Windows 10 that takes a moment).
    if (!document.body.classList.contains('bd-fade')) { bdSheet?.cancel(); document.body.classList.add('bd-fade'); }
    show();
    void glass().then(() => seq === bdSeq && bdFade(0, 450)).then(done => { if (done && seq === bdSeq) { bdFadeDone(); void tuneGlass(); } });
  } else {
    void bdFade(1, 260).then(done => {
      if (!done || seq !== bdSeq) return;
      show();
      void glass();
      bdFadeDone();
    });
  }
}
function setBackdrop(next: Backdrop): void {
  const fade = (backdrop === 'none') !== (next === 'none');
  // Picture to Glass: no sheet runs between them, so the picture fades out before the window turns to Glass.
  const fadeOut = backdrop === 'image' && next !== 'image' && !fade && !motionOff();
  backdrop = next;
  store.set('breeze.backdrop', next);
  if (!fadeOut) { applyBackdrop(fade); return; }
  const out = document.documentElement.animate([{ opacity: bgOpacity / 100 }, { opacity: 0 }], { pseudoElement: '::before', duration: 260, easing: 'ease', fill: 'forwards' });
  void out.finished.catch(() => undefined).then(() => { if (backdrop === next) applyBackdrop(false); out.cancel(); });
}
/* ----- Glass stays readable over whatever is behind the window -----
   A dark theme's light text is lost over a white window, and the light theme's dark ink over a dark one. So while
   Glass is on, the page reads how bright the screen is at a grid of points of the window (from a small picture of
   the display, five frames a second, that never leaves this page), takes away what the page itself paints there
   (each element's background colour, stacked) to get the brightness of what's behind, and makes every surface just
   solid enough (--bd-a) that secondary text keeps about 4.5:1 over the brightest (light theme: darkest) spot. Over a
   backdrop that already reads well, Glass is as see-through as ever.
   The share depends only on what is behind the window, never on which page is showing, so the editor, the debugger,
   Home always wear the same Glass: the title-bar and status-bar rows count as one layer thick, the rows between as
   two (a panel on the window's base layer), whatever is really there. */
const GLASS_RANGE = { dark: [.34, .86], light: [.52, .9] } as const; // the least is breeze.css's own --bd-a for Glass
const GLASS_TARGET = { dark: 62, light: 197 }; // the surface brightness (0–255) that --text-2 reads on at 4.5:1
const GLASS_LEFT_MIN = .05; // a spot showing less than this much of the backdrop can't be read: its last value stands
const GLASS_COLS = 8, GLASS_ROWS = 6, GLASS_EASE_MS = 200;
// The shares Glass may use: the opacity knob (glassFloor) moves the least, never past the most.
const glassRange = (key: keyof typeof GLASS_RANGE): [number, number] => {
  const [min, max] = GLASS_RANGE[key];
  return [glassFloor === null ? min : Math.min(glassFloor / 100, max), max];
};
// The knob as shown: the one set, else the theme's own least.
const glassOpacityNow = () => Math.round(glassRange(themeKey())[0] * 100);
let glassA = clamp(Number(store.get<number>('breeze.glassA', 0)) || 0, 0, .9); // the share last used, kept for the next launch
const glassSeen: (number | undefined)[] = []; // the brightness behind each point, when last it could be told
let glassLast: number[] = []; // the screen's brightness at each point at the last reading worked through
let glassTimer = 0, glassStep = 0, glassEaseEnd = 0;
// A CSS colour as [brightness 0–255, opacity]. Brightness is the usual weighted sum, on the colour's own (encoded)
// values: the page blends its layers on those too, so the sum of a stack is the stack of the sums.
function colorLuma(c: string): [number, number] | null {
  const luma = (r: number, g: number, b: number) => .2126 * r + .7152 * g + .0722 * b;
  const rgb = /^rgba?\(([^)]+)\)$/.exec(c);
  if (rgb) { const [r, g, b, a = 1] = rgb[1].split(/[,\s/]+/).map(Number); return [luma(r, g, b), a]; }
  const srgb = /^color\(srgb ([^)]+)\)$/.exec(c);
  if (srgb) { const [r, g, b, a = 1] = srgb[1].split(/[\s/]+/).filter(Boolean).map(Number); return [255 * luma(r, g, b), a]; }
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c.trim());
  if (hex) { const h = hex[1].length === 3 ? hex[1].replace(/./g, '$&$&') : hex[1]; return [luma(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4), 16)), 1]; }
  return null;
}
// What the page paints at a point: its colours' brightness, stacked (`own`), and how much of the backdrop still shows
// (`left`). null where something draws its own picture (a preview, an image), which says nothing about the backdrop.
function glassStack(x: number, y: number): { own: number; left: number } | null {
  let own = 0, left = 1;
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.matches('iframe, webview, img, video, canvas')) return null;
    const col = colorLuma(getComputedStyle(el).backgroundColor);
    if (!col || !col[1]) continue;
    own += left * col[1] * col[0];
    left *= 1 - col[1];
    if (left < .005) break;
  }
  return { own, left };
}
// The share in use: --bd-a (every surface), as a fraction.
function glassNow(): { a: number } {
  return { a: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bd-a')) / 100 };
}
// The share eased to its new value (each step restyles the window, so it is short), or set at once.
function setGlassA(a: number, ease = true): void {
  const root = document.documentElement, from = glassNow();
  glassA = a;
  store.set('breeze.glassA', a);
  cancelAnimationFrame(glassStep);
  const put = (va: number) => root.style.setProperty('--bd-a', `${(va * 100).toFixed(1)}%`);
  if (!ease || motionOff() || !(from.a > 0)) { put(a); return; }
  const t0 = performance.now();
  glassEaseEnd = t0 + GLASS_EASE_MS;
  const step = (now: number) => {
    const p = clamp((now - t0) / GLASS_EASE_MS, 0, 1), e = 1 - (1 - p) ** 3; // a frame's time can be before t0
    put(from.a + (a - from.a) * e);
    if (p < 1) glassStep = requestAnimationFrame(step);
  };
  glassStep = requestAnimationFrame(step);
}
// The display the window is on, as a live picture at most 640px wide, five frames a second (reading one takes a few
// ms; asking main for a fresh screenshot each time held its other work up for 0.4s). Stopped whenever Glass is off
// or the window is hidden.
interface GlassCam { source: string; stream: MediaStream; video: HTMLVideoElement; ctx: OffscreenCanvasRenderingContext2D }
let glassCam: GlassCam | null = null;
let glassCamFails = 0; // after three it stops trying: this system won't give a picture
function stopGlassCam(): void {
  glassCam?.stream.getTracks().forEach(t => t.stop());
  glassCam = null;
}
// Where the window is on its display, with that display's picture showing a frame taken just now. null: not offered.
async function glassFrame(): Promise<{ cam: GlassCam; x: number; y: number; w: number; h: number } | null> {
  const at = glassCamFails < 3 ? await api.win.backdropWhere().catch(() => null) : null;
  if (!at) { stopGlassCam(); return null; }
  if (glassCam?.source !== at.source || glassCam.stream.getVideoTracks()[0]?.readyState !== 'live') {
    stopGlassCam();
    // Electron's own constraints for a screen; lib.dom doesn't know them.
    const video = { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: at.source, maxWidth: 640, maxHeight: 640, maxFrameRate: 5 } } as unknown as MediaTrackConstraints;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video }).catch(() => null);
    const el = document.createElement('video');
    el.muted = true;
    el.srcObject = stream;
    const playing = stream ? await el.play().then(() => true, () => false) : false;
    const ctx = playing && el.videoWidth ? new OffscreenCanvas(el.videoWidth, el.videoHeight).getContext('2d', { willReadFrequently: true }) : null;
    if (!stream || !ctx) { stream?.getTracks().forEach(t => t.stop()); glassCamFails++; return null; }
    glassCamFails = 0;
    if (backdrop !== 'glass') { stream.getTracks().forEach(t => t.stop()); return null; } // turned off while it started
    glassCam = { source: at.source, stream, video: el, ctx };
  }
  // The next frame, so the picture and what the page paints (read right after) are of the same moment.
  const cam = glassCam;
  await new Promise<void>(done => {
    const late = setTimeout(done, 400);
    cam.video.requestVideoFrameCallback(() => { clearTimeout(late); done(); });
  });
  return glassCam === cam ? { cam, ...at } : null;
}
// Glass just turned on, or off: the share last used goes on at once (before the first reading), or all of it comes off.
function startGlassTune(): void {
  clearTimeout(glassTimer);
  cancelAnimationFrame(glassStep);
  glassPending = null;
  glassLast = [];
  if (backdrop !== 'glass') {
    stopGlassCam();
    document.documentElement.style.removeProperty('--bd-a');
    return;
  }
  const [min, max] = glassRange(themeKey());
  setGlassA(clamp(glassA || min, min, max), false);
  glassTimer = window.setTimeout(tuneGlass, 600);
}
// The page is mid-change: a screen swap, a dialog or panel fading or sliding, a view transition, or the shares easing.
// What it paints then isn't what its colours say (an element fading in counts as all there), so no reading is taken.
function glassPageMoving(): boolean {
  if (performance.now() < glassEaseEnd + 150 || document.querySelector('.screen-prep, .screen-out, .screen-in, .screen-soft-in')) return true;
  const big = innerWidth * innerHeight * .15;
  return document.getAnimations().some(an => {
    const fx = an.effect as KeyframeEffect | null, el = fx?.target;
    // Timed ones only: a scroll-linked animation (the lists' edge fades) is "running" for as long as its list exists.
    return an.playState === 'running' && an.timeline === document.timeline && el instanceof HTMLElement && el.offsetWidth * el.offsetHeight > big && fx?.getComputedTiming().iterations !== Infinity;
  });
}
// One reading, then the next, about four a second while the window shows. Most end at once: the screen at the points is
// as it was. A change is made only when the next reading agrees (so nothing passing counts), about half a second after
// the backdrop changed.
let glassBusy = false;
let glassPending: { a: number } | null = null; // what the last reading wanted, if it wanted a change
async function tuneGlass(): Promise<void> {
  if (glassBusy) return;
  clearTimeout(glassTimer);
  if (backdrop !== 'glass') return;
  glassBusy = true;
  let next = 250;
  try {
    const shown = document.visibilityState === 'visible' && !document.body.classList.contains('bd-fade');
    if (!shown) { stopGlassCam(); next = 1000; }
    // Only while this is the window in use: behind another one, the picture shows that window, not the backdrop.
    // Getting the focus back reads at once (the listener below).
    const front = shown && document.hasFocus();
    if (shown && !front) { glassPending = null; next = 1000; }
    const shot = front ? await glassFrame() : null;
    const cur = glassNow();
    if (!shot || backdrop !== 'glass' || !(cur.a > 0 && cur.a < 1)) { glassPending = null; if (front && !shot) next = 2000; return; }
    const { cam } = shot, W = cam.ctx.canvas.width, H = cam.ctx.canvas.height, R = 3;
    cam.ctx.drawImage(cam.video, 0, 0, W, H);
    const px = cam.ctx.getImageData(0, 0, W, H).data;
    const key = themeKey(), light = key === 'light', [min, max] = glassRange(key), target = GLASS_TARGET[key];
    // The title bar and the status bar, and four rows between. At each point, the surface's own brightness in a patch
    // around it: text and icons are the brighter pixels on a dark theme (the darker on the light one), so the value a
    // fifth of the way up from the dark end (or down from the light one) is the surface without them. The middle
    // value let a label's pixels in, and where little of the backdrop shows a few levels of that read as a bright
    // backdrop. -1 where the window hangs off the display.
    const rows = [22 / innerHeight, .2, .4, .6, .8, 1 - 12 / innerHeight];
    const at = (i: number): [number, number] => [(i % GLASS_COLS + .5) / GLASS_COLS, rows[Math.floor(i / GLASS_COLS)]];
    const lum = Array.from({ length: GLASS_COLS * GLASS_ROWS }, (_, i) => {
      const [fx, fy] = at(i), cx = Math.round((shot.x + fx * shot.w) * W), cy = Math.round((shot.y + fy * shot.h) * H);
      if (cx < R || cy < R || cx >= W - R || cy >= H - R) return -1;
      const patch: number[] = [];
      for (let y = cy - R; y <= cy + R; y++) for (let x = cx - R; x <= cx + R; x++) { const k = (y * W + x) * 4; patch.push(.2126 * px[k] + .7152 * px[k + 1] + .0722 * px[k + 2]); }
      return patch.sort((p, q) => p - q)[Math.floor(patch.length * (light ? .8 : .2))];
    });
    if (!glassPending && lum.length === glassLast.length && lum.every((v, i) => Math.abs(v - glassLast[i]) <= 1.5)) return; // nothing moved
    if (glassPageMoving()) { glassPending = null; return; }
    const base = colorLuma(getComputedStyle(document.documentElement).getPropertyValue('--bd-solid'))?.[0] ?? (light ? 249 : 29);
    // The share per layer that gets every spot readable.
    let share = 0;
    lum.forEach((m, i) => {
      const [fx, fy] = at(i), s = m < 0 ? null : glassStack(fx * innerWidth, fy * innerHeight);
      if (!s) return;
      const fresh = s.left >= GLASS_LEFT_MIN;
      if (fresh) glassSeen[i] = clamp((m - s.own) / s.left, 0, 255);
      const behind = glassSeen[i];
      if (behind === undefined) return;
      // Nothing where the backdrop already reads well (without that check, a backdrop darker than a dark theme's own
      // colour divides two negatives into "all solid").
      const short = light ? target - behind : behind - target;
      const cover = short > 0 ? clamp(short / Math.abs(behind - base), 0, max) : 0;
      // The layers really there (1.0: the bare title or status bar; more under a button or a panel). A bar's row is
      // one layer thick where it really is, everything else two.
      const layers = Math.log(Math.max(s.left, 1e-6)) / Math.log(1 - cur.a), row = Math.floor(i / GLASS_COLS);
      const thin = (row === 0 || row === GLASS_ROWS - 1) && layers < 1.5;
      const need = thin ? cover : 1 - Math.sqrt(1 - cover);
      // A value remembered from when the spot could be read (it can't now: too little of the backdrop shows) counts
      // only if the spot could be read again at the share it asks for. One that couldn't (a button on a bar, three
      // layers deep) would hold the window solid for good after a white window behind it had gone.
      if (!fresh && (1 - Math.max(need, min)) ** layers < GLASS_LEFT_MIN) return;
      share = Math.max(share, need);
    });
    // Small differences are left alone, so it doesn't shimmer with every pixel that changes behind.
    const off = (to: number, from: number, least: number) => Math.abs(to - from) >= .03 || (to === least && Math.abs(from - least) > .001);
    const wantA = clamp(share, min, max), a = off(wantA, cur.a, min) ? wantA : cur.a;
    // Settled (this reading wants nothing): the next ones are skipped until the screen at the points changes. A reading
    // that wants a change, or one dropped above, isn't noted, so it is worked through again.
    if (a === cur.a) { glassPending = null; glassLast = lum; return; }
    if (glassPending && Math.abs(glassPending.a - a) < .08) {
      setGlassA(a);
      glassPending = null;
      glassLast = [];
      next = GLASS_EASE_MS + 250; // past the easing and a frame
    } else { glassPending = { a }; next = 100; }
  } finally {
    glassBusy = false;
    if (backdrop === 'glass') glassTimer = window.setTimeout(tuneGlass, next);
  }
}
for (const ev of ['resize', 'focus']) window.addEventListener(ev, () => { if (backdrop === 'glass' && !glassBusy) { clearTimeout(glassTimer); glassTimer = window.setTimeout(tuneGlass, 150); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') stopGlassCam(); });
/* ----- A picture stays readable: text and icons take the contrast they need from it -----
   Unlike Glass nothing has to be read off the screen: the picture is known. It is drawn small, as the window covers it,
   and its brightest spot (the light theme: darkest) is put behind one see-through layer (the title and status bars,
   Home) and behind two (a panel on the window's base layer), at the opacity you chose and --bd-a. Each
   text colour then moves toward white (or black) only as far as it must to read 4.5:1 there, so the picture keeps its
   look. A colour moves at most PICTURE_MAX_MIX of the way, so green stays green: past that, the surfaces turn a little
   more solid (--bd-a) instead. */
const PICTURE_INK = ['--text', '--text-soft', '--text-2', '--text-3', '--code-text', '--blue-text', '--ok', '--warn', '--err-text', '--c-planner', '--c-builder'];
const PICTURE_THIN = '.titlebar, .statusbar, .home-step'; // on one layer; everything else counts as two
const PICTURE_MIN = 4.5, PICTURE_MAX_MIX = .6;
let pictureSeq = 0, pictureResize = 0;
async function tunePicture(): Promise<void> {
  const seq = ++pictureSeq, root = document.documentElement, thin = $$<HTMLElement>(PICTURE_THIN);
  const clear = () => {
    for (const el of [root, ...thin]) for (const v of PICTURE_INK) el.style.removeProperty(v);
    if (backdrop !== 'glass') root.style.removeProperty('--bd-a');
  };
  if (root.dataset.backdrop !== 'image' || !bgImage) { clear(); return; }
  const img = new Image();
  img.src = bgImage.url;
  if (!(await img.decode().then(() => true, () => false)) || seq !== pictureSeq || root.dataset.backdrop !== 'image') return;
  // The picture as the window shows it (centre / cover, blurred as set), about one pixel per 40px patch.
  const W = 48, H = Math.max(1, Math.round(W * innerHeight / innerWidth));
  const ctx = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const k = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  ctx.imageSmoothingQuality = 'high';
  if (bgBlur) ctx.filter = `blur(${(bgBlur * W) / innerWidth}px)`;
  ctx.drawImage(img, (W - img.naturalWidth * k) / 2, (H - img.naturalHeight * k) / 2, img.naturalWidth * k, img.naturalHeight * k);
  const px = ctx.getImageData(0, 0, W, H).data;
  const light = themeKey() === 'light';
  let worst = light ? 255 : 0;
  for (let i = 0; i < px.length; i += 4) {
    const l = .2126 * px[i] + .7152 * px[i + 1] + .0722 * px[i + 2];
    worst = light ? Math.min(worst, l) : Math.max(worst, l);
  }
  clear(); // the theme's own colours, read fresh below
  const o = bgOpacity / 100, base = colorLuma(getComputedStyle(root).backgroundColor)?.[0] ?? (light ? 236 : 29);
  const pic = base * (1 - o) + worst * o; // the spot as the picture paints it over the window's canvas
  // That spot's luminance behind `layers` see-through layers of the theme's colour, each `a` solid.
  const behind = (a: number, layers: number) => inkLum(Array(3).fill(base + (pic - base) * (1 - a) ** layers));
  const inks = (el: HTMLElement) => { const cs = getComputedStyle(el); return PICTURE_INK.map(v => [v, inkParse(cs.getPropertyValue(v))] as const); };
  const reads = (rgb: number[] | null, bg: number) => !rgb || inkMix(rgb, bg, PICTURE_MIN) <= PICTURE_MAX_MIX;
  // Surfaces only as solid as the thinnest layer needs for every colour to read within its reach, starting from the
  // share the picture's opacity sets.
  let a = 1 - o * .5;
  const own = [root, ...thin].map(el => [el, inks(el)] as const);
  while (a < .95 && !own.every(([, list]) => list.every(([, rgb]) => reads(rgb, behind(a, 1))))) a = Math.min(.95, a + .02);
  if (a > 1 - o * .5 + 1e-6) root.style.setProperty('--bd-a', `${(a * 100).toFixed(1)}%`);
  for (const [el, list] of own) {
    const bg = behind(a, el === root ? 2 : 1);
    for (const [v, rgb] of list) {
      if (!rgb) continue;
      const ink = inkFor(rgb, bg, PICTURE_MIN);
      if (ink !== rgb) el.style.setProperty(v, `rgb(${ink.join(', ')})`);
    }
  }
}
// The window's shape changes which part of the picture covers it.
window.addEventListener('resize', () => {
  if (backdrop !== 'image') return;
  clearTimeout(pictureResize);
  pictureResize = window.setTimeout(() => void tunePicture(), 250);
});
if (backdrop !== 'none') applyBackdrop();
const BACKDROP_SUB: Record<Backdrop, string> = { none: 'The theme’s own colour', image: 'Your picture, behind every panel', glass: 'See-through and frosted, on Windows 10, 11 and macOS' };
const glassMax = () => Math.round(GLASS_RANGE[themeKey()][1] * 100);
// A small picture of the window over the background in use, then the choice and what goes with it.
function backdropSettingsHtml(): string {
  return `<div class="set-view" data-view="${backdrop}" aria-hidden="true"><span class="set-view-img"></span><span class="theme-swatch"><i></i><i></i><u></u><b></b></span></div>
    ${settingRow('Background', BACKDROP_SUB[backdrop], segHtml('sBackdrop', [['none', 'Plain'], ['image', 'Picture'], ['glass', 'Glass']], backdrop))}
    ${settingsMore('image', backdrop === 'image', `
      ${settingRow('Picture', bgImage ? `${esc(bgImage.name)}${bgSize ? `, ${bgSize}` : ''}` : '', '<button class="btn btn-sm" id="sBgPick">Change</button><button class="btn btn-sm" id="sBgClear">Remove</button>')}
      ${settingRow('Strength', '', sliderHtml('sBgOpacity', BG_OPACITY_MIN, BG_OPACITY_MAX, bgOpacity, '%', 'Picture strength'))}
      ${settingRow('Blur', '', sliderHtml('sBgBlur', 0, BG_BLUR_MAX, bgBlur, 'px', 'Picture blur'))}`)}
    ${settingsMore('glass', backdrop === 'glass', settingRow('Panel strength', 'Higher hides more of your desktop', sliderHtml('sGlassOpacity', 10, glassMax(), glassOpacityNow(), '%', 'Panel strength')))}`;
}
// The small picture follows the sliders as they move. Glass has no picture of the desktop to show, so breeze.css
// stands Breeze's own sky in for it.
function paintBackdropView(pane: HTMLElement, strength = bgOpacity, blur = bgBlur, panels = glassOpacityNow()): void {
  const view = $('.set-view', pane);
  if (!view) return;
  const set = (k: string, v: string) => view.style.setProperty(k, v);
  if (backdrop === 'image' && bgImage) {
    set('--v-img', `url("${bgImage.url.replace(/"/g, '%22')}")`);
    set('--v-o', String(strength / 100));
    set('--v-blur', `${blur / 3}px`); // about a third of the window's size
  }
  set('--v-a', `${backdrop === 'glass' ? panels : backdrop === 'image' ? 100 - strength / 2 : 100}%`);
}
// The picture's size, read once it loads (shown under its name).
function measureBg(): void {
  if (!bgImage) { bgSize = ''; return; }
  const img = new Image(), url = bgImage.url;
  img.onload = () => { if (bgImage?.url === url) { bgSize = `${img.naturalWidth} × ${img.naturalHeight}`; refreshSettings(); } };
  img.onerror = () => { // the file is gone: forget it
    if (bgImage?.url !== url) return;
    bgImage = null; store.del('breeze.bgImage');
    if (backdrop === 'image') setBackdrop('none');
    refreshSettings();
  };
  img.src = url;
}
if (bgImage) measureBg();
function bindBackdropSettings(pane: HTMLElement): void {
  // Sets the picture and puts it on; a cancelled picker changes nothing.
  const choosePicture = async (): Promise<boolean> => {
    const pick = await api.win.pickBackdrop();
    if (!pick) return false;
    await loadPicture(pick.url);
    bgImage = pick; bgSize = '';
    store.set('breeze.bgImage', pick);
    setBackdrop('image');
    measureBg();
    return true;
  };
  if (!$('#sBackdrop', pane)) return;
  $$('#sBackdrop button', pane).forEach(b => b.onclick = () => {
    const pick = b.dataset.v as Backdrop;
    if (pick === backdrop) return;
    // The first time, Picture asks for the picture straight away.
    if (pick === 'image' && !bgImage) { background(choosePicture().then(ok => { if (ok) refreshSettings(); })); return; }
    setBackdrop(pick);
    refreshSettings();
  });
  $('#sBgPick', pane)?.addEventListener('click', () => background(choosePicture().then(ok => { if (ok) refreshSettings(); })));
  $('#sBgClear', pane)?.addEventListener('click', () => {
    bgImage = null; bgSize = '';
    store.del('breeze.bgImage');
    if (backdrop === 'image') setBackdrop('none');
    refreshSettings();
  });
  // The picture's opacity and blur follow their knobs live (no redraw of the pane, which would drop the drag).
  // `paint`: dragging moves only the knob, the number and the small picture, and the setting is applied when the mouse
  // lets go (the opacity re-tints the whole window, too heavy to redo on every step of a drag).
  const bdSlider = (id: string, min: number, max: number, unit: string, get: () => number, set: (v: number) => void, paint?: (v: number) => void) => {
    const slider = $<HTMLInputElement>(`#${id}`, pane);
    if (!slider) return;
    const label = $(`#${id}Val`, pane);
    const show = (v: number, glide = true) => {
      const prev = get();
      set(clamp(Math.round(v), min, max));
      if (glide && knobJump(prev, get(), min, max)) glideKnob(slider, prev, get(), min, max);
      else setKnob(slider, get(), min, max);
      rollLabel(label, `${get()}${unit}`);
      bdShown.set(id, get());
      applyBackdropLook();
      paintBackdropView(pane);
    };
    // Redrawn with another value (Glass turned on or off): the knob glides there instead of jumping.
    const was = bdShown.get(id), to = get();
    if (was === undefined || was === to || motionOff()) show(to);
    else {
      bdShown.set(id, to);
      applyBackdropLook();
      label.textContent = `${was}${unit}`;
      rollLabel(label, `${to}${unit}`);
      glideKnob(slider, clamp(was, min, max), to, min, max);
    }
    if (paint) {
      slider.oninput = () => {
        const v = clamp(Math.round(+slider.value), min, max);
        setKnob(slider, v, min, max);
        rollLabel(label, `${v}${unit}`);
        paint(v);
      };
      slider.onchange = () => show(+slider.value, false); // the mouse (or key) let go: the knob is already there
    } else slider.oninput = () => show(+slider.value);
    slider.addEventListener('wheel', e => { e.preventDefault(); show(get() + (e.deltaY < 0 || e.deltaX > 0 ? 2 : -2)); }, { passive: false });
  };
  if (backdrop === 'glass') {
    // Tuning starts over from the new least (a share tuned earlier would otherwise hold above it).
    bdSlider('sGlassOpacity', 10, glassMax(), '%', glassOpacityNow, v => {
      if (v === glassOpacityNow()) return; // the first paint of the knob, or no change: tuning carries on
      glassFloor = v; store.set('breeze.glassOpacity', v);
      glassA = 0;
      startGlassTune();
    }, v => paintBackdropView(pane, bgOpacity, bgBlur, v));
  } else bdSlider('sBgOpacity', BG_OPACITY_MIN, BG_OPACITY_MAX, '%', () => bgOpacity, v => { bgOpacity = v; store.set('breeze.bgOpacity', v); }, v => paintBackdropView(pane, v));
  bdSlider('sBgBlur', 0, BG_BLUR_MAX, 'px', () => bgBlur, v => { bgBlur = v; store.set('breeze.bgBlur', v); });
  paintBackdropView(pane);
}

// Who you are, the first row of General: your name and how you signed in, or a Sign in button.
function accountHtml(): string {
  return `<div class="set-row set-who">${avatarHtml(user, user?.name ?? 'Not signed in')}<div class="set-text"><div class="set-title">${user ? esc(user.name) : 'Not signed in'}</div>
      <div class="set-sub">${user ? esc([user.email ?? user.login, user.provider].filter(Boolean).join(' · ')) : 'Sign in to sync your name and picture'}</div></div>
      <div class="set-ctl">${user ? '<button class="btn btn-sm btn-danger" id="sSignOut">Sign out</button>' : '<button class="btn btn-sm" id="sSignIn">Sign in</button>'}</div></div>`;
}

// What each agent used, as last fetched (the prompt boxes' meters and Home show it).
let agentUsage: AgentUsage | null = null;
// When a window resets, written the way Claude's own usage page does: "11:00 PM" today, "Thu 8:00 PM" this week,
// a date after that.
const resetText = (sec: number) => {
  const at = new Date(sec * 1000), now = new Date();
  const time = at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (at.toDateString() === now.toDateString()) return time;
  if (at.getTime() - now.getTime() < 6 * 86_400_000) return `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
  return at.toLocaleDateString([], { month: 'short', day: 'numeric' });
};
// "959.5M": Claude's count includes the cached context it re-reads every turn, so it runs into the millions.
const tokenCount = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });

// One part's rows, by its id (SETTINGS_TABS).
function settingsBody(part: string): string {
  switch (part) {
    case 'basics': return `${accountHtml()}
      ${settingRow('Auto save', '', selectHtml('sAutoSave', [['off', 'Off'], ['delay', 'After a delay'], ['focus', 'When you leave the file']], autoSave, 'Auto save'))}
      ${settingRow('Format on save', `${esc(keyOf('file.save') || 'Save')} tidies the file first. Auto save leaves it as typed`, switchHtml('sFormatSave', formatOnSave, 'Format on save'))}
      ${settingRow('Power saver', powerNote(), selectHtml('sPower', [['auto', 'Automatic'], ['on', 'Always on'], ['off', 'Off']], powerInfo.mode, 'Power saver'))}
      <h5>Sound</h5>
      ${settingRow('Volume', 'Clicks, typing and agent chimes', `<button class="icon-btn set-volume-ico" id="sVolumeIco" title="Mute" aria-label="Mute">${svgIcon(volumeIcon(sfx.volume), 16)}</button>${sliderHtml('sVolume', 0, 100, sfx.volume, '%', 'Sound volume')}`)}
      ${settingRow('Super Error Alert', 'Red window corners and a siren for 3 seconds when your program fails', switchHtml('sErrAlert', appState.superErrorAlert, 'Super Error Alert'))}
      <h5>Breaks</h5>
      ${wellbeingSettingsHtml()}`;
    case 'layout': return `${settingRow('Side bar', '', keySwitchHtml('view.toggleSide', 'sSide', layout.sideOpen, 'Side bar'))}
      ${settingRow('Agents panel', '', keySwitchHtml('view.toggleAgents', 'sAgents', layout.agentsOpen, 'Agents panel'))}
      ${settingRow('Terminal', '', keySwitchHtml('term.toggle', 'sTerm', layout.termOpen, 'Terminal'))}
      ${settingRow('Preview', '', keySwitchHtml('view.togglePreview', 'sPreview', layout.previewOpen, 'Preview'))}
      ${settingRow('Reset layout', 'Puts every panel back where it started', '<button class="btn btn-sm" id="sResetLayout">Reset</button>')}
      <h5>File list</h5>
      ${settingRow('Show file path on hover', '', switchHtml('sPathTips', showPathTips, 'Show file path on hover'))}
      ${settingRow('Show compiled JavaScript files', 'A .js made from the .ts beside it', switchHtml('sGenerated', showGenerated, 'Show compiled JavaScript files'))}`;
    case 'theme': return `<div class="set-themes">${THEMES.map(themeCardHtml).join('')}</div>
      ${settingRow('Interface font', 'Menus, chat and settings', fontSelectHtml('sUiFont', UI_FONTS, uiFont, 'Interface font'))}`;
    case 'background': return backdropSettingsHtml();
    case 'code': return `${syntaxSettingsHtml()}
      ${settingRow('Code font', 'Also in the terminal and the debugger', fontSelectHtml('sCodeFont', CODE_FONTS, codeFont, 'Code font'))}
      ${settingRow('Text size', '', sliderHtml('sCodeSize', CODE_SIZE_MIN, CODE_SIZE_MAX, codeSize, 'px', 'Code text size'))}
      ${settingRow('Minimap', 'The whole file, small, beside the scroll bar', switchHtml('sMinimap', minimapOn, 'Minimap'))}
      ${settingRow('Inline types', 'Shows types your code leaves out', switchHtml('sTypeHints', typeHintsOn, 'Inline types'))}`;
    case 'shortcuts': return `<p class="set-sub">Click a shortcut, then press the new keys. Backspace removes it, Escape cancels.</p>
      <div class="kb-list" id="kbList">${keyBindListHtml(kbQuery)}</div>`;
    case 'agents': {
      const agents = [...appState.detect?.agents ?? []].sort((a, b) => agentRank(a) - agentRank(b));
      // One row per agent: its logo, its name, the model it runs, and which one is the default.
      const list = agents.length
        ? agents.map(a => {
          const model = a.version && a.version !== 'default' ? versionLabel(a.version) : 'Installed';
          const face = `${agentMark(a)}<span class="set-text"><span class="nm">${esc(a.name)}</span><span class="set-sub">${esc(a.found ? model : a.off ? 'Turned off' : 'Not installed')}</span></span>`;
          const on = a.id === appState.agent;
          return a.found
            ? `<button class="set-agent${on ? ' on' : ''}" data-agent-pick="${a.id}" aria-pressed="${on}">${face}${on ? '<span class="pill">Default</span>' : ''}</button>`
            : a.off
            ? `<div class="set-agent missing">${face}<button class="btn btn-sm" data-llm-reconnect="${a.id}" aria-label="Reconnect ${escAttr(a.name)}">Reconnect</button></div>`
            // Not installed: the row stays, dimmed, with an Install button that runs the install command in a terminal.
            : `<div class="set-agent missing">${face}<button class="btn btn-sm" data-agent-install="${a.id}" aria-label="Install ${escAttr(a.name)}">Install</button></div>`;
        }).join('')
        : '<p class="set-sub">No agents found yet. Install one and it shows up here.</p>';
      return `<div class="set-agents">${list}</div>
        <h5>API keys</h5>
        ${apiKeyRowsHtml(agents)}
        <div class="set-row" data-find="Add an API key"><input class="input" id="sLlmKey" type="password" aria-label="API key for Gemini, OpenRouter or DeepSeek" placeholder="Paste a Gemini, OpenRouter or DeepSeek key, or leave empty to find a local model" autocomplete="off" spellcheck="false"><button class="btn" id="sLlmConnect">Add</button></div>
        ${settingRow('Usage', 'What each agent used, and what is left of its plan', '<button class="btn btn-sm" id="sUsageOpen">Open</button>')}`;
    }
    case 'instructions': return `<div class="set-field" data-find="Instructions for every agent"><p class="set-sub">Sent to every agent with each message</p>
      <div class="set-instructions-wrap"><textarea class="input set-instructions" id="sAgentInstructions" aria-label="Instructions for all agents" placeholder="e.g. Answer in English. Use TypeScript. Never commit without asking." spellcheck="false" maxlength="${AGENT_INSTRUCTIONS_MAX}">${esc(agentInstructions)}</textarea></div>
      <p class="set-sub set-count"><span>Works in chats, teams and the Agent Board</span><span id="sInstrCount"></span></p></div>`;
    case 'suggestions': return aiCompleteSettingsHtml();
    case 'access': return `${settingRow('Full access', fullAccessNote(), switchHtml('sFullAccess', fullAccessOn, 'Full access'))}
      ${settingRow('Device Control', 'Lets Claude see your screen and use your mouse and keyboard. It asks first in each reply', switchHtml('sDeviceControl', deviceControlOn, 'Device Control'))}
      ${settingRow('Remote Control', 'See and answer Claude Code chats in the Claude app. Needs a Claude subscription', switchHtml('sClaudeRemote', appState.claudeRemote, 'Remote Control'))}
      ${webSearchRowHtml()}
      <h5>Agent Board</h5>
      ${settingRow('Send requests between agents', 'Off, each request waits for you', switchHtml('sAutoRelay', relayQueue.auto, 'Send requests between agents'))}
      ${settingRow('Show code beside each chat', 'The file its agent is editing', switchHtml('sBoardCode', boardCodeOn, 'Show code beside each chat'))}`;
    case 'ssh': return sshSettingsHtml();
    case 'discord': {
      const a = discordActivity();
      const status = { on: 'Connected', off: 'Off', error: 'Not connected' }[discordState.state];
      return `${settingRow('Show activity on Discord', `${status}${discordState.why ? `. ${esc(discordState.why)}` : ''}`, switchHtml('sDiscord', appState.discord, 'Show activity on Discord'))}
        ${settingsMore('discord', appState.discord, `
        ${settingRow('Show project and file names', 'Names can include client or employer names', switchHtml('sDiscordDetails', appState.discordDetails, 'Show project and file names'))}
        <h5>Friends will see</h5>
        <div class="discord-preview" role="img" aria-label="${escAttr(`Playing Breeze Code: ${a.details ?? ''}, ${a.state ?? ''}`)}">
          <div class="dc-head"><span>Playing</span>${svgIcon('more', 16)}</div>
          <div class="dc-body">
            <span class="dc-art-box">${a.icon
              ? `<img class="dc-art" src="${DC_ICON_URL}${a.icon}.png" alt="" draggable="false"><img class="dc-badge" src="${appIcon()}" alt="" draggable="false">`
              : `<img class="dc-art" src="${appIcon()}" alt="" draggable="false">`}</span>
            <div class="dc-txt"><b>Breeze Code</b><span>${esc(a.details ?? '')}</span><span>${esc(a.state ?? '')}</span>
              <span class="dc-time">${DC_PAD}<span data-dc-since="${a.start ?? Date.now()}"></span></span></div>
          </div>
        </div>
        <p class="set-sub">The Discord app must be running on this computer.</p>`)}`;
    }
    case 'app': return `${settingRow(`Version ${esc(appVersion)}`, esc(/Electron\/[\d.]+|Chrome\/[\d.]+/.exec(navigator.userAgent)?.[0]?.replace('/', ' ') ?? ''), '<button class="btn btn-sm" id="sNews">What’s new</button>')}
      ${settingRow('Keyboard shortcuts', '', '<button class="btn btn-sm" id="sKeys">Open</button>')}
      ${settingRow('Setup', 'Pick an agent and install what is missing', '<button class="btn btn-sm" data-set-cmd="help.setup">Run again</button>')}
      ${settingRow('Memory use', '', '<button class="btn btn-sm" data-set-cmd="help.memory">Show</button>')}
      ${settingRow('Enter a code', appState.devMode ? 'Developer is unlocked' : '', '<div class="set-code"><input class="input" id="sCode" aria-label="Code" placeholder="Code" autocomplete="off" spellcheck="false"><button class="btn btn-sm" id="sCodeGo" disabled>Enter</button></div>')}`;
    // Build tools (Git, Node.js, the compilers) and language servers, each with the setup card's installer when it's
    // missing (bindToolButtons).
    case 'tools':
    case 'languages': {
      const toolRow = (t: DetectedTool) => {
        if (t.found) return settingRow(esc(t.name), esc(versionLabel(t.version)), '<span class="pill ok">Ready</span>');
        const { attrs, does } = toolInstall(t);
        return settingRow(esc(t.name), attrs ? 'Not installed' : esc(does),
          attrs ? `<button class="btn btn-sm" ${attrs} title="${escAttr(does)}" aria-label="${escAttr(`Install ${t.name}. ${does}`)}">${attrs.startsWith('data-get') ? 'Download' : 'Install'}</button>` : '');
      };
      const list = (part === 'tools' ? appState.detect?.tools : appState.detect?.servers) ?? [];
      const rows = list.map(toolRow).join('') || '<p class="set-sub shimmer-text">Checking this computer</p>';
      return part === 'tools' ? rows : `<p class="set-sub">Adds suggestions, go to definition and problems for a language.</p>${rows}`;
    }
    case 'dev': return `${settingRow('Developer tools', '', `<kbd class="set-kbd">${esc(keyOf('win.devtools'))}</kbd><button class="btn btn-sm" data-set-cmd="win.devtools">Toggle</button>`)}
      ${settingRow('Reload window', '', `<kbd class="set-kbd">${esc(keyOf('win.reload'))}</kbd><button class="btn btn-sm" data-set-cmd="win.reload">Reload</button>`)}
      ${settingRow('Classic switches', 'Flat, in place of liquid glass', switchHtml('sClassicSwitch', classicSwitch, 'Classic switches'))}
      ${settingRow('Hide Developer', '', '<button class="btn btn-sm" id="sDevOff">Hide</button>')}`;
    default: return '';
  }
}
const fullAccessNote = () => (fullAccessOn
  ? 'In Build mode, agents can change any file on this computer and run any command without asking'
  : 'Each agent keeps its own limits, though Claude Code and Copilot can still run commands');

/* ----- Keys: shortcuts ----- */
let kbQuery = ''; // what the field above the list looks for
// The rebindable commands by menu, filtered by name or key; each key is a button that records a new one.
function keyBindListHtml(query: string): string {
  const q = query.trim().toLowerCase();
  const rows = keyBindRows().filter(r => !q || r.label.toLowerCase().includes(q) || keyOf(r.act).toLowerCase().includes(q) || r.menu.toLowerCase().includes(q));
  if (!rows.length) return '<p class="set-sub">No shortcut matches. Try a command, or keys like Ctrl+B.</p>';
  let menu = '';
  return rows.map(r => {
    const head = r.menu !== menu ? `<div class="kb-group">${esc((menu = r.menu))}</div>` : '';
    const key = keyOf(r.act), changed = key !== (DEFAULT_KEYS.get(r.act) ?? '');
    const reset = changed ? `<button class="icon-btn kb-reset" data-kb-reset="${escAttr(r.act)}" title="Back to ${escAttr(DEFAULT_KEYS.get(r.act) || 'no key')}" aria-label="Reset ${escAttr(r.label)}">${svgIcon('rotateCcw', 13)}</button>` : '';
    return `${head}<div class="kb-row"><span class="kb-label">${esc(r.label)}</span>${reset}<button class="kb-key${key ? '' : ' none'}${changed ? ' changed' : ''}" data-kb="${escAttr(r.act)}" aria-label="${escAttr(`${r.label}: ${key || 'no key'}. Click to change`)}">${esc(key || 'Add key')}</button></div>`;
  }).join('');
}
// Keys alone (a letter, Enter) would stop working for typing, so a bind needs Ctrl or Alt, or is a function key.
const FN_KEY = /^F\d{1,2}$/;
const MOD_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock']);
let recording: { el: HTMLElement; done: () => void } | null = null;
function stopRecording(): void {
  if (!recording) return;
  const { done } = recording;
  recording = null;
  done();
}
// Sets a key's text, replaying its fade-in when the text actually changes.
function setKeyText(el: HTMLElement, text: string): void {
  if (el.textContent === text) return;
  el.textContent = text;
  el.classList.remove('kb-swap');
  void el.offsetWidth; // restart the animation
  el.classList.add('kb-swap');
}
function recordKeyBind(el: HTMLElement, redraw: () => void): void {
  if (recording) { // another key was waiting: it shows its key again
    const prev = recording.el;
    prev.classList.remove('recording');
    setKeyText(prev, keyOf(prev.dataset.kb as string) || 'Add key');
    recording = null;
  }
  el.classList.add('recording');
  setKeyText(el, 'Press keys');
  recording = { el, done: redraw };
  el.focus();
}
// Window, capture phase: runs before the app's own shortcuts and before Escape closes Settings.
window.addEventListener('keydown', e => {
  const field = e.target as HTMLInputElement;
  // Escape empties a filled search field first, and only then closes Settings.
  if (!recording && e.key === 'Escape' && field.value && field.matches('.settings-modal .set-search input')) {
    e.preventDefault();
    e.stopImmediatePropagation();
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (!recording) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  const { el } = recording;
  const act = el.dataset.kb as string;
  const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
  if (e.key === 'Escape' && plain) { stopRecording(); return; }
  if ((e.key === 'Backspace' || e.key === 'Delete') && plain) { setKeyBind(act, ''); stopRecording(); return; }
  const mods = [e.ctrlKey || e.metaKey ? 'Ctrl' : '', e.shiftKey ? 'Shift' : '', e.altKey ? 'Alt' : ''].filter(Boolean);
  if (MOD_KEYS.has(e.key)) { setKeyText(el, `${mods.join('+')}+…`); return; } // still holding modifiers
  const combo = comboOf(e);
  if (!FN_KEY.test(keyName(e)) && !e.ctrlKey && !e.metaKey && !e.altKey) { setKeyText(el, 'Add Ctrl or Alt'); return; }
  const took = setKeyBind(act, combo);
  stopRecording();
  if (took) toast(`${combo} moved here from ${keyBindRows().find(r => r.act === took)?.label ?? took}`);
}, true);
// Clicking anywhere else, or closing Settings, ends the recording unchanged.
document.addEventListener('pointerdown', e => {
  if (recording && !(e.target as HTMLElement).closest?.('[data-kb]')) stopRecording();
}, true);

let settingsQuery = '';
/* ----- Smart search: what's typed finds settings anywhere (a row's title and description, its section and part, a
   shortcut's command and keys), forgiving one typo per word and knowing a few other words for things. While there is a
   query the pane lists the results instead of a section; picking one opens its section on that row. ----- */
interface SettingsHit {
  tab: SettingsTab; part: string; where: string; title: string; sub: string; key: string;
  sel: string; n: number; // the row in its part: the nth match of sel
  score: number;
}
// What a row is found by, besides its own words.
const SETTINGS_SYNONYMS: Record<string, string> = {
  dark: 'theme', light: 'theme', colour: 'theme colours', color: 'theme colours', colors: 'theme colours', syntax: 'code colours',
  wallpaper: 'background picture', image: 'background picture', photo: 'background picture', transparent: 'glass background panel',
  transparency: 'glass background panel', opacity: 'strength', glass: 'background panel', acrylic: 'background panel', frosted: 'background panel', mica: 'background panel',
  mute: 'volume', audio: 'sound', sfx: 'sound', noise: 'sound',
  shortcut: 'keyboard shortcuts', hotkey: 'keyboard shortcuts', hotkeys: 'keyboard shortcuts', keybind: 'keyboard shortcuts', keybinds: 'keyboard shortcuts',
  zoom: 'text size', bigger: 'text size', smaller: 'text size', fontsize: 'text size',
  typeface: 'font', fonts: 'font', monospace: 'code font', ligatures: 'code font', ui: 'interface font',
  ai: 'agents suggestions', model: 'agents', models: 'agents', llm: 'agents', copilot: 'suggestions', autocomplete: 'suggestions',
  autosave: 'auto save', login: 'signed', logout: 'signed', account: 'signed', profile: 'signed', presence: 'discord',
  performance: 'power saver', battery: 'power saver', timer: 'break', wellbeing: 'break', siren: 'alert',
  brave: 'web search', internet: 'web search', relay: 'requests', board: 'agent requests',
  compiler: 'tools', compilers: 'tools', lsp: 'languages', sidebar: 'side bar', highlight: 'code colours', explorer: 'file',
};
const searchWords = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// One typo apart: a letter wrong, missing or extra, or two side by side swapped.
function oneTypo(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}
// How well one typed word fits a field's words: whole word, start of a word, inside one, or a typo off. strict (a
// row's section and part, shared by every row there): whole words and starts only, so it can't flood the results.
function wordFit(q: string, hay: string[], strict = false, typos = true): number {
  let best = 0;
  for (const w of hay) {
    if (w === q) return 3;
    if (w.startsWith(q)) best = Math.max(best, 2.5);
    else if (strict) continue;
    else if (q.length >= 3 && w.includes(q)) best = Math.max(best, 1.5);
    // A typo in a whole word, or (once five letters are typed) in the start of a longer one: "font" isn't "cont…".
    else if (typos && q.length >= 4 && w.length >= q.length - 1 && (oneTypo(q, w) || (q.length >= 5 && oneTypo(q, w.slice(0, q.length))))) best = Math.max(best, 1);
  }
  return best;
}
// Every row of every part, read from its markup (a template doesn't load the images in it). `where`: its part and the
// heading above it. A row whose own words don't name it says so in data-find.
const SETTINGS_ROWS = ['.set-row', '.set-theme', '.set-agent', '.kb-row', '.set-field'];
function settingsRows(): Omit<SettingsHit, 'score'>[] {
  const out: Omit<SettingsHit, 'score'>[] = [];
  for (const [tab] of SETTINGS_TABS) for (const [part, name] of settingsParts(tab)) {
    const t = document.createElement('template');
    t.innerHTML = settingsBody(part);
    let head = '';
    const seen = new Map<string, number>();
    t.content.querySelectorAll<HTMLElement>(['h5', '.kb-group', ...SETTINGS_ROWS].join()).forEach(el => {
      const text = (s: string) => el.querySelector(s)?.textContent?.trim() ?? '';
      const sel = SETTINGS_ROWS.find(s => el.matches(s));
      if (!sel) { head = el.textContent?.trim() ?? ''; return; }
      const n = seen.get(sel) ?? 0;
      seen.set(sel, n + 1);
      const title = el.dataset.find ?? text('.set-title, .kb-label, .nm');
      if (title) out.push({ tab, part, where: head || (settingsParts(tab).length > 1 ? name : ''), title, sub: sel === '.set-theme' ? 'Theme' : text('.set-sub'), key: text('.kb-key'), sel, n });
    });
  }
  return out;
}
// The rows that fit every typed word, best first: a title counts most, then the keys, the description, and where it is.
// Words that say how, not what ("dark mode", "turn on sound"): skipped when something else was typed too.
const SEARCH_FILLER = new Set(['mode', 'setting', 'settings', 'option', 'options', 'change', 'enable', 'disable', 'turn', 'on', 'off', 'the', 'a', 'an', 'to', 'how', 'my', 'set']);
// Near misses count only when nothing fits as typed, so "dark" doesn't bring up "Mark".
function searchSettings(query: string, typos = false): SettingsHit[] {
  const typed = searchWords(query), whole = query.trim().toLowerCase();
  const qs = typed.some(w => !SEARCH_FILLER.has(w)) ? typed.filter(w => !SEARCH_FILLER.has(w)) : typed;
  if (!qs.length) return [];
  const labels = new Map(SETTINGS_TABS.map(([id, label, , parts]) => [id, new Map(parts.map(([p, name]) => [p, `${label} ${name}`]))]));
  const hits: SettingsHit[] = [];
  for (const r of settingsRows()) {
    const title = searchWords(r.title), sub = searchWords(r.sub), key = searchWords(r.key);
    const where = searchWords(`${labels.get(r.tab)?.get(r.part) ?? ''} ${r.where}`);
    let score = 0;
    for (const q of qs) {
      let fit = Math.max(wordFit(q, title, false, typos) * 4, wordFit(q, key, false, typos) * 2, wordFit(q, sub, false, typos) * 1.5, wordFit(q, where, true));
      const alt = SETTINGS_SYNONYMS[q];
      if (alt) for (const a of searchWords(alt)) fit = Math.max(fit, wordFit(a, title, true) * 2.4, wordFit(a, where, true) * 1.2);
      if (!fit) { score = 0; break; }
      score += fit;
    }
    if (!score) continue;
    const t = r.title.toLowerCase();
    if (r.key.toLowerCase() === whole) score += 20; // the very keys that were typed
    if (t.startsWith(whole)) score += 8; else if (t.includes(whole)) score += 4;
    hits.push({ ...r, score });
  }
  if (!hits.length && !typos) return searchSettings(query, true);
  return hits.sort((a, b) => b.score - a.score).slice(0, 40);
}
// Text with the typed words lit up.
function markHits(text: string, query: string): string {
  const qs = searchWords(query).map(q => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!qs.length) return esc(text);
  const re = new RegExp(`(${qs.join('|')})`, 'giu');
  return text.split(re).map((part, i) => (i % 2 ? `<mark>${esc(part)}</mark>` : esc(part))).join('');
}
let settingsHits: SettingsHit[] = [];
// The pane while searching: the results, each with where it lives, or a note that nothing fits.
function renderSettingsSearch(m: HTMLElement): void {
  const pane = $('.set-pane', m);
  const fresh = pane.dataset.at !== 'search';
  settingsHits = searchSettings(settingsQuery);
  const labels = new Map(SETTINGS_TABS.map(([id, label]) => [id, label]));
  const q = settingsQuery.trim();
  const rows = settingsHits.map((h, i) => `<button class="set-hit" type="button" data-hit="${i}">
      <span class="set-text"><span class="set-title">${markHits(h.title, q)}</span><span class="set-sub">${[labels.get(h.tab) ?? '', h.where].filter(Boolean).map(esc).join(' › ')}</span></span>
      ${h.key ? `<kbd class="set-kbd">${esc(h.key)}</kbd>` : ''}</button>`).join('');
  pane.innerHTML = `<p class="set-sub" role="status">${settingsHits.length ? `${settingsHits.length} result${settingsHits.length === 1 ? '' : 's'} for “${esc(q)}”` : `Nothing matches “${esc(q)}”. Try another word.`}</p>
    <div class="set-results">${rows}</div>`;
  pane.dataset.at = 'search';
  if (fresh) { pane.scrollTop = 0; staggerIn(pane.querySelectorAll('.set-hit'), 1); }
  renderSettingsNav(m);
}
// An agent's own logo. modelMark gives Codex OpenAI's knot, which is its models' maker, not the agent.
const agentMark = (a: DetectedAgent): string => (a.id === 'codex' ? brandMark('menu-ico', a.id, 'C') : modelMark(a, a.id));
// One logo melts into another: both blur in one box whose filter (#melt, breeze.html) pulls the blur back to a hard
// edge, so the shapes run together and part again. The filter changes nothing at either end, so neither end jumps.
function meltLogo(was: HTMLElement, now: HTMLElement): void {
  if (motionOff() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const matrix = $('#melt feColorMatrix'), box = document.createElement('span'), t0 = performance.now();
  box.className = 'logo-melt';
  now.replaceWith(box);
  box.append(was, now);
  const draw = (at: number) => {
    if (!box.isConnected) return; // the list was redrawn meanwhile
    const x = clamp((at - t0) / 420, 0, 1), p = x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2;
    if (x === 1) { now.removeAttribute('style'); box.replaceWith(now); return; }
    const hard = 1 + 7 * Math.sin(Math.PI * p);
    matrix.setAttribute('values', `1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${hard} ${.4 * (1 - hard)}`);
    Object.assign(was.style, { opacity: String(Math.min(1, 2 - 2 * p)), filter: `blur(${2 * p}px)` });
    Object.assign(now.style, { opacity: String(Math.min(1, 2 * p)), filter: `blur(${2 - 2 * p}px)` });
    requestAnimationFrame(draw);
  };
  draw(t0);
}
// The side list, and the title over the pane with its parts (or the shortcut search). Each is redrawn only when it is
// another one, so the field keeps what was typed and the choice can slide.
function renderSettingsNav(m: HTMLElement): void {
  const searching = !!settingsQuery.trim();
  const agent = selectedAgent() ?? appState.detect?.agents.find(a => a.found);
  const nav = SETTINGS_TABS.map(([id, label, icon]) => {
    const on = id === settingsTab && !searching;
    return `<button class="set-item${on ? ' on' : ''}" type="button" data-set-tab="${id}" aria-label="${label}"${on ? ' aria-current="page"' : ''}>${icon || !agent ? svgIcon(icon || 'terminal', 18) : agentMark(agent)}<span>${label}</span></button>`;
  }).join('');
  const list = $('.set-nav-list', m), head = $('.set-head', m);
  if (list.dataset.html !== nav) {
    const logo = () => $$<HTMLElement>('[data-set-tab="agents"] :is(.model-mark, .menu-ico)', list).at(-1); // mid-melt: the newer one
    const was = logo();
    list.dataset.html = nav;
    list.innerHTML = nav;
    const now = logo();
    if (was && now && was.className !== now.className) meltLogo(was, now);
  }
  const parts = searching ? [] : settingsParts(settingsTab);
  const at = [searching ? 'search' : settingsTab, ...parts.map(p => p[0])].join();
  if (head.dataset.at !== at) {
    head.dataset.at = at;
    head.innerHTML = `<h4>${searching ? 'Search' : SETTINGS_TABS.find(t => t[0] === settingsTab)![1]}</h4>
      ${parts.length > 1 ? segHtml('setParts', parts, settingsPart[settingsTab]) : ''}
      ${!searching && settingsTab === 'keys' ? `<div class="kb-tools"><label class="set-search">${svgIcon('search', 16)}<input id="kbSearch" aria-label="Search shortcuts" placeholder="Search shortcuts" value="${escAttr(kbQuery)}" spellcheck="false" autocomplete="off"></label><button class="btn btn-ghost" id="kbResetAll">Reset all</button></div>` : ''}`;
  }
  $$('#setParts button', head).forEach(b => {
    const on = b.dataset.v === settingsPart[settingsTab];
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
  });
}
// A new pick in the side list or in a sliding choice: its highlight flows from the old one (`from`, measured before the
// redraw) to the new one. The edge facing the new one runs ahead and the other catches up, so the box stretches between
// the two like a drop and settles; the new one keeps its plain look until it lands.
const settingsPicked = (box: Element | null) => box?.querySelector('.set-pill') ?? box?.querySelector('.on') ?? null; // on its way: from where it is
function flowPill(box: HTMLElement | null, from: DOMRect | undefined): void {
  const el = box?.querySelector<HTMLElement>('.on');
  box?.querySelector('.set-pill')?.remove();
  if (!box || !el || !from || motionOff() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = el.getBoundingClientRect(), at = box.getBoundingClientRect();
  const down = Math.abs(to.top - from.top) >= 1;
  if (!down && Math.abs(to.left - from.left) < 1) return;
  const k = at.width / box.offsetWidth || 1; // on-screen pixels per CSS pixel, should the dialog be scaled
  const start = (r: DOMRect) => (down ? r.top - at.top : r.left - at.left) / k;
  const end = (r: DOMRect) => (down ? at.bottom - r.bottom : at.right - r.right) / k;
  const [a, b] = down ? ['top', 'bottom'] : ['left', 'right'], [c, d] = down ? ['left', 'right'] : ['top', 'bottom'];
  const pill = document.createElement('div');
  pill.className = 'set-pill';
  const cross = down ? [(to.left - at.left) / k, (at.right - to.right) / k] : [(to.top - at.top) / k, (at.bottom - to.bottom) / k];
  Object.assign(pill.style, { [a]: `${start(to)}px`, [b]: `${end(to)}px`, [c]: `${cross[0]}px`, [d]: `${cross[1]}px`, background: getComputedStyle(el).backgroundColor });
  box.append(pill);
  // Both edges spring: the trailing one starts late and overshoots a touch, so the drop wobbles as it settles.
  // SPRING passes its mark by 4.6% of the way; where that would push the drop out of its track, it eases in instead.
  const ms = 420, trail = 'cubic-bezier(.6, 0, .25, 1.12)', ahead = down ? to.top > from.top : to.left > from.left;
  const lead = !down && (ahead ? end(from) - end(to) : start(from) - start(to)) * .046 > (ahead ? end(to) : start(to)) ? 'cubic-bezier(.22, 1, .36, 1)' : SPRING;
  pill.animate({ [a]: [`${start(from)}px`, `${start(to)}px`] }, { duration: ms, easing: ahead ? trail : lead });
  pill.animate({ [b]: [`${end(from)}px`, `${end(to)}px`] }, { duration: ms, easing: ahead ? lead : trail }).onfinish = () => pill.remove();
  el.animate([{ background: 'transparent' }, { background: 'transparent' }], { duration: ms });
}
// Another section or part. The old page slides away and the new one follows it in: a section up or down, as if the list
// were one long page; a part sideways, the way its choice moved.
function goSettings(m: HTMLElement, tab: SettingsTab, part = settingsPart[tab]): void {
  const newTab = tab !== settingsTab || !!settingsQuery;
  if (!newTab && part === settingsPart[tab]) return;
  const nav = $('.set-nav-list', m), pane = $('.set-pane', m);
  const navFrom = settingsPicked(nav)?.getBoundingClientRect(), segFrom = settingsPicked($('#setParts', m))?.getBoundingClientRect();
  const order = newTab ? SETTINGS_TABS.map(t => t[0] as string) : settingsParts(tab).map(p => p[0]);
  const dir = settingsQuery ? 0 : Math.sign(newTab ? order.indexOf(tab) - order.indexOf(settingsTab) : order.indexOf(part) - order.indexOf(settingsPart[tab]));
  settingsTab = tab;
  settingsPart[tab] = part;
  if (settingsQuery) { settingsQuery = ''; $<HTMLInputElement>('#setSearch', m).value = ''; }
  const page = newTab ? $('.set-page', m) : pane;
  const slide = dir !== 0 && !motionOff() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ghost: HTMLElement | null = null;
  if (slide) {
    $$('.set-ghost', m).forEach(g => g.remove()); // picked again on the way
    ghost = page.cloneNode(true) as HTMLElement;
    ghost.classList.add('set-ghost');
    ghost.inert = true;
    ghost.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
    Object.assign(ghost.style, { top: `${page.offsetTop}px`, left: `${page.offsetLeft}px`, width: `${page.offsetWidth}px`, height: `${page.offsetHeight}px` });
    page.after(ghost); // after the live page, so lookups still find that one first
    const old = newTab ? $('.set-pane', ghost) : ghost;
    old.scrollTop = pane.scrollTop;
  }
  pane.scrollTop = 0;
  bindSettings(m, slide);
  if (ghost) {
    const move = (d: number) => (newTab ? `translateY(${d}px)` : `translateX(${d}px)`), d = (newTab ? 56 : 36) * dir;
    ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: move(-d), filter: 'blur(2px)' }],
      { duration: newTab ? 220 : 160, easing: 'cubic-bezier(.4, 0, 1, 1)', fill: 'forwards' }).onfinish = () => ghost?.remove();
    for (const el of [page, pane]) el.getAnimations().forEach(a => { if (a.id === 'set-slide') a.cancel(); });
    page.animate([{ opacity: 0, transform: move(d), filter: 'blur(2px)' }, { opacity: 1, transform: 'none', filter: 'none' }],
      { id: 'set-slide', duration: 460, delay: 60, easing: SPRING, fill: 'backwards' });
  }
  if (newTab) flowPill(nav, navFrom); else flowPill($('#setParts', m), segFrom);
}
// Rows that came or went with their switch open and close by height; closing plays on the rows, then hides them.
function moveSettingsMore(el: HTMLElement, open: boolean): void {
  if (motionOff() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  el.hidden = false;
  const h = `${el.offsetHeight}px`, shut = { height: '0px', opacity: 0, overflow: 'clip' }, full = { height: h, opacity: 1, overflow: 'clip' };
  el.inert = !open;
  el.animate(open ? [shut, full] : [full, shut], { duration: open ? 420 : 240, easing: open ? SPRING : 'cubic-bezier(.4, 0, .2, 1)' })
    .onfinish = () => { if (!open) el.hidden = true; };
}

// slide: a section or part just picked, which slides in whole (goSettings), so its rows don't stagger in too.
function bindSettings(m: HTMLElement, slide = false): void {
  if (settingsPart.about === 'dev' && !appState.devMode) settingsPart.about = 'app';
  // Searching: the results stand in for the section, through redraws that come in meanwhile too.
  if (settingsQuery.trim()) { renderSettingsSearch(m); return; }
  const pane = $('.set-pane', m), at = `${settingsTab}/${settingsPart[settingsTab]}`, same = pane.dataset.at === at;
  // Switches are rebuilt with the pane, so remember where each knob was (mid-drag or mid-slide too) and slide on from there.
  const prevSwitch = new Map<string, string>();
  pane.querySelectorAll<HTMLElement>('.switch').forEach(s => prevSwitch.set(s.id, getComputedStyle(s).getPropertyValue('--complete')));
  // Held switches and how long their bubble stays up: 0.1s after a drag is let go, a tap's whole slide otherwise.
  const prevHeld = new Map([...pane.querySelectorAll<HTMLElement>('.switch[data-active]')].map(s => [s.id, s.dataset.dropped ? SETTLE_DROP : SETTLE_TAP]));
  if (!same) lightJoke = ''; // a fresh joke for each visit
  // Where the sliding choices and the rows behind a switch stood, to move on from.
  const wasSeg = new Map(same ? $$<HTMLElement>('.set-seg', pane).map(s => [s.id, settingsPicked(s)?.getBoundingClientRect()]) : []);
  const agentRects = () => ({ row: settingsPicked($('.set-agents', pane))?.getBoundingClientRect(), tag: pane.querySelector('.set-agent .pill')?.getBoundingClientRect() });
  const wasAgent = same ? agentRects() : null;
  const wasMore = new Map(same ? $$<HTMLElement>('.set-more', pane).map(el => [el.dataset.more, !el.hidden && !el.inert]) : []);
  // Each row's title and description, by its control's id (else its title), so text a redraw changes blurs in, like
  // what Full access means when it is turned off.
  const rowKey = (r: HTMLElement) => r.querySelector('.set-ctl [id]')?.id || (r.querySelector('.set-title')?.textContent ?? '');
  const rowText = () => new Map($$<HTMLElement>('.set-row', pane).map(r => [rowKey(r), [r.querySelector<HTMLElement>('.set-title'), r.querySelector<HTMLElement>('.set-sub')]]));
  const wasText = same ? new Map(Array.from(rowText(), ([k, els]) => [k, els.map(el => el?.textContent ?? '')])) : null;
  // How far the rows' entrance has got, if a redraw of the same part lands mid-way: the new rows carry on from there instead of all popping in at once.
  const entering = same
    ? $$<HTMLElement>('.stagger-item', pane).at(-1)?.getAnimations().find(a => (a as CSSAnimation).animationName === 'staggerRowIn')?.currentTime
    : null;
  pane.innerHTML = settingsBody(settingsPart[settingsTab]);
  if (wasText) {
    for (const [k, els] of rowText()) {
      els.forEach((el, i) => {
        if (el && wasText.has(k) && wasText.get(k)![i] !== el.textContent) {
          el.animate([{ opacity: 0, filter: 'blur(2px)', transform: 'translateY(2px)' }, { opacity: 1, filter: 'blur(0)', transform: 'none' }], { duration: 330, easing: SPRING });
        }
      });
    }
  }
  $$<HTMLElement>('.set-seg', pane).forEach(s => flowPill(s, wasSeg.get(s.id)));
  // Another default agent: the highlight flows to its row and the Default tag rides along.
  const tag = pane.querySelector<HTMLElement>('.set-agent .pill');
  if (tag && wasAgent?.tag) {
    flowPill($('.set-agents', pane), wasAgent.row);
    const dy = wasAgent.tag.top - tag.getBoundingClientRect().top;
    if (Math.abs(dy) >= 1 && !motionOff()) tag.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: SPRING });
  }
  $$<HTMLElement>('.set-more', pane).forEach(el => {
    const open = !el.hidden;
    if ((wasMore.get(el.dataset.more) ?? open) !== open) moveSettingsMore(el, open);
  });
  // A new section's rows come in one after another; redraws of the same section (a switch flipped) just appear.
  if (!same || entering != null) {
    pane.dataset.at = at;
    if (!slide) {
      staggerIn(pane.children);
      staggerIn(pane.querySelectorAll('.set-agents > *, .set-themes > *'), 2);
    }
    if (entering != null) for (const el of pane.querySelectorAll('.stagger-item')) for (const a of el.getAnimations()) if ((a as CSSAnimation).animationName === 'staggerRowIn') a.currentTime = entering;
  }
  // A rebuilt switch starts where the old knob was (mid-drag or mid-slide too) and slides on with its own CSS
  // transition, so it moves exactly as fast as a switch that was never rebuilt.
  pane.querySelectorAll<HTMLElement>('.switch').forEach(s => {
    const was = Number.parseFloat(prevSwitch.get(s.id) ?? '');
    const to = s.classList.contains('on') ? 100 : 0;
    // A liquid switch held as it flipped keeps its bubble up on the rebuilt one, and slides as a tap (or a drop) does.
    const held = prevHeld.get(s.id);
    if (!classicSwitch && held) {
      s.dataset.active = 'true'; s.dataset.pressed = 'true';
      if (held === SETTLE_DROP) s.dataset.dropped = 'true';
      settleSwitch(s, held);
    }
    if (Number.isNaN(was) || Math.abs(was - to) < .5) return;
    // Pinned there with no transition (the pane's earlier style reads may have placed it at the end already), then let go.
    s.style.transition = 'none';
    s.style.setProperty('--complete', String(was));
    void getComputedStyle(s).getPropertyValue('--complete');
    s.style.transition = '';
    s.style.removeProperty('--complete');
  });
  renderSettingsNav(m);
  const on = (id: string, fn: (el: HTMLElement) => void) => { const el = $(`#${id}`, pane); if (el) el.onclick = () => fn(el); };
  const layoutSwitch = (id: string, act: string) => on(id, () => { run(act); refreshSettings(); });
  const seg = (id: string, fn: (v: string) => void) => $$(`#${id} button`, pane).forEach(b => b.onclick = () => fn(b.dataset.v ?? ''));

  // The dropdown reports a pick twice, so only a new value counts.
  const pickFrom = (id: string, cur: () => string, fn: (v: string) => void) => { const el = $<HTMLSelectElement>(`#${id}`, pane); if (el) el.onchange = () => { if (el.value !== cur()) fn(el.value); }; };

  $$('#setParts button', m).forEach(b => b.onclick = () => goSettings(m, settingsTab, b.dataset.v));
  if (settingsPart[settingsTab] === 'ssh') bindSshSettings(pane);
  // General
  pickFrom('sPower', () => powerInfo.mode, v => setPowerMode(v as PowerMode));
  pickFrom('sAutoSave', () => autoSave, v => { const mode = AUTO_SAVE_MODES.find(x => x === v); if (mode) setAutoSave(mode); });
  layoutSwitch('sSide', 'view.toggleSide');
  layoutSwitch('sAgents', 'view.toggleAgents');
  layoutSwitch('sTerm', 'term.toggle');
  layoutSwitch('sPreview', 'view.togglePreview');
  layoutSwitch('sResetLayout', 'view.resetLayout');
  // Look
  on('sFormatSave', () => { formatOnSave = !formatOnSave; store.set('breeze.formatOnSave', formatOnSave); refreshSettings(); });
  on('sTypeHints', () => { setTypeHints(!typeHintsOn); refreshSettings(); });
  on('sMinimap', () => { setMinimap(!minimapOn); refreshSettings(); });
  on('sGenerated', () => { toggleGenerated(); refreshSettings(); });
  on('sPathTips', () => { togglePathTips(); refreshSettings(); });
  $$('[data-theme-pick]', pane).forEach(b => b.onclick = () => {
    const pick = b.dataset.themePick as Theme;
    if (pick === theme) return;
    const from = pane.querySelector('[data-theme-pick].on')?.getBoundingClientRect();
    setTheme(pick);
    // Marked in place, not redrawn: the old card's dot springs out as the new one's springs in.
    $$('[data-theme-pick]', pane).forEach(c => { c.classList.toggle('on', c === b); c.setAttribute('aria-pressed', String(c === b)); });
    slideSelected(b, from);
  });
  bindBackdropSettings(pane);
  bindSyntaxSettings(pane);
  const codeFontEl = $<HTMLSelectElement>('#sCodeFont', pane), uiFontEl = $<HTMLSelectElement>('#sUiFont', pane);
  if (codeFontEl) codeFontEl.onchange = () => setCodeFont(codeFontEl.value);
  if (uiFontEl) uiFontEl.onchange = () => setUiFont(uiFontEl.value);
  // Font size: the code redraws as the knob moves; the arrow keys and the wheel step one pixel.
  const sizeEl = $<HTMLInputElement>('#sCodeSize', pane);
  if (sizeEl) {
    const showSize = (v: number) => {
      const prev = codeSize;
      setCodeSize(v);
      if (knobJump(prev, codeSize, CODE_SIZE_MIN, CODE_SIZE_MAX)) glideKnob(sizeEl, prev, codeSize, CODE_SIZE_MIN, CODE_SIZE_MAX);
      else setKnob(sizeEl, codeSize, CODE_SIZE_MIN, CODE_SIZE_MAX);
      rollLabel($('#sCodeSizeVal', pane), `${codeSize}px`);
    };
    showSize(codeSize);
    sizeEl.oninput = () => showSize(Math.round(+sizeEl.value));
    sizeEl.addEventListener('wheel', e => {
      e.preventDefault();
      const was = codeSize;
      showSize(codeSize + (e.deltaY < 0 || e.deltaX > 0 ? 1 : -1));
      if (codeSize !== was) sfx.play('slide');
    }, { passive: false });
  }
  // Keys
  const kbList = $('#kbList', pane), kbSearch = $<HTMLInputElement>('#kbSearch', m);
  if (kbList && kbSearch) {
    // Keys whose text changed in the redraw (a new bind, a reset, a key moved off another command) fade in.
    const redraw = () => {
      const before = new Map($$<HTMLElement>('[data-kb]', kbList).map(b => [b.dataset.kb, b.textContent]));
      kbList.innerHTML = keyBindListHtml(kbSearch.value);
      $$<HTMLElement>('[data-kb]', kbList).forEach(b => {
        const was = before.get(b.dataset.kb);
        if (was != null && was !== b.textContent) { const now = b.textContent ?? ''; b.textContent = was; setKeyText(b, now); }
      });
    };
    kbSearch.oninput = () => { kbQuery = kbSearch.value; redraw(); };
    $('#kbResetAll', m).onclick = () => { resetKeyBinds(); redraw(); toast('Every shortcut is back to its default'); };
    kbList.onclick = e => {
      const t = e.target as HTMLElement;
      const reset = t.closest<HTMLElement>('[data-kb-reset]');
      if (reset) { resetKeyBinds(reset.dataset.kbReset); redraw(); return; }
      const key = t.closest<HTMLElement>('[data-kb]');
      if (key) recordKeyBind(key, redraw);
    };
  }
  // Agents
  $$('[data-agent-pick]', pane).forEach(b => b.onclick = () => {
    const ag = appState.detect?.agents.find(a => a.id === b.dataset.agentPick);
    if (!ag?.found) return;
    appState.agent = ag.id;
    const curTab = surfaceTabs['ide']?.find(t => t.id === activeTabId['ide']);
    if (curTab) curTab.agentId = ag.id;
    saveApp(); renderAgentBar(); updateScmGenBtn();
    refreshSettings();
  });
  $$('[data-agent-install]', pane).forEach(b => b.onclick = async () => {
    const ag = appState.detect?.agents.find(a => a.id === b.dataset.agentInstall);
    if (!ag) return;
    if (!ag.install) { background(api.sys.openExternal(ag.url)); return; }
    (b as HTMLButtonElement).disabled = true;
    swapText(b, 'Installing');
    try {
      if (await api.sys.runCommand(ag.install)) toast(`Installing ${ag.name} in a terminal. It shows up here once it's done.`);
      else { toast(`Run this to install ${ag.name}: ${ag.install}`); background(api.sys.openExternal(ag.url)); }
    } catch (err) { toastError(`Couldn't start the install: ${errMsg(err)}`); }
    finally { setTimeout(refreshSettings, 2500); }
  });
  const connectApi = async (target: DetectedAgent, key: string) => {
    const r = await api.llm.connect(target.id, '', key);
    Object.assign(target, { found: true, path: r.url ?? null, version: r.model, models: r.models });
    if (!selectedAgent()) appState.agent = target.id;
    saveApp(); renderAgentBar();
    toast(`${target.name} added · ${r.model}`);
    refreshSettings();
  };
  $$<HTMLButtonElement>('[data-llm-reconnect]', pane).forEach(b => b.onclick = async () => {
    const ag = appState.detect?.agents.find(a => a.id === b.dataset.llmReconnect);
    if (!ag) return;
    b.disabled = true;
    swapText(b, 'Connecting');
    try { await connectApi(ag, ''); }
    catch (err) {
      b.disabled = false;
      swapText(b, 'Reconnect');
      toastError(`Couldn't reconnect ${ag.name}: ${errMsg(err)}`);
    }
  });
  // The key field lives here, not in a pop-up: keyProvider (setup.ts) picks the agent from the key, and it joins the API keys list below.
  const llmKey = $<HTMLInputElement>('#sLlmKey', pane), llmConnect = $<HTMLButtonElement>('#sLlmConnect', pane);
  if (llmKey && llmConnect) {
    const save = async () => {
      const value = llmKey.value.trim();
      const target = appState.detect?.agents.find(a => a.api && a.id === keyProvider(value));
      if (!target) { toast(appState.detect ? "Breeze doesn't recognise that key." : 'Still scanning for agents. Try again in a moment.'); return; }
      llmKey.disabled = llmConnect.disabled = true;
      swapText(llmConnect, 'Connecting');
      try {
        await connectApi(target, value);
      } catch (err) {
        llmKey.disabled = llmConnect.disabled = false;
        swapText(llmConnect, 'Add');
        toastError(`Couldn't add the key: ${errMsg(err)}`);
      }
    };
    llmConnect.onclick = () => background(save());
    llmKey.onkeydown = e => { if (e.key === 'Enter') background(save()); };
  }
  const instrEl = $<HTMLTextAreaElement>('#sAgentInstructions', pane);
  if (instrEl) {
    const count = () => { $('#sInstrCount', pane).textContent = `${instrEl.value.length.toLocaleString()} of ${AGENT_INSTRUCTIONS_MAX.toLocaleString()}`; };
    instrEl.oninput = () => { setAgentInstructions(instrEl.value); count(); };
    count();
    rotatePlaceholder(instrEl, instrEl.placeholder, [instrEl.placeholder]); // one example: it only blurs away and back
  }
  $$<HTMLButtonElement>('[data-llm-remove]', pane).forEach(b => b.onclick = () => {
    b.disabled = true;
    background(removeApiAgent(b.dataset.llmRemove ?? '').finally(refreshSettings));
  });
  const braveKey = $<HTMLInputElement>('#sBraveKey', pane), braveSave = $<HTMLButtonElement>('#sBraveSave', pane);
  if (braveKey && braveSave) {
    const save = async () => {
      if (!braveKey.value.trim()) return;
      braveSave.disabled = braveKey.disabled = true;
      swapText(braveSave, 'Checking');
      try {
        braveKeySaved = await api.web.setSearchKey(braveKey.value);
        toast('Brave Search key saved. Local agents can search the web.');
      } catch (err) { toastError(`Couldn't save the key: ${errMsg(err)}`); }
      refreshSettings();
    };
    braveKey.oninput = () => { braveSave.disabled = !braveKey.value.trim(); };
    braveKey.onkeydown = e => { if (e.key === 'Enter') background(save()); };
    braveSave.onclick = () => background(save());
  }
  on('sBraveGet', () => background(api.sys.openExternal('https://api-dashboard.search.brave.com/')));
  on('sBraveRemove', () => background(api.web.setSearchKey(null).then(v => { braveKeySaved = v; toast('Brave Search key removed'); refreshSettings(); })));
  // The Agent Board's switches (board.ts), here instead of in the board's bar.
  const flip = (el: HTMLElement, v: boolean) => { el.classList.toggle('on', v); el.setAttribute('aria-checked', String(v)); };
  on('sBoardCode', el => { setBoardCode(!boardCodeOn); flip(el, boardCodeOn); });
  on('sAutoRelay', el => { setAutoRelay(!relayQueue.auto); flip(el, relayQueue.auto); });
  // AI code suggestions (aicomplete.ts): off hides the agent and model pickers under it.
  on('sAiComplete', () => { setAiComplete({ on: !aiPrefs.on }); refreshSettings(); });
  bindAiCompleteSettings(pane);
  // Off: chats waiting between turns close their Claude Code process now; the next message starts one without it.
  on('sClaudeRemote', el => {
    appState.claudeRemote = !appState.claudeRemote;
    saveApp();
    flip(el, appState.claudeRemote);
    background(api.agent.remoteControl(appState.claudeRemote));
  });
  on('sFullAccess', () => {
    fullAccessOn = !fullAccessOn;
    background(api.agent.fullAccess(fullAccessOn));
    refreshSettings(); // the row says what it means now
  });
  on('sDeviceControl', el => {
    deviceControlOn = !deviceControlOn;
    flip(el, deviceControlOn);
    background(api.agent.deviceControl(deviceControlOn));
  });
  // What each agent used is a page of its own, on Home.
  on('sUsageOpen', () => {
    closeModal();
    if ($('#onboard').classList.contains('hidden')) goHome();
    showHomeView('agent');
  });
  if (settingsShows('agents', 'suggestions', 'tools', 'languages')) autoRescan();
  if (settingsShows('tools', 'languages')) bindToolButtons(pane);
  // Breaks
  on('sWbToggle', () => { if (wb.on) wbStop(); else wbStart(); refreshSettings(); });
  seg('sWbMode', v => { wbSetRepeat(v === 'repeat'); refreshSettings(); });
  const wbMin = $<HTMLInputElement>('#sWbMin', pane), wbSec = $<HTMLInputElement>('#sWbSec', pane);
  // Written back in place, not redrawn: Tab from the minutes must still land in the seconds.
  if (wbMin && wbSec) wbMin.onchange = wbSec.onchange = () => {
    wbSetSeconds((Number(wbMin.value) || 0) * 60 + (Number(wbSec.value) || 0));
    wbMin.value = String(Math.floor(wb.seconds / 60));
    wbSec.value = String(wb.seconds % 60);
  };
  // Super Error Alert: flipped in place; turning it on plays the alert once so you know what you signed up for.
  on('sErrAlert', el => {
    appState.superErrorAlert = !appState.superErrorAlert;
    saveApp();
    el.classList.toggle('on', appState.superErrorAlert);
    el.setAttribute('aria-checked', String(appState.superErrorAlert));
    if (appState.superErrorAlert) superErrorAlert();
  });
  // Code: the right one unlocks Developer and jumps to it.
  const codeIn = $<HTMLInputElement>('#sCode', pane);
  const tryCode = () => {
    const v = codeIn.value.trim().toLowerCase();
    if (!v) return;
    // For checking and fixing the setup screens: the launch and the welcome, as on a first start.
    if (v === ONBOARDING_CODE) { closeModal(); void replayLaunch(); return; }
    if (v !== DEV_CODE) { toast('That code didn’t work'); codeIn.select(); return; }
    appState.devMode = true; saveApp(); applyDevMode();
    toast('Developer unlocked');
    goSettings(m, 'about', 'dev');
  };
  on('sCodeGo', tryCode);
  if (codeIn) {
    codeIn.onkeydown = e => { if (e.key === 'Enter') tryCode(); };
    codeIn.oninput = () => { $<HTMLButtonElement>('#sCodeGo', pane).disabled = !codeIn.value.trim(); };
  }
  on('sClassicSwitch', () => { setClassicSwitch(!classicSwitch); refreshSettings(); });
  on('sDevOff', () => { appState.devMode = false; saveApp(); applyDevMode(); goSettings(m, 'about', 'app'); });
  // Discord
  on('sDiscord', el => {
    if (appState.discord) { discordOff(); return; }
    (el as HTMLButtonElement).disabled = true;
    void discordOn(appState.discordDetails).then(refreshSettings);
  });
  on('sDiscordDetails', () => {
    appState.discordDetails = !appState.discordDetails; saveApp(); queueDiscord();
    // The pane is rebuilt, so put the old lines back and fade them over to the new ones.
    const lines = () => $$('.dc-txt > span:not(.dc-time)', pane);
    const old = lines().map(s => s.textContent ?? '');
    const oldArt = $('.dc-art-box', pane)?.cloneNode(true) as HTMLElement | undefined;
    refreshSettings();
    lines().forEach((s, i) => { const text = s.textContent ?? ''; s.textContent = old[i] ?? text; blurSwap(s, text); });
    // The picture crossfades: the old one, laid over the new, fades and shrinks away while the new one grows in and
    // the Breeze badge pops into its corner.
    const art = $('.dc-art-box', pane);
    if (!art || !oldArt) return;
    oldArt.classList.add('dc-art-old');
    oldArt.setAttribute('aria-hidden', 'true');
    art.append(oldArt);
    const ease = SPRING;
    oldArt.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.9)' }], { duration: 260, easing: ease, fill: 'forwards' }).onfinish = () => oldArt.remove();
    art.querySelector('.dc-art')?.animate([{ opacity: 0, transform: 'scale(.9)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'none' }], { duration: 540, easing: ease });
    art.querySelector('.dc-badge')?.animate([{ opacity: 0, transform: 'scale(.3)' }, { opacity: 1, transform: 'none' }], { duration: 570, delay: 140, easing: SPRING_BOUNCE, fill: 'backwards' });
  });
  // The preview's elapsed time counts up like Discord's, from when Breeze started; it stops once the tab is gone.
  const since = pane.querySelector<HTMLElement>('[data-dc-since]');
  if (since) {
    const start = Number(since.dataset.dcSince);
    const tick = () => {
      if (!since.isConnected) { clearInterval(timer); return; }
      const s = Math.max(0, Math.floor((Date.now() - start) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
      const ss = String(s % 60).padStart(2, '0');
      since.textContent = h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
    };
    const timer = setInterval(tick, 1000);
    tick();
  }
  // Sound: drag or scroll to set the level, one tick when it settles so you hear it.
  // Near 25 (the default) the knob snaps to 25; pushing on out of the snap zone turns the snap off until the drag (or scroll) ends.
  const vol = $<HTMLInputElement>('#sVolume', pane);
  if (vol) {
    let shown = +vol.value;
    setKnob(vol, shown, 0, 100);
    const SNAP = 3;
    let snapArmed = true, snapped = false, wheelIdle = 0;
    // Muting, unmuting or a click far along the track glides the knob and rolls the number.
    const show = (v: number) => {
      sfx.setVolume(v);
      if (knobJump(shown, v, 0, 100)) glideKnob(vol, shown, v, 0, 100);
      else setKnob(vol, v, 0, 100);
      rollLabel($('#sVolumeVal', pane), `${v}%`);
      void setIcon($('#sVolumeIco', pane), volumeIcon(v));
      shown = v;
    };
    const SNAP_AT = 25;
    const near = (v: number) => Math.abs(v - SNAP_AT) <= SNAP;
    const settle = (raw: number) => {
      if (snapped && !near(raw)) { snapped = false; snapArmed = false; }
      if (snapArmed && near(raw)) { snapped = true; raw = SNAP_AT; }
      show(raw);
    };
    const rearm = () => { snapArmed = true; snapped = false; };
    vol.oninput = () => settle(Math.round(+vol.value));
    vol.onchange = () => { sfx.play('tick'); rearm(); };
    // The speaker mutes, and a second press brings back the level it had.
    let unmuteTo = SNAP_AT;
    on('sVolumeIco', () => {
      const cur = shown;
      if (cur) unmuteTo = cur;
      show(cur ? 0 : unmuteTo);
      sfx.play(cur ? 'close' : 'tick');
    });
    vol.addEventListener('wheel', e => {
      e.preventDefault();
      const cur = shown;
      const next = clamp(cur + (e.deltaY < 0 || e.deltaX > 0 ? 1 : -1), 0, 100);
      // A tick away from a snapped 25 is a push out of the snap: let it through.
      if (snapped && cur === SNAP_AT) { snapped = false; snapArmed = false; show(next); }
      else settle(next);
      // The same slide sound a drag makes (setting the value from script fires no input event to play it).
      if (shown !== cur) sfx.play('slide');
      clearTimeout(wheelIdle);
      wheelIdle = window.setTimeout(() => { sfx.play('tick'); rearm(); }, 450);
    }, { passive: false });
  }
  // Account
  on('sSignIn', () => openSignIn());
  on('sSignOut', () => background(signOut().then(refreshSettings)));
  // About
  on('sNews', el => {
    (el as HTMLButtonElement).disabled = true;
    background(openReleaseNotes().finally(() => { (el as HTMLButtonElement).disabled = false; }));
  });
  on('sKeys', () => goSettings(m, 'keys'));
  // A command that opens a modal opens it on top of Settings; setup and reload close Settings first.
  $$('[data-set-cmd]', pane).forEach(b => b.onclick = () => {
    const c = b.dataset.setCmd ?? '';
    if (c === 'help.setup' || c === 'win.reload') closeModal();
    run(c);
  });
}
// Redraws the open pane when something changes elsewhere (Discord connects, a feed signs in, …).
function refreshSettings(): void {
  const m = settingsRoot();
  if (m) bindSettings(m);
}
// Settings → General → Power saver: what it does, and whether it is on right now and why.
function powerNote(): string {
  const now = powerInfo.reason === 'battery' ? 'On now, this computer is on battery'
    : powerInfo.reason === 'lowend' ? 'On now, this computer is light on cores or memory'
    : powerInfo.reason === 'forced' ? 'On now'
    : powerInfo.mode === 'auto' ? 'Off now. Turns on by itself on battery or a slower computer' : 'Off now';
  return `Rests looping motion and idle work. ${now}`;
}
// Unplugging (or plugging in) with Settings open updates the row.
document.addEventListener('powerchange', refreshSettings);

function openSettings(gear: HTMLElement, tab?: SettingsTab, part?: string): void {
  if (settingsRoot()) { closeModal(); return; }
  background(api.web.searchKey().then(v => { if (v !== braveKeySaved) { braveKeySaved = v; refreshSettings(); } }));
  background(api.agent.fullAccess().then(v => { if (v !== fullAccessOn) { fullAccessOn = v; refreshSettings(); } }));
  background(api.agent.deviceControl().then(v => { if (v !== deviceControlOn) { deviceControlOn = v; refreshSettings(); } }));
  closeMenu();
  if (tab) settingsTab = tab;
  if (part) settingsPart[settingsTab] = part;
  settingsQuery = kbQuery = '';
  const gears = [$('#settingsBtn'), $('#homeSettings')];
  gears.forEach(g => { g.classList.add('open'); g.setAttribute('aria-expanded', 'true'); });
  openModal(`<div class="settings-modal" aria-label="Settings">
      <nav class="set-nav" aria-label="Settings sections"><label class="set-search">${svgIcon('search', 16)}<input id="setSearch" type="search" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false"></label><div class="set-nav-list"></div></nav>
      <div class="set-main"><button class="set-close tab-close" data-close title="Close (Esc)" aria-label="Close"><svg class="tab-close-icon" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button><div class="set-page"><div class="set-head"></div><div class="set-pane"></div></div></div>
    </div>`, m => {
    m.classList.add('settings-shell');
    const root = $('.settings-modal', m);
    $('.set-nav', root).addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-set-tab]');
      if (b) goSettings(root, b.dataset.setTab as SettingsTab);
    });
    // Each section's icon plays its motion once each time the pointer comes on, and finishes it if the pointer leaves
    // early (breeze.css): .hop stays on until nothing on the icon is still moving.
    $('.set-nav', root).addEventListener('pointerover', e => {
      const b = (e.target as HTMLElement).closest('[data-set-tab]');
      if (b && !b.contains(e.relatedTarget as Node | null)) b.classList.add('hop');
    });
    const landed = (e: Event) => {
      const b = (e.target as Element).closest('.set-item.hop');
      if (b && !b.getAnimations({ subtree: true }).some(a => a.playState === 'running')) b.classList.remove('hop');
    };
    for (const ev of ['animationend', 'transitionend', 'transitioncancel']) $('.set-nav', root).addEventListener(ev, landed);
    // A search result opens its part on its row, which is brought into view and lights up for a moment. A shortcut opens
    // Keys already filtered to it; a row hidden behind a switch that is off shows that switch instead.
    const openHit = (h: SettingsHit) => {
      if (h.sel === '.kb-row') kbQuery = h.title;
      goSettings(root, h.tab, h.part);
      const pane = $('.set-pane', root);
      const row = h.sel === '.kb-row' ? pane.querySelector<HTMLElement>('.kb-row') : $$<HTMLElement>(h.sel, pane)[h.n];
      const el = row?.closest('.set-more[hidden]')?.previousElementSibling as HTMLElement | null | undefined ?? row;
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: smoothScroll() });
      el.classList.remove('set-found');
      void el.offsetWidth; // restart the glow
      el.classList.add('set-found');
    };
    $('.set-pane', root).addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-hit]');
      const h = b && settingsHits[Number(b.dataset.hit)];
      if (h) openHit(h);
    });
    // Arrow keys walk the results; from the first one, up goes back to the box.
    $('.set-pane', root).addEventListener('keydown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-hit]');
      if (!b || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
      e.preventDefault();
      const next = (e.key === 'ArrowDown' ? b.nextElementSibling : b.previousElementSibling) as HTMLElement | null;
      (next ?? (e.key === 'ArrowUp' ? search : b)).focus();
    });
    // Typing searches every section and lists what fits in place of the section; Enter opens the best result.
    const search = $<HTMLInputElement>('#setSearch', root);
    search.addEventListener('input', () => { settingsQuery = search.value; kbQuery = ''; bindSettings(root); });
    search.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (settingsHits[0] && settingsQuery.trim()) openHit(settingsHits[0]);
        else root.querySelector<HTMLElement>('.set-nav-list [data-set-tab]')?.click();
      } else if (e.key === 'ArrowDown') {
        const first = root.querySelector<HTMLElement>('.set-hit');
        if (first) { e.preventDefault(); first.focus(); }
      }
    });
    bindSettings(root);
    gear.blur();
  }, () => { gears.forEach(g => { g.classList.remove('open'); g.setAttribute('aria-expanded', 'false'); }); });
}
commands['settings.open'] = () => openSettings($('#settingsBtn'));
$('#settingsBtn').onclick = e => openSettings(e.currentTarget as HTMLElement);
$('#homeSettings').onclick = e => openSettings(e.currentTarget as HTMLElement);

// Buttons with data-act anywhere in the page run the matching command.
document.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (b && !b.closest('.menu')) { e.stopPropagation(); run(b.dataset.act as string); }
});

