/* ================= Wellbeing: the break timer ================= */
// Settings → Wellbeing. A countdown sits in the search bar's pill (IDE and board). When it reaches zero the pill morphs
// into a pop-up in front of the window and everything behind it blurs lightly. Repeat restarts the timer each time you
// snooze it; One time stops it for good. The end time is saved, so a reload keeps counting (or is already due).
interface WellbeingState { on: boolean; minutes: number; repeat: boolean; endsAt: number | null }
const WB_KEY = 'breeze.wellbeing';
const WB_MIN = 1;
const WB_MAX = 240;
const WB_RING = 2 * Math.PI * 7;
const wb: WellbeingState = { on: false, minutes: 30, repeat: true, endsAt: null, ...store.get<Partial<WellbeingState>>(WB_KEY, {}) };
wb.minutes = Math.min(WB_MAX, Math.max(WB_MIN, Math.round(Number(wb.minutes)) || 30));
let wbTick = 0;
let wbCard: HTMLElement | null = null;
const wbSave = () => store.set(WB_KEY, wb);
const wbDue = () => wb.on && wb.endsAt !== null && wb.endsAt <= Date.now();
const wbLeft = () => Math.max(0, (wb.endsAt ?? 0) - Date.now());

function wbClock(ms: number): string {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}
const wbPills = () => Array.from(document.querySelectorAll<HTMLButtonElement>('.cmd-timer'));

// The pill in every search bar: a ring that drains, and the time left.
function wbPaint(): void {
  const left = wbLeft();
  const showing = wb.on && !wbCard;
  for (const p of wbPills()) {
    p.hidden = !showing;
    p.closest('.cmd-center')?.classList.toggle('has-timer', showing);
    if (!showing) continue;
    const time = p.querySelector<HTMLElement>('.cmd-timer-t')!;
    if (time.textContent !== wbClock(left)) time.textContent = wbClock(left);
    p.querySelector<SVGCircleElement>('.cmd-timer-ring')!.style.strokeDashoffset =
      String(WB_RING * (1 - Math.min(1, left / (wb.minutes * 60000))));
    p.title = 'Break timer. Click to stop it.';
  }
}
function wbLoop(): void {
  clearInterval(wbTick);
  wbTick = 0;
  if (!wb.on || wb.endsAt === null || wbCard) { wbPaint(); return; }
  wbPaint();
  if (wbDue()) { wbRing(); return; }
  wbTick = window.setInterval(() => { wbPaint(); if (wbDue()) { clearInterval(wbTick); wbTick = 0; wbRing(); } }, 1000);
}

function wbStart(): void {
  wb.on = true;
  wb.endsAt = Date.now() + wb.minutes * 60000;
  wbSave();
  wbLoop();
}
function wbStop(): void {
  wb.on = false;
  wb.endsAt = null;
  wbSave();
  wbCard?.remove();
  document.getElementById('wbScrim')?.remove();
  wbCard = null;
  wbLoop();
}
// Settings calls these.
function wbSetMinutes(n: number): void {
  wb.minutes = Math.min(WB_MAX, Math.max(WB_MIN, Math.round(n) || wb.minutes));
  if (wb.on && !wbDue()) wb.endsAt = Date.now() + wb.minutes * 60000;
  wbSave();
  wbLoop();
}
function wbSetRepeat(repeat: boolean): void { wb.repeat = repeat; wbSave(); }

