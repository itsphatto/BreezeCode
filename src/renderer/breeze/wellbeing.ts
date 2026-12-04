/* ================= Wellbeing: the break timer ================= */
// Settings → Wellbeing. A countdown sits in the search bar's pill (IDE and board). When it reaches zero the pill opens
// out like the search does, but holds the pet, a message and Snooze / Stop, while everything behind it blurs lightly.
// Snooze asks again in a few minutes. Stop ends this break: on Repeat the next round starts, on One time the timer is off.
// The end time is saved, so a reload keeps counting (or is already due).
interface WellbeingState { on: boolean; seconds: number; repeat: boolean; endsAt: number | null; span: number }
const WB_KEY = 'breeze.wellbeing';
const WB_MAX_MIN = 180;
const WB_SNOOZE = 5 * 60;
const WB_RING = 2 * Math.PI * 7;
const WB_MESSAGES = [
  'Take a break', 'Stand up and stretch', 'Look at something far away', 'Drink some water', 'Roll your shoulders',
  'Rest your eyes for a minute', 'Take a short walk', 'Breathe in slowly, then out', 'Unclench your jaw',
  'Get some fresh air', 'Stretch your wrists', 'Check your posture', 'Blink a few times', 'Grab a snack',
  'Step away from the screen', 'The bug will still be there', 'Shake out your hands', 'Look out a window',
  'Refill your water', 'Give your brain a breather',
];
const wbSaved = store.get<Partial<WellbeingState> & { minutes?: number }>(WB_KEY, {});
const wb: WellbeingState = {
  on: !!wbSaved.on, repeat: wbSaved.repeat ?? true, endsAt: wbSaved.endsAt ?? null,
  seconds: wbSaved.seconds ?? (wbSaved.minutes ?? 30) * 60, span: wbSaved.span ?? 0,
};
wb.seconds = Math.min(WB_MAX_MIN * 60 + 59, Math.max(5, Math.round(Number(wb.seconds)) || 1800));
let wbTick = 0;
let wbOpen: { center: HTMLElement; pet: PetHandle | null; close(): void } | null = null;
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
  const showing = wb.on && !wbOpen;
  for (const p of wbPills()) {
    p.hidden = !showing;
    p.closest('.cmd-center')?.classList.toggle('has-timer', showing);
    if (!showing) continue;
    const time = p.querySelector<HTMLElement>('.cmd-timer-t')!;
    if (time.textContent !== wbClock(left)) time.textContent = wbClock(left);
    p.querySelector<SVGCircleElement>('.cmd-timer-ring')!.style.strokeDashoffset =
      String(WB_RING * (1 - Math.min(1, left / ((wb.span || wb.seconds) * 1000))));
  }
}
function wbLoop(): void {
  clearInterval(wbTick);
  wbTick = 0;
  wbPaint();
  if (!wb.on || wb.endsAt === null || wbOpen) return;
  if (wbDue()) { wbRing(); return; }
  wbTick = window.setInterval(() => { wbPaint(); if (wbDue()) { clearInterval(wbTick); wbTick = 0; wbRing(); } }, 1000);
}

function wbRun(seconds: number): void {
  wb.on = true;
  wb.span = seconds;
  wb.endsAt = Date.now() + seconds * 1000;
  wbSave();
  wbLoop();
}
const wbStart = () => wbRun(wb.seconds);
function wbStop(): void {
  wb.on = false;
  wb.endsAt = null;
  wbSave();
  wbOpen?.close();
  wbLoop();
}
// Settings calls these.
function wbSetSeconds(n: number): void {
  wb.seconds = Math.min(WB_MAX_MIN * 60 + 59, Math.max(5, Math.round(n) || wb.seconds));
  wbSave();
  if (wb.on && !wbDue()) wbStart();
}
function wbSetRepeat(repeat: boolean): void { wb.repeat = repeat; wbSave(); }

