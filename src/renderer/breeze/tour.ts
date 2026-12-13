/* ================= Tutorial ================= */
// Four blue bubbles, each pointing at one button: the Agent Board, the Agents side bar, the terminal and the way back
// Home. "Show me" does what the button does and moves on; "Fuck off" (or Esc) ends it. Either way it shows once, the
// first time Home is up after setup; Help → Show Tutorial brings it back.
const TOUR_DONE_KEY = 'breeze.tourDone';
interface TourStop { screen: 'home' | 'ide'; target: string; title: string; lines: () => [string, string]; show: () => unknown; }
const tourWait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
// A panel is shown working, then put back as it was.
async function tourToggle(cmd: string): Promise<void> {
  run(cmd);
  await tourWait(1200);
  run(cmd);
  await tourWait(500);
}
const tourKey = (cmd: string) => keyOf(cmd) ? `Shortcut: ${keyOf(cmd)}` : 'Also in the View menu.';
const TOUR_STOPS: TourStop[] = [
  {
    screen: 'home', target: '#homeBoard', title: 'Agent Board',
    lines: () => ['Run several agents side by side.', 'Each one gets its own chat.'],
    show: async () => { openBoard(); await tourWait(2500); },
  },
  {
    screen: 'ide', target: '#tglAgents', title: 'Agents side bar',
    lines: () => ['Opens and closes the agent chat beside your code.', tourKey('view.toggleAgents')],
    show: () => tourToggle('view.toggleAgents'),
  },
  {
    screen: 'ide', target: '#tglTerm', title: 'Terminal',
    lines: () => ['Run commands under the editor.', tourKey('term.toggle')],
    show: () => tourToggle('term.toggle'),
  },
  {
    screen: 'ide', target: '#logoHome', title: 'Back to Home',
    lines: () => ['The logo takes you back to Home.', 'Your recent folders are there.'],
    show: () => goHome(),
  },
];

let tourRunning = false;
function maybeStartTour(): void {
  if (tourRunning || store.get<boolean>(TOUR_DONE_KEY, false) || modalOpen() || document.documentElement.hasAttribute('data-launching')) return;
  if ($('#onboard').classList.contains('hidden') || $('.home-step').classList.contains('hidden')) return;
  startTour();
}
function startTour(): void {
  if (tourRunning) return;
  tourRunning = true;
  background(tourStop(0));
}
function endTour(): void {
  tourRunning = false;
  store.set(TOUR_DONE_KEY, true);
}

async function tourStop(i: number): Promise<void> {
  const stop = TOUR_STOPS[i];
  if (!stop) { endTour(); return; }
  const screen = $(stop.screen === 'home' ? '#onboard' : '#ide');
  if (screen.classList.contains('hidden') || screen.classList.contains('screen-out')) {
    if (stop.screen === 'home') goHome(); else enterIde();
  }
  await tourWait(700); // the screen's morph
  const target = $(stop.target);
  if (!target.getClientRects().length) return tourStop(i + 1);

  // A modal dialog: the page under it takes no clicks, the keyboard stays in the bubble, and Esc cancels.
  const box = document.createElement('dialog');
  box.className = 'tour';
  const [first, second] = stop.lines();
  box.innerHTML = `<div class="tour-ring"></div>
    <div class="tour-bubble" role="document">
      <h3>${esc(stop.title)}</h3><p>${esc(first)}</p><p>${esc(second)}</p>
      <div class="tour-btns"><button type="button" data-tour="end">Fuck off</button><button type="button" data-tour="show" autofocus>Show me</button></div>
    </div>`;
  box.setAttribute('aria-label', stop.title);
  document.body.append(box);
  box.showModal();

  // The ring goes round the button; the bubble sits to the right of a rail button and under a title bar one, its
  // tail (--tail, along the bubble's edge) on the button's middle.
  const place = () => {
    const t = target.getBoundingClientRect(), ring = $('.tour-ring', box), bubble = $('.tour-bubble', box);
    Object.assign(ring.style, { left: `${t.left - 4}px`, top: `${t.top - 4}px`, width: `${t.width + 8}px`, height: `${t.height + 8}px` });
    const side = t.left < 60 && t.top > 48;
    const w = bubble.offsetWidth, h = bubble.offsetHeight, midX = t.left + t.width / 2, midY = t.top + t.height / 2;
    const left = side ? t.right + 20 : Math.max(12, Math.min(midX - w / 2, innerWidth - w - 12));
    const top = side ? Math.max(12, Math.min(midY - 34, innerHeight - h - 12)) : t.bottom + 20;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    bubble.dataset.side = side ? 'left' : 'top';
    bubble.style.setProperty('--tail', `${Math.max(24, Math.min(side ? midY - top : midX - left, (side ? h : w) - 24))}px`);
  };
  place();
  addEventListener('resize', place);
  const close = () => { removeEventListener('resize', place); box.close(); box.remove(); };

  box.addEventListener('cancel', e => { e.preventDefault(); close(); endTour(); });
  box.addEventListener('click', e => {
    const pick = (e.target as HTMLElement).closest<HTMLElement>('[data-tour]')?.dataset.tour;
    if (!pick) return;
    close();
    if (pick === 'end') { endTour(); return; }
    background((async () => { await stop.show(); await tourStop(i + 1); })());
  });
}
commands['help.tour'] = () => startTour();