// Time's up: the search bar grows into a card in the middle of the window, and the rest blurs.
function wbRing(): void {
  if (wbCard || !wbDue()) return;
  sfx.play('ping');
  const from = (wbPills().map(p => p.closest<HTMLElement>('.cmd-box')).find(b => b && b.offsetParent) ?? null)?.getBoundingClientRect();
  const scrim = document.createElement('div');
  scrim.id = 'wbScrim';
  scrim.className = 'wb-scrim';
  const card = document.createElement('div');
  card.className = 'wb-card';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-label', 'Break time');
  card.innerHTML = `<div class="wb-in">
    <div class="wb-ico">${svgIcon('timer', 26)}</div>
    <h3>Time for a break</h3>
    <p>${wb.minutes} minutes are up. Stand up, stretch, look away from the screen.</p>
    <div class="wb-btns">
      <button class="btn" data-wb="stop">${wb.repeat ? 'Stop timer' : 'Done'}</button>
      ${wb.repeat ? `<button class="btn btn-primary" data-wb="snooze">Snooze</button>` : ''}
    </div></div>`;
  document.body.append(scrim, card);
  wbCard = card;
  wbPaint();
  const end = card.getBoundingClientRect();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches || !from;
  if (!calm && from) {
    scrim.animate({ opacity: [0, 1] }, { duration: 320, easing: 'ease-out' });
    const css = (r: DOMRect, radius: string) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: radius, transform: 'none' });
    card.animate([css(from, '14px'), css(end, '22px')], { duration: 560, easing: SPRING, fill: 'none' });
    card.querySelector('.wb-in')!.animate({ opacity: [0, 0, 1], transform: ['scale(.94)', 'scale(.94)', 'none'] }, { duration: 560, easing: 'ease-out' });
  }
  const done = (snooze: boolean) => {
    document.removeEventListener('keydown', key, true);
    const out = (calm ? [] : [scrim.animate({ opacity: [1, 0] }, { duration: 200 }), card.animate({ opacity: [1, 0], transform: ['translate(-50%, -50%)', 'translate(-50%, -50%) scale(.96)'] }, { duration: 200 })]);
    setTimeout(() => {
      scrim.remove(); card.remove(); wbCard = null;
      if (snooze && wb.repeat) wbStart(); else wbStop();
    }, out.length ? 190 : 0);
  };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(true); } };
  document.addEventListener('keydown', key, true);
  card.querySelectorAll<HTMLElement>('[data-wb]').forEach(b => b.onclick = () => done(b.dataset.wb === 'snooze'));
  (card.querySelector<HTMLElement>('.btn-primary') ?? card.querySelector<HTMLElement>('button'))?.focus();
}

// Settings → Wellbeing.
const wbHint = () => (wb.on
  ? (wbDue() ? 'Break time.' : `Running: ${wbClock(wbLeft())} left.`)
  : 'Off.');
function wellbeingSettingsHtml(): string {
  return `<h4>Wellbeing</h4>
    <h5>Break timer</h5>
    ${settingRow('Break timer', `A countdown in the search bar. When it ends, a pop-up reminds you to take a break. ${wbHint()}`,
      `<button class="btn btn-sm" id="sWbToggle">${wb.on ? 'Stop' : 'Start'}</button>`)}
    ${settingRow('Every', 'Minutes between breaks.',
      `<div class="set-code">${segHtml('sWbPresets', [['20', '20'], ['30', '30'], ['45', '45'], ['60', '60']], String(wb.minutes))}<input class="input wb-min" id="sWbMin" type="number" min="${WB_MIN}" max="${WB_MAX}" value="${wb.minutes}" aria-label="Minutes between breaks"></div>`)}
    ${settingRow('When it ends', 'Repeat: snoozing the pop-up starts the timer again. One time: it stops.',
      segHtml('sWbMode', [['repeat', 'Repeat'], ['once', 'One time']], wb.repeat ? 'repeat' : 'once'))}`;
}

// Each search bar gets its pill.
for (const head of Array.from(document.querySelectorAll<HTMLElement>('.cmd-head'))) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cmd-timer';
  b.hidden = true;
  b.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" class="cmd-timer-track"/><circle cx="9" cy="9" r="7" class="cmd-timer-ring" stroke-dasharray="${WB_RING}" transform="rotate(-90 9 9)"/></svg><span class="cmd-timer-t"></span>`;
  b.onclick = e => { e.stopPropagation(); wbStop(); refreshSettings(); toast('Break timer stopped'); };
  head.append(b);
}
wbLoop();
