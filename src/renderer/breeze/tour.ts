/* ================= Tutorial ================= */
// Blue bubbles, each pointing at one button that isn't common sense: a few on Home, then the small ones round the
// editor. "Show me" does what the button does, puts it back and moves on; "Dismiss" (or Esc) ends it. Either way it shows
// once, the first time Home is up; Help → Show Tutorial brings it back.
// The Agent Board has its own round (BOARD_STOPS), once, the first time a chat is on it: its own key, so people who
// finished the first round still see it.
const TOUR_DONE_KEY = 'breeze.tourDone2';
const BOARD_TOUR_DONE_KEY = 'breeze.boardTourDone';
// No `show`: the button says "Next".
interface TourStop { screen: 'home' | 'ide' | 'board'; target: string; title: string; lines: () => [string, string]; show?: () => unknown; }
const tourWait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
// Not every button is on screen (no file open, no page running): its stop is skipped.
const appStop = (screen: 'home' | 'ide', target: string, title: string, first: string, second: string, show?: () => unknown): TourStop =>
  ({ screen, target, title, lines: () => [first, second], show });
const TOUR_STOPS: TourStop[] = [
  appStop('home', '[data-home-view="agent"]', 'Agent usage', 'Tokens and limits for each agent.', 'Day by day, too.',
    () => tourPeek('[data-home-view="agent"]', () => $('[data-home-view="session"]').click())),
  appStop('home', '#homeBoard', 'Agent Board', 'Run several agents side by side.', 'Each one gets its own chat.',
    async () => { openBoard(); await tourWait(2500); }),
  appStop('ide', '#cmdLabel', 'Search and commands', 'Finds files by name.', 'It runs any command too.'),
  appStop('ide', '.act-btn[data-view="git"]', 'Checkpoints', 'See what changed.', 'Commit it from the same page.',
    () => tourPeek('.act-btn[data-view="git"]')),
  appStop('ide', '.tab-split', 'Split editor', 'Puts a second file beside this one.', 'Click again to close it.',
    () => tourPeek('.tab-split')),
  appStop('ide', '#previewInspect', 'Inspect', 'Hover over your page', 'to see what each part is.'),
  appStop('ide', '#chatMore', 'New chat and more', 'Start another chat,', 'and switch between the open ones.',
    () => tourPeek('#chatMore', () => closeMenu())),
  appStop('ide', '#chatHistory', 'Chat history', 'Earlier chats in this folder.', 'Pick one to carry on.',
    () => tourPeek('#chatHistory', () => closeMenu())),
  appStop('ide', '#agents .cmp-plus', 'More for your prompt', 'Attach files, mention an agent or use a skill.', 'It can also improve what you wrote.',
    () => tourPeek('#agents .cmp-plus', () => closeMenu())),
  appStop('ide', '#panelTabPorts', 'Ports', 'Forward a port from a remote computer.', 'It sits next to the terminal.'),
  appStop('ide', '#sbRemote', 'Remote', 'Work on another computer', 'over SSH.'),
  appStop('ide', '#sbCollab', 'Share', 'Invite others into this folder.', 'You edit together, live.'),
  appStop('ide', '#liveShare', 'Live Share', 'Hosts index.html on this computer', 'and opens it in your browser.'),
  appStop('ide', '#sbPos', 'Go to line', 'Click the line number', 'to jump anywhere in the file.'),
  appStop('ide', '#logoHome', 'Back to Home', 'The logo takes you back to Home.', 'Your recent folders are there.', () => goHome()),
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
// New chat dragged onto the board as a person would: the chip goes across, a second agent opens in the open spot, and
// is closed again.
async function tourDragNewChat(): Promise<void> {
  const btn = tourTarget('#boardSideNew'), key = firstFreeKey();
  if (!btn || !key) return;
  const at = (el: Element) => { const r = el.getBoundingClientRect(); return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; };
  showDragGhost(at(btn) as DragEvent, '<span class="nm">New chat</span>', true);
  boardGrid.classList.add('dragging');
  openDragSpot();
  await tourWait(500);
  const ghost = $('#breezeDragGhost'), spot = boardGrid.querySelector(`[data-box="${key}"]`);
  ghost.style.transition = motionOff() ? '' : 'transform 1s ease';
  if (spot) moveDragGhost(at(spot).clientX, at(spot).clientY);
  await tourWait(1300);
  ghost.style.transition = '';
  boardDragging = false; // as a drop does: the open spot becomes the new box
  endBoardDrag(); // so this only clears the chip and the highlights
  dropNewChat(key, null); // on the open spot, where the chip is
  await tourWait(2000);
  await emptyBox(key);
  await tourWait(500);
}
const boardStop = (target: string, title: string, first: string, second: string, show?: () => unknown): TourStop =>
  ({ screen: 'board', target, title, lines: () => [first, second], show });
const BOARD_STOPS: TourStop[] = [
  boardStop('#boardSideNew', 'New chat', 'Starts a fresh chat with your default agent.', 'It takes the place of the ones on the board.'),
  boardStop('#boardSideNew', 'Run another agent', 'Drag New chat onto the board.', 'It opens beside this one, up to 8 at once.', tourDragNewChat),
  boardStop('#boardSideHide', 'Hide chats', 'Gives the board the whole window.', 'The arrow at the top brings the list back.'),
  boardStop('#boardSideSearchBtn', 'Search', 'Finds an earlier chat.', 'It searches the list below.',
    () => tourPeek('#boardSideSearchBtn', () => closeBoardSearch())),
  boardStop('#boardSideList', 'Your chats', 'Every chat, grouped by folder.', 'Click one to open it, or drag it onto the board.'),
  boardStop('#boardSideBrain', 'Second brain', 'What Breeze remembers about this folder.', 'Facts and decisions from earlier chats.',
    () => tourPeek('#boardSideBrain')),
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
  const target = tourTarget(stop.target);
  if (!target) return tourStop(stops, i + 1);

  // A modal dialog: the page under it takes no clicks, the keyboard stays in the bubble, and Esc cancels.
  const box = document.createElement('dialog');
  box.className = 'tour';
  const [first, second] = stop.lines();
  box.innerHTML = `<div class="tour-ring"></div>
    <div class="tour-bubble" role="document">
      <h3>${esc(stop.title)}</h3><p>${esc(first)}</p><p>${esc(second)}</p>
      <div class="tour-btns"><button type="button" data-tour="end">Dismiss</button><button type="button" data-tour="show" autofocus>${stop.show ? 'Show me' : 'Next'}</button></div>
    </div>`;
  box.setAttribute('aria-label', stop.title);
  document.body.append(box);
  box.showModal();

  // The ring goes round the button; the bubble sits to the right of a rail or side bar one, under the others, or over
  // one too low for that, its tail (--tail, along the bubble's edge) on the button's middle.
  const place = () => {
    const t = target.getBoundingClientRect(), ring = $('.tour-ring', box), bubble = $('.tour-bubble', box);
    Object.assign(ring.style, { left: `${t.left - 4}px`, top: `${t.top - 4}px`, width: `${t.width + 8}px`, height: `${t.height + 8}px` });
    const side = (t.left < 60 && t.top > 48 && !target.closest('.statusbar')) || !!target.closest('#boardSide');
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
