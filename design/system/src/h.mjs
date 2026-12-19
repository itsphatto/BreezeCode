// Small builders for the previews, so every card is made from the same parts.
export const cards = [];
/** covers: inventory sections, as '12.1' or ranges '12.1-12.5'. */
export const card = (name, group, height, guide, covers, html, width) => cards.push({ name, group, height, guide, covers, html, width });
/** A name in AGENTS draws that agent's mark in place of an icon. */
const AGENTS = ['claude', 'codex', 'gemini', 'google', 'github'];
export const i = n => AGENTS.includes(n) ? mark(n) : `<span class="ico" data-i="${n}"></span>`;
export const b = (t, c = '', ic = '') => `<button class="btn ${c}">${ic && i(ic)}${t}</button>`;
export const ib = (ic, label, c = '', a = '') => `<button class="ib ${c}" aria-label="${label}" ${a}>${i(ic)}</button>`;
export const sw = (label, on, off) => `<button class="switch" role="switch" aria-checked="${!!on}" aria-label="${label}" ${off ? 'disabled' : ''}><i></i></button>`;
export const tag = (t, c = '') => `<span class="tag ${c}">${t}</span>`;
export const row = (label, { ic, pre = '', end = '', tail = '', sel, sub, pad, cls = '', a = '' } = {}) =>
  `<button class="row ${sub ? 'two' : ''} ${cls}" ${sel === undefined ? '' : `role="option" aria-selected="${!!sel}"`} ${pad ? `style="padding-left:${8 + pad * 20}px"` : ''} ${a}>${ic ? i(ic) : ''}${pre}<span class="grow ${sub ? '' : 'clip'}">${label}${sub ? `<small>${sub}</small>` : ''}</span>${tail}${end ? `<span class="end">${end}</span>` : ''}</button>`;
