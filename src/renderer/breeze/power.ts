// Power saver, page side. Main decides when it is on (src/main/power.ts: on battery, on low-end hardware, or as
// Settings → General → Performance says) and the page follows: data-power="saver" on <html> turns the looping
// animations off (breeze.css), and decorative timers rest. Plugged in on an ordinary machine, nothing changes.

let powerInfo: PowerInfo = { mode: 'auto', saver: false, onBattery: false, lowEnd: false, reason: null };
const powerSaver = (): boolean => powerInfo.saver;

// Decoration (rotating greetings, drifting skies, hover shows) rests under the saver, and whenever nobody is
// looking: the window hidden, or another window in front. A frame inside the page having focus still counts as here.
let pageFocused = document.hasFocus();
const decorUnseen = (): boolean => document.hidden || !pageFocused;
const decorResting = (): boolean => powerInfo.saver || decorUnseen();

// Whether someone could see `el` now: rendered, not visibility:hidden or transparent, not collapsed to nothing, and
// inside the window. A collapsed panel keeps its boxes laid out, so offsetParent alone said yes and its decoration
// kept animating out of sight.
function decorVisible(el: Element): boolean {
  if (!el.isConnected || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
}

const decorWatchers = new Set<() => void>();
// Runs `cb` whenever decorResting() may have changed.
function onDecorChange(cb: () => void): void {
  decorWatchers.add(cb);
}
function decorChanged(): void {
  for (const cb of decorWatchers) { try { cb(); } catch (e) { console.error(e); } }
}

// A setInterval for decorative work: it exists only while decoration isn't resting, so a resting page has no timer
// waking it. `saverMs` keeps it going under the saver at that slower pace instead (it still stops when unseen).
const decorTimers = new Set<{ id: TimeoutId | undefined; every: number }>();
function decorInterval(fn: () => void, ms: number, saverMs?: number): () => void {
  const t: { id: TimeoutId | undefined; every: number } = { id: undefined, every: 0 };
  const sync = () => {
    const every = decorUnseen() ? 0 : powerInfo.saver ? saverMs ?? 0 : ms;
    if (every === t.every) return;
    clearInterval(t.id);
    t.every = every;
    t.id = every ? setInterval(fn, every) : undefined;
    if (every) decorTimers.add(t); else decorTimers.delete(t);
  };
  onDecorChange(sync);
  sync();
  return () => { decorWatchers.delete(sync); clearInterval(t.id); decorTimers.delete(t); t.id = undefined; t.every = 0; };
}

function applyPower(info: PowerInfo): void {
  const was = powerInfo.saver;
  powerInfo = info;
  if (info.saver) document.documentElement.dataset.power = 'saver';
  else delete document.documentElement.dataset.power;
  if (was !== info.saver) decorChanged();
  document.dispatchEvent(new CustomEvent('powerchange'));
}
function setPowerMode(mode: PowerMode): void {
  background(api.power.setMode(mode).then(applyPower));
}

const focusChanged = () => {
  const now = document.hasFocus();
  if (now === pageFocused) return;
  pageFocused = now;
  decorChanged();
};
window.addEventListener('focus', focusChanged);
// Focus moving into a frame of the page blurs the window first; ask again once it has landed.
window.addEventListener('blur', () => setTimeout(focusChanged, 0));
document.addEventListener('visibilitychange', decorChanged);

// body.menu-up / body.modal-up: a menu or a dialog is open (breeze.css styles what's under them). A class rather
// than body:has(...), which made every DOM change anywhere restyle the whole page. Observers run before the next
// paint, so the class is never a frame behind.
const syncOverlays = (): void => {
  document.body.classList.toggle('menu-up', !!document.querySelector('#menuRoot > .menu:not(.closing)'));
  document.body.classList.toggle('modal-up', !!document.querySelector('#modalRoot > .scrim'));
  // Settings open and not yet closing: under Glass the page fades behind it (breeze.css, .settings-up).
  document.body.classList.toggle('settings-up', !!document.querySelector('#modalRoot > .scrim:not(.closing) > .settings-shell'));
};
new MutationObserver(syncOverlays).observe($('#menuRoot'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
new MutationObserver(syncOverlays).observe($('#modalRoot'), { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
syncOverlays();

api.power.onChange(applyPower);
background(api.power.get().then(applyPower));
