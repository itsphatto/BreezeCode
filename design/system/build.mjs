// Writes the design system into project/ (the files of its artifact) and checks it against the feature inventory.
// Run: node design/system/build.mjs <UI_INVENTORY.md>
import fs from 'node:fs';
import path from 'node:path';
import { cards } from './src/h.mjs';
import './src/cards-a.mjs';
import './src/cards-b.mjs';

const here = import.meta.dirname, out = path.join(here, 'project');
const read = f => fs.readFileSync(path.join(here, f), 'utf8');
const write = (f, s) => { const p = path.join(out, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
fs.rmSync(out, { recursive: true, force: true });

/* ----- tokens ----- */
const C = (name, dark, light, usage) => ({ name, value: { dark, light }, usage });
const color = [
  C('bg', '#1b1b1b', '#ffffff', 'The window: chat and editor.'),
  C('bg-1', '#212121', '#f7f7f7', 'Panels: rail, left panel, title bar, cards in the chat.'),
  C('bg-2', '#2a2a2a', '#efefef', 'Insets: your messages, tags, code in cards, notes.'),
  C('bg-3', '#343434', '#e5e5e5', 'The empty part of meters and sliders.'),
  C('raised', '#262626', '#ffffff', 'Things above the page: menus, dialogs, toasts, buttons.'),
  C('thumb', '#444444', '#ffffff', 'The sliding block in a SegmentedControl.'),
  C('line', '#333333', '#e4e4e4', 'The few lines inside a surface.'),
  C('line-hi', '#454545', '#d0d0d0', 'Edges of buttons, fields and pop-ups.'),
  C('line-strong', '#7d7d7d', '#858585', 'Focus, unticked boxes, switches that are off. At least 3:1 on bg, bg-1 and raised.'),
  C('text', '#f2f2f2', '#141414', 'Main words, on every surface.'),
  C('text-2', '#b4b4b4', '#505050', 'Explanations and idle icons, on every surface.'),
  C('text-3', '#a0a0a0', '#636363', 'Hints, times and line numbers, on bg to bg-2 and raised.'),
  C('blue', '#005eff', '#005eff', 'The brand colour. Fill of the one main action, with on-blue words. Not for words on dark.'),
  C('blue-hover', '#004ee0', '#004ee0', 'The blue fill under the pointer.'),
  C('on-blue', '#ffffff', '#ffffff', 'Words and icons on blue and danger.'),
  C('blue-text', '#7aa5ff', '#0052e6', 'A link under the pointer, and nothing else.'),
  C('ok', '#45d18c', '#0f7a41', 'Done, added, ready. Always with a word or a tick.'),
  C('ok-soft', '#1d3327', '#e6f5ec', 'Fill behind ok, and added lines.'),
  C('warn', '#f2b54a', '#8a5000', 'Needs you, nearly full, changed.'),
  C('warn-fill', '#f2b54a', '#c27400', 'Amber dots and full meters. Not for words.'),
  C('warn-soft', '#3a2f1c', '#fcf1df', 'Fill behind warn, and the paused line.'),
  C('err', '#ff7b80', '#c9272d', 'Failed, removed, errors.'),
  C('err-soft', '#3d2223', '#fdecec', 'Fill behind err, and removed lines.'),
  C('danger', '#cf2a30', '#cf2a30', 'Fill of a destructive button, with on-blue words.'),
  C('danger-hover', '#b52228', '#b52228', 'The danger fill under the pointer.'),
  C('hover', '#ffffff0f', '#0000000d', 'Wash over anything under the pointer. Gray, never blue.'),
  C('press', '#ffffff1c', '#00000017', 'Wash over anything selected. Gray, never blue.'),
  C('scrim', '#00000073', '#0000002e', 'Over the blurred page behind a dialog.'),
  C('find', '#5c4a1c', '#ffe08a', 'Search matches in code.'),
  C('syn-key', '#d4a3f0', '#8534ad', 'Code: keywords.'),
  C('syn-text', '#8fd6a8', '#0f7a41', 'Code: text in quotes.'),
  C('syn-name', '#7aa5ff', '#0052e6', 'Code: names of functions.'),
  C('syn-num', '#f2b54a', '#8a5000', 'Code: numbers.'),
  C('heat-1', '#1b3566', '#c9dcff', 'Contribution graph: a few.'),
  C('heat-2', '#1f4fa8', '#8fb6ff', 'Contribution graph: some.'),
  C('heat-3', '#3d78ee', '#3d82ff', 'Contribution graph: many.'),
  C('heat-4', '#8fb4ff', '#0046c2', 'Contribution graph: most.'),
  C('agent-claude', '#d97757', '#d97757', "Claude's mark and caret only. Not for words."),
  C('agent-openrouter', '#c8ff00', '#141414', "OpenRouter's mark only: lime on dark, near black on light."),
];
const S = (name, family, size, line, weight, usage, sample, letterSpacing) => ({ name, family, fontSize: size + 'px', lineHeight: line + 'px', fontWeight: weight, usage, sample, ...(letterSpacing ? { letterSpacing } : {}) });
const list = o => ({ tokens: Object.entries(o).map(([name, [value, usage]]) => ({ name, value, usage })) });
const tokens = {
  name: 'Breeze Code', version: 2,
  color: { themes: [{ id: 'dark', name: 'Dark' }, { id: 'light', name: 'Light' }], tokens: color },
  type: {
    fonts: [
      { family: 'Unbounded', file: 'fonts/Unbounded-500.woff2', weight: '500' },
      { family: 'Instrument Sans', file: 'fonts/InstrumentSans-Variable.woff2', weight: '400 700' },
      { family: 'Google Sans Code', file: 'fonts/GoogleSansCode-Latin.woff2', weight: '300 800' },
      { family: 'Google Sans', file: 'fonts/GoogleSans-Thai.woff2', weight: '400 700' }, // Thai letters only
    ],
    families: { display: 'Unbounded, "Google Sans", "Instrument Sans", sans-serif', ui: '"Instrument Sans", "Google Sans", "Segoe UI", system-ui, sans-serif', code: '"Google Sans Code", "Google Sans", Consolas, monospace' },
    groups: [
      { name: 'Big headings', family: 'display', styles: [
        S('t-hero', 'display', 32, 40, 500, 'The Home greeting and setup. Once per screen.', 'Welcome back, Mina', '-0.02em'),
        S('t-page', 'display', 22, 30, 500, 'The title of a full page.', 'Agent Board', '-0.015em'),
        S('t-dialog', 'display', 16, 24, 500, 'The title of a dialog. Nothing smaller uses Unbounded.', 'Save changes to 2 files?', '-0.01em')] },
      { name: 'Interface', family: 'ui', styles: [
        S('t-panel', 'ui', 13, 20, 650, 'Titles of panels, cards and groups.', 'Changes'),
        S('t-body', 'ui', 13, 20, 400, 'Everything else: rows, replies, explanations. Weight 500 in buttons.', 'Breeze saves your files before it commits them.'),
        S('t-small', 'ui', 12, 16, 400, 'Times, hints and counts. The smallest size for reading.', 'Opened 2 hours ago')] },
      { name: 'Code', family: 'code', styles: [S('t-code', 'code', 13, 20, 400, 'Editor, terminal, commands and file names.', 'const reply = await send(form);')] },
    ],
  },
  spacing: list({ 'space-4': ['4px', 'Between parts inside one control.'], 'space-8': ['8px', 'Between controls, and inside rows.'], 'space-12': ['12px', 'Inside buttons and cards.'], 'space-16': ['16px', 'Between small groups.'], 'space-24': ['24px', 'Between groups on a page.'], 'space-32': ['32px', 'Between sections.'] }),
  radius: list({ 'r-xs': ['6px', 'Tags, ticks.'], 'r-sm': ['9px', 'Rows, small buttons, icon buttons.'], 'r-md': ['12px', 'Buttons, fields, menus, notes.'], 'r-lg': ['18px', 'Cards, dialogs, toasts, the prompt box, board boxes.'] }),
  shadow: { tokens: [{ name: 'shadow-pop', value: { dark: '0 16px 40px -14px rgba(0,0,0,0.7)', light: '0 16px 40px -14px rgba(0,0,0,0.24)' }, usage: 'Menus, dialogs, toasts and the tour. Nothing on the page itself has a shadow.' }] },
  height: list({ 'h-small': ['26px', 'Buttons inside cards and toolbars.'], 'h-default': ['32px', 'Rows, buttons and fields.'], 'h-large': ['40px', 'Setup buttons.'], 'h-two-line': ['48px', 'Rows with a second line.'] }),
};
write('tokens.json', JSON.stringify(tokens, null, 1));

/* ----- contrast: every pair the parts paint ----- */
const flat = h => [1, 3, 5].map(n => parseInt(h.slice(n, n + 2), 16));
const lum = h => flat(h).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, n) => s + v * [.2126, .7152, .0722][n], 0);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
const pairs = [];
for (const g of ['bg', 'bg-1', 'bg-2', 'raised']) for (const t of ['text', 'text-2', 'text-3', 'blue-text', 'ok', 'warn', 'err']) pairs.push([t, g, 4.5]);
for (const [t, g] of [['on-blue', 'blue'], ['on-blue', 'blue-hover'], ['on-blue', 'danger'], ['text', 'bg-3'], ['ok', 'ok-soft'], ['warn', 'warn-soft'], ['err', 'err-soft'], ['text', 'err-soft'], ['text-2', 'err-soft'], ['text', 'ok-soft'], ['text-2', 'ok-soft'], ['text-3', 'ok-soft'], ['text-3', 'err-soft'], ['text', 'find'], ['text', 'thumb'],
  ...['syn-key', 'syn-text', 'syn-name', 'syn-num'].flatMap(s => ['bg', 'bg-1', 'ok-soft', 'err-soft', 'warn-soft'].map(g => [s, g]))]) pairs.push([t, g, 4.5]);
