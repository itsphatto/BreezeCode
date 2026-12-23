// The parts every mockup shares: Breeze's Home (title bar, sky, chats, tokens) and its buttons, fields and rows.
import * as Huge from '@hugeicons/core-free-icons';

const NAMES = {
  branch: 'GitBranchIcon', users: 'UserMultipleIcon', folder: 'Folder01Icon', file: 'File01Icon', filePlus: 'FileAddIcon', folderPlus: 'FolderAddIcon',
  gear: 'Settings01Icon', search: 'Search01Icon', plus: 'PlusSignIcon', mic: 'Mic01Icon', down: 'ArrowDown01Icon', up: 'ArrowUp02Icon', right: 'ArrowRight02Icon',
  left: 'ArrowLeft02Icon', next: 'ArrowRight01Icon', x: 'Cancel01Icon', tick: 'Tick02Icon', github: 'GithubIcon', link: 'Link01Icon', lock: 'SquareLock02Icon',
  star: 'StarIcon', eye: 'ViewIcon', pencil: 'PencilEdit02Icon', copy: 'Copy01Icon', alert: 'Alert02Icon', download: 'Download04Icon', clock: 'Clock01Icon',
  laptop: 'LaptopIcon', cursor: 'Cursor01Icon', puzzle: 'PuzzleIcon', brain: 'BrainIcon', code: 'SourceCodeIcon', book: 'BookOpen01Icon', user: 'UserIcon', door: 'Door01Icon',
};
export const I = (n, s = 18) => {
  const icon = Huge[NAMES[n]];
  if (!icon) throw new Error(`no icon ${n}`);
  const kebab = k => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none">${icon.map(([t, a]) => `<${t} ${Object.entries(a).filter(([k]) => k !== 'key').map(([k, v]) => `${kebab(k)}="${v}"`).join(' ')}/>`).join('')}</svg>`;
};
export const css = root => `
@font-face{font-family:Unbounded;src:url(${root}/assets/fonts/Unbounded-500.woff2);font-weight:500}
@font-face{font-family:Instrument Sans;src:url(${root}/assets/fonts/InstrumentSans-Variable.woff2);font-weight:400 700}
@font-face{font-family:Google Sans Code;src:url(${root}/assets/fonts/GoogleSansCode-Latin.woff2)}
*{box-sizing:border-box;margin:0}
body{background:#d9d9dc;font:15px/22px "Instrument Sans";color:#161616}
.fr{position:relative;width:1280px;height:720px;background:#fff;overflow:hidden}
.fr svg{flex:none;display:block}
.bar{position:absolute;inset:0 0 auto;height:48px;display:flex;align-items:center;gap:16px;padding:0 17px}
.bar img{height:26px;margin-right:auto;filter:brightness(0)}.bar .me{width:28px;height:28px;font-size:11px}
.win{display:flex;gap:30px;margin-left:14px}
.sky{position:absolute;left:17px;right:17px;top:49px;border-radius:36px;corner-shape:squircle;background:#4a6cff url(SKYURL) center/cover;color:#fff;display:grid;place-content:center;justify-items:center;text-align:center;padding:24px;overflow:hidden}
.low{position:absolute;left:17px;right:17px;bottom:0}
.t{font:500 40px/54px Unbounded;letter-spacing:-.035em}.t.s{font-size:24px;line-height:34px}.t.m{font-size:32px;line-height:44px}.t.x{font-size:76px;line-height:90px}
.l{font-size:15.5px;line-height:23px}.sm{font-size:13.5px;line-height:20px}.gr{color:#636363}.b7{font-weight:600}
.mono{font-family:"Google Sans Code";letter-spacing:-.01em}
.h{display:flex;align-items:center;gap:10px}.v{display:flex;flex-direction:column;gap:10px}.g1{flex:1;min-width:0}.c{justify-content:center}.sb{justify-content:space-between}.lt{text-align:left}
.b{display:inline-flex;align-items:center;justify-content:center;gap:9px;height:42px;padding:0 16px;border:0;border-radius:14px;corner-shape:squircle;font:600 14.5px/20px "Instrument Sans";white-space:nowrap;color:#161616;background:#fff}
.b.k{background:#161616;color:#fff}.b.u{background:#005eff;color:#fff}.b.n{background:#efefef}.b.d{background:rgb(18 16 40/.34);color:#fff}.b.q{background:none;padding:0 8px}.sky .b.q{color:#fff}.b.sq{width:42px;padding:0}.b.lg{height:52px;padding:0 24px;font-size:16px;border-radius:17px}.b.sl{height:34px;border-radius:11px;padding:0 13px;font-size:13.5px}
.f{display:flex;align-items:center;gap:12px;height:58px;padding:0 8px 0 18px;border-radius:19px;corner-shape:squircle;background:rgb(255 255 255/.88);color:#161616;text-align:left;font-size:16.5px}
.f.p{background:#fff;border:1.5px solid #d0d0d0;height:48px;border-radius:15px;font-size:15px;padding-left:14px}.f.on{border-color:#858585}.f .ph{color:#555}.f.dk{background:rgb(18 16 40/.5);color:#fff}.f.dk .ph{color:#e4e4f4}
.car{display:inline-block;width:2px;height:1.15em;background:currentColor;vertical-align:-.2em;margin-left:2px}
.card{background:#fff;color:#161616;border-radius:26px;corner-shape:squircle;padding:22px;text-align:left}
.glass{background:rgb(18 16 40/.42);color:#fff;border-radius:24px;corner-shape:squircle;padding:14px;text-align:left}
.r{display:flex;align-items:center;gap:12px;min-height:46px;padding:6px 12px;border-radius:13px;corner-shape:squircle;text-align:left}.r.on{background:#efefef}.glass .r.on{background:rgb(255 255 255/.2)}
.av{display:inline-grid;place-items:center;width:36px;height:36px;border-radius:50%;color:#fff;font:600 13px/1 "Instrument Sans";flex:none}
.sh{box-shadow:0 24px 70px rgb(10 10 30/.24),0 2px 8px rgb(10 10 30/.08)}
.veil{position:absolute;inset:0;background:rgb(255 255 255/.42);backdrop-filter:blur(16px)}
.over{position:absolute;inset:0;display:grid;place-items:center}
.tag{font-size:12.5px;line-height:18px;font-weight:600;padding:3px 8px;border-radius:7px;corner-shape:squircle;background:#efefef;color:#3c3c3c;white-space:nowrap}
.seg{display:inline-flex;padding:4px;gap:2px;border-radius:14px;corner-shape:squircle;background:#efefef}.seg span{padding:6px 15px;border-radius:10px;corner-shape:squircle;font-weight:600;font-size:14px;color:#505050}.seg .on{background:#fff;color:#161616}.sky .seg{background:rgb(18 16 40/.34)}.sky .seg span{color:#fff}.sky .seg .on{background:#fff;color:#161616}
.mt{height:6px;border-radius:4px;background:#e0e0e0;overflow:hidden}.mt i{display:block;height:100%;background:#161616;border-radius:4px}.sky .mt{background:rgb(255 255 255/.3)}.sky .mt i{background:#fff}
.gl{display:grid;gap:12px}
.err{background:#fdeceb;color:#8f1d14}
.sky>.v{align-items:center}.sky .card .b.q{color:#161616}.t.x .car{width:.05em;margin-left:.06em;border-radius:3px}.lt .mono,.mono.lt{white-space:pre}
.un{border-bottom:3px solid rgb(255 255 255/.75);padding:0 6px 2px}
`.replaceAll('SKYURL', `${root}/assets/brand/LaunchSky.webp`);

