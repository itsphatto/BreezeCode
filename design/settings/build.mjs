// Writes the clickable Settings dialog into site/ (the files of its artifact). Every control is a design system part;
// shortcuts and languages are read from the app, so they can't drift. Run: node design/settings/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { i, b, ib, sw, tag, row, list, set, dd, seg, mark, input, range, code } from '../system/src/h.mjs';

const here = import.meta.dirname, root = path.join(here, '../..'), out = path.join(here, 'site');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* ----- read from the app ----- */
const groups = []; const seen = new Set();
for (const l of read('src/renderer/breeze/commands.ts').split('\n')) {
  const menu = /^ {4}name: '(\w+)', items/.exec(l), it = /\{ label: '([^']+)', act: '([\w.]+)', key: '([^']+)'(.*)/.exec(l);
  if (menu) groups.push([menu[1], []]);
  else if (it && groups.length && !it[4].includes('native: true') && !seen.has(it[2])) { seen.add(it[2]); groups.at(-1)[1].push([it[1].replace('…', ''), it[3].replace('\\\\', '\\')]); }
}
const langs = [...read('src/main/lsp.ts').matchAll(/name: '([^']+)'/g)].map(m => m[1].replace(/ \(.*/, ''));
const version = JSON.parse(read('package.json')).version;
if (seen.size < 40 || langs.length < 10) throw new Error('the app changed: shortcuts or languages not found');

/* ----- small wrappers ----- */
const w = (html, px = 200) => `<div class="ctl" style="width:${px}px">${html}</div>`;
const when = (key, html) => `<div data-when="${key}" hidden>${html}</div>`;
const group = t => `<h3 class="group">${t}</h3>`;
const act = (t, a, c = 'sm') => b(t, c).replace('<button', `<button data-act="${a}"`);
const key = k => `<span class="kbd">${esc(k)}</span>`;
const pair = (...x) => `<span class="pair">${x.join('')}</span>`;
const install = n => act('Install', 'install').replace('<button', `<button aria-label="Install ${n}"`);
const ready = tag('Ready', 'ok as-btn');
const field = (label, id, ph = '', a = '') => `<label class="field"><span>${label}</span><input class="input" id="${id}" placeholder="${ph}" autocomplete="off" spellcheck="false" ${a}></label>`;

/* ----- the six sections: [id, name, icon, [[part, html]]] ----- */
const dots = p => `<span class="dots" data-p="${p}"><i></i><i></i><i></i></span>`;
const palettes = ['Default', 'Ocean', 'Sunset', 'Forest', 'Lavender', 'High contrast'];
const colours = `<div class="dd"><button class="input" data-pop aria-expanded="false" aria-label="Code colours"><span data-val>Default</span>${i('chevronDown')}</button><div class="pop">${list(palettes.map((p, n) => row(p, { sel: !n, tail: dots(p) })), 'Code colours')}</div></div>`;
const own = ['Keywords', 'Strings', 'Numbers'].map((n, k) => `<div class="dd"><button class="btn sm own" data-pop data-own="${k}" aria-expanded="false"><span class="swatch"></span>${n}</button></div>`).join('');
const agent = (id, name, sub, missing) => row(name, { pre: mark(id), sub, sel: id === 'claude', a: `data-agent="${id}" ${missing ? 'data-missing' : ''}`, tail: tag('Default', 'on as-btn') + (missing ? '<span class="btn sm">Install</span>' : '') });
const theme = (id, n, sub, win, pan, ink) => `<button class="themecard" role="radio" aria-checked="${id === 'dark'}" data-theme-pick="${id}" data-find="${n} theme"><span class="mini" style="--w:${win};--p:${pan};--i:${ink}"><i></i><i></i><u></u><b></b></span><span class="line apart"><span class="grow">${n}${sub && `<small>${sub}</small>`}</span><span class="box round"><b></b></span></span></button>`;

const sections = [
  ['general', 'General', 'gear', [
    ['Basics', `<div class="set who-row"><span class="person lg">MK</span><span class="grow" data-who>Mina Kim<small>mina@example.com</small></span>${act('Sign out', 'sign')}</div>
      ${set('Auto save', w(dd('After a delay', ['Off', 'After a delay', 'When you leave the file'], 'Auto save')))}
      ${set('Format on save', sw('Format on save'), 'Tidies the file when you press Ctrl+S')}
      ${set('Power saver', w(dd('Automatic', ['Automatic', 'Always on', 'Off'], 'Power saver')), '<span data-power>On now, because you are on battery</span>')}`],
    ['Layout', `${set('Side bar', pair(key('Ctrl+B'), sw('Side bar', 1)))}${set('Agents panel', pair(key('Ctrl+Alt+B'), sw('Agents panel', 1)))}${set('Terminal', pair(key('Ctrl+`'), sw('Terminal')))}${set('Preview', sw('Preview'))}
      ${set('Reset layout', act('Reset', 'layout'), 'Puts every panel back where it started')}
      ${group('File list')}${set('Show file path on hover', sw('Show file path on hover'))}${set('Show compiled JavaScript files', sw('Show compiled JavaScript files'))}`],
    ['Sound', `${set('Volume', `<div class="ctl pair" style="width:260px">${ib('volumeLow', 'Mute', 'sm', 'data-act="mute"')}<span class="grow">${range(25, { unit: '%' }, 'Volume')}</span></div>`, 'Clicks, typing and agent chimes')}
      ${set('Super Error Alert', sw('Super Error Alert'), 'Red window corners and a siren for 3 seconds when your program fails')}`],
    ['Breaks', `${set('Remind me to take a break', sw('Remind me to take a break', 1), '<span data-left>Off</span>')}
      ${when('breaks', `${set('Every', pair(`<label class="input num"><input id="brk-min" value="50" inputmode="numeric" maxlength="3" aria-label="Minutes"><span class="t-small">min</span></label>`, `<label class="input num"><input id="brk-sec" value="0" inputmode="numeric" maxlength="2" aria-label="Seconds"><span class="t-small">sec</span></label>`), 'Up to 180 minutes')}${set('After a break', seg(['Repeat', 'Once'], 0, 'After a break'))}`)}`],
  ]],
  ['look', 'Look', 'palette', [
    ['Theme', `<div class="themes" role="radiogroup" aria-label="Theme">${theme('dark', 'Dark', '', '#1b1b1b', '#2a2a2a', '#f2f2f2')}${theme('contrast', 'High contrast', '', '#000', '#1c1c1c', '#fff')}${theme('light', 'Light', '<span class="err-t" data-joke></span>', '#fff', '#ececec', '#141414')}</div>
      ${set('Interface font', w(dd('Instrument Sans', ['Instrument Sans', 'Google Sans', 'Inter', 'System default', 'Segoe UI Variable', 'Roboto'], 'Interface font')), 'Menus, chat and settings')}`],
    ['Background', `<div class="view" aria-hidden="true"><img src="sky.webp" alt=""><span class="mini"><i></i><i></i><u></u><b></b></span></div>
      ${set('Background', seg(['Plain', 'Picture', 'Glass'], 1, 'Background'), '<span data-bg></span>')}
      ${when('picture', `${set('Picture', pair(act('Change', 'picture'), act('Remove', 'nopicture')), '<span data-picname>LaunchSky.webp, 1440 × 900</span>')}${set('Strength', w(range(40, { min: 10, unit: '%' }, 'Picture strength'), 240))}${set('Blur', w(range(0, { max: 40, unit: 'px' }, 'Picture blur'), 240))}`)}
      ${when('glass', set('Panel strength', w(range(34, { min: 10, max: 86, unit: '%' }, 'Panel strength'), 240), 'Higher hides more of your desktop'))}<input type="file" id="bg-file" accept="image/*" hidden>`],
    ['Code', `<div class="frame sample" aria-label="Sample of your code"><div class="grow">${code(['<C>// This is how your code looks</C>', '<K>const</K> greeting<span class="ghost" data-types hidden>: string</span> = <S>"Hello, Breeze"</S>;', '<K>return</K> greeting.length + <N>42</N>;'])}</div><div class="map" hidden><i></i><i></i><i></i></div></div>
      ${set('Code colours', w(colours))}${set('Your own colours', pair(own, act('Reset', 'colours', 'quiet sm')), 'Replaces the set above')}
      ${set('Code font', w(dd('Google Sans Code', ['Google Sans Code', 'JetBrains Mono', 'Fira Code', 'Cascadia Code', 'Geist Mono', 'Source Code Pro'], 'Code font')))}
      ${set('Text size', w(range(14, { min: 10, max: 24, unit: 'px' }, 'Text size'), 240))}
      ${set('Minimap', sw('Minimap'), 'The whole file, small, beside the scroll bar')}${set('Inline types', sw('Inline types'), 'Shows types your code leaves out')}`],
  ]],
  ['keys', 'Keys', 'keyboard', [
    ['', `<p class="t-small tip-line">Click a shortcut, then press the new keys. Backspace removes it.</p>
      <div id="keys">${groups.filter(g => g[1].length).map(([m, rows]) => `<div class="keygroup">${group(m)}${rows.map(([n, k]) => set(n, pair(ib('rotateCcw', `Back to ${esc(k)}`, 'sm', 'data-act="key" hidden'), `<button class="kbd" data-key="${esc(k)}" aria-label="Shortcut for ${n}">${esc(k)}</button>`))).join('')}</div>`).join('')}</div><p class="t-small" id="no-keys" hidden>No shortcut matches. Try a command, or keys like Ctrl+B.</p>`],
  ]],
  ['agents', 'Agents', 'claude', [
    ['Agents', `<div id="agents">${list([agent('claude', 'Claude Code', 'Opus 5.6'), agent('codex', 'Codex', 'Installed'), agent('antigravity', 'Antigravity', 'Installed'), agent('copilot', 'GitHub Copilot', 'Installed'), agent('opencode', 'OpenCode', 'Not installed', 1)], 'Main agent')}</div>
      ${group('API keys')}<div id="api"><div class="set">${mark('gemini')}<span class="grow">Gemini<small>Connected</small></span>${act('Remove', 'unkey')}</div></div>
      <form class="set" data-form="api" data-find="Add an API key"><input class="input" type="password" id="api-key" placeholder="Paste a key, or leave empty to find a local model" aria-label="API key" autocomplete="off">${b('Add')}</form>
      ${set('Usage', act('Open', 'usage'), 'What each agent used this month')}`],
    ['Instructions', `<label class="field fill" data-find="Instructions for every agent"><span>Sent to every agent with each message</span><textarea class="input" id="instructions" maxlength="8000" spellcheck="false" placeholder="Answer in English. Never commit without asking.">Use TypeScript.
Keep functions short, and explain any new dependency before you add it.</textarea></label><p class="t-small apart"><span>Works in chats, teams and the Agent Board</span><span data-count></span></p>`],
    ['Suggestions', `${set('AI code suggestions', sw('AI code suggestions', 1), 'Gray text after the caret. Tab takes it, Esc drops it')}
      ${when('ai', `${set('Agent', w(dd('Automatic', ['Automatic', 'Claude Code', 'Codex', 'GitHub Copilot'], 'Agent for suggestions')), '<span data-aiagent></span>')}${set('Model', w(dd('Fastest first', ['Fastest first', 'Most capable'], 'Model for suggestions')))}${when('copilot', set('Faster suggestions', act('Sign in', 'copilot'), 'Sign in to GitHub once for answers in under a second'))}`)}`],
    ['Access', `${set('Full access', sw('Full access', 1), '<span data-full></span>')}
      ${set('Device Control', sw('Device Control'), 'Lets Claude use your mouse and keyboard. It asks first')}
      ${set('Remote Control', sw('Remote Control'), 'See and answer Claude Code chats in the Claude app')}
      ${set('Web search for local agents', act('Add a key', 'brave'), '<span data-brave>Needs a Brave Search key</span>')}
      ${when('brave', `<form class="set" data-form="brave"><input class="input" type="password" id="brave-key" placeholder="Brave Search key" aria-label="Brave Search key" autocomplete="off">${b('Save')}</form>`)}
      ${group('Agent Board')}${set('Send requests between agents', sw('Send requests between agents', 1), 'Off, each request waits for you')}${set('Show code beside each chat', sw('Show code beside each chat', 1))}`],
  ]],
  ['connections', 'Connections', 'plug', [
    ['SSH', `<div id="hosts"><div class="set host">${i('monitor')}<span class="grow">Home server<small>mina@192.168.1.20</small></span>${act('Connect', 'connect')}<div class="dd">${ib('more', 'More for Home server', 'sm', 'data-pop aria-expanded="false"')}<div class="pop">${list([row('Set up key sign-in', { a: 'data-act="hostkey"' }), row('Edit', { a: 'data-act="hostedit"' }), row('Remove', { a: 'data-act="hostgone"' })])}</div></div></div></div>
      <div class="set" data-addrow>${b('Add host', '', 'plus').replace('<button', '<button data-act="addhost"')}</div>
      ${when('host', `<form class="hostform" data-form="host">${field('Paste an SSH command, or fill in the boxes', 'h-paste', 'ssh -p 2222 user@example.com')}<div class="two">${field('Name', 'h-name', 'Work server', 'maxlength="60"')}${field('User', 'h-user', 'Optional')}${field('Host', 'h-host', 'example.com', 'required')}${field('Port', 'h-port', '22', 'inputmode="numeric" maxlength="5"')}</div>${field('Key file', 'h-key', 'Optional: ~/.ssh/id_ed25519')}<div class="acts"><button type="button" class="btn" data-act="nohost">Cancel</button>${b('Save host', 'primary')}</div></form>`)}
      ${set('Sign in to this PC', act('Set up', 'thispc'), 'Opens a terminal signed in to this PC, with no password')}
      ${set('Forwarded ports', act('Open', 'ports'), 'In the Ports tab beside the terminal')}`],
    ['Discord', `${set('Show activity on Discord', sw('Show activity on Discord', 1), '<span data-dc>Connected</span>')}
      ${when('discord', `${set('Show project and file names', sw('Show project and file names'), 'Names can include client or employer names')}<div class="card friend" data-find="Friends will see"><span class="t-small">Friends will see</span><div class="pair"><span class="mark app"></span><div><b>Breeze Code</b><div class="muted" data-dc1></div><div class="muted" data-dc2></div><div class="t-small">12 minutes</div></div></div></div>`)}`],
  ]],
  ['about', 'About', 'info', [
    ['Breeze Code', `${set(`Version ${version}`, act("What's new", 'news'), 'Up to date')}${set('Keyboard shortcuts', act('Open', 'gokeys'))}${set('Setup and tour', act('Run again', 'setup'))}${set('Memory use', act('Show', 'memory'), '612 MB now')}
      <form class="set" data-form="code"><span class="grow">Enter a code</span><input class="input" id="code" placeholder="Code" aria-label="Code" autocomplete="off" spellcheck="false" style="width:160px">${b('Enter')}</form>`],
    ['Build tools', [['Git', '2.52'], ['Node.js', '24.2'], ['Python', ''], ['C and C++', ''], ['Java', '21'], ['Rust', '1.92'], ['.NET', '']].map(([n, v]) => set(n, v ? ready : install(n), v ? 'Version ' + v : 'Not installed')).join('')],
    ['Languages', `<p class="t-small tip-line">Adds suggestions, go to definition and problems for a language.</p>${langs.map((n, k) => set(n, k < 3 ? ready : install(n))).join('')}`],
    ['Developer', `${set('Developer tools', pair(key('Ctrl+Shift+I'), act('Toggle', 'dev')))}${set('Reload window', pair(key('Ctrl+R'), act('Reload', 'dev')))}${set('Classic switches', sw('Classic switches'), 'Flat, in place of liquid glass')}${set('Hide Developer', act('Hide', 'devoff'))}`],
  ]],
];

// The shortcut search stays put above its scrolling list
const HEAD = { keys: `<div class="tools"><label class="input">${i('search')}<input id="key-find" placeholder="Search shortcuts" aria-label="Search shortcuts" autocomplete="off" spellcheck="false"></label>${act('Reset all', 'keys', 'quiet')}</div>` };
const nav = `<nav aria-label="Settings sections"><label class="input">${i('search')}<input id="find" type="text" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false"></label>
  <div class="list">${sections.map(([id, n, ic]) => `<button class="row" data-go="${id}" aria-label="${n}">${ic === 'claude' ? '<span class="mark claude" data-main></span>' : i(ic)}<span class="grow">${n}</span></button>`).join('')}</div></nav>`;
const main = `<main>${sections.map(([id, n, , parts]) => `<section data-sec="${id}" hidden><h2 class="t-page">${n}</h2>${parts.length > 1 ? seg(parts.map(p => p[0]), 0, n).replace('class="seg"', 'class="seg parts"') : ''}${HEAD[id] ?? ''}<div class="rows">${parts.map(([p, html], k) => `<div class="part" data-part="${p}" ${k ? 'hidden' : ''}>${html}</div>`).join('')}</div></section>`).join('\n')}
  <section id="results" hidden><h2 class="t-page">Search</h2><p class="t-small" data-found aria-live="polite"></p><div class="rows"><div class="part"><div class="list"></div></div></div></section></main>`;
const picker = `<div class="pop picker"><div><div class="sv" role="slider" tabindex="0" aria-label="Colour strength" aria-valuenow="0"><i></i></div><input type="range" class="hue" min="0" max="360" aria-label="Hue"><input class="input" id="hex" aria-label="Hex" maxlength="7" spellcheck="false"></div></div>`;

const home = `<div class="home"><header><span class="mark breeze"></span><span class="grow"></span>${b("What's new", 'quiet sm')}${ib('gear', 'Settings', '', 'id="gear" aria-haspopup="dialog"')}<span class="person">MK</span></header>
  <div class="sky"><img src="sky.webp" alt=""><h1 class="t-hero">What are we building, Mina?</h1><div class="ask">Describe a change<span class="ib blue">${i('arrowUp')}</span></div><div class="starts">${['Open folder', 'Open file', 'New file', 'New folder', 'Clone a repository', 'Join a session'].map(t => `<span>${t}</span>`).join('')}</div></div>
  <div class="below"><div><h3 class="t-panel">Open chats</h3>${[['claude', 'Fix the contact form'], ['codex', 'Tests for the price list'], ['antigravity', 'New landing page']].map(([m, t]) => `<div class="row">${mark(m)}<span class="grow clip">${t}</span></div>`).join('')}</div><div><h3 class="t-panel">Tokens a day</h3><div class="bars">${[30, 55, 42, 78, 100, 64, 25].map(h => `<i style="height:${h}%"></i>`).join('')}</div></div></div></div>`;

const about = 'A clickable design of the Breeze Code settings dialog. Six sections (General, Look, Keys, Agents, Connections, About) open from a side list, split into short parts by a sliding choice, with a search that finds any setting. Switches, sliders, themes, code colours and shortcut recording all work. Also: preferences window, settings modal, options dialog, app prototype.';
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en" data-theme="dark"><head><meta charset="utf-8"><title>Breeze Code settings</title>
<meta name="claude:search" content="${about}">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="tokens.css"><link rel="stylesheet" href="bundle.css"><link rel="stylesheet" href="fonts.css"><link rel="stylesheet" href="settings.css"></head>
<body class="ui">${home}
<dialog class="dlg" id="settings" aria-label="Settings">${nav}${main}${ib('x', 'Close', '', 'id="close"')}<div class="toasts" role="status"></div></dialog>
${picker}<div id="siren" hidden></div>
<script src="bundle.js"></script><script src="settings.js"></script></body></html>\n`);
const ds = path.join(here, '../system/project');
// The other fonts on offer, so picking one shows it
const FONTS = { 'JetBrains Mono': 'JetBrainsMono-Latin', 'Fira Code': 'FiraCode-Latin', 'Cascadia Code': 'CascadiaCode-Latin', 'Geist Mono': 'GeistMono-Latin', 'Source Code Pro': 'SourceCodePro-Latin', Inter: 'Inter-Variable' };
fs.writeFileSync(path.join(out, 'fonts.css'), Object.entries(FONTS).map(([n, f]) => `@font-face { font-family: "${n}"; src: url("fonts/${f}.woff2"); font-weight: 100 900; }`).join('\n') + '\n@font-face { font-family: "Google Sans"; src: url("fonts/GoogleSans-Latin.woff2"); font-weight: 400 700; unicode-range: U+0000-024F, U+2000-206F; }\n');
for (const f of [...Object.values(FONTS), 'GoogleSans-Latin']) fs.copyFileSync(path.join(root, 'assets/fonts', f + '.woff2'), path.join(out, 'fonts', f + '.woff2'));
for (const [from, to] of [[path.join(ds, 'tokens.css'), 'tokens.css'], [path.join(ds, 'components/bundle.css'), 'bundle.css'], [path.join(ds, 'components/bundle.js'), 'bundle.js'], [path.join(here, 'settings.css'), 'settings.css'], [path.join(here, 'settings.js'), 'settings.js'], [path.join(root, 'assets/brand/LaunchSky.webp'), 'sky.webp'],
  ...fs.readdirSync(path.join(ds, 'fonts')).map(f => [path.join(ds, 'fonts', f), 'fonts/' + f])]) fs.copyFileSync(from, path.join(out, to));
console.log(`${sections.length} sections, ${seen.size} shortcuts, ${langs.length} languages`);