for (const g of ['bg', 'bg-1', 'raised']) pairs.push(['line-strong', g, 3], ['warn-fill', g, 3]);
const hexOf = (n, th) => color.find(c => c.name === n).value[th];
const weak = ['dark', 'light'].flatMap(th => pairs.map(([t, g, min]) => [th, t, g, ratio(hexOf(t, th), hexOf(g, th)), min])).filter(([, , , r, min]) => r < min);
for (const [th, t, g, r, min] of weak) console.error(`contrast: ${t} on ${g} in ${th} is ${r.toFixed(2)}, needs ${min}`);

/* ----- stylesheet, script ----- */
const uri = (f, type) => `url("data:${type};base64,${fs.readFileSync(path.join(here, 'img', f)).toString('base64')}")`;
// One-ink logos are masks filled with the text colour. Logos with their own colours are pictures.
const type = f => f.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
const INK = { breeze: 'mark.png', claude: 'claude-mark.svg', codex: 'openai.svg', copilot: 'githubcopilot_white.png', opencode: 'opencode_mono.svg', ollama: 'ollama_mono.svg', openrouter: 'openrouter_mark_dark.svg', discord: 'discord.png', github: 'github.svg' };
const PICTURE = { gemini: 'gemini.svg', antigravity: 'antigravity.png', deepseek: 'deepseek.svg', google: 'google.png', app: 'Icon.png' };
const masks = `.wordmark { mask: ${uri('logo.png', 'image/png')} center / contain no-repeat; }\n`
  + Object.entries(INK).map(([n, f]) => `.mark.${n} { --m: ${uri(f, type(f))}; }\n`).join('')
  + Object.entries(PICTURE).map(([n, f]) => `.mark.${n} { background: ${uri(f, type(f))} center / contain no-repeat; mask: none; }\n`).join('');
