// Draws every mockup to out/clone-NN.png and out/join-NN.png, then sheets of ten. Usage: node build.mjs [clone-07 join-12 ...]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { css } from './kit.mjs';
import clone from './clone.mjs';
import join from './join.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), out = path.join(here, 'out');
const root = pathToFileURL(path.join(here, '../..')).href;
fs.mkdirSync(out, { recursive: true });
const all = [['clone', clone], ['join', join]].flatMap(([k, list]) => {
  if (list.length !== 50 || new Set(list.map(x => x[0])).size !== 50) throw new Error(`${k}: want 50 different ideas, got ${list.length}`);
  return list.map(([name, draw], i) => ({ id: `${k}-${String(i + 1).padStart(2, '0')}`, kind: k, n: i + 1, name, html: draw(root) }));
});
const only = process.argv.slice(2), todo = only.length ? all.filter(m => only.includes(m.id)) : all;

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mock-'));
// One Chrome per worker: a tab behind another one never finishes its screenshot.
const PORTS = [9555, 9556, 9557];
const chromes = PORTS.map(p => spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${p}`, `--user-data-dir=${path.join(profile, String(p))}`, '--allow-file-access-from-files', '--hide-scrollbars', '--no-first-run', 'about:blank'], { stdio: 'ignore' }));
setTimeout(() => { console.error('Took too long, stopped'); chromes.forEach(c => c.kill()); process.exit(1); }, 90_000).unref();
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function tab(port) {
  for (let i = 0; i < 40; i++) {
    try {
      const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
      const ws = new WebSocket(t.webSocketDebuggerUrl), waits = new Map();
      await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
      let id = 0;
      ws.onmessage = m => { const d = JSON.parse(m.data); waits.get(d.id)?.(d); };
      return (method, params = {}) => new Promise(r => { const n = ++id; waits.set(n, d => { waits.delete(n); r(d.result); }); ws.send(JSON.stringify({ id: n, method, params })); });
    } catch { await sleep(200); }
  }
  throw new Error('Chrome did not start');
}
async function shoot(send, html, w, h, file, scale, check) {
  const src = path.join(profile, `${path.basename(file)}.html`);
  fs.writeFileSync(src, `<!doctype html><meta charset="utf-8"><style>${css(root)}</style>${html}`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false });
  await send('Page.navigate', { url: pathToFileURL(src).href });
  const r = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async () => {
    while (document.readyState !== 'complete' || location.href === 'about:blank') await new Promise(r => setTimeout(r, 20));
    await document.fonts.ready; await Promise.all([...document.images].map(i => i.decode()));
    if (!${!!check}) return [];
    const bad = [], box = document.querySelector('.fr').getBoundingClientRect();
    // Words cut off by their own box, past the window or past the sky they sit on.
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const n = walk.currentNode; if (!n.data.trim() || n.parentElement.closest('style')) continue;
      const g = document.createRange(); g.selectNodeContents(n); const b = g.getBoundingClientRect();
      const over = (o, why) => { if (b.left < o.left - 1 || b.right > o.right + 1 || b.top < o.top - 1 || b.bottom > o.bottom + 1) bad.push(why + ': ' + n.data.trim().slice(0, 40)); };
      over(box, 'window');
      for (const s of ['.sky', '.card', '.b', '.f', '.glass']) { const o = n.parentElement.closest(s); if (o) over(o.getBoundingClientRect(), s); }
    }
    return [...new Set(bad)];
  })()` });
  if (r.exceptionDetails) throw new Error(`${file}: ${JSON.stringify(r.exceptionDetails).slice(0, 300)}`);
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  // Windows can hold a file for a moment (virus scan, a program watching the folder).
  for (let i = 0; ; i++) { try { fs.writeFileSync(path.join(out, file), Buffer.from(shot.data, 'base64')); break; } catch (e) { if (i > 20) throw e; await sleep(150); } }
  return r.result.value;
}
const pool = async (jobs, run) => { const q = [...jobs]; await Promise.all(PORTS.map(async p => { const send = await tab(p); await send('Page.bringToFront'); for (let j; (j = q.shift());) await run(send, j); })); };
try {
  let faults = 0;
  await pool(todo, async (send, m) => { for (const b of await shoot(send, m.html, 1280, 720, `${m.id}.png`, 1, true)) { faults++; console.log(m.id, b); } });
  const sheets = ['clone', 'join'].flatMap(k => [0, 1, 2, 3, 4].map(s => ({ k, s, ms: all.filter(m => m.kind === k).slice(s * 10, s * 10 + 10) })));
  const W = 1000, H = W * 720 / 1280;
  await pool(sheets, (send, { k, s, ms }) => shoot(send, `<div style="background:#f1f1f3;padding:36px;display:grid;grid-template-columns:repeat(2,${W}px);gap:34px 36px">${ms.map(m => `<div><div class="h" style="gap:14px;height:50px"><span class="t s">${k === 'clone' ? 'C' : 'J'}${m.n}</span><span style="font-size:20px" class="b7">${m.name}</span></div><img src="${pathToFileURL(path.join(out, `${m.id}.png`)).href}" style="display:block;width:${W}px;height:${H}px;border-radius:14px"></div>`).join('')}</div>`, W * 2 + 108, Math.round((H + 50) * 5 + 34 * 4 + 72), `${k}-sheet-${s + 1}.png`, 1));
  console.log(`${todo.length} mockups, ${sheets.length} sheets, ${faults} faults`);
} finally {
  chromes.forEach(c => c.kill());
}