export const list = (rows, label) => `<div class="list" ${label ? `role="listbox" aria-label="${label}"` : ''}>${rows.join('')}</div>`;
export const set = (t, ctl, hint = '', off) => `<div class="set ${off ? 'off' : ''}"><span class="grow">${t}${hint ? `<small>${hint}</small>` : ''}</span>${ctl}</div>`;
export const dd = (val, opts, label, cls = 'input') => `<div class="dd"><button class="${cls}" data-pop aria-expanded="false" aria-label="${label}"><span data-val>${val}</span>${i('chevronDown')}</button><div class="pop">${list(opts.map(o => row(o, { sel: o === val })), label)}</div></div>`;
export const seg = (opts, on = 0, label = 'Choice') => `<div class="seg" role="group" aria-label="${label}">${opts.map((o, n) => `<button aria-pressed="${n === on}">${o}</button>`).join('')}</div>`;
export const tabs = (opts, on = 0, label = 'Tabs', ids) => `<div class="tabs" role="tablist" aria-label="${label}">${opts.map((o, n) => `<button role="tab" aria-selected="${n === on}" ${ids ? `data-tab="${ids[n]}"` : ''}>${o}</button>`).join('')}</div>`;
export const mark = m => `<span class="mark ${m}"></span>`;
export const who = (m, n, small = '') => `<div class="who">${mark(m)}${n}${small && ` <small>${small}</small>`}</div>`;
export const meter = (p, c = '') => `<div class="meter ${c}" role="meter" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="Used"><i style="width:${p}%"></i></div>`;
export const input = (v = '', ph = '', a = '') => `<input class="input" value="${v}" placeholder="${ph}" aria-label="${ph || v}" ${a}>`;
export const check = (t, on, round) => `<label class="pick"><input type="${round ? 'radio' : 'checkbox'}" ${round ? `name="${round}"` : ''} ${on ? 'checked' : ''}><span class="box ${round ? 'round' : ''}">${round ? '<b></b>' : i('check')}</span>${t}</label>`;
export const range = (v, { min = 0, max = 100, unit = '', steps } = {}, label = 'Level') => `<div class="range"><input type="range" aria-label="${label}" min="${min}" max="${steps ? steps.length - 1 : max}" value="${v}" ${steps ? `data-steps="${steps.join('|')}"` : `data-unit="${unit}"`}><output></output></div>`;
/** Code: '!k:const' style marks are too clever; write <K>…</K> K keyword, S text, F name, N number, C comment. */
export const hl = t => t.replace(/<(\/?)([KSFNC])>/g, (_, end, c) => end ? '</i>' : `<i class="${c.toLowerCase()}">`);
export const code = (lines, from = 1) => { let n = from - 1; return `<div class="code" tabindex="0">${lines.map(l => { const [c, t] = Array.isArray(l) ? l : ['', l]; return `<div class="${c}" data-n="${/\bd\b/.test(c) ? '' : ++n}"><span>${hl(t) || ' '}</span></div>`; }).join('')}</div>`; };
export const pop = (inner, w) => `<div class="pop still open" ${w ? `style="width:${w}px;max-width:100%"` : ''}>${inner}</div>`;
export const dlg = (title, body, acts = '', w = 420) => `<div class="dlg still" role="dialog" aria-label="${title}" style="width:${w}px"><h2 class="t-dialog">${title}</h2><div style="margin-top:10px">${body}</div>${acts && `<div class="acts">${acts}</div>`}</div>`;
export const FORM = ['<K>const</K> <F>button</F> = form.querySelector(<S>"button"</S>);', '', '<K>async function</K> <F>submit</F>(event) {', '  event.preventDefault();', ['a', '  button.disabled = <K>true</K>;'], ['d', '  <K>await</K> send(form);'], ['a', '  <K>try</K> { <K>await</K> send(form); }'], ['a', '  <K>finally</K> { button.disabled = <K>false</K>; }'], '}'];
export const prompt = ({ text = '', hint = 'Describe a change', model = 'Opus 5.5', stop } = {}) => `<div class="prompt"><textarea rows="1" aria-label="Message" placeholder="${hint}">${text}</textarea><div class="tools">${ib('plus', 'Add', 'sm')}<button class="btn quiet sm">${i('shield')}Ask first</button><span class="grow"></span><button class="btn quiet sm">${model}${i('chevronDown')}</button>${ib('mic', 'Voice typing', 'sm')}${stop ? ib('stop', 'Stop', 'sm', 'aria-pressed="true"') : ib('arrowUp', 'Send', 'sm blue', text ? '' : 'disabled')}</div></div>`;
export const winbtns = (a = 'class="winbtns"') => `<span ${a}>${ib('winMinimize', 'Minimize', 'sm')}${ib('winMaximize', 'Maximize', 'sm')}${ib('winClose', 'Close', 'sm')}</span>`;
export const title = (extra = '') => `<div class="titlebar"><span class="mark breeze"></span><button class="btn quiet sm">Menu ${i('chevronDown')}</button>${ib('arrowLeft', 'Back', 'sm')}${ib('arrowRight', 'Forward', 'sm', 'disabled')}<div class="find"><label class="input">${i('search')}<input placeholder="Search my-website" aria-label="Search files and commands"><span class="t-small">Ctrl+P</span></label></div>${extra}<button class="btn quiet sm">${i('share')}Share</button>${ib('panelRight', 'Panel beside the chat', 'sm', 'aria-pressed="true" data-toggle')}<span class="person">MK</span>${winbtns()}</div>`;
export const rail = (on = 'Chats') => `<nav class="rail" aria-label="Main" data-one>${[['claude', 'Chats'], ['files', 'Files'], ['gitBranch', 'Changes'], ['layoutGrid', 'Board']].map(([ic, n]) => `<button class="ib" aria-label="${n}" ${n === on ? 'aria-current="true"' : ''}>${i(ic)}${n === 'Changes' ? '<b>3</b>' : ''}</button>`).join('')}<span class="grow"></span>${ib('gear', 'Settings')}</nav>`;
export const status = (right = '<button>Line 5, column 3</button><button>TypeScript</button>') => `<div class="statusline"><button>${i('gitBranch')}main</button><button>No problems</button><span class="grow"></span>${right}</div>`;
