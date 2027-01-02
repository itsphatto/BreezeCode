/* ================= Init ================= */
// Launching comes back to the editor if the app was last on it, remembered by swapScreen. The editor needs its project
// back: if the last one is gone, the app opens on Home instead. A debug session doesn't survive: back to the editor.
// '#box' is the removed Breeze Space, which a save from then still names.
const lastIde: boolean = (() => {
  if (!appState.onboarded) return false;
  const s = store.get<string>(SCREEN_KEY, '');
  return s === '#ide' || s === '#debug' || s === '#board' || s === '#box';
})();
// A reload of the window (Ctrl+R, a settings change that reloads) still has its project, so it swaps back before
// start-up and Home never flashes by. A fresh launch waits for the project (the window stays hidden until then).
const reloaded = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'reload';
const reloadedIde: boolean = reloaded && lastIde;
// The window itself isn't up yet (a later start of the desktop app), so an editor drawn now needn't be hidden in it as
// well: hidden first and shown after, every element was styled and drawn twice.
let unseen = false;
// Opened from Explorer: straight into the editor with the right-clicked file (setup still comes first on a first run).
function showLaunched(info: LaunchInfo): void {
  if (info.open) openFile(info.open);
  if (appState.onboarded) enterIde();
}
async function boot(): Promise<void> {
  void holdStartup(Promise.all([
    document.fonts.load('400 12px "Instrument Sans"'),
    document.fonts.load('500 12px "Instrument Sans"'),
    document.fonts.load('600 11px "Instrument Sans"'),
    document.fonts.load('700 12px "Instrument Sans"'),
    document.fonts.ready,
  ]));
  buildMenubar();
  applyLayout();
  showView(layout.view);
  renderTree(); renderTabs(); renderEditor(); renderAgents(); renderPreview(); emptyChat(); renderScm(); renderBranch(); bindToasts(); initTooltip();
  hoverGlide($('#homeChatRows'), '[data-home-chat]'); // around the list, whose redraws would wipe the highlight
  void holdStartup(refreshGit());
  renderDetection();
  if (appState.discord) { renderDiscord('off', 'Connecting to Discord'); queueDiscord(); }
  if (appState.devMode) background(api.win.devIcon(true));
  applyAgentTray(); // the tray, for agentic tasks' schedules and triggers (it shows only while a task needs it)
  // The main process remembers who signed in; it wins over the renderer's copy.
  const signed = await api.auth.user().catch(() => null);
  if (signed || isDesktop) { user = signed; appState.user = signed; saveApp(); }
  if (!appState.onboarded) goStep(step);
  booted = true;
  updateActIndicator(true);
  const info = await api.fs.restore().catch(() => null);
  restoringWorkspace = false;
  if (info) await loadWorkspace(info);
  else { term.cwd = await api.term.cwd(); renderPs(); }
  const early = unseen && !!info && ('launched' in info ? appState.onboarded : lastIde); // straight into the editor
  if (early) document.documentElement.removeAttribute('data-launching');
  if (info && 'launched' in info) showLaunched(info);
  else if (reloadedIde || (lastIde && info)) enterIde(); // a folder from the command line won above
  if (early) (document.activeElement as HTMLElement | null)?.blur(); // a key pressed as Breeze starts mustn't land in a file
  renderTree(); renderScm();
  if (step === STEP.home) renderHome(false); // goStep already brought it in
  // Wait for what the startup above set going, then for every picture on screen (logos, avatar) to be decoded.
  // Work started by that work (a git refresh queuing another) is caught by looping until nothing new was added.
  for (let seen = 0; startupWaits && seen < startupWaits.length;) {
    const batch = startupWaits.slice(seen);
    seen = startupWaits.length;
    await Promise.all(batch);
  }
  // And the pictures on the screen that's showing, decoded so they don't land in the fade.
  await Promise.all([...document.querySelectorAll<HTMLImageElement>('#ide:not(.hidden) img, #onboard:not(.hidden) img')]
    .map(img => img.decode().catch(() => undefined)));
  startupWaits = null;
  // One frame so the last renders are painted before start-up counts as done.
  await new Promise(r => { requestAnimationFrame(() => r(undefined)); setTimeout(r, 100); }); // a hidden window has no frames
}
const launch = $('#launch'), welcome = $('.ob-step[data-step="0"]');
launch.hidden = false; // the desktop app takes it off the page below, before it is ever drawn
// The app comes out of hiding and the welcome rises in. It has no button: once it has landed (about a second) it stays
// for a second and a half, then goes on to the name.
const WELCOME_LANDS = 1100, WELCOME_STAYS = 1500; // ms
let welcomeTimers: number[] = [];
const reveal = () => {
  document.documentElement.removeAttribute('data-launching');
  welcome.classList.remove('ob-await');
  welcomeTimers.forEach(clearTimeout); // a replay starts the wait again
  if (welcome.getClientRects().length) {
    welcome.classList.add('ob-intro');
    welcomeTimers = [
      window.setTimeout(prewarmSteps, WELCOME_LANDS),
      window.setTimeout(() => { if (step === STEP.welcome && !appState.onboarded) goStep(STEP.name); }, WELCOME_LANDS + WELCOME_STAYS),
    ];
  }
  if (step === STEP.name && !appState.onboarded) nameInput.focus({ preventScroll: true }); // goStep couldn't, the app was hidden
};
// The welcome's logo parks exactly where the launch left the swirl (middle of the window, launch.css's size);
// play() then morphs it into its place on the page. null when Home is up, or for reduced motion: there's nothing to morph.
const parkLogo = (): Animation | null => {
  if (!welcome.getClientRects().length || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const logo = $('.ob-logo', welcome), r = logo.getBoundingClientRect();
  const morph = logo.animate([
    {
      opacity: 1,
      transform: `translate(${innerWidth / 2 - r.left - r.width / 2}px, ${innerHeight / 2 - r.top - r.height / 2}px) scale(${150 / r.width})`,
    },
    { opacity: 1, transform: 'none' },
  ], { duration: 900, easing: 'cubic-bezier(.45, 0, .1, 1)' }); // no spring: overshooting its place read as a rough landing
  morph.pause();
  welcome.classList.add('ob-morph');
  return morph;
};
const driftOf = (sky: string) => $(sky).getAnimations({ subtree: true }).filter(a => (a as CSSAnimation).animationName === 'launch-drift');
// The launch playing in the page lifts as soon as the swirl is at rest; animations only advance while the page
// draws frames, so a clock-time cap makes sure it never stays up for good.
async function liftLaunch(intro: HTMLElement): Promise<void> {
  const logoIn = $('.launch-logo', intro).getAnimations()[0]?.finished.catch(() => undefined) ?? wait(1200); // reduced motion: no pop, just shown
  await Promise.race([logoIn, wait(6000)]);
  const morph = parkLogo();
  // The welcome's sky draws behind the launch first: drawn as the logo sets off, it froze the first tenths of its move.
  document.documentElement.removeAttribute('data-launching');
  await settleFrames(500);
  reveal();
  // The welcome's sky matches the launch's, its drifting light too, so the parked logo takes over from it without a seam.
  const now = driftOf('.launch-sky')[0]?.currentTime;
  if (now != null) driftOf('.ob-sky').forEach(a => { a.currentTime = now; });
  if (morph) { morph.play(); intro.remove(); return; }
  intro.classList.add('done');
  intro.addEventListener('animationend', e => { if (e.target === intro) intro.remove(); });
  setTimeout(() => intro.remove(), 1500); // the lift-off never got a frame to play in
}
// Settings' "onboarding" code: the launch again, over the page, then setup from the welcome.
async function replayLaunch(): Promise<void> {
  if ($('#launch', document)) return;
  const intro = launch.cloneNode(true) as HTMLElement;
  intro.classList.remove('done');
  welcomeTimers.forEach(clearTimeout);
  document.body.prepend(intro);
  await wait(800); // the sky has popped open over the page and the swirl all but rests (launch.css)
  document.documentElement.setAttribute('data-launching', '');
  welcome.classList.remove('ob-intro', 'ob-morph');
  welcome.classList.add('ob-await');
  backToOnboarding(STEP.welcome);
  stopObMotion(); // the swirl is what moves to the welcome, not the pieces of the step it came from
  await liftLaunch(intro);
}
// The program's very first start plays the launch (launch.css), and the welcome rises in on the same sky as it lifts.
// Every later one opens straight onto Home, or the setup step it was left on. Sounds stay
// off until your first click or key press (sound.ts lifts data-starting), so nothing chirps on its own at launch.
{
  if (appState.onboarded) goStep(STEP.home);
  if (reloadedIde) swapScreen('#ide'); // before start-up, so Home never flashes by
  const starting = boot();
  background(starting);
  // "Open with Breeze Code" while Breeze is already running. Start-up opens its own launch path, so this waits for it.
  api.fs.onLaunchRequest(dir => background((async () => {
    await starting.catch(() => undefined);
    if (rootInfo?.root !== dir && !(await confirmDiscard())) return;
    const info = await api.fs.openLaunch();
    if (!info) return;
    if (rootInfo?.root !== info.root) await loadWorkspace(info);
    showLaunched(info);
  })()));
  // Once the app is up: refresh the tool and agent status in the background (the cached result shows meanwhile).
  const launched = () => {
    launching = false;
    if (appState.onboarded) detectTools().catch(() => { /* shown in the setup card */ });
    // After an update: "What's new" pops into the title bar, once Home has settled in.
    setTimeout(() => background(offerWhatsNew()), 700);
  };
  if (window.breeze) {
    // Desktop, first start: the intro plays over the desktop in the splash window (main.ts) while this window loads
    // hidden. Once start-up has finished and the intro has played through (1.2s in), this window comes up still
    // see-through, draws the welcome until its frames come steadily, and only then fades in over the splash, so a slow
    // machine doesn't stutter through the fade.
    launch.remove();
    void (async () => {
      const started = Promise.race([starting.catch(() => undefined), wait(10000)]);
      await api.win.theme(theme).catch(() => undefined);
      const ran = await api.win.launchWait().catch(() => null);
      if (ran === null) {
        // No splash: a later start, or a reload. The window shows as soon as the page is ready; when start-up takes
        // longer than a moment, it shows first in its plain colour, so the click on the icon isn't left unanswered.
        unseen = !reloaded;
        const ready = await Promise.race([Promise.all([started, document.fonts.ready]).then(() => true), wait(1200)]);
        unseen = false;
        if (!ready) document.documentElement.setAttribute('data-launching', '');
        const opened = await api.win.launchShow().catch(() => false);
        await started;
        reveal();
        if (opened) holdGreeting()(); // a reload just shows it
        return;
      }
      await started;
      const since = performance.now();
      document.documentElement.removeAttribute('data-launching');
      await api.win.launchShow().catch(() => undefined);
      await Promise.all([document.fonts.ready, settleFrames(2500)]);
      // The welcome sky's drifting light picks up where the splash's is, so the fade between them doesn't jump: at its
      // start, where the splash's picture was taken, or on a holiday as far as the drawn one has got (launch.css).
      const now = document.documentElement.dataset.holiday ? ran + performance.now() - since : 0;
      driftOf('.ob-sky').forEach(a => { a.currentTime = now; });
      // The welcome fades in showing only the parked logo, lined up with the splash's; it morphs once the fade is done.
      const morph = parkLogo();
      // Home's greeting is held until the window is in full view, then types in (once: a later visit just shows it).
      let greet = () => {};
      if (!morph) { reveal(); greet = holdGreeting(); }
      // Let the welcome's first frame (its newly shown logo and text) paint before the fade starts, not during it.
      await settleFrames(500);
      // The sky's drift holds still through the fade: under Home's glass cards every moving frame re-blurs them all.
      document.documentElement.setAttribute('data-handoff', '');
      await api.win.launchFade().catch(() => undefined);
      document.documentElement.removeAttribute('data-handoff');
      if (morph) { reveal(); morph.play(); }
      greet();
    })().finally(launched);
  } else {
    // Browser: the whole intro plays in the page.
    void liftLaunch(launch).then(() => { holdGreeting()(); launched(); });
  }
}