// Time's up: the visible search bar opens into the break panel, in front of a light blur over the whole window.
function wbRing(): void {
  if (wbOpen || !wbDue()) return;
  const center = Array.from(document.querySelectorAll<HTMLElement>('.cmd-center')).find(c => c.checkVisibility());
  if (!center) { setTimeout(wbLoop, 2000); return; } // no bar on screen (a modal page): ask again shortly
  if (center.classList.contains('open')) closeCmdCenter(false);
  sfx.play('ping');
  const scrim = document.createElement('div');
  scrim.className = 'wb-scrim';
  document.body.append(scrim);
  const panel = center.querySelector<HTMLElement>('.cmd-break')!;
  const msg = WB_MESSAGES[Math.floor(Math.random() * WB_MESSAGES.length)];
  const mins = Math.round((wb.span || wb.seconds) / 60);
  panel.innerHTML = `<div class="cmd-break-in">
    <div class="wb-petbox"></div>
    <h3>${esc(msg)}</h3>
    <p>${mins >= 1 ? `${mins} minute${mins === 1 ? '' : 's'} of focus. ` : ''}Snooze asks again in 5 minutes.</p>
    <div class="wb-btns">
      <button class="btn" data-wb="snooze">Snooze</button>
      <button class="btn btn-primary" data-wb="stop">Stop</button>
    </div></div>`;
  center.classList.add('break');
  center.querySelector('.cmd-label')?.setAttribute('aria-hidden', 'true');
  panel.setAttribute('role', 'alertdialog');
  panel.setAttribute('aria-label', msg);
  panel.style.height = `${panel.querySelector<HTMLElement>('.cmd-break-in')!.scrollHeight}px`;
  const pet = createPet(panel.querySelector<HTMLElement>('.wb-petbox')!, { className: 'wb-pet', draggable: false, blocks: '.wb-none' });
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); }
  };
  const finish = (snooze: boolean) => {
    if (snooze) wbRun(WB_SNOOZE);
    else if (wb.repeat) wbStart();
    else wbStop();
    close();
    wbLoop();
  };
  const close = () => {
    if (!wbOpen) return;
    wbOpen = null;
    document.removeEventListener('keydown', key, true);
    pet?.destroy();
    center.classList.remove('break');
    center.querySelector('.cmd-label')?.removeAttribute('aria-hidden');
    panel.removeAttribute('role');
    panel.style.height = '0px';
    scrim.classList.add('out');
    setTimeout(() => { scrim.remove(); if (!center.classList.contains('break')) panel.replaceChildren(); }, 450);
    wbPaint();
  };
  wbOpen = { center, pet, close };
  wbPaint();
  document.addEventListener('keydown', key, true);
  panel.querySelectorAll<HTMLElement>('[data-wb]').forEach(b => b.onclick = () => finish(b.dataset.wb === 'snooze'));
  panel.querySelector<HTMLElement>('.btn-primary')?.focus();
}

// Settings → Wellbeing.
const wbHint = () => (wb.on ? (wbDue() ? 'Break time now.' : `${wbClock(wbLeft())} left.`) : 'Off.');
const wbSelect = (id: string, n: number, unit: string, step: number, cur: number, aria: string) =>
  `<select class="select" id="${id}" aria-label="${aria}">${Array.from({ length: Math.floor(n / step) + 1 }, (_, i) => i * step)
    .map(v => `<option value="${v}"${v === cur ? ' selected' : ''}>${v} ${unit}</option>`).join('')}</select>`;
function wellbeingSettingsHtml(): string {
  return `<h4>Wellbeing</h4>
    <h5>Break timer</h5>
    ${settingRow('Break timer', `A countdown in the search bar. When it ends, the bar opens and reminds you to take a break. ${wbHint()}`,
      `<button class="btn btn-sm" id="sWbToggle">${wb.on ? 'Stop' : 'Start'}</button>`)}
    ${settingRow('Every', 'Time between breaks.',
      `<div class="set-code wb-time">${wbSelect('sWbMin', WB_MAX_MIN, 'min', 1, Math.floor(wb.seconds / 60), 'Minutes')}${wbSelect('sWbSec', 59, 'sec', 1, wb.seconds % 60, 'Seconds')}</div>`)}
    ${settingRow('After a break', 'Repeat: pressing Stop starts the next round. One time: Stop turns the timer off.',
      segHtml('sWbMode', [['repeat', 'Repeat'], ['once', 'One time']], wb.repeat ? 'repeat' : 'once'))}`;
}

// Each search bar gets its pill, and a break panel that opens under its head.
for (const box of Array.from(document.querySelectorAll<HTMLElement>('.cmd-box'))) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'cmd-timer';
  b.hidden = true;
  b.title = 'Break timer. Click to stop it.';
  b.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" class="cmd-timer-track"/><circle cx="9" cy="9" r="7" class="cmd-timer-ring" stroke-dasharray="${WB_RING}" transform="rotate(-90 9 9)"/></svg><span class="cmd-timer-t"></span>`;
  b.onclick = e => { e.stopPropagation(); wbStop(); refreshSettings(); toast('Break timer stopped'); };
  box.querySelector('.cmd-head')!.append(b);
  const panel = document.createElement('div');
  panel.className = 'cmd-break';
  box.append(panel);
}
wbLoop();
