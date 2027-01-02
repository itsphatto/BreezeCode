// Draws the restyled Home, a dark and a light PNG for each state: home, hover, small, nogithub, join (with a copied invite), empty (a new user), empty-small, empty-mid (820px tall), opened (no tokens yet), tokens (nothing opened yet), usage, usage-small. Usage: node build.mjs [state ...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as Huge from '@hugeicons/core-free-icons';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = pathToFileURL(path.join(here, '../..')).href;
const I = (name, s = 19) => {
  if (!Huge[name]) throw new Error(`no icon ${name}`);
  const kebab = k => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none">${Huge[name].map(([t, a]) => `<${t} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${kebab(k)}="${v}"`).join(' ')}/>`).join('')}</svg>`;
};

// The app's own Settings icon.
const gear = fs.readFileSync(path.join(here, '../../src/renderer/breeze.html'), 'utf8').match(/<symbol id="i-gear"[^>]*>([\s\S]*?)<\/symbol>/)[1];

// Sample year of contributions ending Saturday 2 January 2027, the same on every run.
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let total = 0, cells = '', months = '', last = -1;
for (let w = 0; w < 53; w++) for (let d = 0; d < 7; d++) {
  const day = new Date(Date.UTC(2025, 11, 28 + w * 7 + d));
  const busy = (.35 + .4 * Math.sin(w / 5.5) ** 2 + (w > 38 ? .25 : 0)) * (d === 0 || d === 6 ? .5 : 1);
  const n = rnd() < busy ? 1 + Math.floor(rnd() ** 2 * 14) : 0;
  total += n;
  cells += `<i data-l="${n === 0 ? 0 : n < 3 ? 1 : n < 6 ? 2 : n < 10 ? 3 : 4}" style="grid-area:${d + 2}/${w + 2}"></i>`;
  if (d === 6 && day.getUTCMonth() !== last && w < 52) {
    last = day.getUTCMonth();
    months += `<span style="grid-area:1/${w + 2}/2/span 3">${day.toLocaleString('en', { month: 'short', timeZone: 'UTC' })}</span>`;
  }
}

// Not signed in to GitHub: the tokens every agent used in the last 30 days, as Home shows today.
const tokens = Array.from({ length: 30 }, (_, i) => { const d = new Date(Date.UTC(2026, 11, 4 + i)).getUTCDay(); return rnd() < .12 ? 0 : (.1 + rnd() * .9) * (d === 0 || d === 6 ? .35 : 1) * 9.4; });
const top = Math.max(...tokens), topDay = new Date(Date.UTC(2026, 11, 4 + tokens.indexOf(top))).toLocaleString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const tokenChart = `<section class="cal tokens"><h3>${tokens.reduce((a, b) => a + b, 0).toFixed(0)}M tokens in the last 30 days</h3>
  <div class="bars">${tokens.map(n => `<b class="${n === top ? 'busiest' : n ? '' : 'none'}" style="height:${n / top * 100}%;--lvl:${n / top}"></b>`).join('')}</div>
  <footer><span>Dec 4</span><span>Busiest: ${topDay}, ${top.toFixed(1)}M</span><span>Today</span></footer></section>`;