export const AV = { Ploy: '#c2410c', Arthit: '#0f766e', Jun: '#6d28d9', Sofia: '#be185d', Mina: '#1f2937', Ben: '#1d4ed8' };
export const av = (n, s = 36) => `<span class="av" style="background:${AV[n]};width:${s}px;height:${s}px;font-size:${Math.round(s * .38)}px">${n[0]}</span>`;
export const avs = (ns, s = 28) => `<span class="h" style="gap:0">${ns.map((n, i) => `<span style="margin-left:${i ? -8 : 0}px;border-radius:50%;border:2px solid #fff;display:flex">${av(n, s)}</span>`).join('')}</span>`;
export const B = (text, cls = '', icon = '', st = '') => `<span class="b ${cls}" style="${st}">${icon ? I(icon) : ''}${text ? `<span>${text}</span>` : ''}</span>`;
export const car = '<i class="car"></i>';
export const F = (text, { ic = 'link', btn = '', cls = '', ph = false, w = '', st = '' } = {}) =>
  `<div class="f ${cls}" style="${w ? `width:${w}px;` : ''}${st}">${ic ? I(ic, 19) : ''}<span class="g1" style="white-space:nowrap;overflow:hidden">${ph ? `${car} <span class="ph">${text}</span>` : `${text}${car}`}</span>${btn}</div>`;
export const T = (t, cls = '') => `<div class="t ${cls}">${t}</div>`;
export const L = (t, cls = '') => `<div class="l ${cls}">${t}</div>`;
export const V = (gap, ...x) => `<div class="v" style="gap:${gap}px">${x.join('')}</div>`;
export const R = (gap, ...x) => `<div class="h" style="gap:${gap}px">${x.join('')}</div>`;
export const box = (w, html, st = '') => `<div style="width:${w}px;${st}">${html}</div>`;
export const row = (lead, title, sub, end = '', on = false) => `<div class="r ${on ? 'on' : ''}">${lead}<div class="g1"><div class="b7">${title}</div>${sub ? `<div class="sm" style="opacity:.78">${sub}</div>` : ''}</div>${end}</div>`;