const css = read('src/parts.css') + read('src/app-parts.css') + masks;
write('components/bundle.css', css);
write('components/bundle.js', `/* @ds-bundle: {"format":4,"namespace":"Breeze","components":[${cards.map(c => `{"name":"${c.name}"}`).join(',')}]} */\nwindow.Breeze = (() => {\n${read('src/icons.js')}\n${read('src/runtime.js')}\n${read('src/morph.js')}\nreturn { mount, drawIcons, morph, icons: Object.keys(ICONS) };\n})();\n`);

/* ----- cards ----- */
const heights = JSON.parse(read('src/heights.json')); // measured with check.html
const ICONS = new Map(Object.entries(new Function(read('src/icons.js') + ';return ICONS')()));
const uses = new Set([...css.matchAll(/var\(--([a-z0-9-]+)/g)].map(m => m[1]));
for (const c of cards) {
  const html = c.html.replace('@ICONS@', [...ICONS.keys()].map(n => `<button class="row" style="padding:0 8px"><span class="ico" data-i="${n}"></span><span class="clip t-small">${n}</span></button>`).join(''));
  write(`components/${c.name}/README.md`, c.guide + '\n');
  write(`components/${c.name}/preview.html`, `<!-- @dsCard group="${c.group}" height=${heights[c.name] ?? c.height}${c.width ? ` width=${c.width}` : ''} -->\n<div class="stage">${html}</div>\n<script>Breeze.mount();</script>\n`);
  for (const m of html.matchAll(/data-i="([^"]*)"/g)) if (!ICONS.has(m[1])) throw new Error(`${c.name}: no icon "${m[1]}"`);
  for (const m of html.matchAll(/var\(--([a-z0-9-]+)/g)) uses.add(m[1]);
}
const known = new Set([...color.map(c => c.name), ...['spacing', 'radius', 'shadow', 'height'].flatMap(k => tokens[k].tokens.map(t => t.name)), 'font-ui', 'font-display', 'font-code', 'ease-out', 'spring', 'spring-pop', 'ul-l', 'ul-r', 'm', 'x', 'v', 'c', 'p', 'w', 'i', 'h', 'open']);
const unknown = [...uses].filter(u => !known.has(u));
if (unknown.length) throw new Error('unknown tokens: ' + unknown.join(', '));

write('components/Cover/preview.html', read('src/cover.html'));
for (const f of ['README.md', 'Where everything goes.md', 'Decisions for you.md']) write(f, read('src/' + f));
for (const f of fs.readdirSync(path.join(here, 'fonts'))) { fs.mkdirSync(path.join(out, 'fonts'), { recursive: true }); fs.copyFileSync(path.join(here, 'fonts', f), path.join(out, 'fonts', f)); }

/* ----- every inventory section has a home ----- */
const ELSEWHERE = { // sections that are rules or wording, not a part to draw
  '4.9': 'Menu', '36.1': 'README', '37.2': 'README', '39.4': 'README', '39.5': 'README', '7.5': 'dropped with Vibe Code Mode',
};
if (process.argv[2]) {
  const inv = fs.readFileSync(process.argv[2], 'utf8');
  const all = [...inv.matchAll(/^## (\d+\.\d+) (.*)$/gm)].map(m => [m[1], m[2].trim()]);
  const got = new Map(Object.entries(ELSEWHERE).map(([k, v]) => [k, v]));
  for (const c of cards) for (const r of c.covers) {
    const [a, z = a] = r.split('-'), [s, from] = a.split('.').map(Number), to = +z.split('.')[1];
    for (let n = from; n <= to; n++) got.set(`${s}.${n}`, c.name);
  }
  const ids = new Set(all.map(a => a[0]));
  const missing = all.filter(([id]) => !got.has(id)), wrong = [...got.keys()].filter(k => !ids.has(k));
  console.log(`${cards.length} parts cover ${all.length - missing.length} of ${all.length} inventory sections`);
  if (missing.length) console.error('no home yet:\n' + missing.map(m => '  ' + m.join(' ')).join('\n'));
  if (wrong.length) console.error('not in the inventory: ' + wrong.join(', '));
  if (missing.length || wrong.length) process.exitCode = 1;
}
if (weak.length) process.exitCode = 1;
write('assets/Brand/README.md', read('src/assets-brand.md'));
write('assets/Icons/README.md', read('src/assets-icons.md'));
