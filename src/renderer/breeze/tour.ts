/* ================= Tutorial ================= */
// Four blue bubbles, each pointing at one button: the Agent Board, the Agents side bar, the terminal and the way back
// Home. "Show me" does what the button does and moves on; "Fuck off" (or Esc) ends it. Either way it shows once, the
// first time Home is up after setup; Help → Show Tutorial brings it back.
// The Agent Board has its own round (BOARD_STOPS), once, the first time a chat is on it: its own key, so people who
// finished the first round still see it.
const TOUR_DONE_KEY = 'breeze.tourDone';
const BOARD_TOUR_DONE_KEY = 'breeze.boardTourDone';
// `alt`: pointed at while the target isn't on screen yet. No `show`: the button says "Next".
interface TourStop { screen: 'home' | 'ide' | 'board'; target: string; alt?: string; title: string; lines: () => [string, string]; show?: () => unknown; }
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

// Clicks the button, lets it be seen, puts things back. A panel already open is left alone.
async function tourPeek(sel: string, back: (el: HTMLElement) => void = el => el.click()): Promise<void> {
  const el = tourTarget(sel);
  if (!el || el.getAttribute('aria-pressed') === 'true') return;
  el.click();
  await tourWait(1500);
  back(el);
  await tourWait(500);
}
const boardStop = (target: string, title: string, first: string, second: string, show?: () => unknown, alt?: string): TourStop =>
  ({ screen: 'board', target, alt, title, lines: () => [first, second], show });
const BOARD_STOPS: TourStop[] = [
  boardStop('#boardSideNew', 'New chat', 'Starts a chat with your default agent.', 'Drag it onto a chat to run up to 8 side by side.'),
  boardStop('#boardSideHide', 'Hide chats', 'Gives the board the whole window.', 'The arrow at the top brings the list back.'),
  boardStop('#boardSideSearchBtn', 'Search', 'Finds an earlier chat.', 'It searches the list below.',
    () => tourPeek('#boardSideSearchBtn', () => closeBoardSearch())),
  boardStop('#boardSideList', 'Your chats', 'Every chat, grouped by folder.', 'Click one to open it, or drag it onto the board.'),
  boardStop('[data-ext-open="skills"]', 'Skills', 'Ready-made instructions your agents can use.', 'Type / in a prompt to pick one.',
    () => tourPeek('[data-ext-open="skills"]', () => closeExtensions())),
  boardStop('[data-ext-open="plugins"]', 'Plugins', 'Add more abilities to your agents.', 'Browse and manage them here.',
    () => tourPeek('[data-ext-open="plugins"]', () => closeExtensions())),
  boardStop('[data-ext-open="mcp"]', 'MCP', 'Connects agents to outside tools.', 'Add a server here.',
    () => tourPeek('[data-ext-open="mcp"]', () => closeExtensions())),
  boardStop('#boardSideBrain', 'Second brain', 'What Breeze remembers about this folder.', 'Facts and decisions from earlier chats.',
    () => tourPeek('#boardSideBrain')),
  boardStop('.board-box-head', 'Chat bar', 'Double-click it to make this chat fill the board.', 'Double-click again to go back.'),
  boardStop('.board-box-code', 'Live code', 'Shows the file the agent is editing.', 'The button appears once it edits one.', undefined, '.board-box-head'),
  boardStop('.board-owns', 'File owners', 'Each chat owns the files it edits.', 'For a change in another chat’s file, it asks that agent.', undefined, '.board-box-head'),
  boardStop('.board-box-term', 'Terminal', 'A terminal for this chat.', 'It opens beside the conversation.',
    () => tourPeek('.board-box-term')),
  boardStop('.board-box-preview', 'Browser', 'See your page beside the chat.', 'Agents can use it too, and you can draw on it.',
    () => tourPeek('.board-box-preview')),
  boardStop('.board-box-wb', 'Whiteboard', 'Sketch an idea beside the chat.', 'You and the agent can both draw on it.',
    () => tourPeek('.board-box-wb')),
  boardStop('.board-composer textarea', 'Prompt', 'Ask this chat’s agent for something.', 'Type @ to bring another agent in.'),
  boardStop('.board-composer .cmp-plus', 'Add', 'Attach files, mentions and more.', 'Dropping a file on the chat works too.',
    () => tourPeek('.board-composer .cmp-plus', () => closeMenu())),
  boardStop('.board-composer .cmp-mic', 'Voice typing', 'Talk instead of typing.', 'Click again to stop.'),
  boardStop('.board-composer .cmp-folder-btn', 'Folder', 'Each chat can work in its own folder.', 'Pick it here.',
    () => tourPeek('.board-composer .cmp-folder-btn', () => closeMenu())),
  boardStop('.board-box-close', 'Close', 'Closes the chat.', 'A working agent carries on.'),
];