const STARTS = [['folder', 'Open folder'], ['file', 'Open file'], ['filePlus', 'New file'], ['folderPlus', 'New folder'], ['branch', 'Clone a repository'], ['users', 'Join a session']];
export const starts = (swap = {}) => `<div class="h" style="gap:6px;margin-top:10px">${STARTS.map(([i, t], k) => swap[k] ?? B(t, '', i, 'flex:1 1 auto;padding:0 10px')).join('')}</div>`;
export const ask = (text = 'What should we build?', foot = '') => `<div class="lt" style="background:rgb(255 255 255/.82);color:#161616;border-radius:20px;corner-shape:squircle;padding:14px 16px 10px"><div style="min-height:44px;color:${foot ? '#161616' : '#555'}">${text}</div>${foot || `<div class="h">${I('plus', 17)}<span class="g1"></span><span class="b7">Claude</span><span class="gr">Opus</span>${I('mic', 17)}${I('up', 17)}</div>`}</div>`;
export const chips = (extra = '') => `<div class="h" style="gap:6px;margin-top:12px">${extra}${['field-notes', 'night-bus', 'portfolio'].map(n => B(n, 'd sl', 'folder')).join('')}</div>`;
export const homeSky = ({ title = 'Welcome back Mina', lead = 'Pick up where you left off, or start something new.', a = ask(), s = starts(), c = chips() } = {}) =>
  box(860, `<div style="text-align:center;margin-bottom:16px">${L(lead)}${T(title)}</div>${a}${s}${c}`);
const bars = [6, 40, 36, 100, 48, 70, 58, 26, 4, 4, 8, 88, 52, 34, 8, 12, 16, 20, 14, 4, 4, 30, 6, 12, 74];
export const at = (st, html) => `<div style="position:absolute;${st}">${html}</div>`;
export const low = `<div class="h" style="align-items:flex-start;gap:60px;padding-top:18px;height:283px"><div class="g1"><div class="b7" style="margin-bottom:8px">Open chats</div>${[['Fix the login redirect', 'night-bus', '4 min ago'], ['Draw the empty state', 'portfolio', '1 hour ago'], ['Write tests for the parser', 'field-notes', 'Yesterday']].map(([a, b, c]) => `<div class="h" style="height:44px"><span class="b7" style="font-weight:500">${a}</span><span class="gr sm">${b}</span><span class="g1"></span><span class="gr sm">${c}</span></div>`).join('')}</div><div class="g1"><div class="b7" style="margin-bottom:10px">2.1B tokens in the last 30 days</div><div class="h" style="align-items:flex-end;gap:7px;height:110px">${bars.map(b => `<i style="flex:1;height:${b}%;border-radius:4px;background:${b === 100 ? '#005eff' : b > 60 ? '#5c5c5c' : b > 20 ? '#a2a2a2' : '#d6d6d6'}"></i>`).join('')}</div></div></div>${at('left:0;right:0;bottom:18px', `<div class="h" style="gap:26px"><span class="h b7">${I('puzzle', 19)}Tools</span><span class="h b7">${I('brain', 19)}Second brain</span><span class="g1"></span><span class="sm gr">© 2026 Breeze Code</span></div>`)}`;
// One mockup: h = how tall the sky is; below = what sits under it; over = something in front of the blurred page.
export const page = ({ h = 388, sky = homeSky(), below = low, over = '', veil = true, st = '' }) => root => `<div class="fr"><div class="bar"><img src="${root}/assets/brand/BreezeCode.png" alt="">${I('gear', 21)}<span class="av me" style="background:${AV.Mina}">M</span><span class="win"><svg width="13" height="13" viewBox="0 0 13 13" stroke="#161616" fill="none"><path d="M0 6.5h13"/></svg><svg width="13" height="13" viewBox="0 0 13 13" stroke="#161616" fill="none"><rect x="1" y="1" width="11" height="11" rx="2"/></svg><svg width="13" height="13" viewBox="0 0 13 13" stroke="#161616" fill="none"><path d="m1 1 11 11M12 1 1 12"/></svg></span></div><div class="sky" style="height:${h}px;${st}">${sky}</div>${h < 600 ? `<div class="low" style="top:${49 + h}px">${below}</div>` : ''}${over ? `${veil ? '<div class="veil"></div>' : ''}${over}` : ''}</div>`;
export const FULL = 654;
export const mid = html => `<div class="over">${html}</div>`;
