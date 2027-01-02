/* What the app's setup (app.js, loaded after this) runs on here: sample data in place of the computer and the accounts. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const appState = { onboarded: false, step: 0, name: null, termsAcceptedAt: null, user: null, agent: 'claude', detect: null };
const saveApp = () => { /* starts over on every visit */ };
const background = work => { work.catch(e => toast(e.message)); };
const syncTitleBar = () => {}, powerSaver = () => false;
let installStarted = 0;
let toastTimer = 0;
function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 3000);
}
const willFail = () => { const f = $('#fail').checked; $('#fail').checked = false; return f; };

/* ----- a computer with some of the tools on it ----- */
const agentRow = (id, name, version, install) => ({ id, name, found: !!version, version, path: null, install });
const toolRow = (id, name, version, cmd) => ({ id, name, found: !!version, version, cmd });
const DETECTED = () => ({
  agents: [
    agentRow('claude', 'Claude', '3.1.0', ''),
    agentRow('antigravity', 'Antigravity', '1.4.2', ''),
    agentRow('codex', 'Codex', null, 'npm install -g @openai/codex'),
    agentRow('opencode', 'OpenCode', null, 'npm install -g opencode-ai'),
    agentRow('copilot', 'GitHub Copilot', null, 'npm install -g @github/copilot'),
  ],
  tools: [
    toolRow('git', 'Git', '2.51.0'), toolRow('node', 'Node.js', '24.1.0'), toolRow('rust', 'Rust', '1.94.0'), toolRow('cargo', 'Cargo', '1.94.0'),
    toolRow('cc', 'C/C++', '15.2.0'), toolRow('python', 'Python', '3.14.0'),
    toolRow('java', 'Java', null, 'winget install EclipseAdoptium.Temurin.25.JDK'), toolRow('maven', 'Maven', null, 'winget install Apache.Maven'),
    toolRow('dotnet', 'C#', null, 'winget install Microsoft.DotNet.SDK.10'),
  ].concat(Object.entries(OB_TOOLS).filter(([id]) => !/^(git|node|rust|cargo|cc|python|java|maven|dotnet)$/.test(id)) // the rest aren't on it
    .map(([id, t]) => toolRow(id, t.name, null, `winget install ${t.name}`))),
});
let scan = null;
function detectTools() {
  if (appState.detect) return Promise.resolve();
  obLooking = true;
  refreshObTools();
  scan ??= wait(1200).then(() => { scan = null; appState.detect = DETECTED(); obLooking = false; refreshObTools(); });
  return scan;
}
const makeDefaultAgent = a => { appState.agent = a.id; };

/* ----- accounts, links and installs ----- */
let signTimers = [], onAuth = () => {};
const api = {
  auth: {
    onEvent(cb) { onAuth = cb; },
    async cancel() { signTimers.forEach(clearTimeout); signTimers = []; },
    async start(provider) {
      const bad = willFail(), github = provider === 'GitHub', at = (ms, ev) => signTimers.push(setTimeout(() => onAuth({ provider, ...ev }), ms));
      if (github) at(900, { t: 'code', code: 'WDJB-MJHT' });
      at(github ? 5000 : 3000, bad ? { t: 'error', text: github ? 'The code ran out before it was used.' : 'The browser page was closed too early.' }
        : { t: 'done', user: { name: displayName() ?? 'Mina Park', provider } });
      return {};
    },
  },
  sys: {
    async openExternal(url) { toast(`In the app this opens ${url.replace(/^https?:\/\//, '')}`); },
    async runCommand(cmd) {
      if (willFail()) return false;
      const { agents, tools } = appState.detect, t = [...agents, ...tools].find(x => (x.install ?? x.cmd) === cmd);
      setTimeout(() => {
        if (!obInstalls.delete(t.id)) return; // started over meanwhile
        Object.assign(t, { found: true, version: '1.0.0' });
        refreshObTools();
      }, 2600);
      return true;
    },
  },
};
function setUser(u) { user = u; appState.user = u; renderConnected(); }

/* ----- one page per step: #welcome, #name, #sign-in, #agent and #tools open straight there; no # plays the launch first ----- */
const PAGES = ['welcome', 'name', 'sign-in', 'agent', 'tools', 'home'];
const pageAsked = () => PAGES.indexOf(location.hash.slice(1));
const markPage = () => $$('.demo a').forEach(a => { if (a.hash === `#${PAGES[step]}`) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
function openPage(n) {
  $('#launch')?.remove();
  welcomeTimers.forEach(clearTimeout); // opened on its own, the welcome stays put
  document.documentElement.removeAttribute('data-launching');
  document.documentElement.classList.add('go'); // a replay pops at once: the sky has been drawn by then
  welcome.classList.remove('ob-await');
  step = n; // already there, so nothing morphs
  goStep(n);
  stepEl(n).getAnimations({ subtree: true }).filter(a => a.animationName === 'rise').forEach(a => a.cancel()); // no entrance either
}

/* ----- home, and playing it again ----- */
function renderHome() {
  $('#home').src = `home.html#${encodeURIComponent(displayName() ?? '')}`;
}
function backToOnboarding(n) { appState.onboarded = false; goStep(n); }

addEventListener('DOMContentLoaded', () => {
  paintIcons();
  const play = goStep;
  goStep = n => { play(n); location.hash = PAGES[n]; markPage(); };
  addEventListener('hashchange', () => {
    const n = pageAsked();
    if (n < 0 || n === step || $('#launch')) return;
    void api.auth.cancel();
    signinView(false);
    si('error').classList.add('hidden');
    setUser(null); // each page starts fresh
    openPage(n);
  });
  $('#replay').onclick = async () => {
    if ($('#launch')) return;
    // The page closes into the middle and the launch springs back out of the same spot.
    $('#onboard').style.willChange = 'transform'; // drawn as one picture first, or the start of the move stutters
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    const shut = reducedMotion() ? null : $('#onboard').animate([{ transform: 'none', borderRadius: '0' }, { borderRadius: '90px', offset: .15 }, { transform: 'scale(0)', borderRadius: '90px' }], { duration: 320, easing: 'cubic-bezier(.5, 0, .9, .4)', fill: 'forwards' });
    await shut?.finished;
    setTimeout(() => { shut?.cancel(); $('#onboard').style.willChange = ''; }, 700); // under the launch, before the welcome is measured
    await replayLaunch();
    obInstalls.clear();
    obToolPicks.clear();
    obAgentPick = null;
    Object.assign(appState, { detect: null, termsAcceptedAt: null, agent: 'claude' });
    setUser(null);
  };
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ step, name: nameInput.value || appState.name, user }));
  const boot = d => {
    if (d?.step) { // the page was updated while someone was in the middle of it: back to that step
      Object.assign(appState, { name: d.name, user: d.user });
      user = d.user;
    }
    const n = d?.step || pageAsked();
    if (n >= 0) openPage(n); else void popReady().then(() => liftLaunch(launch)).then(markPage);
  };
  if (hot?.ready) hot.ready(boot); else boot(hot?.data);
});