// One agent's usage, the page Settings opens (.agent-dash in breeze.css), without the sky: 20 December to 2 January, in millions.
const used = [4.1, 6.8, 2.2, 5.9, 7.4, 8.1, 3.0, 1.2, 5.5, 8.8, 9.6, 6.3, 7.9, 4.6];
const sum = list => list.reduce((a, b) => a + b, 0), M = n => `${n.toFixed(1)}M`, week = sum(used.slice(7)), before = sum(used.slice(0, 7));
const dayName = i => new Date(Date.UTC(2026, 11, 20 + i)).toLocaleString('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const limit = (name, left, reset) => `<div class="limit"><p><span>${name} limit</span><b>${left}% left</b></p><div><i style="width:${left}%"></i></div><small>${reset}</small></div>`;
const usage = `<div class="tabs"><span class="on"><img src="${root}/assets/icons/claude.svg">Claude Code<small>Default</small></span><span><img class="codex" src="${root}/assets/icons/codex.svg">Codex</span><span><img src="${root}/assets/icons/gemini.svg">Gemini</span></div>
<div class="cards"><section><p class="big">${M(sum(used.slice(12)))}</p><p class="dim">tokens this month</p><p class="up">Up ${Math.round((week - before) / before * 100)}% from the week before</p>
  <dl><div><dt>Tool calls</dt><dd>4,218</dd></div><div><dt>Last used</dt><dd>12m ago</dd></div></dl>${limit('5-hour', 64, 'Resets in 2h 18m')}${limit('Weekly', 41, 'Resets Tue, 9:00 AM')}</section>
<section class="chart"><header><h3>Tokens per day</h3><span class="dim">${M(sum(used))} · ≈ $74.20 over 14 days</span><div class="years"><span>7d</span><span class="on">14d</span><span>30d</span></div></header>
  <div class="plot"><div class="y"><span>10M</span><span>5M</span><span>0</span></div><div class="bars">${used.map(n => `<b class="${n === Math.max(...used) ? 'busiest' : ''}" style="height:${n * 10}%;--lvl:${n / Math.max(...used)}"></b>`).join('')}</div></div>
  <div class="x">${used.map((_, i) => `<span>${i % 2 ? dayName(i) : ''}</span>`).join('')}</div>
  <p class="legend">${[['Total', M(sum(used))], ['Est. cost', '≈ $74.20'], ['Input', '6.1M'], ['Cache write', '9.8M'], ['Cache read', '62.9M'], ['Output', '2.6M']].map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('')}</p></section></div>`;
// A copied invite whose session is still open: today's card, in today's corner (.home-invite).
const invite = `<section class="invite"><span class="pic">S</span><div><b>Sofia wants to code with you</b><small>The invite you copied is still open</small></div><span class="x-btn">${I('Cancel01Icon', 18)}</span><div class="btns"><button>Not now</button><button class="go">Join</button></div></section>`;

const act = (icon, text, cls = '') => `<button class="${cls}">${I(icon)}<span>${text}</span></button>`;
const rec = (icon, name, where, cls = '') => `<button class="${cls}">${I(icon)}<span>${name}</span><small>${where}</small></button>`;
const html = (theme, state) => {
  const fresh = state.startsWith('empty'), early = fresh || state === 'opened' || state === 'tokens';
 const h = state === 'hover' ? 'hov' : ''; return `<!doctype html><html data-theme="${theme}"><meta charset="utf-8"><style>
@font-face{font-family:Unbounded;src:url(${root}/assets/fonts/Unbounded-500.woff2);font-weight:500}
@font-face{font-family:Instrument Sans;src:url(${root}/assets/fonts/InstrumentSans-Variable.woff2);font-weight:400 700}
:root{--quiet:#5c5c60;--busy:#fff;--ok:#22c55e;--sheet:#2a2a2c;--row:rgb(255 255 255/.1);--line:rgba(255,255,255,.12);--blue:#0a6cd8;--bg:#1d1d1f;--well:#2a2a2c;--pick:#48484b;--text:#f5f5f7;--text-2:#aaa;--ink:255,255,255;--c0:#2c2c2e;--c1:#0e4429;--c2:#006d32;--c3:#26a641;--c4:#39d353}
[data-theme=light]{--quiet:#cfcfd2;--busy:#1c1c1e;--ok:#126832;--sheet:#fff;--row:#ebebeb;--line:rgba(0,0,0,.1);--blue:#0a62c9;--bg:#fff;--well:#ebebeb;--pick:#fff;--text:#26231e;--text-2:#57514a;--ink:38,35,30;--c0:#ebedf0;--c1:#9be9a8;--c2:#40c463;--c3:#30a14e;--c4:#216e39}
*{box-sizing:border-box;margin:0}
body{width:100vw;height:100vh;background:var(--bg);color:var(--text);font:15px/22px "Instrument Sans";overflow:hidden}
svg{flex:none;display:block}
button{font:inherit;color:inherit;border:0;background:none}
.bar{display:flex;align-items:center;height:52px;padding:0 0 0 17px}
.bar img{height:26px;display:block}[data-theme=light] .bar img{filter:brightness(0)}
.switch{display:flex;gap:2px;margin-left:20px;padding:3px;border-radius:12px;corner-shape:squircle;background:var(--well);color:var(--text-2)}
.switch button{display:grid;place-items:center;width:44px;height:30px;padding:0;border-radius:9px;corner-shape:squircle}
.switch .on{background:var(--pick);color:var(--text)}
.update+.win{margin-left:0}
/* Nothing opened and no tokens used yet: only the start list, at the same left edge as the full page, with equal gaps to the top bar's switch (ends at 44px) and the gear (starts 40px from the bottom). */
.fresh{display:grid;align-content:center;height:calc(100vh - 84px);margin-top:-7px!important}
.fresh .top{display:block}.fresh .list{width:max-content}
/* Bigger only where the 235px gaps still fit, which takes a 900px tall window. */
@media (min-height:900px){.fresh .list{width:max-content;margin:0 0 0 -18px}.fresh .list button{gap:18px;height:56px;padding:0 18px;border-radius:15px;font-size:20px;line-height:28px}.fresh .list svg{width:26px;height:26px}.fresh .acts button:nth-child(odd):not(:first-child){margin-top:22px}}
.none-yet{line-height:40px;color:var(--text-2)}
.update{height:30px;margin:0 10px 0 auto;padding:2px 10px;border-radius:6px;background:var(--blue);color:#f5f5f7;font-size:14px;font-weight:600}
.win{display:flex;margin-left:auto;color:var(--text-2)}.win span{display:grid;place-items:center;width:46px;height:44px}
main{width:1000px;margin:120px auto 0}
.top{display:grid;grid-template-columns:272px 1fr;column-gap:40px}
.list{display:flex;flex-direction:column;margin-left:-12px}
.list button{display:flex;align-items:center;gap:13px;height:40px;padding:0 12px;text-align:left}
.list svg{color:var(--text-2)}
.acts button:nth-child(3),.acts button:nth-child(5){margin-top:18px}
h3{font-size:15px;line-height:40px;font-weight:600}
.list small{font-size:14px;color:var(--text-2)}
/* The name column is as wide as the longest name, so every location starts on the same line just after it. */
.recent .list{display:grid;grid-template-columns:auto minmax(0,max-content) minmax(0,1fr);margin-right:-12px}
.recent .list button{display:grid;grid-column:1/-1;grid-template-columns:subgrid;column-gap:0}
.recent .list svg{margin-right:13px}.recent .list small{margin-left:28px}
.recent .list :is(span,small){overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.gear{position:absolute;left:12px;bottom:12px;display:grid;place-items:center;width:34px;height:34px;padding:0}
.cal{margin-top:52px}
.cal header{display:flex;align-items:center;justify-content:space-between;padding-bottom:8px}
.years{display:flex;gap:2px;margin-right:-9px;font-size:14px;color:var(--text-2)}.years span{padding:3px 9px;border-radius:9px;corner-shape:squircle}.years .on{background:rgba(var(--ink),.09);color:var(--text)}
.graph{display:grid;grid-template-columns:2.4em repeat(53,minmax(5px,1fr));grid-template-rows:1.6em repeat(7,auto);gap:3px;font-size:13px;color:var(--text-2)}
.graph span{white-space:nowrap;line-height:1.25}.graph .wd{align-self:center;height:0;line-height:0}
.cal i{display:block;aspect-ratio:1;border-radius:2px;background:var(--c0);outline:1px solid rgba(var(--ink),.05);outline-offset:-1px}
.cal [data-l="1"]{background:var(--c1)}.cal [data-l="2"]{background:var(--c2)}.cal [data-l="3"]{background:var(--c3)}.cal [data-l="4"]{background:var(--c4)}
footer{display:flex;align-items:center;justify-content:space-between;margin-top:10px;font-size:13px;color:var(--text-2)}
.key{display:flex;align-items:center;gap:5px}.key i{width:12px}
/* The pointer on it: gray behind rows and buttons, brighter words on the switch, a blue line under a link. */
.list button{border-radius:11px;corner-shape:squircle}
.list .hov,.gear.hov{background:rgba(var(--ink),.06)}.list .hov svg{color:var(--text)}.gear{border-radius:8px}
.switch .hov{color:var(--text)}.update.hov{filter:brightness(1.12)}
.link{padding-bottom:2px}.link.hov{color:var(--text);background:linear-gradient(var(--blue),var(--blue)) 0 100%/100% 2px no-repeat}
.tokens h3{line-height:28px;padding-bottom:12px}
.bars{display:flex;align-items:flex-end;gap:6px;height:124px;box-shadow:inset 0 -1px rgba(var(--ink),.14)}
.bars b{flex:1;min-height:3px;border-radius:4px 4px 0 0;background:color-mix(in srgb,var(--busy) calc(var(--lvl)*100%),var(--quiet))}.bars .busiest{background:#005eff}.bars .none{border-radius:0;background:rgba(var(--ink),.14)}
html:not([data-theme=light]) .codex{content:url(${root}/assets/icons/codex_mono.svg);filter:invert(1)}
.tabs{display:flex;gap:8px;margin:0 0 32px -14px}.tabs>span{display:flex;align-items:center;gap:10px;height:40px;padding:0 14px;border-radius:13px;corner-shape:squircle;color:var(--text-2)}.tabs .on{background:rgba(var(--ink),.08);color:var(--text)}.tabs img{width:20px;height:20px;object-fit:contain}.tabs small{font-size:13px;color:var(--text-2)}
.cards{display:grid;grid-template-columns:320px minmax(0,1fr);gap:72px;font-variant-numeric:tabular-nums}
.big{font:500 64px/76px Unbounded;letter-spacing:-.035em}.dim{color:var(--text-2)}.up{margin-top:6px;color:var(--ok)}
dl{margin-top:24px}dl div{display:flex;justify-content:space-between;padding:8px 0 7px;border-bottom:1px solid var(--line)}dt{color:var(--text-2)}dd{margin:0}
.limit{margin-top:24px}.limit p{display:flex;justify-content:space-between}.limit b,.legend b{font-weight:600}.limit div{height:4px;margin:9px 0 6px;border-radius:9px;background:rgba(var(--ink),.16)}.limit i{display:block;height:100%;border-radius:9px;background:var(--text)}.limit small{font-size:13px;color:var(--text-2)}
.chart{display:flex;flex-direction:column}.chart header{display:flex;align-items:center;gap:16px;margin-bottom:24px;white-space:nowrap}.chart h3{line-height:28px}.chart header .dim{margin-left:auto;font-size:14px}
.plot{display:grid;grid-template-columns:32px 1fr;gap:10px;flex:1 0 240px}.plot .bars{height:100%}.y{position:relative;font-size:12px;line-height:1;color:var(--text-2)}.y span{position:absolute;right:0;transform:translateY(-50%)}.y span:nth-child(2){top:50%}.y span:nth-child(3){top:100%}
.x{display:flex;gap:6px;margin:10px 0 0 42px;font-size:12px;line-height:16px;color:var(--text-2)}.x span{flex:1;min-width:0;display:flex;justify-content:center;white-space:nowrap}
.legend{display:flex;flex-wrap:wrap;gap:4px 20px;margin:18px 0 0 42px;font-size:14px;color:var(--text-2)}.legend b{color:var(--text)}
.invite{position:absolute;right:17px;bottom:17px;display:grid;grid-template-columns:44px 1fr auto;align-items:center;gap:14px 12px;width:400px;padding:18px;border:1px solid var(--line);border-radius:24px;corner-shape:squircle;background:var(--sheet);line-height:20px;box-shadow:0 16px 40px rgb(0 0 0/.22)}
.invite b,.invite small{display:block}.invite small{font-size:14px;color:var(--text-2)}.pic{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;background:var(--row);font-weight:600}.x-btn{align-self:start;padding:4px;color:var(--text-2)}
.btns{display:flex;grid-column:1/-1;gap:8px}.btns button{flex:1;height:42px;border-radius:14px;corner-shape:squircle;background:var(--row);font-weight:600;font-size:14.5px}.btns .go{background:var(--text);color:var(--sheet)}
@media (max-width:1100px){main{width:auto;margin-inline:72px}.top{grid-template-columns:200px minmax(0,1fr)}.cards{grid-template-columns:232px minmax(0,1fr);gap:40px}.big{font-size:48px;line-height:60px}}
@media (max-height:760px){main{margin-top:20px}.cal{margin-top:28px}}
</style><body>
<div class="bar"><img src="${root}/assets/brand/BreezeCode.png">
  <div class="switch"><button class="${h}">${I('BubbleChatIcon', 20)}</button><button class="on">${I('SourceCodeIcon', 20)}</button></div>
  ${early ? '' : `<button class="update ${h}">Update</button>`}<div class="win"><span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 12H20"/></svg></span><span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="4" y="4" width="16" height="16" rx="2.7"/></svg></span><span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M4 4L20 20M20 4L4 20"/></svg></span></div></div>
<main class="${fresh ? 'fresh' : ''}">${state.startsWith('usage') ? usage : `<div class="top">
  <div class="list acts">${act('FileAddIcon', 'New file')}${act('File01Icon', 'Open file')}${act('FolderAddIcon', 'New folder')}${act('Folder01Icon', 'Open folder', h)}${act('GitBranchIcon', 'Clone repository')}${act('UserMultipleIcon', 'Join a session')}</div>
  ${fresh ? '' : `<section class="recent"><h3>Recent</h3>${state === 'tokens' ? '<p class="none-yet">Files and folders you open show up here</p>' : state === 'opened' ? `<div class="list">${rec('Folder01Icon', 'trail-notes', 'D:\\Projects')}${rec('File01Icon', 'todo.md', 'Documents')}</div>` : `<div class="list">${rec('Folder01Icon', 'BreezeCode', 'D:\\')}${rec('Folder01Icon', 'trail-notes', 'D:\\Projects', h)}${rec('File01Icon', 'server.ts', 'D:\\Projects\\relay\\src')}${state === 'small' ? rec('Folder01Icon', 'customer-dashboard-redesign', 'D:\\Projects\\clients\\northwind\\web\\2026\\apps') : rec('Folder01Icon', 'weather-app', 'D:\\Projects')}${rec('File01Icon', 'todo.md', 'Documents')}</div>`}</section>`}
</div>
${fresh || state === 'opened' ? '' : state === 'nogithub' || state === 'tokens' ? tokenChart : `<section class="cal"><header><h3 style="line-height:28px">${total.toLocaleString('en')} contributions in the last year</h3><div class="years"><span class="on">2027</span><span>2026</span><span>2025</span></div></header>
  <div class="graph">${months}<span class="wd" style="grid-area:3/1">Mon</span><span class="wd" style="grid-area:5/1">Wed</span><span class="wd" style="grid-area:7/1">Fri</span>${cells}</div>
  <footer><span class="link ${h}">View on GitHub</span><span class="key">Less${[0, 1, 2, 3, 4].map(l => `<i data-l="${l}"></i>`).join('')}More</span></footer></section>`}`}
</main>${state === 'join' ? invite : ''}<button class="gear ${h}"><svg width="23" height="23" viewBox="0 0 24 24">${gear}</svg></button></body></html>`; };

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'home-'));
const only = process.argv.slice(2);
await Promise.all(['home', 'hover', 'small', 'nogithub', 'join', 'empty', 'empty-small', 'empty-mid', 'opened', 'tokens', 'usage', 'usage-small'].filter(x => !only.length || only.includes(x)).flatMap(state => ['dark', 'light'].map(async theme => {
  const id = `${state}-${theme}`, src = path.join(tmp, `${id}.html`);
  fs.writeFileSync(src, html(theme, state));
  await promisify(execFile)('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--user-data-dir=${path.join(tmp, id)}`, '--allow-file-access-from-files', '--hide-scrollbars', '--force-device-scale-factor=2', `--window-size=${state.endsWith('small') ? '900,600' : state === 'empty-mid' ? '1440,820' : '1440,900'}`, '--virtual-time-budget=3000', `--screenshot=${path.join(here, `${id}.png`)}`, pathToFileURL(src).href], { timeout: 50_000 });
})));