// The first match on screen: a maximized chat hides the others, and a closed side bar is only invisible.
const tourTarget = (sel: string) => $$<HTMLElement>(sel).find(el => el.checkVisibility({ visibilityProperty: true }));

let tourRunning = false;
function maybeStartTour(): void {
  if (tourRunning || store.get<boolean>(TOUR_DONE_KEY, false) || modalOpen() || document.documentElement.hasAttribute('data-launching')) return;
  if ($('#onboard').classList.contains('hidden') || $('.home-step').classList.contains('hidden')) return;
  startTour();
}
function startTour(): void {
  if (tourRunning) return;
  tourRunning = true;
  background(tourStop(TOUR_STOPS, 0));
}
// Called by renderBoard (board.ts). Not ready: nothing is saved, so a later visit shows it.
function maybeStartBoardTour(): void {
  if (tourRunning || store.get<boolean>(BOARD_TOUR_DONE_KEY, false) || modalOpen() || document.documentElement.hasAttribute('data-launching')) return;
  if (!boardPageShowing() || !tourTarget('.board-box-wb')) return;
  tourRunning = true;
  background(tourStop(BOARD_STOPS, 0));
}
function endTour(stops: TourStop[]): void {
  tourRunning = false;
  store.set(stops === BOARD_STOPS ? BOARD_TOUR_DONE_KEY : TOUR_DONE_KEY, true);
}

async function tourStop(stops: TourStop[], i: number): Promise<void> {
  const stop = stops[i];
  if (!stop) { endTour(stops); return; }
  if (stop.screen === 'board') {
    if (!boardPageShowing()) { tourRunning = false; return; } // left the board: it starts over next time
    if ($(stop.target).closest('#boardSide') && $('#board').classList.contains('side-closed')) setBoardSide(true);
  } else {
    const screen = $(stop.screen === 'home' ? '#onboard' : '#ide');
    if (screen.classList.contains('hidden') || screen.classList.contains('screen-out')) {
      if (stop.screen === 'home') goHome(); else enterIde();
    }
  }
  await tourWait(700); // the screen's morph
  const target = tourTarget(stop.target) ?? (stop.alt ? tourTarget(stop.alt) : undefined);
  if (!target) return tourStop(stops, i + 1);

  // A modal dialog: the page under it takes no clicks, the keyboard stays in the bubble, and Esc cancels.
  const box = document.createElement('dialog');
  box.className = 'tour';
  const [first, second] = stop.lines();
  box.innerHTML = `<div class="tour-ring"></div>
    <div class="tour-bubble" role="document">
      <h3>${esc(stop.title)}</h3><p>${esc(first)}</p><p>${esc(second)}</p>
      <div class="tour-btns"><button type="button" data-tour="end">Fuck off</button><button type="button" data-tour="show" autofocus>${stop.show ? 'Show me' : 'Next'}</button></div>
    </div>`;
  box.setAttribute('aria-label', stop.title);
  document.body.append(box);
  box.showModal();

  // The ring goes round the button; the bubble sits to the right of a rail or side bar one, under the others, or over
  // one too low for that, its tail (--tail, along the bubble's edge) on the button's middle.
  const place = () => {
    const t = target.getBoundingClientRect(), ring = $('.tour-ring', box), bubble = $('.tour-bubble', box);
    Object.assign(ring.style, { left: `${t.left - 4}px`, top: `${t.top - 4}px`, width: `${t.width + 8}px`, height: `${t.height + 8}px` });
    const side = (t.left < 60 && t.top > 48) || !!target.closest('#boardSide');
    const w = bubble.offsetWidth, h = bubble.offsetHeight, midX = t.left + t.width / 2, midY = t.top + t.height / 2;
    const left = side ? t.right + 20 : Math.max(12, Math.min(midX - w / 2, innerWidth - w - 12));
    const above = !side && t.bottom + 20 + h > innerHeight;
    const top = side ? Math.max(12, Math.min(midY - 34, innerHeight - h - 12)) : above ? t.top - h - 20 : t.bottom + 20;
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
    bubble.dataset.side = side ? 'left' : above ? 'bottom' : 'top';
    bubble.style.setProperty('--tail', `${Math.max(24, Math.min(side ? midY - top : midX - left, (side ? h : w) - 24))}px`);
  };
  place();
  addEventListener('resize', place);
  const close = () => { removeEventListener('resize', place); box.close(); box.remove(); };

  box.addEventListener('cancel', e => { e.preventDefault(); close(); endTour(stops); });
  box.addEventListener('click', e => {
    const pick = (e.target as HTMLElement).closest<HTMLElement>('[data-tour]')?.dataset.tour;
    if (!pick) return;
    close();
    if (pick === 'end') { endTour(stops); return; }
    background((async () => { await stop.show?.(); await tourStop(stops, i + 1); })());
  });
}
commands['help.tour'] = () => startTour();
