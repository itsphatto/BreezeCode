/* ================= Platform (desktop bridge or in-browser demo) ================= */
const DEMO_FILES: Record<string, string> = {
  'index.html': `<!-- Brewed by Breeze -->
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Ember &amp; Oak Coffee</title>
  <link rel="stylesheet" href="styles.css">
</head>
<body>
  <header class="hero">
    <h1>Ember &amp; Oak</h1>
    <p>Slow coffee for fast mornings.</p>
    <a href="#menu" class="cta">See the menu</a>
  </header>
  <section id="menu"></section>
  <script src="script.js"></script>
</body>
</html>
`,
  'styles.css': `/* Cozy, warm palette */
:root {
  --bean: #2b1d12;
  --cream: #f4ece1;
  --ember: #c2410c;
}
body { margin: 0; font-family: Georgia, serif; background: var(--cream); color: var(--bean); }
.hero {
  padding: 96px 24px;
  text-align: center;
}
.cta { background: var(--ember); color: #fff; padding: 10px 18px; border-radius: 999px; }
`,
  'script.js': `// Small touch: greet by time of day
const h = new Date().getHours();
const hello = h < 12 ? "Good morning" : "Hey there";
document.querySelector(".hero p").prepend(hello + ". ");
`,
  '.env': `# Protected — Breeze's local agent can't read this
MAPS_KEY=demo-key-not-real
`,
  'assets/beans.jpg': '',
};
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i;
// Browser preview: a drawn stand-in for the demo project's photo.
const bean = ([x, y, r]: number[]) =>
  `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="54" ry="36" fill="#6b4226"/><path d="M-46 0c24-16 68 16 92 0" fill="none" stroke="#2b1d12" stroke-width="7" stroke-linecap="round"/></g>`;
const DEMO_BEANS = [[190, 160, -30], [320, 225, 20], [450, 150, -10], [255, 300, 40], [470, 290, -40]].map(bean).join('');
const DEMO_IMAGE = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#f4ece1"/>${DEMO_BEANS}</svg>`);

let demoRun = 0;
const agentListeners: ((runId: number, ev: AgentEvent) => void)[] = [];
const authListeners: ((ev: AuthEvent) => void)[] = [];
// The file the canned build run creates, so the preview shows a new file typing in.
const DEMO_NEW_FILE = 'menu.js';
const DEMO_NEW_TEXT = [
  '// The menu cards, filled from one list.',
  'const MENU = [',
  "  { name: 'Espresso', price: 3.0 },",
  "  { name: 'Flat white', price: 3.8 },",
  "  { name: 'Oat latte', price: 4.2 },",
  '];',
  "document.querySelector('#menu').innerHTML = MENU",
  "  .map(item => `<article class=\"card\"><h3>${item.name}</h3><p>$${item.price.toFixed(2)}</p></article>`)",
  "  .join('');",
  '',
].join('\n');
// Browser preview: replays a short, canned agent run. `save` writes a file into the demo project.
async function demoReplay(id: number, mode: AgentMode, save: (rel: string, text: string) => void): Promise<void> {
  const steps: [AgentEvent, number, (() => void)?][] = [
    [{ t: 'session', id: 'demo-session', model: 'demo' }, 100],
    [{ t: 'tool', kind: 'read', label: 'Read index.html' }, 600],
    [{ t: 'tool', kind: 'read', label: 'Read styles.css' }, 900],
  ];
  if (mode === 'build') {
    steps.push(
      [{ t: 'tool', kind: 'edit', label: 'Edited styles.css' }, 2500],
      // The new file's text arrives a line at a time, as a local model writes it, then lands on disk.
      ...DEMO_NEW_TEXT.split('\n').map((_, i, lines): [AgentEvent, number] => [{ t: 'draft', path: DEMO_NEW_FILE, text: lines.slice(0, i + 1).join('\n') }, i ? 300 : 1200]),
      [{ t: 'tool', kind: 'edit', label: `Wrote ${DEMO_NEW_FILE}` }, 300, () => save(DEMO_NEW_FILE, DEMO_NEW_TEXT)],
      [{ t: 'file', path: DEMO_NEW_FILE, created: true }, 0],
      [{ t: 'tool', kind: 'run', label: '$ npx prettier --check styles.css' }, 3000],
      [{ t: 'text', text: 'Done — I warmed up the hero colours in styles.css and added menu.js. (Browser preview: no files were really changed.)' }, 2500],
    );
  } else if (mode === 'plan') {
    steps.push(
      [{ t: 'text', text: 'I looked at the page and its styles.' }, 600],
      [{ t: 'plan', text: '1. Make the hero taller with a warm gradient\n2. Turn the menu into three cards\n3. Add a footer with opening hours' }, 500],
    );
  } else {
    steps.push([{ t: 'text', text: 'The page has a hero section, an empty menu section and a small greeting script. (Browser preview answer.)' }, 600]);
  }
  steps.push([{ t: 'done', ok: true, ms: 2400 }, 300]);
  // Each step waits for the one before it.
  await steps.reduce(async (prev, [ev, ms, before]) => {
    await prev;
    await wait(ms);
    before?.();
    agentListeners.forEach(cb => cb(id, ev));
  }, Promise.resolve());
}
// Browser preview: clipboard and selection commands act on the focused field.
async function demoEdit(role: string): Promise<void> {
  const el = document.activeElement;
  // The code editor's text lives in its surface, not in the hidden input that has focus.
  const surface = surfaceOf(el);
  if (surface) {
    const [s, e] = [surface.selectionStart, surface.selectionEnd];
    if (role === 'copy' || role === 'cut') await navigator.clipboard.writeText(surface.value.slice(s, e));
    if (role === 'cut' && e > s) replaceRange(surface, s, e, '');
    else if (role === 'paste') replaceRange(surface, s, e, (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n'));
    return;
  }
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  const [s, e] = [el.selectionStart ?? 0, el.selectionEnd ?? 0];
  if (role === 'selectAll') el.select();
  else if (role === 'copy' || role === 'cut') {
    await navigator.clipboard.writeText(el.value.slice(s, e));
    if (role === 'cut') el.setRangeText('', s, e, 'end');
  } else if (role === 'paste') el.setRangeText(await navigator.clipboard.readText(), s, e, 'end');
  el.dispatchEvent(new Event('input'));
}

// Two open pull requests into main for the browser demo: one ready to merge and one with conflicts.
const demoPull = (number: number, title: string, author: string, ref: string, sha: string, conflicts: boolean): GhPull => ({
  number, title, author, avatar: '', head: { ref, label: `${author}:${ref}`, sha, repo: `${author}/coffee-shop-landing` },
  base: 'main', draft: false, mergeable: !conflicts, mergeableState: conflicts ? 'dirty' : 'clean',
  url: `https://github.com/demo/coffee-shop-landing/pull/${number}`, createdAt: new Date(Date.now() - number * 3600e3).toISOString(),
});
const demoPulls: GhPull[] = [
  { ...demoPull(48, 'Sapfire151/dev', 'Sapfire151', 'dev', 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', false), commits: 3 },
  { ...demoPull(51, 'fix-login', 'maya', 'fix-login', 'f9e8d7c6b5a4039281706f5e4d3c2b1a09876543', true), commits: 2 },
];
const demoCommit = (sha: string, message: string, author: string, hoursAgo: number): GhCommit =>
  ({ sha, message, author, avatar: null, date: new Date(Date.now() - hoursAgo * 3600e3).toISOString() });
const demoPrCommits: Record<number, GhCommit[]> = {
  48: [
    demoCommit('1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b', 'Warm up the hero colours', 'Sapfire151', 30),
    demoCommit('2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c', 'Add opening hours to the footer', 'Sapfire151', 26),
    demoCommit('a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', 'Tidy the menu spacing', 'Sapfire151', 24),
  ],
  51: [
    demoCommit('3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d', 'Stop the login form reloading the page', 'maya', 52),
    demoCommit('f9e8d7c6b5a4039281706f5e4d3c2b1a09876543', 'Show an error for a wrong password', 'maya', 50),
  ],
};
const demoPrComments: Record<number, GhComment[]> = {
  48: [{ id: 1, author: 'maya', avatar: null, body: 'The new hero colour looks great. Could the footer hours use the same font size as the menu?', createdAt: new Date(Date.now() - 20 * 3600e3).toISOString(), url: '' }],
};
const demoPrFiles: Record<number, GhFile[]> = {
  48: [
    { path: 'styles.css', previous: null, status: 'modified', additions: 3, deletions: 2, patch: '@@ -1,5 +1,6 @@\n /* Cozy, warm palette */\n :root {\n-  --bean: #2b1d12;\n-  --cream: #f4ece1;\n+  --bean: #3a2615;\n+  --cream: #f8f0e4;\n+  --hero: #c8793a;\n }' },
    { path: 'index.html', previous: null, status: 'modified', additions: 2, deletions: 1, patch: '@@ -10,4 +10,5 @@\n <footer>\n-  <p>Open every day</p>\n+  <p>Open every day, 7am to 5pm</p>\n+  <p>Closed on public holidays</p>\n </footer>' },
  ],
  51: [
    { path: 'script.js', previous: null, status: 'modified', additions: 4, deletions: 1, patch: '@@ -3,5 +3,8 @@\n form.addEventListener(\'submit\', e => {\n-  login(form);\n+  e.preventDefault();\n+  login(form).catch(err => {\n+    errorEl.textContent = err.message;\n+  });\n });' },
    { path: 'login.html', previous: null, status: 'modified', additions: 1, deletions: 1, patch: '@@ -7,3 +7,3 @@\n <form id="login">\n-  <input name="pass">\n+  <input name="pass" type="password">\n </form>' },
  ],
};

let demoConnectDone: (() => void) | null = null;
// Second brain in the browser preview: a made-up folder memory with a few file hubs, so the graph can be tried.
function demoBrain(): BreezeApi['brain'] {
  const files = ['src/main/main.ts', 'src/renderer/breeze/board.ts', 'src/main/agentbrain.ts', 'package.json', 'src/renderer/breeze/settings.ts', 'test/board.test.js'];
  const said: [number, BrainKind, string][] = [
    [0, 'fact', 'Agents run as child processes spawned from main'], [0, 'decision', 'Kept the stream parser per agent instead of one shared parser'],
    [0, 'fact', 'The IPC handlers only answer the app window'], [0, 'task', 'Move the updater setup out of the main file'],
    [0, 'decision', 'Fixed the run not stopping because the child was killed before its tree'], [0, 'fact', 'Claude Code runs with stream-json input and output'],
    [1, 'fact', 'Each box keeps its own chat and agent'], [1, 'decision', 'Boxes animate with the panel easing, not a spring'],
    [1, 'task', 'Let a chat be dragged onto a busy box'], [1, 'fact', 'The context readout turns amber from 80 percent'],
    [1, 'fact', 'The side bar groups chats by folder, pinned first'], [1, 'decision', 'Chose to save boxes per folder so folders never mix'],
    [2, 'fact', 'compactHistory trims old tool results before dropping exchanges'], [2, 'decision', 'Instruction files from Claude Code and Codex are read too'],
    [2, 'task', 'Measure token use of the project map on big folders'], [2, 'fact', 'Reads come back as windows of numbered lines'],
    [3, 'fact', 'npm test runs tsc before the node tests'], [3, 'decision', 'Switched the build to plain tsc with no bundler'],
    [4, 'fact', 'Usage shows Antigravity greyed because it reports nothing'], [4, 'task', 'Add a search box to the model picker'],
    [5, 'task', 'Cover dragging a chat between boxes'], [5, 'fact', 'Board tests read the source text of board.ts'],
  ];
  const loose = ['The user prefers plain words over jargon in the UI', 'Unbounded is used for headlines only', 'Windows paths are compared without case',
    'The dev PC is a desktop with no battery', 'Gemini is listed right after Antigravity', 'Releases are published from GitHub'];
  const t0 = Date.now();
  const nodes: BrainNode[] = [
    ...files.map((f, i) => ({ id: `f${i}`, kind: 'file' as BrainKind, text: f, at: t0 - i * 3_600_000, agent: 'claude', hits: 3 + (i % 3) })),
    ...said.map(([f, kind, text], i) => ({ id: `m${i}`, kind, text: `${files[f]}: ${text}`, at: t0 - i * 5_400_000, agent: i % 3 ? 'claude' : 'codex', hits: 1 + (i % 4) })),
    ...loose.map((text, i) => ({ id: `l${i}`, kind: 'fact' as BrainKind, text, at: t0 - i * 86_400_000, agent: 'claude', hits: 1 })),
  ];
  const links = said.map(([f], i) => ({ a: `m${i}`, b: `f${f}`, w: 1 }));
  said.forEach(([f], i) => { const j = said.findIndex(([g], k) => k > i && g === f); if (j > 0 && i % 2) links.push({ a: `m${i}`, b: `m${j}`, w: 0.6 }); });
  links.push({ a: 'f0', b: 'f2', w: 0.5 }, { a: 'm16', b: 'f0', w: 0.8 }, { a: 'l1', b: 'm7', w: 0.4 }, { a: 'm21', b: 'f1', w: 0.8 });
  const listeners: ((m: { folder: string }) => void)[] = [];
  const progress: ((m: { folder: string; done: number; total: number }) => void)[] = [];
  return {
    async graph() { return { nodes: nodes.map(n => ({ ...n })), links: links.filter(l => nodes.some(n => n.id === l.a) && nodes.some(n => n.id === l.b)) }; },
    async remove(folder, id) { const i = nodes.findIndex(n => n.id === id); if (i < 0) return false; nodes.splice(i, 1); listeners.forEach(cb => cb({ folder })); return true; },
    onChange(cb) { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
    // Summarize in the preview: an estimate from the chats' length, then three made-up memories a second apart.
    async summarizePlan(_folder, chats) {
      const chars = chats.reduce((n, c) => n + c.text.length, 0);
      return { chats: chats.length, requests: chars ? 1 : 0, more: false, tokens: chars ? Math.ceil(chars / 4) + 1300 : 0, agent: 'claude' };
    },
    async summarize(folder) {
      const made = ['The landing page hero uses a full-bleed photo', 'Decided to keep the menu as plain HTML, no framework', 'Pending: add opening hours to the footer'];
      for (let i = 0; i < made.length; i++) {
        progress.forEach(cb => cb({ folder, done: i, total: made.length }));
        await new Promise(r => setTimeout(r, 1000));
        nodes.push({ id: `s${Date.now()}${i}`, kind: i === 1 ? 'decision' : i === 2 ? 'task' : 'fact', text: made[i], at: Date.now(), agent: 'claude', hits: 1 });
        links.push({ a: nodes[nodes.length - 1].id, b: 'f1', w: 0.6 });
        listeners.forEach(cb => cb({ folder }));
      }
      progress.forEach(cb => cb({ folder, done: made.length, total: made.length }));
      return { added: made.length, requests: 1 };
    },
    async syncChat() { /* the preview has no agent to summarize with */ },
    async forgetChats() { return 0; },
    onProgress(cb) { progress.push(cb); return () => { const i = progress.indexOf(cb); if (i >= 0) progress.splice(i, 1); }; },
  };
}
// Agentic tasks in the browser preview: a message with several jobs plans, asks for approval on Space's own plan
// card, and runs its steps on timers into the chat, so the flow can be tried without the app.
const demoReplies = new Map<string, (reply: AskReply | null) => void>();
function demoAgentTasks(): BreezeApi['agentTask'] {
  const listeners: ((m: AgentTaskMsg) => void)[] = [];
  const send = (m: AgentTaskMsg) => listeners.forEach(cb => cb(m));
  const tasks: AgentTask[] = [];
  const memory: AgentMemoryItem[] = [
    { id: 'm1', scope: 'global', project: null, text: 'Prefers short commit messages in the imperative', at: Date.now() - 86_400_000, used: 3 },
  ];
  let nextRun = 9000;
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const touch = (t: AgentTask, line?: string) => { t.updatedAt = Date.now(); if (line) t.log.push({ at: t.updatedAt, text: line }); send({ type: 'update', task: JSON.parse(JSON.stringify(t)) }); };
  async function drive(t: AgentTask): Promise<void> {
    t.status = 'planning'; touch(t, 'Planning.');
    await wait(1200);
    t.steps = ['Read the project and find where it goes', 'Make the change', 'Run the tests and fix what fails'].map((title, i) => ({ id: i + 1, title, status: 'todo', tries: 0 }));
    if (t.control === 'ask' || t.control === 'plan') {
      t.status = 'awaiting'; touch(t, 'Waiting for you to approve the plan.');
      const id = `demo-q-${t.id}`;
      const reply = await new Promise<AskReply | null>(r => { demoReplies.set(id, r); send({ type: 'question', taskId: t.id, ev: { t: 'question', id, question: 'Approve this plan?', options: [{ label: 'Approve', description: '' }], multiSelect: false, plan: t.steps.map(s => `${s.id}. ${s.title}`).join('\n') } }); });
      const ok = Array.isArray(reply?.picked) && reply.picked.includes('Approve');
      if (!ok) { t.status = 'cancelled'; t.steps.forEach(s => (s.status = 'skipped')); touch(t, 'Plan turned down.'); return; }
    }
    for (const s of t.steps) {
      if ((t.status as AgentTaskStatus) === 'cancelled') return;
      t.status = 'running'; s.status = 'running'; touch(t, `Step ${s.id}: ${s.title}`);
      const runId = nextRun++;
      send({ type: 'run-start', taskId: t.id, runId, mode: 'build', agent: t.agent, step: s.id });
      const say = (ev: AgentEvent) => agentListeners.forEach(cb => cb(runId, ev));
      await wait(500);
      say({ t: 'text', text: `Working on: ${s.title.toLowerCase()}.` });
      await wait(900);
      say({ t: 'text', text: `Working on: ${s.title.toLowerCase()}. Finished and checked.` });
      say({ t: 'done', ok: true, ms: 1400 });
      if ((t.status as AgentTaskStatus) === 'cancelled') return;
      s.status = 'done'; touch(t, `Step ${s.id} done.`);
    }
    t.status = t.schedule || t.trigger ? 'waiting' : 'done'; touch(t, 'Done.');
  }
  return {
    async classify(text) {
      const task = /^\/task\b/i.test(text), chat = /^\/chat\b/i.test(text);
      const goal = text.replace(/^\/(task|chat)\b\s*/i, '');
      const agentic = task || (!chat && (/\b(and then|then|after that)\b/i.test(goal) || (goal.match(/\b(fix|add|update|run|test|refactor|write|check|delete|summari[sz]e)\b/gi) ?? []).length >= 3 || /\bevery (morning|day|hour)\b/i.test(goal)));
      return { agentic, goal, schedule: agentic && /\bevery morning\b/i.test(goal) ? { kind: 'daily', at: '09:00' } : null, trigger: null, why: 'demo' };
    },
    async list() { return { tasks, running: tasks.filter(t => t.status === 'running').map(t => t.id) }; },
    async create(input) {
      if (!['claude', 'codex'].includes(input.agent)) throw new Error('Agentic tasks need Claude Code or Codex.');
      const now = Date.now();
      const t: AgentTask = { id: `t${now}`, goal: input.goal.trim(), project: input.project, agent: input.agent, control: input.control, device: false, steps: [], status: input.schedule || input.trigger ? 'waiting' : 'queued',
        log: [], createdAt: now, updatedAt: now, order: tasks.length + 1, schedule: input.schedule ?? null, trigger: input.trigger ?? null,
        nextRunAt: input.schedule ? now + 3_600_000 : null, lastRunAt: null, error: null };
      tasks.push(t);
      if (t.status === 'queued') setTimeout(() => void drive(t), 50);
      return JSON.parse(JSON.stringify(t));
    },
    async action(id, action) {
      const t = tasks.find(x => x.id === id);
      if (!t) return false;
      if (action === 'pause') { t.status = 'paused'; touch(t, 'Paused.'); }
      else if (action === 'cancel') { t.status = 'cancelled'; t.steps.forEach(s => { if (s.status !== 'done') s.status = 'skipped'; }); touch(t, 'Cancelled.'); }
      else if (action === 'run') void drive(t);
      else if (action === 'remove') { tasks.splice(tasks.indexOf(t), 1); send({ type: 'removed', id }); }
      return true;
    },
    async stopAll() { let n = 0; for (const t of tasks) if (t.status === 'running') { t.status = 'paused'; touch(t, 'Paused.'); n++; } return n; },
    async memory() { return memory; },
    async forget(id) { const i = memory.findIndex(m => m.id === id); if (i < 0) return false; memory.splice(i, 1); send({ type: 'memory' }); return true; },
    async clearMemory() { memory.length = 0; send({ type: 'memory' }); return true; },
    async setTray(on) { return { tray: on, startWithSystem: false }; },
    onEvent(cb) { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
  };
}

function demoApi(): BreezeApi {
  let demoSshHosts: SshHost[] = [];
  const demoSsh = {
    key: false,
    local: { supported: true, state: 'missing', startType: null, admin: true, user: 'you', hasKey: false, busy: null, installing: false } as SshLocalState,
    hostCbs: [] as ((l: SshHost[]) => void)[], stateCbs: [] as ((s: SshLocalState) => void)[], doneCbs: [] as ((r: SshLocalDone) => void)[],
    set(p: Partial<SshLocalState>) { this.local = { ...this.local, ...p }; for (const cb of this.stateCbs) cb({ ...this.local }); },
  };
  const files = new Map(Object.entries(DEMO_FILES));
  const binary = new Set(['assets/beans.jpg']);
  const dirs = new Set(['assets']);
  let info: RootInfo = { root: 'demo:/coffee-shop-landing', name: 'coffee-shop-landing' };
  let accounts: User[] = [];
  let current: User | null = null;
  const accountKey = (u: User) => u.provider + ':' + (u.login ?? '');
  const under = (p: string, rel: string) => (rel ? p.startsWith(rel + '/') : true);
  const exists = (p: string) => files.has(p) || dirs.has(p);
  const inside = (k: string, rel: string) => k === rel || k.startsWith(rel + '/');
  const needOpen = () => { if (!store.get('breeze.demoOpen', false)) throw new Error('No folder is open'); };
  const feeds = () => store.get<Record<string, boolean>>('breeze.demoVibe', {});
  const markOpened = () => store.set('breeze.demoOpenedAt', Date.now());
  return {
    fs: {
      async stashAttachment() { throw new Error('No temp folder in the browser demo'); }, // the attachment keeps its data URL
      async importFile(dir, name, data) {
        needOpen();
        const dot = name.lastIndexOf('.');
        const stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
        let rel = joinPath(dir, name);
        let n = 1;
        while (exists(rel)) {
          rel = joinPath(dir, `${stem} (${n})${ext}`);
          n++;
        }
        for (let d = dirName(rel); d; d = dirName(d)) dirs.add(d);
        files.set(rel, new TextDecoder().decode(data));
        return rel;
      },


      openFolder() { store.set('breeze.demoOpen', true); markOpened(); return Promise.resolve(info); },
      // Browser preview: a new, empty in-memory project.
      async createFolder() {
        files.clear(); dirs.clear(); binary.clear();
        files.set('README.md', '# My Breeze project\n');
        info = { root: 'demo:/my-breeze-project', name: 'my-breeze-project' };
        store.set('breeze.demoOpen', true);
        markOpened();
        return info;
      },
      // Browser preview: no git, so a "clone" is an in-memory project named after the repository, after a short wait.
      async clone(url) {
        if (!/^(https?:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:)\S+$/i.test(url.trim())) throw new Error('That doesn\'t look like a repository address. Try https://github.com/owner/repo');
        const name = url.trim().replace(/[/\\]+$/, '').split(/[/:]/).pop()?.replace(/\.git$/i, '') || 'repository';
        await new Promise(r => setTimeout(r, 1200));
        files.clear(); dirs.clear(); binary.clear();
        files.set('README.md', `# ${name}\n\nCloned from ${url.trim()} (browser preview: nothing was downloaded).\n`);
        info = { root: `demo:/${name}`, name };
        store.set('breeze.demoOpen', true);
        markOpened();
        return info;
      },
      // Browser preview: no file dialog, so "Open file" opens the demo project's README and saving a new file puts it
      // in the demo project under the name it was given (numbered if that's taken).
      openFile() { store.set('breeze.demoOpen', true); markOpened(); return Promise.resolve({ ...info, open: 'README.md', launched: true as const }); },
      newFile(want: string, text: string) {
        const dot = want.lastIndexOf('.');
        const [stem, ext] = dot > 0 ? [want.slice(0, dot), want.slice(dot)] : [want, ''];
        let name = want;
        for (let i = 2; files.has(name); i++) name = `${stem}-${i}${ext}`;
        files.set(name, text);
        store.set('breeze.demoOpen', true);
        markOpened();
        return Promise.resolve({ ...info, open: name, launched: true as const });
      },
      restore() { return Promise.resolve(store.get('breeze.demoOpen', false) ? info : null); },
      // Explorer can't launch the browser preview.
      openLaunch() { return Promise.resolve(null); },
      onLaunchRequest() { return () => { }; },
      closeFolder() { store.del('breeze.demoOpen'); return Promise.resolve(); },
      // Empty until a folder has been opened, so a first visit starts with no recent projects.
      recent() {
        const at = store.get<number>('breeze.demoOpenedAt', 0);
        return Promise.resolve(at ? [{ path: info.root, name: info.name, openedAt: at }] : []);
      },
      forgetRecent() { store.del('breeze.demoOpenedAt'); return Promise.resolve(); },
      openRecent() { store.set('breeze.demoOpen', true); markOpened(); return Promise.resolve(info); },
      async readDir(rel) {
        needOpen();
        const seen = new Map<string, boolean>();
        const depth = rel ? rel.split('/').length : 0;
        for (const d of dirs) if (under(d, rel) && d.split('/').length === depth + 1) seen.set(baseName(d), true);
        for (const f of files.keys()) if (under(f, rel) && f.split('/').length === depth + 1) seen.set(baseName(f), false);
        return [...seen].map(([name, dir]) => ({ name, dir })).sort(byDirThenName);
      },
      async readFile(rel) {
        if (!files.has(rel)) throw new Error('File not found');
        if (binary.has(rel)) return IMAGE_FILE.test(rel) ? { image: true, size: 48213 } : { binary: true, size: 48213 };
        return { text: files.get(rel), size: (files.get(rel) ?? '').length };
      },
      writeFile(rel, text) { files.set(rel, text); return Promise.resolve(); },
      async createFile(rel) {
        if (exists(rel)) throw new Error('A file with that name already exists');
        files.set(rel, '');
      },
      async createDir(rel) {
        if (exists(rel)) throw new Error('A folder with that name already exists');
        dirs.add(rel);
      },
      async rename(from, to) {
        if (exists(to)) throw new Error('Something with that name already exists');
        const renamed = (k: string) => to + k.slice(from.length);
        // Snapshot the keys first: the maps change while we go.
        const fileKeys = [...files.keys()].filter(k => inside(k, from));
        for (const k of fileKeys) { files.set(renamed(k), files.get(k) ?? ''); files.delete(k); }
        for (const set of [dirs, binary]) {
          const keys = [...set].filter(k => inside(k, from));
          for (const k of keys) { set.delete(k); set.add(renamed(k)); }
        }
      },
      async copy(from, to) {
        if (exists(to)) throw new Error('Something with that name already exists');
        const copied = (k: string) => to + k.slice(from.length);
        for (const k of [...files.keys()].filter(k => inside(k, from))) files.set(copied(k), files.get(k) ?? '');
        for (const set of [dirs, binary]) for (const k of [...set].filter(k => inside(k, from))) set.add(copied(k));
      },
      async reveal() { toast('Revealing files needs the desktop app'); },
      async trash(rel) {
        const gone = [...files.keys(), ...dirs, ...binary].filter(k => inside(k, rel));
        for (const k of gone) { files.delete(k); dirs.delete(k); binary.delete(k); }
        return null; // no undo copies in the browser demo
      },
      async untrash() { throw new Error('Undo delete needs the desktop app'); },
      listFiles() { return Promise.resolve([...files.keys()]); },
      async search(query, matchCase) {
        const out: SearchHit[] = [];
        const needle = matchCase ? query : query.toLowerCase();
        for (const [path, text] of files) {
          if (binary.has(path)) continue;
          text.split('\n').forEach((line, i) => {
            const col = (matchCase ? line : line.toLowerCase()).indexOf(needle);
            if (col !== -1) out.push({ path, line: i, col, text: line });
          });
        }
        return out;
      },
      // No file URLs in the browser: images get a drawn stand-in, everything else ''.
      async fileUrl(rel) { return binary.has(rel) && IMAGE_FILE.test(rel) ? DEMO_IMAGE : ''; },
      async previewUrl() { return ''; },
      async docMedia() { return {}; },
      onChange() { return () => { }; },
      onWatchLost() { return () => { }; },
    },
    lint: { check() { return Promise.resolve(null); } },
    term: {
      async cwd() { return 'coffee-shop-landing'; },
      async run() { return { error: 'The terminal runs commands only in the Breeze desktop app (npm start).' }; },
      async kill() { /* nothing runs in the browser */ },
      async write() { /* nothing runs in the browser */ },
      async complete(word) {
        const names = [...new Set([...files.keys(), ...dirs].map(p => p.split('/')[0]))];
        return names.filter(n => n.toLowerCase().startsWith(word.toLowerCase())).sort((a, b) => a.localeCompare(b)).map(n => ({ text: dirs.has(n) ? n + '/' : n, dir: dirs.has(n) }));
      },
      onData() { return () => { }; },
      onExit() { return () => { }; },
    },
    run: { file() { return Promise.resolve({ error: 'Programs run only in the Breeze desktop app (npm start).' }); } },
    // Hosts are kept for the page's life so Settings → SSH can be tried; nothing connects in the browser.
    ssh: {
      async hosts() { return demoSshHosts.map(h => ({ ...h })); },
      async saveHost(h) {
        if (!h.name?.trim() || !h.host?.trim()) return { error: 'Give the host a name and a host' };
        const host: SshHost = { id: h.id || Math.random().toString(16).slice(2, 18).padEnd(16, '0'), name: h.name.trim(), user: h.user?.trim() ?? '', host: h.host.trim(), port: Number(h.port) || 22, identity: h.identity ?? '' };
        demoSshHosts = [...demoSshHosts.filter(x => x.id !== host.id), host];
        return { hosts: demoSshHosts };
      },
      async removeHost(id) { demoSshHosts = demoSshHosts.filter(h => h.id !== id); return demoSshHosts; },
      async pickIdentity() { return null; },
      async connect() { return { error: 'SSH runs only in the Breeze desktop app (npm start).' }; },
      async answer() { /* nothing asks in the browser */ },
      async forward() { return { error: 'Port forwarding runs only in the Breeze desktop app (npm start).' }; },
      async tunnels() { return []; },
      async stopTunnel() { return []; },
      onAsk() { return () => { }; },
      onTunnels() { return () => { }; },
      // Set-up in the browser: a pretend key and a pretend Windows PC, so every state of Settings → SSH can be seen.
      async keyInfo(create) { return create || demoSsh.key ? (demoSsh.key = true, { publicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJyZWV6ZS1kZW1vLWtleS1vbmx5LW5vdC1yZWFsLWF0LWFsbA breeze-code', keyPath: '~/.ssh/breeze_ed25519' }) : {}; },
      async useKey(id) {
        demoSsh.key = true;
        demoSshHosts = demoSshHosts.map(h => (h.id === id ? { ...h, identity: '~/.ssh/breeze_ed25519' } : h));
        return { hosts: demoSshHosts };
      },
      async setupKey(id) {
        await wait(900);
        demoSsh.key = true;
        demoSshHosts = demoSshHosts.map(h => (h.id === id ? { ...h, identity: '~/.ssh/breeze_ed25519' } : h));
        return { ok: true, hosts: demoSshHosts };
      },
      async local() { return { ...demoSsh.local }; },
      async localSetup() {
        if (demoSsh.local.busy) return { error: 'Set-up is already running' };
        const fresh = demoSsh.local.state === 'missing';
        demoSsh.set({ busy: 'setup', installing: fresh });
        setTimeout(() => {
          demoSsh.key = true;
          const pc: SshHost = { id: 'f0f0f0f0f0f0f0f0', name: 'This PC', user: 'you', host: '127.0.0.1', port: 22, identity: '~/.ssh/breeze_ed25519' };
          demoSshHosts = [...demoSshHosts.filter(h => h.id !== pc.id), pc];
          for (const cb of demoSsh.hostCbs) cb(demoSshHosts);
          demoSsh.set({ busy: null, installing: false, state: 'working', hasKey: true });
          for (const cb of demoSsh.doneCbs) cb({ action: 'setup', ok: true, freshInstall: fresh, firewallNote: !fresh, verified: true });
        }, 2500);
        return { started: true };
      },
      async localOff() {
        demoSsh.set({ busy: 'off' });
        setTimeout(() => {
          demoSsh.set({ busy: null, state: 'off' });
          for (const cb of demoSsh.doneCbs) cb({ action: 'off', ok: true });
        }, 1200);
        return { started: true };
      },
      onHosts(cb) { demoSsh.hostCbs.push(cb); return () => { }; },
      onLocalState(cb) { demoSsh.stateCbs.push(cb); return () => { }; },
      onLocalDone(cb) { demoSsh.doneCbs.push(cb); return () => { }; },
    },
    update: { get: () => Promise.resolve({ state: 'idle' }), download: () => Promise.resolve(), install: () => Promise.resolve(), onState: () => () => {} },
    sys: {
      async detect() {
        await wait(500);
        const demoLlm = (id: string) => {
          const model = store.get<string | null>(demoLlmKey(id), null);
          const d = DEMO_LLMS[id];
          return { found: !!model, path: model ? d.url : null, version: model, models: model ? d.models : [] };
        };
        return {
          demo: true, platform: 'browser',
          agents: [
            { id: 'antigravity', name: 'Antigravity', vendor: 'Google DeepMind', url: 'https://antigravity.google/', found: false, path: null, version: 'claude-sonnet-4-6', models: ['claude-sonnet-4-6', 'gemini-3.8-flash-high', 'claude-opus-4-6-thinking', 'gemini-3.8-flash-medium', 'gemini-3.8-flash-low', 'gpt-oss-120b-medium'] },
            { id: 'gemini', name: 'Gemini', vendor: 'Google', url: 'https://aistudio.google.com/apikey', api: true, keyUrl: 'https://aistudio.google.com/apikey', sub: 'Free tier · needs a Google account', billedBy: 'Google', ...demoLlm('gemini') },
            { id: 'codex', name: 'Codex', vendor: 'OpenAI', url: 'https://developers.openai.com/codex/cli', found: false, path: null, version: null, install: 'npm install -g @openai/codex' },
            { id: 'claude', name: 'Claude', vendor: 'Anthropic', url: 'https://claude.com/claude-code', found: false, path: null, version: 'opus', models: ['fable', 'opus', 'sonnet', 'haiku'], install: 'npm install -g @anthropic-ai/claude-code' },
            { id: 'local', name: 'Ollama', vendor: 'Ollama, LM Studio or any OpenAI-compatible server', url: 'https://ollama.com/download', api: true, ...demoLlm('local') },
            { id: 'openrouter', name: 'OpenRouter', vendor: 'OpenRouter', url: 'https://openrouter.ai/keys', api: true, keyUrl: 'https://openrouter.ai/keys', sub: 'One key for hundreds of models · pay as you go', billedBy: 'OpenRouter', ...demoLlm('openrouter') },
            { id: 'deepseek', name: 'DeepSeek API', vendor: 'DeepSeek', url: 'https://platform.deepseek.com/api_keys', api: true, keyUrl: 'https://platform.deepseek.com/api_keys', sub: 'Pay as you go · needs a DeepSeek account', billedBy: 'DeepSeek', ...demoLlm('deepseek') },
          ],
          tools: [{ id: 'git', name: 'Git', found: true, version: null }, { id: 'node', name: 'Node.js', found: true, version: null },
          { id: 'dotnet', name: 'C#', found: false, version: null, optional: true, hint: 'winget install Microsoft.DotNet.SDK.10', url: 'https://dotnet.microsoft.com/download' }],
        };
      },
      async openExternal(url) { window.open(url, '_blank', 'noopener'); },
      async runCommand(cmd) { window.open('https://www.google.com/search?q=' + encodeURIComponent(cmd)); return true; },
    },
    live: (() => {
      let mockLiveRunning = false;
      return {
        async status() {
          const index = [...files.keys()].find(path => path === 'index.html' || path.endsWith('/index.html'));
          return { available: !!index, running: mockLiveRunning, url: `http://127.0.0.1:2026/${index?.replace(/index\.html$/, '') ?? ''}` };
        },
        async start() {
          const index = [...files.keys()].find(path => path === 'index.html' || path.endsWith('/index.html'));
          if (!index) throw new Error('Live Share needs an index.html file in the project');
          const url = `http://127.0.0.1:2026/${index.replace(/index\.html$/, '')}`;
          window.open(url, '_blank', 'noopener');
          mockLiveRunning = true;
          return { available: true, running: true, url };
        },
        async stop() {
          const index = [...files.keys()].find(path => path === 'index.html' || path.endsWith('/index.html'));
          mockLiveRunning = false;
          return { available: !!index, running: false, url: `http://127.0.0.1:2026/${index?.replace(/index\.html$/, '') ?? ''}` };
        },
      };
    })(),
    // Browser preview only: canned answers so every panel can be tried without the desktop app.
    llm: {
      async connect(provider, url) {
        await wait(500);
        const demo = DEMO_LLMS[provider] ?? DEMO_LLMS.local;
        store.set(demoLlmKey(provider), demo.models[0]);
        return { url: provider === 'local' ? url.trim() || demo.url : demo.url, model: demo.models[0], models: demo.models };
      },
      async setModel(provider, model) { store.set(demoLlmKey(provider), model); },
      async disconnect(provider) { store.del(demoLlmKey(provider)); },
    },
    web: {
      async searchKey() { return store.get<boolean>('breeze.demoBraveKey', false) === true; },
      async setSearchKey(key) { await wait(400); const on = !!key?.trim(); if (on) store.set('breeze.demoBraveKey', true); else store.del('breeze.demoBraveKey'); return on; },
    },
    agent: {
      async run({ mode }) {
        const id = ++demoRun;
        background(demoReplay(id, mode, (rel, text) => files.set(rel, text)));
        return id;
      },
      async stop() { /* demo runs finish on their own */ },
      async steer() { return false; },
      async answer() { /* demo runs never ask */ },
      async reply(id, reply) { const settle = demoReplies.get(id); if (settle) { demoReplies.delete(id); settle(reply); } return true; },
      async setModel() { return true; },
      // Canned replies for the conflict Duel: an advocate argues its side; the judge merges the two versions it was shown
      // (ours, then theirs' lines that ours doesn't have) in a fenced block.
      async ask({ prompt }) {
        await wait(700);
        if (!prompt.includes('You are the judge')) {
          const side = prompt.includes('Argue that the "ours"') ? 'ours' : 'theirs';
          return `Keep ${side}. It matches how the rest of this file is written, and a reader won't be surprised by it.\nIf the other side wins instead, the <b>layout</b> changes in a way nothing else here expects & the page looks different.`;
        }
        const fenced = (name: string): string[] => (new RegExp(`Version "${name}":\\n\`{4,}\\n([\\s\\S]*?)\`{4,}`).exec(prompt)?.[1] ?? '').split('\n').filter(Boolean);
        const ours = fenced('ours');
        const merged = [...ours, ...fenced('theirs').filter(l => !ours.includes(l))];
        return `Both sides have a point: the merge keeps our lines and adds what only their side has.\n\n\`\`\`css\n${merged.join('\n')}\n\`\`\``;
      },
      // Made-up numbers, so the browser preview shows what Settings → Agents looks like.
      async usage() {
        const in2h = Math.floor(Date.now() / 1000) + 7200, in4d = in2h + 4 * 86400;
        return {
          usage: { claude: 182400, codex: 46100 },
          limits: { claude: [{ label: '5-hour', used: 14, resetsAt: in2h }, { label: 'Weekly', used: 69, resetsAt: in4d }, { label: 'Weekly (Fable)', used: 22, resetsAt: in4d }], codex: [{ label: 'Monthly', used: 11, resetsAt: in4d }] },
          notes: {},
        };
      },
      // Browser preview: two weeks of made-up use, so Home's Agent tab can be seen without the desktop app.
      async history() {
        const days = 30, start = Date.now() - (days - 1) * 86_400_000;
        let seed = 11;
        const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        const make = (scale: number, kinds: boolean) => {
          const out: Record<string, TokenDay> = {};
          for (let i = 0; i < days; i++) {
            const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
            const busy = rand() < .75 ? rand() * scale : 0;
            out[day] = kinds
              ? { input: busy * .18, output: busy * .12, cacheWrite: busy * .2, cacheRead: busy * .5, other: 0, cost: busy * 4.2e-6 }
              : { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, other: busy, cost: 0 };
          }
          return out;
        };
        const ago = (h: number) => Date.now() - h * 3_600_000;
        return {
          from: new Date(start).toISOString().slice(0, 10), days,
          agents: {
            claude: { days: make(900_000, true), tools: 412, last: ago(.1), priced: true, unpriced: 0 },
            codex: { days: make(300_000, true), tools: 96, last: ago(5), priced: true, unpriced: 12_000 },
            ollama: { days: make(40_000, false), tools: 0, last: ago(50), priced: false, unpriced: 0 },
          },
        };
      },
      // Browser preview: a few made-up Claude Code and Codex chats, so the board's side bar shows imported ones.
      async chatLogs() {
        const h = (n: number) => Date.now() - n * 3_600_000, here = rootInfo?.root ?? 'C:\\demo\\project';
        return [
          { agent: 'claude', session: 'demo-claude-1', title: 'Fix the login redirect loop', at: h(2), cwd: here },
          { agent: 'codex', session: 'demo-codex-1', title: 'Add a dark theme toggle', at: h(26), cwd: here },
          { agent: 'claude', session: 'demo-claude-2', title: 'Write tests for the parser', at: h(70), cwd: 'C:\\demo\\other-app' },
        ];
      },
      async chatLog(agent, session) {
        return [
          { role: 'user', text: `What does ${session} do?`, at: Date.now() - 7_200_000 },
          { role: 'agent', text: `It was a **${agent === 'codex' ? 'Codex' : 'Claude Code'}** chat.\n\n- read the files\n- made the change`, at: Date.now() - 7_100_000 },
        ];
      },
      onEvent(cb) { agentListeners.push(cb); return () => { }; },
      async live() { return []; },
      async remoteControl() { return true; },
      onRemote() { return () => { }; },
    },
    agentTask: demoAgentTasks(),
    brain: demoBrain(),
    // MCP servers kept in the browser, so the preview can connect and remove them (nothing is started).
    mcp: {
      async list() {
        return { builtIn: [{ name: 'Breeze (built in)', type: 'http', detail: 'ask_user, propose_plan, show_image, capture_preview · for Claude Code, Codex and local models. Antigravity can\'t use them.' }], breeze: store.get<McpServer[]>('breeze.demoMcp', []), claude: [{ name: 'github', type: 'stdio', detail: 'npx -y @modelcontextprotocol/server-github', scope: 'user' }] };
      },
      async add(input) {
        const list = store.get<McpServer[]>('breeze.demoMcp', []);
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(input.name)) throw new Error('Name it with letters, numbers, - or _ (no spaces)');
        if (list.some(s => s.name === input.name)) throw new Error(`There's already a server called ${input.name}`);
        const s: McpServer = { name: input.name, type: input.type, detail: (input.type === 'http' ? input.url : input.command)?.trim() ?? '' };
        store.set('breeze.demoMcp', [...list, s]);
        return s;
      },
      async remove(name) { store.set('breeze.demoMcp', store.get<McpServer[]>('breeze.demoMcp', []).filter(s => s.name !== name)); return true; },
    },
    // Made-up skills and a plugin, so the browser preview shows the Skills view; removing one only hides it.
    skills: {
      async list() {
        const gone = store.get<string[]>('breeze.demoSkillsGone', []);
        const on = store.get<Record<string, boolean>>('breeze.demoPlugins', {});
        const sk = (agent: string, scope: AgentSkill['scope'], name: string, description: string, plugin?: string): AgentSkill =>
          ({ id: `~/.${agent}/skills/${name}`, file: `~/.${agent}/skills/${name}/SKILL.md`, folder: name, name, description, agent, scope, removable: scope === 'user', plugin });
        const skills = [
          sk('claude', 'user', 'code-review', 'Review the current diff for bugs before it ships.'),
          sk('claude', 'user', 'release-notes', 'Write release notes from the commits since the last tag.'),
          sk('codex', 'user', 'lint-fix', 'Run the linter and fix what it finds.'),
        ].filter(s => !gone.includes(s.id));
        const plugins: AgentPlugin[] = [{ id: 'design@claude-plugins', name: 'design', marketplace: 'claude-plugins', version: '1.4.0', description: 'Design critique, UX copy and handoff specs.', enabled: on['design@claude-plugins'] !== false, synced: false,
          skills: [sk('claude', 'plugin', 'ux-copy', 'Write or review microcopy and error messages.', 'design@claude-plugins'), sk('claude', 'plugin', 'design-critique', 'Structured feedback on a design.', 'design@claude-plugins')] },
          { id: 'caveman@anthropic-plugin-directory', name: 'caveman', marketplace: 'anthropic-plugin-directory', version: '1.1.2', description: 'Talk like caveman.', enabled: true, synced: true,
            skills: [sk('claude', 'plugin', 'caveman', 'Short words, short sentences, no fluff.', 'caveman@anthropic-plugin-directory')] }];
        return { skills, plugins };
      },
      async read(file) { return `---
name: ${baseName(dirName(file))}
---

# ${baseName(dirName(file))}

A skill from the browser preview. In the app this shows the skill's SKILL.md.`; },
      async remove(dir) { store.set('breeze.demoSkillsGone', [...store.get<string[]>('breeze.demoSkillsGone', []), dir]); return true; },
      async setPlugin(id, on) { store.set('breeze.demoPlugins', { ...store.get<Record<string, boolean>>('breeze.demoPlugins', {}), [id]: on }); return on; },
    },
    team: {
      async parse(text) { return { shared: text, tasks: [], unknown: [] }; },
      async claim() { throw new Error('Teams need the desktop app'); },
      async start() { throw new Error('Teams need the desktop app'); },
      async stop() { throw new Error('Teams need the desktop app'); },
      async undo() { throw new Error('Teams need the desktop app'); },
    },
    board: {
      async open() { return { boardId: 'demo', owners: {} }; },
      async run() { throw new Error('The Agent board needs the desktop app'); },
      async stop() { },
      async stopAll() { },
      async release() { },
      async owners() { return {}; },
      async clearBox() { },
    },
    lsp: {
      async open() { return { available: false }; },
      async change() { },
      async close() { },
      async completion() { return []; },
      async hover() { return null; },
      async definition() { return []; },
      async references() { return []; },
      async rename() { return {}; },
      async codeActions() { return []; },
      async applyCodeAction() { return { edits: {}, create: [], skipped: 0 }; },
      onDiagnostics() { return () => { /* no language servers in the browser */ }; },
    },
    nb: {
      async run() { throw new Error('Running notebooks needs the desktop app'); },
      async stop() { },
      onMessage() { return () => { /* no kernels in the browser */ }; },
      onState() { return () => { /* no kernels in the browser */ }; },
    },
    // The text engine is a program that ships with the desktop app.
    doc: {
      async open() { throw new Error('Large files need the desktop app'); },
      async lines() { throw new Error('Large files need the desktop app'); },
      async edit() { throw new Error('Large files need the desktop app'); },
      async undo() { throw new Error('Large files need the desktop app'); },
      async redo() { throw new Error('Large files need the desktop app'); },
      async text() { throw new Error('Large files need the desktop app'); },
      async find() { throw new Error('Large files need the desktop app'); },
      async count() { throw new Error('Large files need the desktop app'); },
      async findAll() { throw new Error('Large files need the desktop app'); },
      async lint() { throw new Error('Large files need the desktop app'); },
      async save() { throw new Error('Large files need the desktop app'); },
      async changed() { throw new Error('Large files need the desktop app'); },
      async reload() { throw new Error('Large files need the desktop app'); },
      async close() { },
      onDown() { return () => { /* no engine in the browser */ }; },
    },
    // Debugging runs the program on this computer, so the browser preview has nothing to attach to.
    debug: {
      async start() { throw new Error('Debugging needs the desktop app'); },
      async stop() { },
      async restart() { },
      async pause() { },
      async continue() { },
      async step() { },
      async runTo() { },
      async setBreakpoints() { },
      async exceptions() { },
      async scopes() { return []; },
      async children() { return []; },
      async evaluate() { throw new Error('Debugging needs the desktop app'); },
      async setValue() { throw new Error('Debugging needs the desktop app'); },
      async stdin() { return false; },
      async installNetcoredbg() { throw new Error('Debugging needs the desktop app'); },
      onEvent() { return () => { /* no events in the browser */ }; },
    },
    git: {
      async status() {
        return {
          repo: true, branch: 'main', upstream: 'origin/main', ahead: 1, behind: 1, incoming: ['index.html', 'script.js'], hasCommits: true, hasRemote: true,
          files: [{ path: 'styles.css', x: ' ', y: 'M' }, { path: 'index.html', x: 'M', y: ' ' }, { path: 'assets/new-logo.svg', x: '?', y: '?' }], ignored: []
        };
      },
      async log() {
        const commits = [
          { hash: 'd4f0b19aa', parents: ['b72e1d0aa'], author: 'You', when: '3 minutes ago', refs: ['HEAD -> main'], subject: 'Greeting script' },
          { hash: 'c3d5a8eaa', parents: ['b72e1d0aa'], author: 'You', when: '6 minutes ago', refs: ['try-dark-menu'], subject: 'Try dark menu' },
          { hash: 'b72e1d0aa', parents: ['a91f3c2aa'], author: 'You', when: '9 minutes ago', refs: [], subject: 'Add base styles' },
          { hash: 'a91f3c2aa', parents: [], author: 'You', when: '12 minutes ago', refs: ['origin/main'], subject: 'Start project' },
        ];
        return {
          head: 'd4f0b19aa',
          commits,
          details: commits.map(c => ({
            hash: c.hash, author: c.author, email: 'you@example.com', when: c.when, message: c.subject, files: [{ path: 'styles.css', added: 11, removed: 2 }]
          }))
        };
      },
      async show(hash) { return { hash, author: 'You', email: 'you@example.com', when: 'a few minutes ago', message: 'Demo checkpoint', files: [{ path: 'styles.css', added: 11, removed: 2 }] }; },
      async headText() { return null; },
      async fileLog() { return [{ hash: 'd4f0b19aa', author: 'You', when: '3 minutes ago', subject: 'Greeting script' }, { hash: 'a91f3c2aa', author: 'You', when: '12 minutes ago', subject: 'Start project' }]; },
      async fileShow() { return '@@ -1,2 +1,2 @@\n-old line\n+new line\n same line'; },
      async diff() { return '@@ -1,3 +1,3 @@\n /* Cozy, warm palette */\n-:root {\n+:root { /* demo change */\n   --bean: #2b1d12;'; },
      async init() { return ''; },
      async stage() { return ''; },
      async unstage() { return ''; },
      async untrack() { return false; },
      async discard() { /* nothing to discard in the demo */ },
      async commit() { throw new Error('Checkpoints are saved with git in the desktop app.'); },
      async branches() { return ['main', 'try-dark-menu']; },
      async switchTo() { throw new Error('Switching branches works in the desktop app.'); },
      async deleteBranch() { throw new Error('Deleting branches works in the desktop app.'); },
      async sync() { throw new Error('Push and pull work in the desktop app.'); },
      async genCommitMsg() { return 'feat: demo change'; },
      // Pull request #51's conflicts: one text file with two conflicting blocks, one file the base branch deleted, and an
      // image both changed. Like main, only the number comes in; the branches are the pull request's own.
      async prConflictStart(n) {
        const pr = demoPulls.find(p => p.number === n);
        if (!pr) throw new Error('Pull request not found');
        if (pr.head.repo === null) throw new Error('The source repository no longer exists');
        const base = pr.base, headRef = pr.head.ref;
        const lines = (...l: string[]) => l.join('\n') + '\n';
        const crlf = (s: string) => s.replaceAll('\n', '\r\n'); // styles.css has Windows line endings, to try the CRLF path
        const merged = crlf(lines('.hero {', '  padding: 4rem 1rem;', '<<<<<<< HEAD', '  background: #fff7ed;', '  color: #7c2d12;', '=======', '  background: #fef3c7;', '>>>>>>> origin/main', '}', '',
          '.nav {', '  display: flex;', '<<<<<<< HEAD', '  gap: 1.5rem;', '=======', '  gap: 2rem;', '  align-items: center;', '>>>>>>> origin/main', '}'));
        const mine = lines('function login() {', "  return fetch('/api/login');", '}');
        return { id: `demo-${n}`, number: n, base, headRef, clean: false, files: [
          { path: 'styles.css', kind: 'text', ours: crlf(lines('.hero {', '  padding: 4rem 1rem;', '  background: #fff7ed;', '  color: #7c2d12;', '}')), theirs: crlf(lines('.hero {', '  padding: 4rem 1rem;', '  background: #fef3c7;', '}')), merged, hasOurs: true, hasTheirs: true },
          { path: 'script.js', kind: 'text', ours: mine, theirs: null, merged: mine, hasOurs: true, hasTheirs: false },
          { path: 'assets/beans.jpg', kind: 'binary', ours: null, theirs: null, merged: null, hasOurs: true, hasTheirs: true },
        ] };
      },
      async prConflictFinish() { return { ok: true }; }, // nothing to push in the demo
      async prConflictAbort() { /* nothing to remove in the demo */ },
      async trustInfo() { return { needed: false }; }, // the demo repository has no settings or hooks of its own
      async trust() { return true; },
    },
    gh: {
      async prs(base) {
        const pulls = base === 'main' ? demoPulls : [];
        return { ok: true, data: { owner: 'demo', repo: 'coffee-shop-landing', pulls } };
      },
      async pr(n) {
        const p = demoPulls.find(x => x.number === n);
        return p ? { ok: true, data: p } : { ok: false, error: 'not-found', message: 'Not Found' };
      },
      async prCommits(n) { return { ok: true, data: demoPrCommits[n] || [] }; },
      async prFiles(n) { return { ok: true, data: demoPrFiles[n] || [] }; },
      async commit(sha) {
        const n = Object.keys(demoPrCommits).map(Number).find(k => demoPrCommits[k].some(c => c.sha === sha));
        return { ok: true, data: n ? demoPrFiles[n] : [] };
      },
      async repo() { return { ok: true, data: { allowMerge: true, allowSquash: true, allowRebase: true } }; },
      async merge(n) {
        const i = demoPulls.findIndex(p => p.number === n);
        if (i >= 0) demoPulls.splice(i, 1); // a merged pull request is no longer open
        return { ok: true, data: { merged: true, message: 'Merged' } };
      },
      async comments(n) { return { ok: true, data: [...(demoPrComments[n] || [])] }; }, // a copy, as IPC would give
      async comment(n, body) {
        const c: GhComment = { id: Date.now(), author: current?.login || current?.name || 'you', avatar: null, body, createdAt: new Date().toISOString(), url: '' };
        (demoPrComments[n] ||= []).push(c);
        return { ok: true, data: c };
      },
      async approve() {
        return { ok: true as const, data: { approved: true } };
      },
      async close(n) {
        const i = demoPulls.findIndex(p => p.number === n);
        if (i >= 0) demoPulls.splice(i, 1);
        return { ok: true, data: { closed: true } };
      },
      // A made-up year, quiet early on and busier lately, so the graph can be seen without the desktop app.
      async contributions(year) {
        if (current?.provider !== 'GitHub') return { ok: false, error: 'not-github' };
        const end = new Date(), start = new Date(end);
        start.setDate(start.getDate() - 364 - start.getDay());
        const weeks: GhContributions['weeks'] = [];
        let total = 0, seed = 7;
        const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          if (d.getDay() === 0 || !weeks.length) weeks.push([]);
          const lateness = (d.getTime() - start.getTime()) / (end.getTime() - start.getTime());
          const count = rand() < lateness * .9 ? Math.floor(rand() * 12 * lateness) : 0;
          total += count;
          weeks[weeks.length - 1].push({ date: d.toISOString().slice(0, 10), count, level: count ? Math.min(4, Math.ceil(count / 3)) : 0 });
        }
        return { ok: true, data: { login: 'demo', total, year: year ?? null, years: [end.getFullYear(), end.getFullYear() - 1], weeks } }; // shortcut: any year shows the same made-up data
      },
    },
    auth: {
      async user() { return current; },
      async accounts() { return { accounts, active: current ? accountKey(current) : null }; },
      async switchTo(id) {
        const u = accounts.find(a => accountKey(a) === id);
        if (!u) throw new Error('That account is no longer signed in');
        current = u;
        return u;
      },
      async start(provider) {
        const n = accounts.filter(a => a.provider === provider).length + 1;
        const user: User = { provider, name: `Demo ${provider} ${n}`, login: 'demo' + n };
        setTimeout(() => {
          accounts = [...accounts, user];
          current = user;
          authListeners.forEach(cb => cb({ t: 'done', user }));
        }, 1400);
        return { started: true };
      },
      async cancel() { /* the demo sign-in finishes by itself */ },
      async signOut() {
        accounts = accounts.filter(a => a !== current);
        current = accounts[0] ?? null;
        return current;
      },
      async remove(id) {
        accounts = accounts.filter(a => accountKey(a) !== id);
        if (current && accountKey(current) === id) current = accounts[0] ?? null;
        return current;
      },
      onEvent(cb) { authListeners.push(cb); return () => { }; },
    },
    // Browser preview: "connecting" opens the site in a new tab; the feed itself only plays in the desktop app.
    vibe: {
      async status() { return feeds(); },
      async connect(id) {
        const site = SOCIAL_SITES.find(s => s.id === id);
        if (site) window.open(site.url, '_blank', 'noopener');
        store.set('breeze.demoVibe', { ...feeds(), [id]: true });
        // The desktop app resolves when the sign-in view is closed; the preview waits for the close button too.
        return new Promise<boolean>(resolve => { demoConnectDone = () => resolve(true); });
      },
      async connectBounds() { /* no view in the browser */ },
      async connectClose() { demoConnectDone?.(); demoConnectDone = null; },
      async disconnect(id) { store.set('breeze.demoVibe', { ...feeds(), [id]: false }); },
      async show() { /* placeholder only */ },
      async bounds() { /* placeholder only */ },
      async mute() { /* placeholder only */ },
      async hide() { /* placeholder only */ },
    },
    // Emmet runs in the desktop app's main process; the browser preview has no engine for it.
    emmet: {
      async expand() { return null; },
    },
    dictate: {
      async status() { return { supported: false, ready: false }; },
      async install() { throw new Error('Voice typing is available in the desktop app'); },
      async transcribe() { return ''; },
      onProgress() { return () => { /* nothing to stop */ }; },
    },
    discord: {
      async set() { return { user: null }; },
      async clear() { /* nothing to clear in the browser */ },
    },
    // The browser can't tell the page about the battery: the saver is on only when chosen, for this visit.
    power: (() => {
      const info = (mode: PowerMode): PowerInfo => ({ mode, saver: mode === 'on', onBattery: false, lowEnd: false, reason: mode === 'on' ? 'forced' : null });
      return { async get() { return info('auto'); }, async setMode(mode: PowerMode) { return info(mode); }, onChange() { return () => { /* nothing to stop */ }; } };
    })(),
    win: {
      async reload() { location.reload(); },
      async toggleDevTools() { toast('Developer tools are available in the desktop app'); },
      async memory() { return null; },
      async quit() { window.close(); },
      edit: demoEdit,
      async theme() { /* the browser draws its own title bar */ },
      async glass() { return true; /* the page's own see-through panels show over the tab */ },
      async backdropWhere() { return null; },
      async pickBackdrop() { toast('Custom backgrounds are available in the desktop app'); return null; },
      async devIcon() { /* the tab keeps its favicon */ },
      // Nor are there window buttons: the page shows none in the browser.
      async minimize() { /* */ },
      async toggleMaximize() { /* */ },
      async close() { window.close(); },
      async isMaximized() { return false; },
      async newTerminal() { toast('Terminal windows are available in the desktop app'); },
      onMaximized() { return () => { /* */ }; },
      async termPopup() { /* */ },
      onTermMaximized() { return () => { /* */ }; },
      // No splash window in the browser: the page plays the whole launch itself (init.ts).
      async launchWait() { return null; },
      async launchShow() { /* the page is already showing */ },
      async launchFade() { /* nothing to fade over */ },
    },
  };
}

// The feeds Vibe Mode can play. Sign-in and the feed itself are handled by main.js in the desktop app.
interface SocialSite { id: string; name: string; mark: string; url: string; }
const SOCIAL_SITES: SocialSite[] = [
  { id: 'instagram', name: 'Instagram Reels', mark: '◎', url: 'https://www.instagram.com/reels/' },
  { id: 'facebook', name: 'Facebook Reels', mark: 'f', url: 'https://www.facebook.com/reel/' },
];

// Brand artwork for agents and feeds, keyed by the same id as the tint class. Anything without a file falls back to its letter or symbol.
const BRAND_ICONS: Record<string, string> = {
  codex: 'codex.png',
  claude: 'claude_white.png', // white mark on the orange tile (breeze.css)
  antigravity: 'antigravity.png',
  opencode: 'opencode.svg',
  copilot: 'githubcopilot_white.png', // light theme swaps in githubcopilot.png (breeze.css)
  instagram: 'instagram.png', facebook: 'facebook.png',
  local: 'ollama.svg',
  ollama: 'ollama.svg',
  gemini: 'gemini.svg',
  deepseek: 'deepseek.svg',
  dsh: 'deepseek.svg',
  openrouter: 'openrouter_mark.png', // light theme swaps in openrouter_mark_dark.svg (breeze.css)
};
// Browser preview only: each API agent's canned models once "connected". Ollama keeps its old storage key.
const DEMO_LLMS: Record<string, { url: string; models: string[] }> = {
  local: { url: 'http://127.0.0.1:11434/v1', models: ['llama3.1', 'qwen2.5-coder'] },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
  openrouter: { url: 'https://openrouter.ai/api/v1', models: ['google/gemini-2.5-flash', 'anthropic/claude-sonnet-4.5', 'openai/gpt-5-mini', 'x-ai/grok-4'] },
  deepseek: { url: 'https://api.deepseek.com', models: ['deepseek-flash', 'deepseek-v4-pro'] },
};
const demoLlmKey = (provider: string) => (provider === 'local' ? 'breeze.demoLlm' : `breeze.demoLlm.${provider}`);
// Logos that are a shape rather than a square tile; they show whole instead of clipped to the tile's corners.
const BARE_ICONS = new Set(['facebook']);
function brandMark(cls: string, id: string, fallback: string): string {
  const file = BRAND_ICONS[id];
  const inner = file ? `<img class="brand-img" src="../../assets/icons/${file}" alt="" draggable="false">` : esc(fallback);
  return `<span class="${cls} tint-${id}${file ? ' has-img' : ''}${file && BARE_ICONS.has(id) ? ' bare' : ''}">${inner}</span>`;
}

/* ----- Line icons: Hugeicons stroke-rounded (@hugeicons/core-free-icons, name in each comment), 24×24 IconNode format so morphicons can morph one into another ----- */
type IconNode = ReadonlyArray<readonly [string, Record<string, string | number>]>;
const SPEAKER = 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z';
const LINE_ICONS: Record<string, IconNode> = {
  plus: [['path', { d: 'M5 12h14' }], ['path', { d: 'M12 5v14' }]],
  arrowUp: [['path', { d: 'm5 12 7-7 7 7' }], ['path', { d: 'M12 19V5' }]],
  clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 6v6l4 2' }]],
  mic: [['path', { d: 'M12 19v3' }], ['path', { d: 'M19 10v2a7 7 0 0 1-14 0v-2' }], ['rect', { x: 9, y: 2, width: 6, height: 13, rx: 3 }]],
  shield: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }]],
  shieldCheck: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
  monitor: [['rect', { x: 2, y: 3, width: 20, height: 14, rx: 2 }], ['path', { d: 'M8 21h8' }], ['path', { d: 'M12 17v4' }]],
  atSign: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8' }]],
  minus: [['path', { d: 'M5 12h14' }]],
  x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
  paperclip: [['path', { d: 'm16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551' }]],
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  external: [['path', { d: 'M7 7h10v10' }], ['path', { d: 'M7 17 17 7' }]],
  rotateCcw: [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5' }]],
  rotateCw: [['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8' }], ['path', { d: 'M21 3v5h-5' }]],
  squareMinus: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M8 12h8' }]],
  // The window's maximize and restore marks, edge to edge like Minimize and Close beside them; one morphs into the other.
  winMaximize: [['rect', { x: 1.2, y: 1.2, width: 21.6, height: 21.6, rx: 3.6 }]],
  winRestore: [['rect', { x: 1.2, y: 6, width: 16.8, height: 16.8, rx: 3.6 }], ['path', { d: 'M6 1.2h13.2a3.6 3.6 0 0 1 3.6 3.6V18' }]],
  undo: [['path', { d: 'M9 14 4 9l5-5' }], ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11' }]],
  stop: [['rect', { x: 6, y: 6, width: 12, height: 12, rx: 2, fill: 'currentColor' }]],
  play: [['path', { d: 'M6 3l14 9-14 9z', fill: 'currentColor' }]],
  pause: [['rect', { x: 6, y: 4, width: 4, height: 16, rx: 1, fill: 'currentColor' }], ['rect', { x: 14, y: 4, width: 4, height: 16, rx: 1, fill: 'currentColor' }]],
  // The debugger: the activity-bar bug and the step buttons (an arc over a line, into a line, out of one).
  bug: [['path', { d: 'm8 2 1.88 1.88' }], ['path', { d: 'M14.12 3.88 16 2' }], ['path', { d: 'M9 7.13v-1a3.003 3.003 0 1 1 6 0v1' }], ['path', { d: 'M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6' }], ['path', { d: 'M12 20v-9' }], ['path', { d: 'M6.53 9C4.6 8.8 3 7.1 3 5' }], ['path', { d: 'M6 13H2' }], ['path', { d: 'M3 21c0-2.1 1.7-3.9 3.8-4' }], ['path', { d: 'M20.97 5c0 2.1-1.6 3.8-3.5 4' }], ['path', { d: 'M22 13h-4' }], ['path', { d: 'M17.2 17c2.1.1 3.8 1.9 3.8 4' }]],
  stepOver: [['path', { d: 'M21 7v6h-6' }], ['path', { d: 'M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7' }], ['circle', { cx: 12, cy: 19, r: 1.5, fill: 'currentColor' }]],
  stepInto: [['path', { d: 'M12 2v13' }], ['path', { d: 'm18 9-6 6-6-6' }], ['circle', { cx: 12, cy: 20.5, r: 1.5, fill: 'currentColor' }]],
  stepOut: [['path', { d: 'M12 15V2' }], ['path', { d: 'm6 8 6-6 6 6' }], ['circle', { cx: 12, cy: 20.5, r: 1.5, fill: 'currentColor' }]],
  send: [['path', { d: 'M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z' }], ['path', { d: 'M6 12h16' }]],
  more: [['circle', { cx: 12, cy: 12, r: 1 }], ['circle', { cx: 19, cy: 12, r: 1 }], ['circle', { cx: 5, cy: 12, r: 1 }]],
  up: [['path', { d: 'm5 12 7-7 7 7' }], ['path', { d: 'M12 19V5' }]],
  arrowLeftRight: [['path', { d: 'M8 3 4 7l4 4' }], ['path', { d: 'M4 7h16' }], ['path', { d: 'm16 21 4-4-4-4' }], ['path', { d: 'M20 17H4' }]],
  columns: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M12 3v18' }]],
  down: [['path', { d: 'M12 5v14' }], ['path', { d: 'm19 12-7 7-7-7' }]],
  chevronRight: [['path', { d: 'm9 18 6-6-6-6' }]],
  arrowRight: [['path', { d: 'M5 12h14' }], ['path', { d: 'm12 5 7 7-7 7' }]],
  chevronDown: [['path', { d: 'm6 9 6 6 6-6' }]],
  pin: [['path', { d: 'M12 17v5' }], ['path', { d: 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z' }]],
  chevronLeft: [['path', { d: 'm15 18-6-6 6-6' }]],
  sparkles: [['path', { d: 'm12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z' }], ['path', { d: 'M5 3v4' }], ['path', { d: 'M19 17v4' }], ['path', { d: 'M3 5h4' }], ['path', { d: 'M17 19h4' }]],
  backspace: [['path', { d: 'M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z' }], ['path', { d: 'm12 9 6 6' }], ['path', { d: 'm18 9-6 6' }]],
  volume: [['path', { d: SPEAKER }], ['path', { d: 'M16 9a5 5 0 0 1 0 6' }], ['path', { d: 'M19.364 18.364a9 9 0 0 0 0-12.728' }]],
  volumeOff: [['path', { d: SPEAKER }], ['path', { d: 'm22 9-6 6' }], ['path', { d: 'm16 9 6 6' }]],
  volumeMin: [['path', { d: SPEAKER }]],
  volumeLow: [['path', { d: SPEAKER }], ['path', { d: 'M16 9a5 5 0 0 1 0 6' }]],
  eye: [['path', { d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  gear: [['path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  user: [['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }], ['circle', { cx: 12, cy: 7, r: 4 }]],
  pencil: [['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z' }], ['path', { d: 'm15 5 4 4' }]],
  terminal: [['path', { d: 'M4 17l6-6-6-6' }], ['path', { d: 'M12 19h8' }]],
  code: [['path', { d: 'm16 18 6-6-6-6' }], ['path', { d: 'm8 6-6 6 6 6' }]],
  search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.3-4.3' }]],
  globe: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' }], ['path', { d: 'M2 12h20' }]],
  todo: [['path', { d: 'm3 17 2 2 4-4' }], ['path', { d: 'm3 7 2 2 4-4' }], ['path', { d: 'M13 6h8' }], ['path', { d: 'M13 12h8' }], ['path', { d: 'M13 18h8' }]],
  diamond: [['path', { d: 'M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z' }]],
  dot: [['circle', { cx: 12, cy: 12, r: 2 }]],
  timer: [['path', { d: 'M10 2h4' }], ['path', { d: 'M12 14l3-3' }], ['circle', { cx: 12, cy: 14, r: 8 }]],
  info: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 16v-4' }], ['path', { d: 'M12 8h.01' }]],
  keyboard: [['rect', { x: 2, y: 5, width: 20, height: 14, rx: 2 }], ['path', { d: 'M6 9h.01M10 9h.01M14 9h.01M18 9h.01M8 13h.01M12 13h.01M16 13h.01M7 16h10' }]],
  palette: [['path', { d: 'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z' }], ['circle', { cx: 13.5, cy: 6.5, r: .5, fill: 'currentColor' }], ['circle', { cx: 17.5, cy: 10.5, r: .5, fill: 'currentColor' }], ['circle', { cx: 6.5, cy: 12.5, r: .5, fill: 'currentColor' }], ['circle', { cx: 8.5, cy: 7.5, r: .5, fill: 'currentColor' }]],
  alert: [['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }], ['path', { d: 'M12 9v4' }], ['path', { d: 'M12 17h.01' }]],
  circleX: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm15 9-6 6' }], ['path', { d: 'm9 9 6 6' }]],
  gitBranch: [['path', { d: 'M6 3v12' }], ['circle', { cx: 18, cy: 6, r: 3 }], ['circle', { cx: 6, cy: 18, r: 3 }], ['path', { d: 'M18 9a9 9 0 0 1-9 9' }]],
  circle: [['circle', { cx: 12, cy: 12, r: 9 }]],
  copy: [['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2 }], ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }]],
  download: [['path', { d: 'M12 15V3' }], ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }], ['path', { d: 'm7 10 5 5 5-5' }]],
  circleDot: [['circle', { cx: 12, cy: 12, r: 9 }], ['circle', { cx: 12, cy: 12, r: 3, fill: 'currentColor' }]],
  phone: [['rect', { x: 5, y: 2, width: 14, height: 20, rx: 2 }], ['path', { d: 'M12 18h.01' }]],
  trash: [['path', { d: 'M3 6h18' }], ['path', { d: 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6' }], ['path', { d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' }], ['path', { d: 'M10 11v6' }], ['path', { d: 'M14 11v6' }]],
  plug: [['path', { d: 'M12 22v-5' }], ['path', { d: 'M9 8V2' }], ['path', { d: 'M15 8V2' }], ['path', { d: 'M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z' }]],
  brain: [['path', { d: 'M12 18V5' }], ['path', { d: 'M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4' }], ['path', { d: 'M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5' }], ['path', { d: 'M17.997 5.125a4 4 0 0 1 2.526 5.77' }], ['path', { d: 'M18 18a4 4 0 0 0 2-7.464' }], ['path', { d: 'M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517' }], ['path', { d: 'M6 18a4 4 0 0 1-2-7.464' }], ['path', { d: 'M6.003 5.125a4 4 0 0 0-2.526 5.77' }]],
  blocks: [['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ['path', { d: 'M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3' }]],
  puzzle: [['path', { d: 'M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z' }]],
  panelLeft: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M9 3v18' }]],
  folder: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }]],
  folderPlus: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }], ['path', { d: 'M12 10v6' }], ['path', { d: 'M9 13h6' }]],
  file: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }]],
  filePlus: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }], ['path', { d: 'M12 12v6' }], ['path', { d: 'M9 15h6' }]],
  mouse: [['rect', { x: 5, y: 2, width: 14, height: 20, rx: 7 }], ['path', { d: 'M12 6v4' }]],
  layoutGrid: [['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }], ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }]],
  maximize: [['path', { d: 'M8 3H5a2 2 0 0 0-2 2v3' }], ['path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3' }], ['path', { d: 'M3 16v3a2 2 0 0 0 2 2h3' }], ['path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3' }]],
  minimize: [['path', { d: 'M8 3v3a2 2 0 0 1-2 2H3' }], ['path', { d: 'M21 8h-3a2 2 0 0 1-2-2V3' }], ['path', { d: 'M3 16h3a2 2 0 0 1 2 2v3' }], ['path', { d: 'M16 21v-3a2 2 0 0 1 2-2h3' }]],
  home: [['path', { d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' }], ['path', { d: 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }]],
};
const formatAttr = ([k, v]: [string, string | number]): string => `${k}="${v}"`;
const iconBody = (name: string): string =>
  (LINE_ICONS[name] ?? LINE_ICONS.dot)
    .map(([tag, a]) => {
      const attrs = Object.entries(a).map(formatAttr).join(' ');
      return `<${tag} ${attrs}/>`;
    })
    .join('');
// The speaker shows the level: muted, then no, one or two waves.
const volumeIcon = (v: number): string => (v <= 0 ? 'volumeOff' : v < 34 ? 'volumeMin' : v < 67 ? 'volumeLow' : 'volume');
function svgIcon(name: string, size = 16): string {
  return `<svg class="ico-svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" data-icon="${name}" aria-hidden="true">${iconBody(name)}</svg>`;
}
// Fills the empty <svg data-i="name"> placeholders written in breeze.html.
function paintIcons(root: ParentNode = document): void {
  root.querySelectorAll<SVGSVGElement>('svg[data-i]').forEach(s => {
    const name = s.dataset.i ?? 'dot';
    const size = s.dataset.size ?? '16';
    s.classList.add('ico-svg');
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    s.dataset.icon = name;
    s.innerHTML = iconBody(name);
    delete s.dataset.i;
  });
}
// A control that changes state morphs its icon; without the library (or offline) the icon just swaps.
interface MorphHandle { morphTo(icon: IconNode, spring?: 'smooth' | 'snappy' | 'bouncy'): void; set(icon: IconNode): void; }
interface MorphLib { createMorph(el: Element, icon: IconNode, options?: { strokeWidth?: number }): MorphHandle; }
// From the page (src/renderer/breeze.html) up to the app root's node_modules. Resolved against the page: a bare
// relative import() resolves against this script's own folder.
const MORPH_URL = new URL('../../node_modules/morphicons/dist/dom.js', document.baseURI).href;
let morphLib: Promise<MorphLib | null> | null = null;
const loadMorph = (): Promise<MorphLib | null> => (morphLib ??= import(MORPH_URL).catch(() => null));
const morphs = new WeakMap<Element, MorphHandle>();
paintIcons();
void loadMorph(); // loaded up front, so the first morph starts on the frame its control shows
// Shows `from` and morphs into the icon the control already has: a view's header taking over from the last one's.
// Snappy, so it settles in about a fifth of a second. Without the library the icon simply stays.
async function morphIconFrom(host: Element, from: string): Promise<void> {
  const svg = host.querySelector<SVGSVGElement>('svg.ico-svg');
  const name = svg?.dataset.icon;
  if (!svg || !name || from === name || !LINE_ICONS[from] || !LINE_ICONS[name]) return;
  const lib = await loadMorph();
  if (!lib) return;
  let m = morphs.get(svg);
  if (m) m.set(LINE_ICONS[from]);
  else {
    svg.innerHTML = '<path/>';
    m = lib.createMorph(svg.firstElementChild as Element, LINE_ICONS[from], { strokeWidth: 1.5 });
    morphs.set(svg, m);
  }
  m.morphTo(LINE_ICONS[name], 'snappy');
}
async function setIcon(host: Element, name: string): Promise<void> {
  const svg = host.querySelector<SVGSVGElement>('svg.ico-svg');
  if (!svg || svg.dataset.icon === name || !LINE_ICONS[name]) return;
  const from = svg.dataset.icon ?? name;
  svg.dataset.icon = name;
  // The speaker gives a little bounce as its waves change: bigger going louder, a dip going quieter or muted.
  if (name.startsWith('volume') && from.startsWith('volume')) {
    const rank = (n: string) => ['volumeOff', 'volumeMin', 'volumeLow', 'volume'].indexOf(n);
    const up = rank(name) > rank(from);
    svg.animate([
      { transform: 'scale(1) rotate(0)' },
      { transform: up ? 'scale(1.28) rotate(-8deg)' : 'scale(.74) rotate(6deg)', offset: .4 },
      { transform: 'scale(1) rotate(0)' },
    ], { duration: 380, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
  }
  const lib = await loadMorph();
  if (!lib) { svg.innerHTML = iconBody(name); return; }
  let m = morphs.get(svg);
  if (!m) {
    svg.innerHTML = '<path/>';
    m = lib.createMorph(svg.firstElementChild as Element, LINE_ICONS[from] ?? LINE_ICONS[name], { strokeWidth: 1.5 });
    morphs.set(svg, m);
  }
  m.morphTo(LINE_ICONS[name]);
}

const isDesktop = !!window.breeze;
const api: BreezeApi = window.breeze ?? demoApi();

/* ----- Window buttons: drawn by the page on Windows and Linux, so they match it; macOS keeps its traffic lights ----- */
if (isDesktop && api.platform === 'darwin') document.documentElement.classList.add('mac'); // room for them (breeze.css)
if (isDesktop && api.platform !== 'darwin') {
  document.documentElement.classList.add('own-win-controls');
  $('#winControls').classList.remove('hidden');
  const max = $('#winMax');
  const showMaximized = (on: boolean) => {
    void setIcon(max, on ? 'winRestore' : 'winMaximize'); // morphs between the square and the two squares
    max.title = on ? 'Restore' : 'Maximize';
    max.setAttribute('aria-label', max.title);
  };
  $('#winMin').onclick = () => background(api.win.minimize());
  max.onclick = () => background(api.win.toggleMaximize());
  $('#winClose').onclick = () => background(api.win.close());
  api.win.onMaximized(showMaximized);
  background(api.win.isMaximized().then(showMaximized));
  // Maximizing, restoring or snapping is instant: nothing on the page animates its way to the new size. The window
  // itself resizing already makes the panels, text and chips take their new sizes at once (markWinResizing,
  // layout.ts), and such a jump (one big change after a quiet moment, unlike a drag's run of small steps) is marked
  // win-jump, so Home's cards don't glide to their new rows either (glideOnReflow, setup.ts). A ResizeObserver hears of
  // the new size in the same frame it is laid out, before it is painted; the resize event comes a frame later.
  let seen = { w: innerWidth, h: innerHeight }; // the last size handled, so the observer and the event never both act
  let lastResize = -Infinity;
  let jumpTimer: TimeoutId | undefined;
  const onSize = () => {
    const size = { w: innerWidth, h: innerHeight };
    if (size.w === seen.w && size.h === seen.h) return;
    const jump = Math.max(Math.abs(size.w - seen.w), Math.abs(size.h - seen.h)) >= 24;
    seen = size;
    markWinResizing();
    const now = performance.now();
    if (now - lastResize > 250 && jump) {
      document.documentElement.classList.add('win-jump');
      clearTimeout(jumpTimer);
      jumpTimer = setTimeout(() => document.documentElement.classList.remove('win-jump'), 300);
    }
    lastResize = now;
  };
  new ResizeObserver(onSize).observe(document.documentElement);
  addEventListener('resize', onSize); // a change the observer didn't see (the page's height didn't follow the window's)
}
const appVersion = api.version || '0.5.2';
const LINE_ICONS: Record<string, IconNode> = {
  plus: [['path', { d: 'M12.001 4.00101V20.001' }], ['path', { d: 'M20.001 12.001L4.00098 12.001' }]], // Add01Icon
  arrowUp: [['path', { d: 'M12 5.5V19' }], ['path', { d: 'M18 11C18 11 13.5811 5.00001 12 5C10.4188 4.99999 6 11 6 11' }]], // ArrowUp02Icon
  clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 8V12L14 14' }]], // Clock01Icon
  mic: [['path', { d: 'M7 6.5C7 4.01472 9.01472 2 11.5 2C13.9853 2 16 4.01472 16 6.5V11.5C16 13.9853 13.9853 16 11.5 16C9.01472 16 7 13.9853 7 11.5V6.5Z' }], ['path', { d: 'M11.5 19H11.0828C7.57267 19 4.57706 16.4623 4 13M11.5 19H11.9172C15.4273 19 18.4229 16.4623 19 13M11.5 19V22' }]], // Mic01Icon
  shield: [['path', { d: 'M18.7088 3.49534C16.8165 2.55382 14.5009 2 12 2C9.4991 2 7.1835 2.55382 5.29116 3.49534C4.36318 3.95706 3.89919 4.18792 3.4496 4.91378C3 5.63965 3 6.34248 3 7.74814V11.2371C3 16.9205 7.54236 20.0804 10.173 21.4338C10.9067 21.8113 11.2735 22 12 22C12.7265 22 13.0933 21.8113 13.8269 21.4338C16.4576 20.0804 21 16.9205 21 11.2371L21 7.74814C21 6.34249 21 5.63966 20.5504 4.91378C20.1008 4.18791 19.6368 3.95706 18.7088 3.49534Z' }]], // Shield01Icon
  shieldCheck: [['path', { d: 'M18.7088 3.49534C16.8165 2.55382 14.5009 2 12 2C9.4991 2 7.1835 2.55382 5.29116 3.49534C4.36318 3.95706 3.89919 4.18792 3.4496 4.91378C3 5.63965 3 6.34248 3 7.74814V11.2371C3 16.9205 7.54236 20.0804 10.173 21.4338C10.9067 21.8113 11.2735 22 12 22C12.7265 22 13.0933 21.8113 13.8269 21.4338C16.4576 20.0804 21 16.9205 21 11.2371L21 7.74814C21 6.34249 21 5.63966 20.5504 4.91378C20.1008 4.18791 19.6368 3.95706 18.7088 3.49534Z' }], ['path', { d: 'M9 11.5C9 11.5 10.4079 11.7519 11 13.5C11 13.5 12.5 10.5 15 9.5' }]], // SecurityCheckIcon
  monitor: [['path', { d: 'M14 21H16M14 21C13.1716 21 12.5 20.3284 12.5 19.5V17L12 17M14 21H10M10 21H8M10 21C10.8284 21 11.5 20.3284 11.5 19.5V17L12 17M12 17V21' }], ['path', { d: 'M16 3H8C5.17157 3 3.75736 3 2.87868 3.87868C2 4.75736 2 6.17157 2 9V11C2 13.8284 2 15.2426 2.87868 16.1213C3.75736 17 5.17157 17 8 17H16C18.8284 17 20.2426 17 21.1213 16.1213C22 15.2426 22 13.8284 22 11V9C22 6.17157 22 4.75736 21.1213 3.87868C20.2426 3 18.8284 3 16 3Z' }]], // ComputerIcon
  atSign: [['path', { d: 'M15.6 8.40033V12.9003C15.6 14.3915 16.8088 15.6003 18.3 15.6003C19.7912 15.6003 21 14.3915 21 12.9003V12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21C14.0265 21 15.8965 20.3302 17.4009 19.2M15.6 12.0003C15.6 13.9886 13.9882 15.6003 12 15.6003C10.0118 15.6003 8.4 13.9886 8.4 12.0003C8.4 10.0121 10.0118 8.40033 12 8.40033C13.9882 8.40033 15.6 10.0121 15.6 12.0003Z' }]], // AtIcon
  minus: [['path', { d: 'M20 12L4 12' }]], // MinusSignIcon
  x: [['path', { d: 'M18.9991 19L5 5.00098' }], ['path', { d: 'M19 5L5.00092 18.999' }]], // Cancel01Icon
  paperclip: [['path', { d: 'M9.5 8V14.5C9.5 15.8807 10.6193 17 12 17C13.3807 17 14.5 15.8807 14.5 14.5V6.5C14.5 4.01472 12.4853 2 10 2C7.51472 2 5.5 4.01472 5.5 6.5V15.5C5.5 19.0899 8.41015 22 12 22C15.5899 22 18.5 19.0899 18.5 15.5V6' }]], // Attachment01Icon
  check: [['path', { d: 'M5 14L8.5 17.5L19 6.5' }]], // Tick02Icon
  external: [['path', { d: 'M9 6.65032C9 6.65032 15.9383 6.10759 16.9154 7.08463C17.8924 8.06167 17.3496 15 17.3496 15M16.5 7.5L6.5 17.5' }]], // ArrowUpRight01Icon
  rotateCw: [['path', { d: 'M20.4879 15C19.2524 18.4956 15.9187 21 12 21C7.02943 21 3 16.9706 3 12C3 7.02943 7.02943 3 12 3C15.7292 3 18.9286 5.26806 20.2941 8.5' }], ['path', { d: 'M15 9H18C19.4142 9 20.1213 9 20.5607 8.56066C21 8.12132 21 7.41421 21 6V3' }]], // Refresh01Icon
  squareMinus: [['path', { d: 'M2.5 12C2.5 7.52166 2.5 5.28249 3.89124 3.89124C5.28249 2.5 7.52166 2.5 12 2.5C16.4783 2.5 18.7175 2.5 20.1088 3.89124C21.5 5.28249 21.5 7.52166 21.5 12C21.5 16.4783 21.5 18.7175 20.1088 20.1088C18.7175 21.5 16.4783 21.5 12 21.5C7.52166 21.5 5.28249 21.5 3.89124 20.1088C2.5 18.7175 2.5 16.4783 2.5 12Z' }], ['path', { d: 'M16 12H8' }]], // MinusSignSquareIcon
  undo: [['path', { d: 'M12 21C16.9706 21 21 16.9706 21 12C21 7.02944 16.9706 3 12 3C8.66873 3 5.76018 4.80989 4.20404 7.5' }], ['path', { d: 'M3 3V4.27816C3 6.47004 3 7.56599 3.70725 8.16512C4.4145 8.76425 5.49553 8.58408 7.6576 8.22373L9 8' }]], // Undo02Icon
  stop: [['path', { d: 'M4 12C4 8.72077 4 7.08116 4.81382 5.91891C5.1149 5.48891 5.48891 5.1149 5.91891 4.81382C7.08116 4 8.72077 4 12 4C15.2792 4 16.9188 4 18.0811 4.81382C18.5111 5.1149 18.8851 5.48891 19.1862 5.91891C20 7.08116 20 8.72077 20 12C20 15.2792 20 16.9188 19.1862 18.0811C18.8851 18.5111 18.5111 18.8851 18.0811 19.1862C16.9188 20 15.2792 20 12 20C8.72077 20 7.08116 20 5.91891 19.1862C5.48891 18.8851 5.1149 18.5111 4.81382 18.0811C4 16.9188 4 15.2792 4 12Z', fill: 'currentColor' }]], // StopIcon
  play: [['path', { d: 'M18.8906 12.846C18.5371 14.189 16.8667 15.138 13.5257 17.0361C10.296 18.8709 8.6812 19.7884 7.37983 19.4196C6.8418 19.2671 6.35159 18.9776 5.95624 18.5787C5 17.6139 5 15.7426 5 12C5 8.2574 5 6.3861 5.95624 5.42132C6.35159 5.02245 6.8418 4.73288 7.37983 4.58042C8.6812 4.21165 10.296 5.12907 13.5257 6.96393C16.8667 8.86197 18.5371 9.811 18.8906 11.154C19.0365 11.7084 19.0365 12.2916 18.8906 12.846Z', fill: 'currentColor' }]], // PlayIcon
  pause: [['path', { d: 'M4 7C4 5.58579 4 4.87868 4.43934 4.43934C4.87868 4 5.58579 4 7 4C8.41421 4 9.12132 4 9.56066 4.43934C10 4.87868 10 5.58579 10 7V17C10 18.4142 10 19.1213 9.56066 19.5607C9.12132 20 8.41421 20 7 20C5.58579 20 4.87868 20 4.43934 19.5607C4 19.1213 4 18.4142 4 17V7Z', fill: 'currentColor' }], ['path', { d: 'M14 7C14 5.58579 14 4.87868 14.4393 4.43934C14.8787 4 15.5858 4 17 4C18.4142 4 19.1213 4 19.5607 4.43934C20 4.87868 20 5.58579 20 7V17C20 18.4142 20 19.1213 19.5607 19.5607C19.1213 20 18.4142 20 17 20C15.5858 20 14.8787 20 14.4393 19.5607C14 19.1213 14 18.4142 14 17V7Z', fill: 'currentColor' }]], // PauseIcon
  bug: [['path', { d: 'M3.01309 4.99084C2.89323 6.05084 3.55249 8.42285 6.48923 8.42285' }], ['path', { d: 'M17.5951 8.38081C18.8357 8.57881 21.1132 7.49881 20.9957 5.00281' }], ['path', { d: 'M20.9928 20.9989C21.0528 19.9429 20.1777 17.5549 17.599 17.4229' }], ['path', { d: 'M6.45163 17.4708C5.65013 17.2308 3.01306 18.3348 3.01306 20.9988' }], ['path', { d: 'M9.3299 6.11884C9.35388 5.09884 9.84533 2.99884 12.0029 2.99884C13.9208 2.99884 14.5861 4.61884 14.676 6.11884M6.26131 9.41884C6.38118 8.63884 7.29216 6.81484 9.36586 6.63484C11.4635 6.55564 14.3403 6.58684 14.8797 6.67084C15.5869 6.73377 17.2951 7.43884 17.7506 9.41884C17.9124 10.4388 17.8285 11.8788 17.8524 12.7188C17.8165 13.5588 17.9207 15.2623 17.7565 16.1388C17.6367 17.0988 16.9894 18.4668 16.1024 19.3068C14.7838 20.7228 11.1639 22.2108 8.03534 19.4508C6.41713 17.8908 6.30925 16.3788 6.18939 15.7788C6.15725 15.4571 6.15875 13.8763 6.16541 12.3588C6.14144 11.046 6.17235 9.78063 6.26131 9.41884Z' }], ['path', { d: 'M3.01306 12.8988H5.9498' }], ['path', { d: 'M20.9929 12.8988L18.1161 12.8988' }], ['path', { d: 'M12.0033 16.4988L12.0033 20.2788' }]], // Bug01Icon
  stepOver: [['path', { d: 'M14 14L15.5858 15.8398C16.2525 16.6133 16.5858 17 17 17C17.4142 17 17.7475 16.6133 18.4142 15.8398L20 14' }], ['path', { d: 'M17 17V11C17 8.19108 17 6.78661 16.3259 5.77772C16.034 5.34096 15.659 4.96596 15.2223 4.67412C14.2134 4 12.8089 4 10 4C7.19108 4 5.78661 4 4.77772 4.67412C4.34096 4.96596 3.96596 5.34096 3.67412 5.77772C3 6.78661 3 8.19108 3 11L3 17' }], ['path', { d: 'M7 20H13' }]], // StepOverIcon
  stepInto: [['path', { d: 'M9 14L10.5858 15.8398C11.2525 16.6133 11.5858 17 12 17C12.4142 17 12.7475 16.6133 13.4142 15.8398L15 14' }], ['path', { d: 'M12 16.5V12C12 8.22876 12 6.34315 10.8284 5.17157C9.65685 4 7.77124 4 4 4H3' }], ['path', { d: 'M3 20H9' }], ['path', { d: 'M15 20H21' }]], // StepIntoIcon
  stepOut: [['path', { d: 'M18 10L19.8398 8.41421C20.6133 7.74755 21 7.41421 21 7C21 6.58579 20.6133 6.25245 19.8398 5.58579L18 4' }], ['path', { d: 'M12 18V15C12 11.2288 12 9.34315 13.1716 8.17157C14.3431 7 16.2288 7 20 7H21' }], ['path', { d: 'M3 21H9' }], ['path', { d: 'M15 21H21' }]], // StepOutIcon
  send: [['path', { d: 'M21.0477 3.05293C18.8697 0.707363 2.48648 6.4532 2.50001 8.551C2.51535 10.9299 8.89809 11.6617 10.6672 12.1581C11.7311 12.4565 12.016 12.7625 12.2613 13.8781C13.3723 18.9305 13.9301 21.4435 15.2014 21.4996C17.2278 21.5892 23.1733 5.342 21.0477 3.05293Z' }], ['path', { d: 'M11.4999 12.5L14.9999 9' }]], // SentIcon
  more: [['path', { d: 'M6.00449 12.5V12M18.0045 12.5V12M12.0045 12.5V12M7.00449 12.5C7.00449 11.9477 6.55677 11.5 6.00449 11.5C5.4522 11.5 5.00449 11.9477 5.00449 12.5C5.00449 13.0523 5.4522 13.5 6.00449 13.5C6.55677 13.5 7.00449 13.0523 7.00449 12.5ZM19.0045 12.5C19.0045 11.9477 18.5568 11.5 18.0045 11.5C17.4522 11.5 17.0045 11.9477 17.0045 12.5C17.0045 13.0523 17.4522 13.5 18.0045 13.5C18.5568 13.5 19.0045 13.0523 19.0045 12.5ZM13.0045 12.5C13.0045 11.9477 12.5568 11.5 12.0045 11.5C11.4522 11.5 11.0045 11.9477 11.0045 12.5C11.0045 13.0523 11.4522 13.5 12.0045 13.5C12.5568 13.5 13.0045 13.0523 13.0045 12.5Z' }]], // MoreHorizontalIcon
  up: [['path', { d: 'M12 5.5V19' }], ['path', { d: 'M18 11C18 11 13.5811 5.00001 12 5C10.4188 4.99999 6 11 6 11' }]], // ArrowUp02Icon
  arrowLeftRight: [['path', { d: 'M19 9H6.65856C5.65277 9 5.14987 9 5.02472 8.69134C4.89957 8.38268 5.25517 8.01942 5.96637 7.29289L8.21091 5' }], ['path', { d: 'M5 15H17.3414C18.3472 15 18.8501 15 18.9753 15.3087C19.1004 15.6173 18.7448 15.9806 18.0336 16.7071L15.7891 19' }]], // ArrowDataTransferHorizontalIcon
  columns: [['path', { d: 'M3.89124 3.89124C5.28249 2.5 7.52166 2.5 12 2.5C16.4783 2.5 18.7175 2.5 20.1088 3.89124C21.5 5.28249 21.5 7.52166 21.5 12C21.5 16.4783 21.5 18.7175 20.1088 20.1088C18.7175 21.5 16.4783 21.5 12 21.5C7.52166 21.5 5.28249 21.5 3.89124 20.1088C2.5 18.7175 2.5 16.4783 2.5 12C2.5 7.52166 2.5 5.28249 3.89124 3.89124Z' }], ['path', { d: 'M12 2.5V21.5' }]], // LayoutTwoColumnIcon
  down: [['path', { d: 'M12 18.502V5.00195' }], ['path', { d: 'M18 13.002C18 13.002 13.5811 19.0019 12 19.002C10.4188 19.002 6 13.002 6 13.002' }]], // ArrowDown02Icon
  chevronRight: [['path', { d: 'M9.00005 6C9.00005 6 15 10.4189 15 12C15 13.5812 9 18 9 18' }]], // ArrowRight01Icon
  arrowRight: [['path', { d: 'M18.5 12L4.99997 12' }], ['path', { d: 'M13 18C13 18 19 13.5811 19 12C19 10.4188 13 6 13 6' }]], // ArrowRight02Icon
  chevronDown: [['path', { d: 'M18 9.00005C18 9.00005 13.5811 15 12 15C10.4188 15 6 9 6 9' }]], // ArrowDown01Icon
  pin: [['path', { d: 'M3 21L8 16' }], ['path', { d: 'M13.2585 18.8714C9.51516 18.0215 5.97844 14.4848 5.12853 10.7415C4.99399 10.1489 4.92672 9.85266 5.12161 9.37197C5.3165 8.89129 5.55457 8.74255 6.03071 8.44509C7.10705 7.77265 8.27254 7.55888 9.48209 7.66586C11.1793 7.81598 12.0279 7.89104 12.4512 7.67048C12.8746 7.44991 13.1622 6.93417 13.7376 5.90269L14.4664 4.59604C14.9465 3.73528 15.1866 3.3049 15.7513 3.10202C16.316 2.89913 16.6558 3.02199 17.3355 3.26771C18.9249 3.84236 20.1576 5.07505 20.7323 6.66449C20.978 7.34417 21.1009 7.68401 20.898 8.2487C20.6951 8.8134 20.2647 9.05346 19.4039 9.53358L18.0672 10.2792C17.0376 10.8534 16.5229 11.1406 16.3024 11.568C16.0819 11.9955 16.162 12.8256 16.3221 14.4859C16.4399 15.7068 16.2369 16.88 15.5555 17.9697C15.2577 18.4458 15.1088 18.6839 14.6283 18.8786C14.1477 19.0733 13.8513 19.006 13.2585 18.8714Z' }]], // PinIcon
  chevronLeft: [['path', { d: 'M15 6C15 6 9.00001 10.4189 9 12C8.99999 13.5812 15 18 15 18' }]], // ArrowLeft01Icon
  sparkles: [['path', { d: 'M15 2L15.5387 4.39157C15.9957 6.42015 17.5798 8.00431 19.6084 8.46127L22 9L19.6084 9.53873C17.5798 9.99569 15.9957 11.5798 15.5387 13.6084L15 16L14.4613 13.6084C14.0043 11.5798 12.4202 9.99569 10.3916 9.53873L8 9L10.3916 8.46127C12.4201 8.00431 14.0043 6.42015 14.4613 4.39158L15 2Z' }], ['path', { d: 'M7 12L7.38481 13.7083C7.71121 15.1572 8.84275 16.2888 10.2917 16.6152L12 17L10.2917 17.3848C8.84275 17.7112 7.71121 18.8427 7.38481 20.2917L7 22L6.61519 20.2917C6.28879 18.8427 5.15725 17.7112 3.70827 17.3848L2 17L3.70827 16.6152C5.15725 16.2888 6.28879 15.1573 6.61519 13.7083L7 12Z' }]], // SparklesIcon
  eye: [['path', { d: 'M21.544 11.045C21.848 11.4713 22 11.6845 22 12C22 12.3155 21.848 12.5287 21.544 12.955C20.1779 14.8706 16.6892 19 12 19C7.31078 19 3.8221 14.8706 2.45604 12.955C2.15201 12.5287 2 12.3155 2 12C2 11.6845 2.15201 11.4713 2.45604 11.045C3.8221 9.12944 7.31078 5 12 5C16.6892 5 20.1779 9.12944 21.544 11.045Z' }], ['path', { d: 'M15 12C15 10.3431 13.6569 9 12 9C10.3431 9 9 10.3431 9 12C9 13.6569 10.3431 15 12 15C13.6569 15 15 13.6569 15 12Z' }]], // ViewIcon
  gear: [['path', { d: 'M3.95631 10.5829L3.03254 9.07084C2.74505 8.60024 2.7389 8.00978 3.01652 7.5333L3.63533 6.47124C3.90953 6.00064 4.41721 5.71571 4.96162 5.7269L6.69131 5.76245C6.92616 5.76728 7.15379 5.68727 7.34333 5.54846C7.79531 5.21745 8.28334 4.93276 8.80042 4.70139C9.01191 4.60675 9.19222 4.45165 9.30469 4.24903L10.1203 2.77965C10.3847 2.30328 10.8865 2.00781 11.4312 2.00781H12.6937C13.2384 2.00781 13.7403 2.30329 14.0047 2.77966L14.8202 4.24902C14.9327 4.45165 15.113 4.60675 15.3245 4.70139C15.8416 4.93274 16.3296 5.2174 16.7815 5.54838C16.9711 5.68718 17.1987 5.76718 17.4336 5.76235L19.1634 5.72676C19.7078 5.71557 20.2155 6.00049 20.4897 6.47111L21.1085 7.53314C21.3862 8.00963 21.38 8.60009 21.0925 9.07068L20.1687 10.5828C20.0481 10.7803 20.002 11.0134 20.0235 11.2439C20.0707 11.7486 20.0707 12.267 20.0235 12.7717C20.002 13.0022 20.0481 13.2353 20.1687 13.4329L21.0924 14.9448C21.3799 15.4154 21.3861 16.0058 21.1084 16.4823L20.4896 17.5444C20.2154 18.015 19.7077 18.2999 19.1633 18.2887L17.4338 18.2531C17.1989 18.2483 16.9713 18.3283 16.7817 18.4671C16.3297 18.7982 15.8416 19.0829 15.3245 19.3142C15.113 19.4089 14.9327 19.564 14.8202 19.7666L14.0047 21.236C13.7403 21.7123 13.2384 22.0078 12.6937 22.0078H11.4312C10.8866 22.0078 10.3847 21.7123 10.1203 21.236L9.30468 19.7665C9.19222 19.5639 9.01191 19.4088 8.80042 19.3142C8.28329 19.0828 7.79519 18.798 7.34316 18.467C7.15362 18.3282 6.92597 18.2482 6.69111 18.253L4.96175 18.2886C4.41733 18.2998 3.90963 18.0148 3.63543 17.5442L3.01663 16.4822C2.739 16.0057 2.74515 15.4152 3.03264 14.9446L3.95631 13.4327C4.07699 13.2351 4.12309 13.002 4.10154 12.7715C4.05437 12.267 4.05438 11.7486 4.10154 11.244C4.12308 11.0135 4.07699 10.7805 3.95631 10.5829Z' }], ['circle', { cx: 12.0625, cy: 12.0078, r: 3.5 }]], // Settings01Icon
  user: [['path', { d: 'M20 21.0001C19.713 17.269 16.7289 14.3151 12.995 14.0662L12 13.9999C11.6446 14.0096 11.3134 14.0225 11.0008 14.0378C7.3 14.2192 4.28417 17.3057 4 21.0001' }], ['circle', { cx: 12, cy: 6.99988, r: 4 }]], // UserIcon
  pencil: [['path', { d: 'M15.2141 5.98239L16.6158 4.58063C17.39 3.80646 18.6452 3.80646 19.4194 4.58063C20.1935 5.3548 20.1935 6.60998 19.4194 7.38415L18.0176 8.78591M15.2141 5.98239L6.98023 14.2163C5.93493 15.2616 5.41226 15.7842 5.05637 16.4211C4.70047 17.058 4.3424 18.5619 4 20C5.43809 19.6576 6.94199 19.2995 7.57889 18.9436C8.21579 18.5877 8.73844 18.0651 9.78375 17.0198L18.0176 8.78591M15.2141 5.98239L18.0176 8.78591' }], ['path', { d: 'M11 20H17' }]], // PencilEdit01Icon
  terminal: [['path', { d: 'M4.00004 17C4.00004 17 9.99999 12.5811 10 11C10 9.41884 4 5 4 5' }], ['path', { d: 'M12 19H20' }]], // TerminalIcon
  code: [['path', { d: 'M16 6.99998L19.0664 9.64296C20.3554 10.7541 21 11.3096 21 12C21 12.6903 20.3555 13.2459 19.0664 14.357L16 17' }], ['path', { d: 'M8 6.99998L4.93365 9.64296C3.64455 10.7541 3 11.3096 3 12C3 12.6903 3.64455 13.2459 4.93365 14.357L8 17' }]], // CodeIcon
  search: [['path', { d: 'M17 17L21 21' }], ['path', { d: 'M19 11C19 6.58172 15.4183 3 11 3C6.58172 3 3 6.58172 3 11C3 15.4183 6.58172 19 11 19C15.4183 19 19 15.4183 19 11Z' }]], // Search01Icon
  globe: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M8 12C8 18 12 22 12 22C12 22 16 18 16 12C16 6 12 2 12 2C12 2 8 6 8 12Z' }], ['path', { d: 'M21 15H3' }], ['path', { d: 'M21 9H3' }]], // Globe02Icon
  todo: [['path', { d: 'M11 6L21 6' }], ['path', { d: 'M11 12L21 12' }], ['path', { d: 'M11 18L21 18' }], ['path', { d: 'M3 7.39286C3 7.39286 4 8.04466 4.5 9C4.5 9 6 5.25 8 4' }], ['path', { d: 'M3 18.3929C3 18.3929 4 19.0447 4.5 20C4.5 20 6 16.25 8 15' }]], // CheckListIcon
  diamond: [['path', { d: 'M5.92089 5.92089C8.15836 3.68342 9.2771 2.56468 10.5857 2.19562C11.5105 1.93479 12.4895 1.93479 13.4143 2.19562C14.7229 2.56468 15.8416 3.68342 18.0791 5.92089C20.3166 8.15836 21.4353 9.2771 21.8044 10.5857C22.0652 11.5105 22.0652 12.4895 21.8044 13.4143C21.4353 14.7229 20.3166 15.8416 18.0791 18.0791C15.8416 20.3166 14.7229 21.4353 13.4143 21.8044C12.4895 22.0652 11.5105 22.0652 10.5857 21.8044C9.2771 21.4353 8.15836 20.3166 5.92089 18.0791C3.68342 15.8416 2.56468 14.7229 2.19562 13.4143C1.93479 12.4895 1.93479 11.5105 2.19562 10.5857C2.56468 9.2771 3.68342 8.15836 5.92089 5.92089Z' }]], // DiamondIcon
  timer: [['path', { d: 'M11.0809 13.152L8 7L13.4196 11.2796C14.1901 11.888 14.1941 13.0472 13.4277 13.6607C12.6614 14.2743 11.5189 14.0266 11.0809 13.152Z' }], ['path', { d: 'M5 4.82C3.14864 6.63902 2 9.17385 2 11.9776C2 17.5129 6.47715 22.0001 12 22.0001C17.5228 22.0001 22 17.5129 22 11.9776C22 7.1242 18.5581 3.07656 13.9872 2.15288C13.1512 1.98394 12.7332 1.89947 12.3666 2.20022C12 2.50097 12 2.98714 12 3.95949V4.96175' }]], // Timer01Icon
  info: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 16V12' }], ['path', { d: 'M12.125 8.25H12M12.25 8.25C12.25 8.11193 12.1381 8 12 8C11.8619 8 11.75 8.11193 11.75 8.25C11.75 8.38807 11.8619 8.5 12 8.5C12.1381 8.5 12.25 8.38807 12.25 8.25Z' }]], // InformationCircleIcon
  keyboard: [['path', { d: 'M14.5 7H9.5C6.21252 7 4.56878 7 3.46243 7.90796C3.25989 8.07418 3.07418 8.25989 2.90796 8.46243C2 9.56878 2 11.2125 2 14.5C2 17.7875 2 19.4312 2.90796 20.5376C3.07418 20.7401 3.25989 20.9258 3.46243 21.092C4.56878 22 6.21252 22 9.5 22H14.5C17.7875 22 19.4312 22 20.5376 21.092C20.7401 20.9258 20.9258 20.7401 21.092 20.5376C22 19.4312 22 17.7875 22 14.5C22 11.2125 22 9.56878 21.092 8.46243C20.9258 8.25989 20.7401 8.07418 20.5376 7.90796C19.4312 7 17.7875 7 14.5 7Z' }], ['path', { d: 'M12 7V5C12 4.44772 12.4477 4 13 4C13.5523 4 14 3.55228 14 3V2' }], ['path', { d: 'M7 12L8 12' }], ['path', { d: 'M11.5 12L12.5 12' }], ['path', { d: 'M16 12L17 12' }], ['path', { d: 'M7 17L17 17' }]], // KeyboardIcon
  palette: [['path', { d: 'M22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C12.8417 22 14 22.1163 14 21C14 20.391 13.6832 19.9212 13.3686 19.4544C12.9082 18.7715 12.4523 18.0953 13 17C13.6667 15.6667 14.7778 15.6667 16.4815 15.6667C17.3334 15.6667 18.3334 15.6667 19.5 15.5C21.601 15.1999 22 13.9084 22 12Z' }], ['circle', { cx: 9.5, cy: 8.5, r: 1.5 }], ['circle', { cx: 16.5, cy: 9.5, r: 1.5 }], ['path', { d: 'M7.125 15H7M7.25 15C7.25 15.1381 7.13807 15.25 7 15.25C6.86193 15.25 6.75 15.1381 6.75 15C6.75 14.8619 6.86193 14.75 7 14.75C7.13807 14.75 7.25 14.8619 7.25 15Z' }]], // PaintBoardIcon
  alert: [['path', { d: 'M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z' }], ['path', { d: 'M12 9V13' }], ['path', { d: 'M12.125 16.75H12M12.25 16.75C12.25 16.8881 12.1381 17 12 17C11.8619 17 11.75 16.8881 11.75 16.75C11.75 16.6119 11.8619 16.5 12 16.5C12.1381 16.5 12.25 16.6119 12.25 16.75Z' }]], // Alert02Icon
  circleX: [['path', { d: 'M22 12C22 6.47715 17.5228 2 12 2C6.47715 2 2 6.47715 2 12C2 17.5228 6.47715 22 12 22C17.5228 22 22 17.5228 22 12Z' }], ['path', { d: 'M14.9994 15L12 12.0003M12 12.0003L9 9M12 12.0003L9.00064 15M12 12.0003L15 9' }]], // CancelCircleIcon
  gitBranch: [['path', { d: 'M7 19H13C15.8284 19 17.2426 19 18.1213 18.1213C19 17.2426 19 15.8284 19 13V10M19 10C19.7002 10 21.0085 11.9943 21.5 12.5M19 10C18.2998 10 16.9915 11.9943 16.5 12.5' }], ['path', { d: 'M5 7L5 17' }], ['circle', { cx: 5, cy: 5, r: 2 }], ['circle', { cx: 19, cy: 5, r: 2 }], ['circle', { cx: 5, cy: 19, r: 2 }]], // GitBranchIcon
  copy: [['path', { d: 'M7.5 14.5C7.5 11.2002 7.5 9.55025 8.52513 8.52513C9.55025 7.5 11.2002 7.5 14.5 7.5C17.7998 7.5 19.4497 7.5 20.4749 8.52513C21.5 9.55025 21.5 11.2002 21.5 14.5C21.5 17.7998 21.5 19.4497 20.4749 20.4749C19.4497 21.5 17.7998 21.5 14.5 21.5C11.2002 21.5 9.55025 21.5 8.52513 20.4749C7.5 19.4497 7.5 17.7998 7.5 14.5Z' }], ['path', { d: 'M7.5 16.5C6.10355 16.5 5.40533 16.5 4.84402 16.3036C3.83866 15.9518 3.0482 15.1613 2.69641 14.156C2.5 13.5947 2.5 12.8964 2.5 11.5V9.5C2.5 6.20017 2.5 4.55025 3.52513 3.52513C4.55025 2.5 6.20017 2.5 9.5 2.5H11.5C12.8964 2.5 13.5947 2.5 14.156 2.69641C15.1613 3.0482 15.9518 3.83866 16.3036 4.84402C16.5 5.40533 16.5 6.10355 16.5 7.5' }]], // Copy01Icon
  download: [['path', { d: 'M2.99969 17.0002C2.99969 17.9302 2.99969 18.3952 3.10192 18.7767C3.37932 19.8119 4.18796 20.6206 5.22324 20.898C5.60474 21.0002 6.06972 21.0002 6.99969 21.0002L16.9997 21.0002C17.9297 21.0002 18.3947 21.0002 18.7762 20.898C19.8114 20.6206 20.6201 19.8119 20.8975 18.7767C20.9997 18.3952 20.9997 17.9302 20.9997 17.0002' }], ['path', { d: 'M16.4998 11.5002C16.4998 11.5002 13.1856 16.0002 11.9997 16.0002C10.8139 16.0002 7.49976 11.5002 7.49976 11.5002M11.9997 15.0002V3.00016' }]], // Download01Icon
  circleDot: [['circle', { cx: 12, cy: 12, r: 9 }], ['circle', { cx: 12, cy: 12, r: 4, fill: 'currentColor' }]], // RadioButtonIcon
  phone: [['path', { d: 'M13.5 2H10.5C8.14298 2 6.96447 2 6.23223 2.73223C5.5 3.46447 5.5 4.64298 5.5 7V17C5.5 19.357 5.5 20.5355 6.23223 21.2678C6.96447 22 8.14298 22 10.5 22H13.5C15.857 22 17.0355 22 17.7678 21.2678C18.5 20.5355 18.5 19.357 18.5 17V7C18.5 4.64298 18.5 3.46447 17.7678 2.73223C17.0355 2 15.857 2 13.5 2Z' }], ['path', { d: 'M12.125 19H12M12.25 19C12.25 19.1381 12.1381 19.25 12 19.25C11.8619 19.25 11.75 19.1381 11.75 19C11.75 18.8619 11.8619 18.75 12 18.75C12.1381 18.75 12.25 18.8619 12.25 19Z' }]], // SmartPhone01Icon
  trash: [['path', { d: 'M18.8516 16.3743L19.5 6H4.5L5.14839 16.3743C5.315 19.0401 5.39831 20.373 6.26426 21.1865C7.13021 22 8.46571 22 11.1367 22H12.8633C15.5343 22 16.8698 22 17.7357 21.1865C18.6017 20.373 18.685 19.0401 18.8516 16.3743Z' }], ['path', { d: 'M16 6H21M16 6L15.3778 4.34082C15.0007 3.33524 14.8122 2.83245 14.4402 2.50292C14.3213 2.39765 14.1904 2.3069 14.0501 2.2326C13.6109 2 13.074 2 12 2C10.926 2 10.3891 2 9.9499 2.2326C9.8096 2.3069 9.67865 2.39765 9.55982 2.50292C9.18783 2.83245 8.99928 3.33524 8.62219 4.34082L8 6M16 6H8M3 6H8' }], ['path', { d: 'M9.5 11V17M14.5 11V17' }]], // Delete02Icon
  plug: [['path', { d: 'M15.5 2V6M8.5 6V2' }], ['path', { d: 'M6.00446 7.61331C5.93719 6.74273 6.63957 6 7.53014 6H16.4699C17.3604 6 18.0628 6.74273 17.9955 7.61331L17.8117 9.99197C17.6796 11.7019 17.1011 13.3498 16.132 14.7773L15.5312 15.6622C14.9638 16.4979 14.0077 17 12.9838 17H11.0162C9.99228 17 9.03617 16.4979 8.46881 15.6622L7.86803 14.7773C6.89885 13.3498 6.32041 11.7019 6.18827 9.99197L6.00446 7.61331Z' }], ['path', { d: 'M12 17V22' }], ['path', { d: 'M11 9H13' }]], // Plug01Icon
  brain: [['path', { d: 'M16.998 7.12652C17.3182 7.04393 17.654 7 18 7C20.2091 7 22 8.79086 22 11C22 13.2091 20.2091 15 18 15C17.6451 15 17.3009 14.9538 16.9733 14.867M16.998 7.12652C16.9993 7.08451 17 7.04233 17 7C17 4.79086 15.2091 3 13 3C11.0824 3 9.47994 4.34939 9.09041 6.15043M16.998 7.12652C16.9769 7.80763 16.7854 8.44584 16.4649 9M16.9733 14.867C16.9909 14.7472 17 14.6247 17 14.5C17 13.2905 16.1411 12.2816 15 12.05M16.9733 14.867C16.7957 16.0737 15.756 17 14.5 17H14C11.7909 17 10 18.7909 10 21M9.09041 6.15043C8.74377 6.05243 8.37801 6 8 6C5.79086 6 4 7.79086 4 10C4 10.3886 4.05542 10.7643 4.15878 11.1195M9.09041 6.15043C10.1015 6.43625 10.9498 7.10965 11.4649 8M4.15878 11.1195C2.9114 11.4832 2 12.6352 2 14C2 15.6569 3.34315 17 5 17C6.30622 17 7.41746 16.1652 7.82929 15M4.15878 11.1195C4.24921 11.4303 4.37632 11.7255 4.53513 12' }], ['path', { d: 'M11.8361 11.7435C11.3257 12.2353 10.453 12.3202 9.70713 11.9008C8.9612 11.4814 8.58031 10.6917 8.73535 10' }]], // BrainIcon
  blocks: [['path', { d: 'M17.25 3V10.5M21 6.75L13.5 6.75' }], ['path', { d: 'M13.6903 19.4567C13.5 18.9973 13.5 18.4149 13.5 17.25C13.5 16.0851 13.5 15.5027 13.6903 15.0433C13.944 14.4307 14.4307 13.944 15.0433 13.6903C15.5027 13.5 16.0851 13.5 17.25 13.5C18.4149 13.5 18.9973 13.5 19.4567 13.6903C20.0693 13.944 20.556 14.4307 20.8097 15.0433C21 15.5027 21 16.0851 21 17.25C21 18.4149 21 18.9973 20.8097 19.4567C20.556 20.0693 20.0693 20.556 19.4567 20.8097C18.9973 21 18.4149 21 17.25 21C16.0851 21 15.5027 21 15.0433 20.8097C14.4307 20.556 13.944 20.0693 13.6903 19.4567Z' }], ['path', { d: 'M3.1903 19.4567C3 18.9973 3 18.4149 3 17.25C3 16.0851 3 15.5027 3.1903 15.0433C3.44404 14.4307 3.93072 13.944 4.54329 13.6903C5.00272 13.5 5.58515 13.5 6.75 13.5C7.91485 13.5 8.49728 13.5 8.95671 13.6903C9.56928 13.944 10.056 14.4307 10.3097 15.0433C10.5 15.5027 10.5 16.0851 10.5 17.25C10.5 18.4149 10.5 18.9973 10.3097 19.4567C10.056 20.0693 9.56928 20.556 8.95671 20.8097C8.49728 21 7.91485 21 6.75 21C5.58515 21 5.00272 21 4.54329 20.8097C3.93072 20.556 3.44404 20.0693 3.1903 19.4567Z' }], ['path', { d: 'M3.1903 8.95671C3 8.49728 3 7.91485 3 6.75C3 5.58515 3 5.00272 3.1903 4.54329C3.44404 3.93072 3.93072 3.44404 4.54329 3.1903C5.00272 3 5.58515 3 6.75 3C7.91485 3 8.49728 3 8.95671 3.1903C9.56928 3.44404 10.056 3.93072 10.3097 4.54329C10.5 5.00272 10.5 5.58515 10.5 6.75C10.5 7.91485 10.5 8.49728 10.3097 8.95671C10.056 9.56928 9.56928 10.056 8.95671 10.3097C8.49728 10.5 7.91485 10.5 6.75 10.5C5.58515 10.5 5.00272 10.5 4.54329 10.3097C3.93072 10.056 3.44404 9.56928 3.1903 8.95671Z' }]], // DashboardSquareAddIcon
  puzzle: [['path', { d: 'M12.828 6.00096C12.9388 5.68791 12.999 5.35099 12.999 5C12.999 3.34315 11.6559 2 9.99904 2C8.34219 2 6.99904 3.34315 6.99904 5C6.99904 5.35099 7.05932 5.68791 7.17008 6.00096C4.88532 6.0093 3.66601 6.09039 2.87772 6.87868C2.08951 7.66689 2.00836 8.88603 2 11.1704C2.31251 11.06 2.64876 11 2.99904 11C4.6559 11 5.99904 12.3431 5.99904 14C5.99904 15.6569 4.6559 17 2.99904 17C2.64876 17 2.31251 16.94 2 16.8296C2.00836 19.114 2.08951 20.3331 2.87772 21.1213C3.66593 21.9095 4.88508 21.9907 7.16941 21.999C7.05908 21.6865 6.99904 21.3503 6.99904 21C6.99904 19.3431 8.34219 18 9.99904 18C11.6559 18 12.999 19.3431 12.999 21C12.999 21.3503 12.939 21.6865 12.8287 21.999C15.113 21.9907 16.3322 21.9095 17.1204 21.1213C17.9086 20.333 17.9897 19.1137 17.9981 16.829C18.3111 16.9397 18.648 17 18.999 17C20.6559 17 21.999 15.6569 21.999 14C21.999 12.3431 20.6559 11 18.999 11C18.648 11 18.3111 11.0603 17.9981 11.171C17.9897 8.88627 17.9086 7.66697 17.1204 6.87868C16.3321 6.09039 15.1128 6.0093 12.828 6.00096Z' }]], // PuzzleIcon
  panelLeft: [['path', { d: 'M2 12C2 8.31087 2 6.4663 2.81382 5.15877C3.1149 4.67502 3.48891 4.25427 3.91891 3.91554C5.08116 3 6.72077 3 10 3H14C17.2792 3 18.9188 3 20.0811 3.91554C20.5111 4.25427 20.8851 4.67502 21.1862 5.15877C22 6.4663 22 8.31087 22 12C22 15.6891 22 17.5337 21.1862 18.8412C20.8851 19.325 20.5111 19.7457 20.0811 20.0845C18.9188 21 17.2792 21 14 21H10C6.72077 21 5.08116 21 3.91891 20.0845C3.48891 19.7457 3.1149 19.325 2.81382 18.8412C2 17.5337 2 15.6891 2 12Z' }], ['path', { d: 'M9.5 3L9.5 21' }], ['path', { d: 'M5 7H6M5 10H6' }]], // SidebarLeftIcon
  folder: [['path', { d: 'M13.6656 6.49446H16C18.8284 6.49446 20.2426 6.49446 21.1213 7.37314C22 8.25182 22 9.66603 22 12.4945V14.5C22 17.3284 22 18.7426 21.1213 19.6213C20.2426 20.5 18.8284 20.5 16 20.5H8C5.17157 20.5 3.75736 20.5 2.87868 19.6213C2 18.7426 2 17.3284 2 14.5V8.99183C2 6.65409 2 5.48521 2.61604 4.67881C2.7778 4.46706 2.96706 4.2778 3.17881 4.11604C3.98521 3.5 5.15409 3.5 7.49183 3.5C8.16633 3.5 8.50358 3.5 8.81392 3.60442C8.8976 3.63257 8.97932 3.66623 9.05854 3.70518C9.35239 3.84965 9.59179 4.08719 10.0706 4.56227L10.8483 5.33389C11.4254 5.9066 11.714 6.19295 12.08 6.3437C12.446 6.49446 12.8525 6.49446 13.6656 6.49446Z' }]], // Folder01Icon
  folderPlus: [['path', { d: 'M13 20H8C5.17157 20 3.75736 20 2.87868 19.1213C2 18.2426 2 16.8284 2 14V8.49183C2 6.15409 2 4.98521 2.61604 4.17881C2.7778 3.96706 2.96706 3.7778 3.17881 3.61604C3.98521 3 5.15409 3 7.49183 3C8.16633 3 8.50358 3 8.81392 3.10442C8.8976 3.13257 8.97932 3.16623 9.05854 3.20518C9.35239 3.34965 9.59179 3.58719 10.0706 4.06227L10.8483 4.83389C11.4254 5.4066 11.714 5.69295 12.08 5.8437C12.446 5.99446 12.8525 5.99446 13.6656 5.99446H16C18.8284 5.99446 20.2426 5.99446 21.1213 6.87314C22 7.75182 22 9.16603 22 11.9945V12.5' }], ['path', { d: 'M19 15V21M22 18H16' }]], // FolderAddIcon
  file: [['path', { d: 'M8 7L16 7' }], ['path', { d: 'M8 11L12 11' }], ['path', { d: 'M13 21.5V21C13 18.1716 13 16.7574 13.8787 15.8787C14.7574 15 16.1716 15 19 15H19.5M20 13.3431V10C20 6.22876 20 4.34315 18.8284 3.17157C17.6569 2 15.7712 2 12 2C8.22877 2 6.34315 2 5.17157 3.17157C4 4.34314 4 6.22876 4 10L4 14.5442C4 17.7892 4 19.4117 4.88607 20.5107C5.06508 20.7327 5.26731 20.9349 5.48933 21.1139C6.58831 22 8.21082 22 11.4558 22C12.1614 22 12.5141 22 12.8372 21.886C12.9044 21.8623 12.9702 21.835 13.0345 21.8043C13.3436 21.6564 13.593 21.407 14.0919 20.9081L18.8284 16.1716C19.4065 15.5935 19.6955 15.3045 19.8478 14.9369C20 14.5694 20 14.1606 20 13.3431Z' }]], // File01Icon
  filePlus: [['path', { d: 'M4 12.0005L4 14.5446C4 17.7896 4 19.4122 4.88607 20.5111C5.06508 20.7331 5.26731 20.9354 5.48933 21.1144C6.58831 22.0005 8.21082 22.0005 11.4558 22.0005C12.1614 22.0005 12.5141 22.0005 12.8372 21.8865C12.9044 21.8627 12.9702 21.8355 13.0345 21.8047C13.3436 21.6569 13.593 21.4075 14.0919 20.9086L18.8284 16.172C19.4065 15.594 19.6955 15.3049 19.8478 14.9374C20 14.5699 20 14.1611 20 13.3436V10.0005C20 6.22922 20 4.34361 18.8284 3.17203C17.7693 2.11287 16.1265 2.01125 13.0345 2.0015M13 21.5005V21.0005C13 18.172 13 16.7578 13.8787 15.8791C14.7574 15.0005 16.1716 15.0005 19 15.0005H19.5' }], ['path', { d: 'M12 5.99954H4M8 1.99954V9.99954' }]], // FileAddIcon
  mouse: [['path', { d: 'M4.74061 17.0888C4.93047 19.4803 6.82417 21.511 9.26502 21.8118C10.1626 21.9223 11.0752 22 12 22C12.9247 22 13.8373 21.9223 14.7349 21.8118C17.1758 21.511 19.0694 19.4803 19.2593 17.0888C19.3909 15.4317 19.5 13.732 19.5 12C19.5 10.268 19.3909 8.56832 19.2593 6.91118C19.0694 4.51965 17.1758 2.48893 14.7349 2.1882C13.8373 2.07762 12.9247 2 12 2C11.0752 2 10.1626 2.07762 9.26502 2.1882C6.82417 2.48893 4.93047 4.51965 4.74061 6.91118C4.60903 8.56832 4.5 10.268 4.5 12C4.5 13.732 4.60903 15.4317 4.74061 17.0888Z' }], ['path', { d: 'M12 6L12 9' }]], // Mouse01Icon
  layoutGrid: [['path', { d: 'M3.88884 9.66294C4.39329 10 5.09552 10 6.49998 10C7.90445 10 8.60668 10 9.11113 9.66294C9.32951 9.51702 9.51701 9.32952 9.66292 9.11114C9.99998 8.60669 9.99998 7.90446 9.99998 6.5C9.99998 5.09554 9.99998 4.39331 9.66292 3.88886C9.51701 3.67048 9.32951 3.48298 9.11113 3.33706C8.60668 3 7.90445 3 6.49998 3C5.09552 3 4.39329 3 3.88884 3.33706C3.67046 3.48298 3.48296 3.67048 3.33705 3.88886C2.99998 4.39331 2.99998 5.09554 2.99998 6.5C2.99998 7.90446 2.99998 8.60669 3.33705 9.11114C3.48296 9.32952 3.67046 9.51702 3.88884 9.66294Z' }], ['path', { d: 'M14.8888 9.66294C15.3933 10 16.0955 10 17.5 10C18.9044 10 19.6067 10 20.1111 9.66294C20.3295 9.51702 20.517 9.32952 20.6629 9.11114C21 8.60669 21 7.90446 21 6.5C21 5.09554 21 4.39331 20.6629 3.88886C20.517 3.67048 20.3295 3.48298 20.1111 3.33706C19.6067 3 18.9044 3 17.5 3C16.0955 3 15.3933 3 14.8888 3.33706C14.6705 3.48298 14.483 3.67048 14.337 3.88886C14 4.39331 14 5.09554 14 6.5C14 7.90446 14 8.60669 14.337 9.11114C14.483 9.32952 14.6705 9.51702 14.8888 9.66294Z' }], ['path', { d: 'M3.88884 20.6629C4.39329 21 5.09552 21 6.49998 21C7.90445 21 8.60668 21 9.11113 20.6629C9.32951 20.517 9.51701 20.3295 9.66292 20.1111C9.99998 19.6067 9.99998 18.9045 9.99998 17.5C9.99998 16.0955 9.99998 15.3933 9.66292 14.8889C9.51701 14.6705 9.32951 14.483 9.11113 14.3371C8.60668 14 7.90445 14 6.49998 14C5.09552 14 4.39329 14 3.88884 14.3371C3.67046 14.483 3.48296 14.6705 3.33705 14.8889C2.99998 15.3933 2.99998 16.0955 2.99998 17.5C2.99998 18.9045 2.99998 19.6067 3.33705 20.1111C3.48296 20.3295 3.67046 20.517 3.88884 20.6629Z' }], ['path', { d: 'M14.8888 20.6629C15.3933 21 16.0955 21 17.5 21C18.9044 21 19.6067 21 20.1111 20.6629C20.3295 20.517 20.517 20.3295 20.6629 20.1111C21 19.6067 21 18.9045 21 17.5C21 16.0955 21 15.3933 20.6629 14.8889C20.517 14.6705 20.3295 14.483 20.1111 14.3371C19.6067 14 18.9044 14 17.5 14C16.0955 14 15.3933 14 14.8888 14.3371C14.6705 14.483 14.483 14.6705 14.337 14.8889C14 15.3933 14 16.0955 14 17.5C14 18.9045 14 19.6067 14.337 20.1111C14.483 20.3295 14.6705 20.517 14.8888 20.6629Z' }]], // GridViewIcon
  maximize: [['path', { d: 'M8.00001 3.09779C8.00001 3.09779 4.03375 2.74194 3.38784 3.38785C2.74192 4.03375 3.09784 8 3.09784 8' }], ['path', { d: 'M8.00001 20.9022C8.00001 20.9022 4.03375 21.2581 3.38784 20.6122C2.74192 19.9662 3.09784 16 3.09784 16' }], ['path', { d: 'M16 3.09779C16 3.09779 19.9663 2.74194 20.6122 3.38785C21.2581 4.03375 20.9022 8 20.9022 8' }], ['path', { d: 'M16 20.9022C16 20.9022 19.9663 21.2581 20.6122 20.6122C21.2581 19.9662 20.9022 16 20.9022 16' }], ['path', { d: 'M14.0107 9.99847L20.0625 3.94678' }], ['path', { d: 'M9.99696 14.0024L3.63966 20.3807' }], ['path', { d: 'M9.99732 10.0024L3.84571 3.85889' }], ['path', { d: 'M13.9795 14.0024L20.5279 20.4983' }]], // ArrowExpandIcon
  minimize: [['path', { d: 'M14.2297 17.9947C14.2192 17.2447 13.704 14.7612 14.2305 14.2347C14.7571 13.7083 17.2398 14.2247 17.9895 14.2355M20.9995 20.9981L14.6147 14.6146' }], ['path', { d: 'M9.76961 17.9944C9.78011 17.2445 10.2953 14.761 9.76881 14.2344C9.24228 13.708 6.75956 14.2245 6.00985 14.2352M2.99981 20.9978L9.38459 14.6144' }], ['path', { d: 'M6.00746 9.76133C6.7572 9.7709 9.24073 10.2832 9.76644 9.75585C10.2921 9.22853 9.77265 6.74581 9.76097 5.99592M9.37696 9.36743L3.00176 3.00244' }], ['path', { d: 'M17.9916 9.76133C17.2419 9.7709 14.7584 10.2832 14.2326 9.75585C13.707 9.22853 14.2264 6.74581 14.2381 5.99592M14.6221 9.36743L20.9973 3.00244' }]], // ArrowShrinkIcon
  home: [['path', { d: 'M3 11.9896V14.5C3 17.7998 3 19.4497 4.02513 20.4749C5.05025 21.5 6.70017 21.5 10 21.5H14C17.2998 21.5 18.9497 21.5 19.9749 20.4749C21 19.4497 21 17.7998 21 14.5V11.9896C21 10.3083 21 9.46773 20.6441 8.74005C20.2882 8.01237 19.6247 7.49628 18.2976 6.46411L16.2976 4.90855C14.2331 3.30285 13.2009 2.5 12 2.5C10.7991 2.5 9.76689 3.30285 7.70242 4.90855L5.70241 6.46411C4.37533 7.49628 3.71179 8.01237 3.3559 8.74005C3 9.46773 3 10.3083 3 11.9896Z' }]], // Home01Icon
  volume: [['path', { d: 'M14 14.8135V9.18646C14 6.04126 14 4.46866 13.0747 4.0773C12.1494 3.68593 11.0603 4.79793 8.88232 7.02192C7.75439 8.17365 7.11085 8.42869 5.50604 8.42869C4.10257 8.42869 3.40084 8.42869 2.89675 8.77262C1.85035 9.48655 2.00852 10.882 2.00852 12C2.00852 13.118 1.85035 14.5134 2.89675 15.2274C3.40084 15.5713 4.10257 15.5713 5.50604 15.5713C7.11085 15.5713 7.75439 15.8264 8.88232 16.9781C11.0603 19.2021 12.1494 20.3141 13.0747 19.9227C14 19.5313 14 17.9587 14 14.8135Z' }], ['path', { d: 'M17 9C17.6254 9.81968 18 10.8634 18 12C18 13.1366 17.6254 14.1803 17 15' }], ['path', { d: 'M20 7C21.2508 8.36613 22 10.1057 22 12C22 13.8943 21.2508 15.6339 20 17' }]], // VolumeHighIcon
  volumeLow: [['path', { d: 'M14 14.8135V9.18646C14 6.04126 14 4.46866 13.0747 4.0773C12.1494 3.68593 11.0603 4.79793 8.88232 7.02192C7.75439 8.17365 7.11085 8.42869 5.50604 8.42869C4.10257 8.42869 3.40084 8.42869 2.89675 8.77262C1.85035 9.48655 2.00852 10.882 2.00852 12C2.00852 13.118 1.85035 14.5134 2.89675 15.2274C3.40084 15.5713 4.10257 15.5713 5.50604 15.5713C7.11085 15.5713 7.75439 15.8264 8.88232 16.9781C11.0603 19.2021 12.1494 20.3141 13.0747 19.9227C14 19.5313 14 17.9587 14 14.8135Z' }], ['path', { d: 'M17 9C17.6254 9.81968 18 10.8634 18 12C18 13.1366 17.6254 14.1803 17 15' }]], // VolumeHighIcon, one wave
  volumeMin: [['path', { d: 'M14 14.8135V9.18646C14 6.04126 14 4.46866 13.0747 4.0773C12.1494 3.68593 11.0603 4.79793 8.88232 7.02192C7.75439 8.17365 7.11085 8.42869 5.50604 8.42869C4.10257 8.42869 3.40084 8.42869 2.89675 8.77262C1.85035 9.48655 2.00852 10.882 2.00852 12C2.00852 13.118 1.85035 14.5134 2.89675 15.2274C3.40084 15.5713 4.10257 15.5713 5.50604 15.5713C7.11085 15.5713 7.75439 15.8264 8.88232 16.9781C11.0603 19.2021 12.1494 20.3141 13.0747 19.9227C14 19.5313 14 17.9587 14 14.8135Z' }]], // VolumeHighIcon, no waves
  volumeOff: [['path', { d: 'M14 14.8135V9.18646C14 6.04126 14 4.46866 13.0747 4.0773C12.1494 3.68593 11.0603 4.79793 8.88232 7.02192C7.75439 8.17365 7.11085 8.42869 5.50604 8.42869C4.10257 8.42869 3.40084 8.42869 2.89675 8.77262C1.85035 9.48655 2.00852 10.882 2.00852 12C2.00852 13.118 1.85035 14.5134 2.89675 15.2274C3.40084 15.5713 4.10257 15.5713 5.50604 15.5713C7.11085 15.5713 7.75439 15.8264 8.88232 16.9781C11.0603 19.2021 12.1494 20.3141 13.0747 19.9227C14 19.5313 14 17.9587 14 14.8135Z' }], ['path', { d: 'M18 10L22 14M18 14L22 10' }]], // VolumeMute02Icon
  rotateCcw: [['path', { d: 'M3.5121 15C4.7476 18.4956 8.0813 21 12 21C16.9706 21 21 16.9706 21 12C21 7.02943 16.9706 3 12 3C8.2708 3 5.0714 5.26806 3.7059 8.5' }], ['path', { d: 'M9 9H6C4.5858 9 3.8787 9 3.4393 8.56066C3 8.12132 3 7.41421 3 6V3' }]], // Refresh01Icon, mirrored
  // No Hugeicons match: kept as drawn here.

};
const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|bmp|ico)$/i;
// Browser preview: a drawn stand-in for the demo project's photo.
const bean = ([x, y, r]: number[]) =>
  `<g transform="translate(${x} ${y}) rotate(${r})"><ellipse rx="54" ry="36" fill="#6b4226"/><path d="M-46 0c24-16 68 16 92 0" fill="none" stroke="#2b1d12" stroke-width="7" stroke-linecap="round"/></g>`;
const DEMO_BEANS = [[190, 160, -30], [320, 225, 20], [450, 150, -10], [255, 300, 40], [470, 290, -40]].map(bean).join('');
const DEMO_IMAGE = 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400"><rect width="640" height="400" fill="#f4ece1"/>${DEMO_BEANS}</svg>`);

let demoRun = 0;
const agentListeners: ((runId: number, ev: AgentEvent) => void)[] = [];
const authListeners: ((ev: AuthEvent) => void)[] = [];
// The file the canned build run creates, so the preview shows a new file typing in.
const DEMO_NEW_FILE = 'menu.js';
const DEMO_NEW_TEXT = [
  '// The menu cards, filled from one list.',
  'const MENU = [',
  "  { name: 'Espresso', price: 3.0 },",
  "  { name: 'Flat white', price: 3.8 },",
  "  { name: 'Oat latte', price: 4.2 },",
  '];',
  "document.querySelector('#menu').innerHTML = MENU",
  "  .map(item => `<article class=\"card\"><h3>${item.name}</h3><p>$${item.price.toFixed(2)}</p></article>`)",
  "  .join('');",
  '',
].join('\n');
// Browser preview: replays a short, canned agent run. `save` writes a file into the demo project.
async function demoReplay(id: number, mode: AgentMode, save: (rel: string, text: string) => void): Promise<void> {
  const steps: [AgentEvent, number, (() => void)?][] = [
    [{ t: 'session', id: 'demo-session', model: 'demo' }, 100],
    [{ t: 'tool', kind: 'read', label: 'Read index.html' }, 600],
    [{ t: 'tool', kind: 'read', label: 'Read styles.css' }, 900],
  ];
  if (mode === 'build') {
    steps.push(
      [{ t: 'tool', kind: 'edit', label: 'Edited styles.css' }, 2500],
      // The new file's text arrives a line at a time, as a local model writes it, then lands on disk.
      ...DEMO_NEW_TEXT.split('\n').map((_, i, lines): [AgentEvent, number] => [{ t: 'draft', path: DEMO_NEW_FILE, text: lines.slice(0, i + 1).join('\n') }, i ? 300 : 1200]),
      [{ t: 'tool', kind: 'edit', label: `Wrote ${DEMO_NEW_FILE}` }, 300, () => save(DEMO_NEW_FILE, DEMO_NEW_TEXT)],
      [{ t: 'file', path: DEMO_NEW_FILE, created: true }, 0],
      [{ t: 'tool', kind: 'run', label: '$ npx prettier --check styles.css' }, 3000],
      [{ t: 'text', text: 'Done — I warmed up the hero colours in styles.css and added menu.js. (Browser preview: no files were really changed.)' }, 2500],
    );
  } else if (mode === 'plan') {
    steps.push(
      [{ t: 'text', text: 'I looked at the page and its styles.' }, 600],
      [{ t: 'plan', text: '1. Make the hero taller with a warm gradient\n2. Turn the menu into three cards\n3. Add a footer with opening hours' }, 500],
    );
  } else {
    steps.push([{ t: 'text', text: 'The page has a hero section, an empty menu section and a small greeting script. (Browser preview answer.)' }, 600]);
  }
  steps.push([{ t: 'done', ok: true, ms: 2400 }, 300]);
  // Each step waits for the one before it.
  await steps.reduce(async (prev, [ev, ms, before]) => {
    await prev;
    await wait(ms);
    before?.();
    agentListeners.forEach(cb => cb(id, ev));
  }, Promise.resolve());
}
// Browser preview: clipboard and selection commands act on the focused field.
async function demoEdit(role: string): Promise<void> {
  const el = document.activeElement;
  // The code editor's text lives in its surface, not in the hidden input that has focus.
  const surface = surfaceOf(el);
  if (surface) {
    const [s, e] = [surface.selectionStart, surface.selectionEnd];
    if (role === 'copy' || role === 'cut') await navigator.clipboard.writeText(surface.value.slice(s, e));
    if (role === 'cut' && e > s) replaceRange(surface, s, e, '');
    else if (role === 'paste') replaceRange(surface, s, e, (await navigator.clipboard.readText()).replace(/\r\n?/g, '\n'));
    return;
  }
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) return;
  const [s, e] = [el.selectionStart ?? 0, el.selectionEnd ?? 0];
  if (role === 'selectAll') el.select();
  else if (role === 'copy' || role === 'cut') {
    await navigator.clipboard.writeText(el.value.slice(s, e));
    if (role === 'cut') el.setRangeText('', s, e, 'end');
  } else if (role === 'paste') el.setRangeText(await navigator.clipboard.readText(), s, e, 'end');
  el.dispatchEvent(new Event('input'));
}

// Two open pull requests into main for the browser demo: one ready to merge and one with conflicts.
const demoPull = (number: number, title: string, author: string, ref: string, sha: string, conflicts: boolean): GhPull => ({
  number, title, author, avatar: '', head: { ref, label: `${author}:${ref}`, sha, repo: `${author}/coffee-shop-landing` },
  base: 'main', draft: false, mergeable: !conflicts, mergeableState: conflicts ? 'dirty' : 'clean',
  url: `https://github.com/demo/coffee-shop-landing/pull/${number}`, createdAt: new Date(Date.now() - number * 3600e3).toISOString(),
});
const demoPulls: GhPull[] = [
  { ...demoPull(48, 'Sapfire151/dev', 'Sapfire151', 'dev', 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', false), commits: 3 },
  { ...demoPull(51, 'fix-login', 'maya', 'fix-login', 'f9e8d7c6b5a4039281706f5e4d3c2b1a09876543', true), commits: 2 },
];
const demoCommit = (sha: string, message: string, author: string, hoursAgo: number): GhCommit =>
  ({ sha, message, author, avatar: null, date: new Date(Date.now() - hoursAgo * 3600e3).toISOString() });
const demoPrCommits: Record<number, GhCommit[]> = {
  48: [
    demoCommit('1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b', 'Warm up the hero colours', 'Sapfire151', 30),
    demoCommit('2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c', 'Add opening hours to the footer', 'Sapfire151', 26),
    demoCommit('a1b2c3d4e5f60718293a4b5c6d7e8f9012345678', 'Tidy the menu spacing', 'Sapfire151', 24),
  ],
  51: [
    demoCommit('3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d', 'Stop the login form reloading the page', 'maya', 52),
    demoCommit('f9e8d7c6b5a4039281706f5e4d3c2b1a09876543', 'Show an error for a wrong password', 'maya', 50),
  ],
};
const demoPrComments: Record<number, GhComment[]> = {
  48: [{ id: 1, author: 'maya', avatar: null, body: 'The new hero colour looks great. Could the footer hours use the same font size as the menu?', createdAt: new Date(Date.now() - 20 * 3600e3).toISOString(), url: '' }],
};
const demoPrFiles: Record<number, GhFile[]> = {
  48: [
    { path: 'styles.css', previous: null, status: 'modified', additions: 3, deletions: 2, patch: '@@ -1,5 +1,6 @@\n /* Cozy, warm palette */\n :root {\n-  --bean: #2b1d12;\n-  --cream: #f4ece1;\n+  --bean: #3a2615;\n+  --cream: #f8f0e4;\n+  --hero: #c8793a;\n }' },
    { path: 'index.html', previous: null, status: 'modified', additions: 2, deletions: 1, patch: '@@ -10,4 +10,5 @@\n <footer>\n-  <p>Open every day</p>\n+  <p>Open every day, 7am to 5pm</p>\n+  <p>Closed on public holidays</p>\n </footer>' },
  ],
  51: [
    { path: 'script.js', previous: null, status: 'modified', additions: 4, deletions: 1, patch: '@@ -3,5 +3,8 @@\n form.addEventListener(\'submit\', e => {\n-  login(form);\n+  e.preventDefault();\n+  login(form).catch(err => {\n+    errorEl.textContent = err.message;\n+  });\n });' },
    { path: 'login.html', previous: null, status: 'modified', additions: 1, deletions: 1, patch: '@@ -7,3 +7,3 @@\n <form id="login">\n-  <input name="pass">\n+  <input name="pass" type="password">\n </form>' },
  ],
};

let demoConnectDone: (() => void) | null = null;
// Second brain in the browser preview: a made-up folder memory with a few file hubs, so the graph can be tried.
function demoBrain(): BreezeApi['brain'] {
  const files = ['src/main/main.ts', 'src/renderer/breeze/board.ts', 'src/main/agentbrain.ts', 'package.json', 'src/renderer/breeze/settings.ts', 'test/board.test.js'];
  const said: [number, BrainKind, string][] = [
    [0, 'fact', 'Agents run as child processes spawned from main'], [0, 'decision', 'Kept the stream parser per agent instead of one shared parser'],
    [0, 'fact', 'The IPC handlers only answer the app window'], [0, 'task', 'Move the updater setup out of the main file'],
    [0, 'decision', 'Fixed the run not stopping because the child was killed before its tree'], [0, 'fact', 'Claude Code runs with stream-json input and output'],
    [1, 'fact', 'Each box keeps its own chat and agent'], [1, 'decision', 'Boxes animate with the panel easing, not a spring'],
    [1, 'task', 'Let a chat be dragged onto a busy box'], [1, 'fact', 'The context readout turns amber from 80 percent'],
    [1, 'fact', 'The side bar groups chats by folder, pinned first'], [1, 'decision', 'Chose to save boxes per folder so folders never mix'],
    [2, 'fact', 'compactHistory trims old tool results before dropping exchanges'], [2, 'decision', 'Instruction files from Claude Code and Codex are read too'],
    [2, 'task', 'Measure token use of the project map on big folders'], [2, 'fact', 'Reads come back as windows of numbered lines'],
    [3, 'fact', 'npm test runs tsc before the node tests'], [3, 'decision', 'Switched the build to plain tsc with no bundler'],
    [4, 'fact', 'Usage shows Antigravity greyed because it reports nothing'], [4, 'task', 'Add a search box to the model picker'],
    [5, 'task', 'Cover dragging a chat between boxes'], [5, 'fact', 'Board tests read the source text of board.ts'],
  ];
  const loose = ['The user prefers plain words over jargon in the UI', 'Unbounded is used for headlines only', 'Windows paths are compared without case',
    'The dev PC is a desktop with no battery', 'Gemini is listed right after Antigravity', 'Releases are published from GitHub'];
  const t0 = Date.now();
  const nodes: BrainNode[] = [
    ...files.map((f, i) => ({ id: `f${i}`, kind: 'file' as BrainKind, text: f, at: t0 - i * 3_600_000, agent: 'claude', hits: 3 + (i % 3) })),
    ...said.map(([f, kind, text], i) => ({ id: `m${i}`, kind, text: `${files[f]}: ${text}`, at: t0 - i * 5_400_000, agent: i % 3 ? 'claude' : 'codex', hits: 1 + (i % 4) })),
    ...loose.map((text, i) => ({ id: `l${i}`, kind: 'fact' as BrainKind, text, at: t0 - i * 86_400_000, agent: 'claude', hits: 1 })),
  ];
  const links = said.map(([f], i) => ({ a: `m${i}`, b: `f${f}`, w: 1 }));
  said.forEach(([f], i) => { const j = said.findIndex(([g], k) => k > i && g === f); if (j > 0 && i % 2) links.push({ a: `m${i}`, b: `m${j}`, w: 0.6 }); });
  links.push({ a: 'f0', b: 'f2', w: 0.5 }, { a: 'm16', b: 'f0', w: 0.8 }, { a: 'l1', b: 'm7', w: 0.4 }, { a: 'm21', b: 'f1', w: 0.8 });
  const listeners: ((m: { folder: string }) => void)[] = [];
  const progress: ((m: { folder: string; done: number; total: number }) => void)[] = [];
  return {
    async graph() { return { nodes: nodes.map(n => ({ ...n })), links: links.filter(l => nodes.some(n => n.id === l.a) && nodes.some(n => n.id === l.b)) }; },
    async remove(folder, id) { const i = nodes.findIndex(n => n.id === id); if (i < 0) return false; nodes.splice(i, 1); listeners.forEach(cb => cb({ folder })); return true; },
    onChange(cb) { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
    // Summarize in the preview: an estimate from the chats' length, then three made-up memories a second apart.
    async summarizePlan(_folder, chats) {
      const chars = chats.reduce((n, c) => n + c.text.length, 0);
      return { chats: chats.length, requests: chars ? 1 : 0, more: false, tokens: chars ? Math.ceil(chars / 4) + 1300 : 0, agent: 'claude' };
    },
    async summarize(folder) {
      const made = ['The landing page hero uses a full-bleed photo', 'Decided to keep the menu as plain HTML, no framework', 'Pending: add opening hours to the footer'];
      for (let i = 0; i < made.length; i++) {
        progress.forEach(cb => cb({ folder, done: i, total: made.length }));
        await new Promise(r => setTimeout(r, 1000));
        nodes.push({ id: `s${Date.now()}${i}`, kind: i === 1 ? 'decision' : i === 2 ? 'task' : 'fact', text: made[i], at: Date.now(), agent: 'claude', hits: 1 });
        links.push({ a: nodes[nodes.length - 1].id, b: 'f1', w: 0.6 });
        listeners.forEach(cb => cb({ folder }));
      }
      progress.forEach(cb => cb({ folder, done: made.length, total: made.length }));
      return { added: made.length, requests: 1 };
    },
    async syncChat() { /* the preview has no agent to summarize with */ },
    async forgetChats() { return 0; },
    onProgress(cb) { progress.push(cb); return () => { const i = progress.indexOf(cb); if (i >= 0) progress.splice(i, 1); }; },
  };
}
// Agentic tasks in the browser preview: a message with several jobs plans, asks for approval on Space's own plan
// card, and runs its steps on timers into the chat, so the flow can be tried without the app.
const demoReplies = new Map<string, (reply: AskReply | null) => void>();
function demoAgentTasks(): BreezeApi['agentTask'] {
  const listeners: ((m: AgentTaskMsg) => void)[] = [];
  const send = (m: AgentTaskMsg) => listeners.forEach(cb => cb(m));
  const tasks: AgentTask[] = [];
  const memory: AgentMemoryItem[] = [
    { id: 'm1', scope: 'global', project: null, text: 'Prefers short commit messages in the imperative', at: Date.now() - 86_400_000, used: 3 },
  ];
  let nextRun = 9000;
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
  const touch = (t: AgentTask, line?: string) => { t.updatedAt = Date.now(); if (line) t.log.push({ at: t.updatedAt, text: line }); send({ type: 'update', task: JSON.parse(JSON.stringify(t)) }); };
  async function drive(t: AgentTask): Promise<void> {
    t.status = 'planning'; touch(t, 'Planning.');
    await wait(1200);
    t.steps = ['Read the project and find where it goes', 'Make the change', 'Run the tests and fix what fails'].map((title, i) => ({ id: i + 1, title, status: 'todo', tries: 0 }));
    if (t.control === 'ask' || t.control === 'plan') {
      t.status = 'awaiting'; touch(t, 'Waiting for you to approve the plan.');
      const id = `demo-q-${t.id}`;
      const reply = await new Promise<AskReply | null>(r => { demoReplies.set(id, r); send({ type: 'question', taskId: t.id, ev: { t: 'question', id, question: 'Approve this plan?', options: [{ label: 'Approve', description: '' }], multiSelect: false, plan: t.steps.map(s => `${s.id}. ${s.title}`).join('\n') } }); });
      const ok = Array.isArray(reply?.picked) && reply.picked.includes('Approve');
      if (!ok) { t.status = 'cancelled'; t.steps.forEach(s => (s.status = 'skipped')); touch(t, 'Plan turned down.'); return; }
    }
    for (const s of t.steps) {
      if ((t.status as AgentTaskStatus) === 'cancelled') return;
      t.status = 'running'; s.status = 'running'; touch(t, `Step ${s.id}: ${s.title}`);
      const runId = nextRun++;
      send({ type: 'run-start', taskId: t.id, runId, mode: 'build', agent: t.agent, step: s.id });
      const say = (ev: AgentEvent) => agentListeners.forEach(cb => cb(runId, ev));
      await wait(500);
      say({ t: 'text', text: `Working on: ${s.title.toLowerCase()}.` });
      await wait(900);
      say({ t: 'text', text: `Working on: ${s.title.toLowerCase()}. Finished and checked.` });
      say({ t: 'done', ok: true, ms: 1400 });
      if ((t.status as AgentTaskStatus) === 'cancelled') return;
      s.status = 'done'; touch(t, `Step ${s.id} done.`);
    }
    t.status = t.schedule || t.trigger ? 'waiting' : 'done'; touch(t, 'Done.');
  }
  return {
    async classify(text) {
      const task = /^\/task\b/i.test(text), chat = /^\/chat\b/i.test(text);
      const goal = text.replace(/^\/(task|chat)\b\s*/i, '');
      const agentic = task || (!chat && (/\b(and then|then|after that)\b/i.test(goal) || (goal.match(/\b(fix|add|update|run|test|refactor|write|check|delete|summari[sz]e)\b/gi) ?? []).length >= 3 || /\bevery (morning|day|hour)\b/i.test(goal)));
      return { agentic, goal, schedule: agentic && /\bevery morning\b/i.test(goal) ? { kind: 'daily', at: '09:00' } : null, trigger: null, why: 'demo' };
    },
    async list() { return { tasks, running: tasks.filter(t => t.status === 'running').map(t => t.id) }; },
    async create(input) {
      if (!['claude', 'codex'].includes(input.agent)) throw new Error('Agentic tasks need Claude Code or Codex.');
      const now = Date.now();
      const t: AgentTask = { id: `t${now}`, goal: input.goal.trim(), project: input.project, agent: input.agent, control: input.control, device: false, steps: [], status: input.schedule || input.trigger ? 'waiting' : 'queued',
        log: [], createdAt: now, updatedAt: now, order: tasks.length + 1, schedule: input.schedule ?? null, trigger: input.trigger ?? null,
        nextRunAt: input.schedule ? now + 3_600_000 : null, lastRunAt: null, error: null };
      tasks.push(t);
      if (t.status === 'queued') setTimeout(() => void drive(t), 50);
      return JSON.parse(JSON.stringify(t));
    },
    async action(id, action) {
      const t = tasks.find(x => x.id === id);
      if (!t) return false;
      if (action === 'pause') { t.status = 'paused'; touch(t, 'Paused.'); }
      else if (action === 'cancel') { t.status = 'cancelled'; t.steps.forEach(s => { if (s.status !== 'done') s.status = 'skipped'; }); touch(t, 'Cancelled.'); }
      else if (action === 'run') void drive(t);
      else if (action === 'remove') { tasks.splice(tasks.indexOf(t), 1); send({ type: 'removed', id }); }
      return true;
    },
    async stopAll() { let n = 0; for (const t of tasks) if (t.status === 'running') { t.status = 'paused'; touch(t, 'Paused.'); n++; } return n; },
    async memory() { return memory; },
    async forget(id) { const i = memory.findIndex(m => m.id === id); if (i < 0) return false; memory.splice(i, 1); send({ type: 'memory' }); return true; },
    async clearMemory() { memory.length = 0; send({ type: 'memory' }); return true; },
    async setTray(on) { return { tray: on, startWithSystem: false }; },
    onEvent(cb) { listeners.push(cb); return () => { const i = listeners.indexOf(cb); if (i >= 0) listeners.splice(i, 1); }; },
  };
}

function demoApi(): BreezeApi {
  let demoSshHosts: SshHost[] = [];
  const demoSsh = {
    key: false,
    local: { supported: true, state: 'missing', startType: null, admin: true, user: 'you', hasKey: false, busy: null, installing: false } as SshLocalState,
    hostCbs: [] as ((l: SshHost[]) => void)[], stateCbs: [] as ((s: SshLocalState) => void)[], doneCbs: [] as ((r: SshLocalDone) => void)[],
    set(p: Partial<SshLocalState>) { this.local = { ...this.local, ...p }; for (const cb of this.stateCbs) cb({ ...this.local }); },
  };
  const files = new Map(Object.entries(DEMO_FILES));
  const binary = new Set(['assets/beans.jpg']);
  const dirs = new Set(['assets']);
  let info: RootInfo = { root: 'demo:/coffee-shop-landing', name: 'coffee-shop-landing' };
  let accounts: User[] = [];
  let current: User | null = null;
  const accountKey = (u: User) => u.provider + ':' + (u.login ?? '');
  const under = (p: string, rel: string) => (rel ? p.startsWith(rel + '/') : true);
  const exists = (p: string) => files.has(p) || dirs.has(p);
  const inside = (k: string, rel: string) => k === rel || k.startsWith(rel + '/');
  const needOpen = () => { if (!store.get('breeze.demoOpen', false)) throw new Error('No folder is open'); };
  const feeds = () => store.get<Record<string, boolean>>('breeze.demoVibe', {});
  const markOpened = () => store.set('breeze.demoOpenedAt', Date.now());
  return {
    fs: {
      async stashAttachment() { throw new Error('No temp folder in the browser demo'); }, // the attachment keeps its data URL
      async importFile(dir, name, data) {
        needOpen();
        const dot = name.lastIndexOf('.');
        const stem = dot > 0 ? name.slice(0, dot) : name, ext = dot > 0 ? name.slice(dot) : '';
        let rel = joinPath(dir, name);
        let n = 1;
        while (exists(rel)) {
          rel = joinPath(dir, `${stem} (${n})${ext}`);
          n++;
        }
        for (let d = dirName(rel); d; d = dirName(d)) dirs.add(d);
        files.set(rel, new TextDecoder().decode(data));
        return rel;
      },


      openFolder() { store.set('breeze.demoOpen', true); markOpened(); return Promise.resolve(info); },
      // Browser preview: a new, empty in-memory project.
      async createFolder() {
        files.clear(); dirs.clear(); binary.clear();
        files.set('README.md', '# My Breeze project\n');
        info = { root: 'demo:/my-breeze-project', name: 'my-breeze-project' };
        store.set('breeze.demoOpen', true);
        markOpened();
        return info;
      },
      // Browser preview: no git, so a "clone" is an in-memory project named after the repository, after a short wait.
      async clone(url) {
        if (!/^(https?:\/\/|ssh:\/\/|[\w.-]+@[\w.-]+:)\S+$/i.test(url.trim())) throw new Error('That doesn\'t look like a repository address. Try https://github.com/owner/repo');
        const name = url.trim().replace(/[/\\]+$/, '').split(/[/:]/).pop()?.replace(/\.git$/i, '') || 'repository';
        await new Promise(r => setTimeout(r, 1200));
        files.clear(); dirs.clear(); binary.clear();
        files.set('README.md', `# ${name}\n\nCloned from ${url.trim()} (browser preview: nothing was downloaded).\n`);
        info = { root: `demo:/${name}`, name };
        store.set('breeze.demoOpen', true);
        markOpened();
        return info;
      },
      // Browser preview: no file dialog, so "Open file" opens the demo project's README and saving a new file puts it
      // in the demo project under the name it was given (numbered if that's taken).
      openFile() { store.set('breeze.demoOpen', true); markOpened(); return Promise.resolve({ ...info, open: 'README.md', launched: true as const }); },
      newFile(want: string, text: string) {
        const dot = want.lastIndexOf('.');
        const [stem, ext] = dot > 0 ? [want.slice(0, dot), want.slice(dot)] : [want, ''];
        let name = want;
        for (let i = 2; files.has(name); i++) name = `${stem}-${i}${ext}`;
        files.set(name, text);
        store.set('breeze.demoOpen', true);
        markOpened();
        return Promise.resolve({ ...info, open: name, launched: true as const });
      },
      restore() { return Promise.resolve(store.get('breeze.demoOpen', false) ? info : null); },
      // Explorer can't launch the browser preview.
      openLaunch() { return Promise.resolve(null); },
      onLaunchRequest() { return () => { }; },
      closeFolder() { store.del('breeze.demoOpen'); return Promise.resolve(); },
      // Empty until a folder has been opened, so a first visit starts with no recent projects.
      recent() {
        const at = store.get<number>('breeze.demoOpenedAt', 0);
        return Promise.resolve(at ? [{ path: info.root, name: info.name, openedAt: at }] : []);
      },
      forgetRecent() { store.del('breeze.demoOpenedAt'); return Promise.resolve(); },
      openRecent() { store.set('breeze.demoOpen', true); markOpened(); return Promise.resolve(info); },
      async readDir(rel) {
        needOpen();
        const seen = new Map<string, boolean>();
        const depth = rel ? rel.split('/').length : 0;
        for (const d of dirs) if (under(d, rel) && d.split('/').length === depth + 1) seen.set(baseName(d), true);
        for (const f of files.keys()) if (under(f, rel) && f.split('/').length === depth + 1) seen.set(baseName(f), false);
        return [...seen].map(([name, dir]) => ({ name, dir })).sort(byDirThenName);
      },
      async readFile(rel) {
        if (!files.has(rel)) throw new Error('File not found');
        if (binary.has(rel)) return IMAGE_FILE.test(rel) ? { image: true, size: 48213 } : { binary: true, size: 48213 };
        return { text: files.get(rel), size: (files.get(rel) ?? '').length };
      },
      writeFile(rel, text) { files.set(rel, text); return Promise.resolve(); },
      async createFile(rel) {
        if (exists(rel)) throw new Error('A file with that name already exists');
        files.set(rel, '');
      },
      async createDir(rel) {
        if (exists(rel)) throw new Error('A folder with that name already exists');
        dirs.add(rel);
      },
      async rename(from, to) {
        if (exists(to)) throw new Error('Something with that name already exists');
        const renamed = (k: string) => to + k.slice(from.length);
        // Snapshot the keys first: the maps change while we go.
        const fileKeys = [...files.keys()].filter(k => inside(k, from));
        for (const k of fileKeys) { files.set(renamed(k), files.get(k) ?? ''); files.delete(k); }
        for (const set of [dirs, binary]) {
          const keys = [...set].filter(k => inside(k, from));
          for (const k of keys) { set.delete(k); set.add(renamed(k)); }
        }
      },
      async copy(from, to) {
        if (exists(to)) throw new Error('Something with that name already exists');
        const copied = (k: string) => to + k.slice(from.length);
        for (const k of [...files.keys()].filter(k => inside(k, from))) files.set(copied(k), files.get(k) ?? '');
        for (const set of [dirs, binary]) for (const k of [...set].filter(k => inside(k, from))) set.add(copied(k));
      },
      async reveal() { toast('Revealing files needs the desktop app'); },
      async trash(rel) {
        const gone = [...files.keys(), ...dirs, ...binary].filter(k => inside(k, rel));
        for (const k of gone) { files.delete(k); dirs.delete(k); binary.delete(k); }
        return null; // no undo copies in the browser demo
      },
      async untrash() { throw new Error('Undo delete needs the desktop app'); },
      listFiles() { return Promise.resolve([...files.keys()]); },
      async search(query, matchCase) {
        const out: SearchHit[] = [];
        const needle = matchCase ? query : query.toLowerCase();
        for (const [path, text] of files) {
          if (binary.has(path)) continue;
          text.split('\n').forEach((line, i) => {
            const col = (matchCase ? line : line.toLowerCase()).indexOf(needle);
            if (col !== -1) out.push({ path, line: i, col, text: line });
          });
        }
        return out;
      },
      // No file URLs in the browser: images get a drawn stand-in, everything else ''.
      async fileUrl(rel) { return binary.has(rel) && IMAGE_FILE.test(rel) ? DEMO_IMAGE : ''; },
      async previewUrl() { return ''; },
      async docMedia() { return {}; },
      onChange() { return () => { }; },
      onWatchLost() { return () => { }; },
    },
    lint: { check() { return Promise.resolve(null); } },
    term: {
      async cwd() { return 'coffee-shop-landing'; },
      async run() { return { error: 'The terminal runs commands only in the Breeze desktop app (npm start).' }; },
      async kill() { /* nothing runs in the browser */ },
      async write() { /* nothing runs in the browser */ },
      async complete(word) {
        const names = [...new Set([...files.keys(), ...dirs].map(p => p.split('/')[0]))];
        return names.filter(n => n.toLowerCase().startsWith(word.toLowerCase())).sort((a, b) => a.localeCompare(b)).map(n => ({ text: dirs.has(n) ? n + '/' : n, dir: dirs.has(n) }));
      },
      onData() { return () => { }; },
      onExit() { return () => { }; },
    },
    run: { file() { return Promise.resolve({ error: 'Programs run only in the Breeze desktop app (npm start).' }); } },
    // Hosts are kept for the page's life so Settings → SSH can be tried; nothing connects in the browser.
    ssh: {
      async hosts() { return demoSshHosts.map(h => ({ ...h })); },
      async saveHost(h) {
        if (!h.name?.trim() || !h.host?.trim()) return { error: 'Give the host a name and a host' };
        const host: SshHost = { id: h.id || Math.random().toString(16).slice(2, 18).padEnd(16, '0'), name: h.name.trim(), user: h.user?.trim() ?? '', host: h.host.trim(), port: Number(h.port) || 22, identity: h.identity ?? '' };
        demoSshHosts = [...demoSshHosts.filter(x => x.id !== host.id), host];
        return { hosts: demoSshHosts };
      },
      async removeHost(id) { demoSshHosts = demoSshHosts.filter(h => h.id !== id); return demoSshHosts; },
      async pickIdentity() { return null; },
      async connect() { return { error: 'SSH runs only in the Breeze desktop app (npm start).' }; },
      async answer() { /* nothing asks in the browser */ },
      async forward() { return { error: 'Port forwarding runs only in the Breeze desktop app (npm start).' }; },
      async tunnels() { return []; },
      async stopTunnel() { return []; },
      onAsk() { return () => { }; },
      onTunnels() { return () => { }; },
      // Set-up in the browser: a pretend key and a pretend Windows PC, so every state of Settings → SSH can be seen.
      async keyInfo(create) { return create || demoSsh.key ? (demoSsh.key = true, { publicKey: 'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGJyZWV6ZS1kZW1vLWtleS1vbmx5LW5vdC1yZWFsLWF0LWFsbA breeze-code', keyPath: '~/.ssh/breeze_ed25519' }) : {}; },
      async useKey(id) {
        demoSsh.key = true;
        demoSshHosts = demoSshHosts.map(h => (h.id === id ? { ...h, identity: '~/.ssh/breeze_ed25519' } : h));
        return { hosts: demoSshHosts };
      },
      async setupKey(id) {
        await wait(900);
        demoSsh.key = true;
        demoSshHosts = demoSshHosts.map(h => (h.id === id ? { ...h, identity: '~/.ssh/breeze_ed25519' } : h));
        return { ok: true, hosts: demoSshHosts };
      },
      async local() { return { ...demoSsh.local }; },
      async localSetup() {
        if (demoSsh.local.busy) return { error: 'Set-up is already running' };
        const fresh = demoSsh.local.state === 'missing';
        demoSsh.set({ busy: 'setup', installing: fresh });
        setTimeout(() => {
          demoSsh.key = true;
          const pc: SshHost = { id: 'f0f0f0f0f0f0f0f0', name: 'This PC', user: 'you', host: '127.0.0.1', port: 22, identity: '~/.ssh/breeze_ed25519' };
          demoSshHosts = [...demoSshHosts.filter(h => h.id !== pc.id), pc];
          for (const cb of demoSsh.hostCbs) cb(demoSshHosts);
          demoSsh.set({ busy: null, installing: false, state: 'working', hasKey: true });
          for (const cb of demoSsh.doneCbs) cb({ action: 'setup', ok: true, freshInstall: fresh, firewallNote: !fresh, verified: true });
        }, 2500);
        return { started: true };
      },
      async localOff() {
        demoSsh.set({ busy: 'off' });
        setTimeout(() => {
          demoSsh.set({ busy: null, state: 'off' });
          for (const cb of demoSsh.doneCbs) cb({ action: 'off', ok: true });
        }, 1200);
        return { started: true };
      },
      onHosts(cb) { demoSsh.hostCbs.push(cb); return () => { }; },
      onLocalState(cb) { demoSsh.stateCbs.push(cb); return () => { }; },
      onLocalDone(cb) { demoSsh.doneCbs.push(cb); return () => { }; },
    },
    update: { get: () => Promise.resolve({ state: 'idle' }), download: () => Promise.resolve(), install: () => Promise.resolve(), onState: () => () => {} },
    sys: {
      async detect() {
        await wait(500);
        const demoLlm = (id: string) => {
          const model = store.get<string | null>(demoLlmKey(id), null);
          const d = DEMO_LLMS[id];
          return { found: !!model, path: model ? d.url : null, version: model, models: model ? d.models : [] };
        };
        return {
          demo: true, platform: 'browser',
          agents: [
            { id: 'antigravity', name: 'Antigravity', vendor: 'Google DeepMind', url: 'https://antigravity.google/', found: false, path: null, version: 'claude-sonnet-4-6', models: ['claude-sonnet-4-6', 'gemini-3.8-flash-high', 'claude-opus-4-6-thinking', 'gemini-3.8-flash-medium', 'gemini-3.8-flash-low', 'gpt-oss-120b-medium'] },
            { id: 'gemini', name: 'Gemini', vendor: 'Google', url: 'https://aistudio.google.com/apikey', api: true, keyUrl: 'https://aistudio.google.com/apikey', sub: 'Free tier · needs a Google account', billedBy: 'Google', ...demoLlm('gemini') },
            { id: 'codex', name: 'Codex', vendor: 'OpenAI', url: 'https://developers.openai.com/codex/cli', found: false, path: null, version: null, install: 'npm install -g @openai/codex' },
            { id: 'claude', name: 'Claude', vendor: 'Anthropic', url: 'https://claude.com/claude-code', found: false, path: null, version: 'opus', models: ['fable', 'opus', 'sonnet', 'haiku'], install: 'npm install -g @anthropic-ai/claude-code' },
            { id: 'local', name: 'Ollama', vendor: 'Ollama, LM Studio or any OpenAI-compatible server', url: 'https://ollama.com/download', api: true, ...demoLlm('local') },
            { id: 'openrouter', name: 'OpenRouter', vendor: 'OpenRouter', url: 'https://openrouter.ai/keys', api: true, keyUrl: 'https://openrouter.ai/keys', sub: 'One key for hundreds of models · pay as you go', billedBy: 'OpenRouter', ...demoLlm('openrouter') },
            { id: 'deepseek', name: 'DeepSeek API', vendor: 'DeepSeek', url: 'https://platform.deepseek.com/api_keys', api: true, keyUrl: 'https://platform.deepseek.com/api_keys', sub: 'Pay as you go · needs a DeepSeek account', billedBy: 'DeepSeek', ...demoLlm('deepseek') },
          ],
          tools: [{ id: 'git', name: 'Git', found: true, version: null }, { id: 'node', name: 'Node.js', found: true, version: null },
          { id: 'dotnet', name: 'C#', found: false, version: null, optional: true, hint: 'winget install Microsoft.DotNet.SDK.10', url: 'https://dotnet.microsoft.com/download' }],
        };
      },
      async openExternal(url) { window.open(url, '_blank', 'noopener'); },
      async runCommand(cmd) { window.open('https://www.google.com/search?q=' + encodeURIComponent(cmd)); return true; },
    },
    live: (() => {
      let mockLiveRunning = false;
      return {
        async status() {
          const index = [...files.keys()].find(path => path === 'index.html' || path.endsWith('/index.html'));
          return { available: !!index, running: mockLiveRunning, url: `http://127.0.0.1:2026/${index?.replace(/index\.html$/, '') ?? ''}` };
        },
        async start() {
          const index = [...files.keys()].find(path => path === 'index.html' || path.endsWith('/index.html'));
          if (!index) throw new Error('Live Share needs an index.html file in the project');
          const url = `http://127.0.0.1:2026/${index.replace(/index\.html$/, '')}`;
          window.open(url, '_blank', 'noopener');
          mockLiveRunning = true;
          return { available: true, running: true, url };
        },
        async stop() {
          const index = [...files.keys()].find(path => path === 'index.html' || path.endsWith('/index.html'));
          mockLiveRunning = false;
          return { available: !!index, running: false, url: `http://127.0.0.1:2026/${index?.replace(/index\.html$/, '') ?? ''}` };
        },
      };
    })(),
    // Browser preview only: canned answers so every panel can be tried without the desktop app.
    llm: {
      async connect(provider, url) {
        await wait(500);
        const demo = DEMO_LLMS[provider] ?? DEMO_LLMS.local;
        store.set(demoLlmKey(provider), demo.models[0]);
        return { url: provider === 'local' ? url.trim() || demo.url : demo.url, model: demo.models[0], models: demo.models };
      },
      async setModel(provider, model) { store.set(demoLlmKey(provider), model); },
      async disconnect(provider) { store.del(demoLlmKey(provider)); },
    },
    web: {
      async searchKey() { return store.get<boolean>('breeze.demoBraveKey', false) === true; },
      async setSearchKey(key) { await wait(400); const on = !!key?.trim(); if (on) store.set('breeze.demoBraveKey', true); else store.del('breeze.demoBraveKey'); return on; },
    },
    agent: {
      async run({ mode }) {
        const id = ++demoRun;
        background(demoReplay(id, mode, (rel, text) => files.set(rel, text)));
        return id;
      },
      async stop() { /* demo runs finish on their own */ },
      async steer() { return false; },
      async answer() { /* demo runs never ask */ },
      async reply(id, reply) { const settle = demoReplies.get(id); if (settle) { demoReplies.delete(id); settle(reply); } return true; },
      async setModel() { return true; },
      // Canned replies for the conflict Duel: an advocate argues its side; the judge merges the two versions it was shown
      // (ours, then theirs' lines that ours doesn't have) in a fenced block.
      async ask({ prompt }) {
        await wait(700);
        if (!prompt.includes('You are the judge')) {
          const side = prompt.includes('Argue that the "ours"') ? 'ours' : 'theirs';
          return `Keep ${side}. It matches how the rest of this file is written, and a reader won't be surprised by it.\nIf the other side wins instead, the <b>layout</b> changes in a way nothing else here expects & the page looks different.`;
        }
        const fenced = (name: string): string[] => (new RegExp(`Version "${name}":\\n\`{4,}\\n([\\s\\S]*?)\`{4,}`).exec(prompt)?.[1] ?? '').split('\n').filter(Boolean);
        const ours = fenced('ours');
        const merged = [...ours, ...fenced('theirs').filter(l => !ours.includes(l))];
        return `Both sides have a point: the merge keeps our lines and adds what only their side has.\n\n\`\`\`css\n${merged.join('\n')}\n\`\`\``;
      },
      // Made-up numbers, so the browser preview shows what Settings → Agents looks like.
      async usage() {
        const in2h = Math.floor(Date.now() / 1000) + 7200, in4d = in2h + 4 * 86400;
        return {
          usage: { claude: 182400, codex: 46100 },
          limits: { claude: [{ label: '5-hour', used: 14, resetsAt: in2h }, { label: 'Weekly', used: 69, resetsAt: in4d }, { label: 'Weekly (Fable)', used: 22, resetsAt: in4d }], codex: [{ label: 'Monthly', used: 11, resetsAt: in4d }] },
          notes: {},
        };
      },
      // Browser preview: two weeks of made-up use, so Home's Agent tab can be seen without the desktop app.
      async history() {
        const days = 30, start = Date.now() - (days - 1) * 86_400_000;
        let seed = 11;
        const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        const make = (scale: number, kinds: boolean) => {
          const out: Record<string, TokenDay> = {};
          for (let i = 0; i < days; i++) {
            const day = new Date(start + i * 86_400_000).toISOString().slice(0, 10);
            const busy = rand() < .75 ? rand() * scale : 0;
            out[day] = kinds
              ? { input: busy * .18, output: busy * .12, cacheWrite: busy * .2, cacheRead: busy * .5, other: 0, cost: busy * 4.2e-6 }
              : { input: 0, output: 0, cacheWrite: 0, cacheRead: 0, other: busy, cost: 0 };
          }
          return out;
        };
        const ago = (h: number) => Date.now() - h * 3_600_000;
        return {
          from: new Date(start).toISOString().slice(0, 10), days,
          agents: {
            claude: { days: make(900_000, true), tools: 412, last: ago(.1), priced: true, unpriced: 0 },
            codex: { days: make(300_000, true), tools: 96, last: ago(5), priced: true, unpriced: 12_000 },
            ollama: { days: make(40_000, false), tools: 0, last: ago(50), priced: false, unpriced: 0 },
          },
        };
      },
      // Browser preview: a few made-up Claude Code and Codex chats, so the board's side bar shows imported ones.
      async chatLogs() {
        const h = (n: number) => Date.now() - n * 3_600_000, here = rootInfo?.root ?? 'C:\\demo\\project';
        return [
          { agent: 'claude', session: 'demo-claude-1', title: 'Fix the login redirect loop', at: h(2), cwd: here },
          { agent: 'codex', session: 'demo-codex-1', title: 'Add a dark theme toggle', at: h(26), cwd: here },
          { agent: 'claude', session: 'demo-claude-2', title: 'Write tests for the parser', at: h(70), cwd: 'C:\\demo\\other-app' },
        ];
      },
      async chatLog(agent, session) {
        return [
          { role: 'user', text: `What does ${session} do?`, at: Date.now() - 7_200_000 },
          { role: 'agent', text: `It was a **${agent === 'codex' ? 'Codex' : 'Claude Code'}** chat.\n\n- read the files\n- made the change`, at: Date.now() - 7_100_000 },
        ];
      },
      onEvent(cb) { agentListeners.push(cb); return () => { }; },
      async live() { return []; },
      async remoteControl() { return true; },
      onRemote() { return () => { }; },
    },
    agentTask: demoAgentTasks(),
    brain: demoBrain(),
    // MCP servers kept in the browser, so the preview can connect and remove them (nothing is started).
    mcp: {
      async list() {
        return { builtIn: [{ name: 'Breeze (built in)', type: 'http', detail: 'ask_user, propose_plan, show_image, capture_preview · for Claude Code, Codex and local models. Antigravity can\'t use them.' }], breeze: store.get<McpServer[]>('breeze.demoMcp', []), claude: [{ name: 'github', type: 'stdio', detail: 'npx -y @modelcontextprotocol/server-github', scope: 'user' }] };
      },
      async add(input) {
        const list = store.get<McpServer[]>('breeze.demoMcp', []);
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(input.name)) throw new Error('Name it with letters, numbers, - or _ (no spaces)');
        if (list.some(s => s.name === input.name)) throw new Error(`There's already a server called ${input.name}`);
        const s: McpServer = { name: input.name, type: input.type, detail: (input.type === 'http' ? input.url : input.command)?.trim() ?? '' };
        store.set('breeze.demoMcp', [...list, s]);
        return s;
      },
      async remove(name) { store.set('breeze.demoMcp', store.get<McpServer[]>('breeze.demoMcp', []).filter(s => s.name !== name)); return true; },
    },
    // Made-up skills and a plugin, so the browser preview shows the Skills view; removing one only hides it.
    skills: {
      async list() {
        const gone = store.get<string[]>('breeze.demoSkillsGone', []);
        const on = store.get<Record<string, boolean>>('breeze.demoPlugins', {});
        const sk = (agent: string, scope: AgentSkill['scope'], name: string, description: string, plugin?: string): AgentSkill =>
          ({ id: `~/.${agent}/skills/${name}`, file: `~/.${agent}/skills/${name}/SKILL.md`, folder: name, name, description, agent, scope, removable: scope === 'user', plugin });
        const skills = [
          sk('claude', 'user', 'code-review', 'Review the current diff for bugs before it ships.'),
          sk('claude', 'user', 'release-notes', 'Write release notes from the commits since the last tag.'),
          sk('codex', 'user', 'lint-fix', 'Run the linter and fix what it finds.'),
        ].filter(s => !gone.includes(s.id));
        const plugins: AgentPlugin[] = [{ id: 'design@claude-plugins', name: 'design', marketplace: 'claude-plugins', version: '1.4.0', description: 'Design critique, UX copy and handoff specs.', enabled: on['design@claude-plugins'] !== false, synced: false,
          skills: [sk('claude', 'plugin', 'ux-copy', 'Write or review microcopy and error messages.', 'design@claude-plugins'), sk('claude', 'plugin', 'design-critique', 'Structured feedback on a design.', 'design@claude-plugins')] },
          { id: 'caveman@anthropic-plugin-directory', name: 'caveman', marketplace: 'anthropic-plugin-directory', version: '1.1.2', description: 'Talk like caveman.', enabled: true, synced: true,
            skills: [sk('claude', 'plugin', 'caveman', 'Short words, short sentences, no fluff.', 'caveman@anthropic-plugin-directory')] }];
        return { skills, plugins };
      },
      async read(file) { return `---
name: ${baseName(dirName(file))}
---

# ${baseName(dirName(file))}

A skill from the browser preview. In the app this shows the skill's SKILL.md.`; },
      async remove(dir) { store.set('breeze.demoSkillsGone', [...store.get<string[]>('breeze.demoSkillsGone', []), dir]); return true; },
      async setPlugin(id, on) { store.set('breeze.demoPlugins', { ...store.get<Record<string, boolean>>('breeze.demoPlugins', {}), [id]: on }); return on; },
    },
    team: {
      async parse(text) { return { shared: text, tasks: [], unknown: [] }; },
      async claim() { throw new Error('Teams need the desktop app'); },
      async start() { throw new Error('Teams need the desktop app'); },
      async stop() { throw new Error('Teams need the desktop app'); },
      async undo() { throw new Error('Teams need the desktop app'); },
    },
    board: {
      async open() { return { boardId: 'demo', owners: {} }; },
      async run() { throw new Error('The Agent board needs the desktop app'); },
      async stop() { },
      async stopAll() { },
      async release() { },
      async owners() { return {}; },
      async clearBox() { },
    },
    lsp: {
      async open() { return { available: false }; },
      async change() { },
      async close() { },
      async completion() { return []; },
      async hover() { return null; },
      async definition() { return []; },
      async references() { return []; },
      async rename() { return {}; },
      async codeActions() { return []; },
      async applyCodeAction() { return { edits: {}, create: [], skipped: 0 }; },
      onDiagnostics() { return () => { /* no language servers in the browser */ }; },
    },
    nb: {
      async run() { throw new Error('Running notebooks needs the desktop app'); },
      async stop() { },
      onMessage() { return () => { /* no kernels in the browser */ }; },
      onState() { return () => { /* no kernels in the browser */ }; },
    },
    // The text engine is a program that ships with the desktop app.
    doc: {
      async open() { throw new Error('Large files need the desktop app'); },
      async lines() { throw new Error('Large files need the desktop app'); },
      async edit() { throw new Error('Large files need the desktop app'); },
      async undo() { throw new Error('Large files need the desktop app'); },
      async redo() { throw new Error('Large files need the desktop app'); },
      async text() { throw new Error('Large files need the desktop app'); },
      async find() { throw new Error('Large files need the desktop app'); },
      async count() { throw new Error('Large files need the desktop app'); },
      async findAll() { throw new Error('Large files need the desktop app'); },
      async lint() { throw new Error('Large files need the desktop app'); },
      async save() { throw new Error('Large files need the desktop app'); },
      async changed() { throw new Error('Large files need the desktop app'); },
      async reload() { throw new Error('Large files need the desktop app'); },
      async close() { },
      onDown() { return () => { /* no engine in the browser */ }; },
    },
    // Debugging runs the program on this computer, so the browser preview has nothing to attach to.
    debug: {
      async start() { throw new Error('Debugging needs the desktop app'); },
      async stop() { },
      async restart() { },
      async pause() { },
      async continue() { },
      async step() { },
      async runTo() { },
      async setBreakpoints() { },
      async exceptions() { },
      async scopes() { return []; },
      async children() { return []; },
      async evaluate() { throw new Error('Debugging needs the desktop app'); },
      async setValue() { throw new Error('Debugging needs the desktop app'); },
      async stdin() { return false; },
      async installNetcoredbg() { throw new Error('Debugging needs the desktop app'); },
      onEvent() { return () => { /* no events in the browser */ }; },
    },
    git: {
      async status() {
        return {
          repo: true, branch: 'main', upstream: 'origin/main', ahead: 1, behind: 1, incoming: ['index.html', 'script.js'], hasCommits: true, hasRemote: true,
          files: [{ path: 'styles.css', x: ' ', y: 'M' }, { path: 'index.html', x: 'M', y: ' ' }, { path: 'assets/new-logo.svg', x: '?', y: '?' }], ignored: []
        };
      },
      async log() {
        const commits = [
          { hash: 'd4f0b19aa', parents: ['b72e1d0aa'], author: 'You', when: '3 minutes ago', refs: ['HEAD -> main'], subject: 'Greeting script' },
          { hash: 'c3d5a8eaa', parents: ['b72e1d0aa'], author: 'You', when: '6 minutes ago', refs: ['try-dark-menu'], subject: 'Try dark menu' },
          { hash: 'b72e1d0aa', parents: ['a91f3c2aa'], author: 'You', when: '9 minutes ago', refs: [], subject: 'Add base styles' },
          { hash: 'a91f3c2aa', parents: [], author: 'You', when: '12 minutes ago', refs: ['origin/main'], subject: 'Start project' },
        ];
        return {
          head: 'd4f0b19aa',
          commits,
          details: commits.map(c => ({
            hash: c.hash, author: c.author, email: 'you@example.com', when: c.when, message: c.subject, files: [{ path: 'styles.css', added: 11, removed: 2 }]
          }))
        };
      },
      async show(hash) { return { hash, author: 'You', email: 'you@example.com', when: 'a few minutes ago', message: 'Demo checkpoint', files: [{ path: 'styles.css', added: 11, removed: 2 }] }; },
      async headText() { return null; },
      async fileLog() { return [{ hash: 'd4f0b19aa', author: 'You', when: '3 minutes ago', subject: 'Greeting script' }, { hash: 'a91f3c2aa', author: 'You', when: '12 minutes ago', subject: 'Start project' }]; },
      async fileShow() { return '@@ -1,2 +1,2 @@\n-old line\n+new line\n same line'; },
      async diff() { return '@@ -1,3 +1,3 @@\n /* Cozy, warm palette */\n-:root {\n+:root { /* demo change */\n   --bean: #2b1d12;'; },
      async init() { return ''; },
      async stage() { return ''; },
      async unstage() { return ''; },
      async untrack() { return false; },
      async discard() { /* nothing to discard in the demo */ },
      async commit() { throw new Error('Checkpoints are saved with git in the desktop app.'); },
      async branches() { return ['main', 'try-dark-menu']; },
      async switchTo() { throw new Error('Switching branches works in the desktop app.'); },
      async deleteBranch() { throw new Error('Deleting branches works in the desktop app.'); },
      async sync() { throw new Error('Push and pull work in the desktop app.'); },
      async genCommitMsg() { return 'feat: demo change'; },
      // Pull request #51's conflicts: one text file with two conflicting blocks, one file the base branch deleted, and an
      // image both changed. Like main, only the number comes in; the branches are the pull request's own.
      async prConflictStart(n) {
        const pr = demoPulls.find(p => p.number === n);
        if (!pr) throw new Error('Pull request not found');
        if (pr.head.repo === null) throw new Error('The source repository no longer exists');
        const base = pr.base, headRef = pr.head.ref;
        const lines = (...l: string[]) => l.join('\n') + '\n';
        const crlf = (s: string) => s.replaceAll('\n', '\r\n'); // styles.css has Windows line endings, to try the CRLF path
        const merged = crlf(lines('.hero {', '  padding: 4rem 1rem;', '<<<<<<< HEAD', '  background: #fff7ed;', '  color: #7c2d12;', '=======', '  background: #fef3c7;', '>>>>>>> origin/main', '}', '',
          '.nav {', '  display: flex;', '<<<<<<< HEAD', '  gap: 1.5rem;', '=======', '  gap: 2rem;', '  align-items: center;', '>>>>>>> origin/main', '}'));
        const mine = lines('function login() {', "  return fetch('/api/login');", '}');
        return { id: `demo-${n}`, number: n, base, headRef, clean: false, files: [
          { path: 'styles.css', kind: 'text', ours: crlf(lines('.hero {', '  padding: 4rem 1rem;', '  background: #fff7ed;', '  color: #7c2d12;', '}')), theirs: crlf(lines('.hero {', '  padding: 4rem 1rem;', '  background: #fef3c7;', '}')), merged, hasOurs: true, hasTheirs: true },
          { path: 'script.js', kind: 'text', ours: mine, theirs: null, merged: mine, hasOurs: true, hasTheirs: false },
          { path: 'assets/beans.jpg', kind: 'binary', ours: null, theirs: null, merged: null, hasOurs: true, hasTheirs: true },
        ] };
      },
      async prConflictFinish() { return { ok: true }; }, // nothing to push in the demo
      async prConflictAbort() { /* nothing to remove in the demo */ },
      async trustInfo() { return { needed: false }; }, // the demo repository has no settings or hooks of its own
      async trust() { return true; },
    },
    gh: {
      async prs(base) {
        const pulls = base === 'main' ? demoPulls : [];
        return { ok: true, data: { owner: 'demo', repo: 'coffee-shop-landing', pulls } };
      },
      async pr(n) {
        const p = demoPulls.find(x => x.number === n);
        return p ? { ok: true, data: p } : { ok: false, error: 'not-found', message: 'Not Found' };
      },
      async prCommits(n) { return { ok: true, data: demoPrCommits[n] || [] }; },
      async prFiles(n) { return { ok: true, data: demoPrFiles[n] || [] }; },
      async commit(sha) {
        const n = Object.keys(demoPrCommits).map(Number).find(k => demoPrCommits[k].some(c => c.sha === sha));
        return { ok: true, data: n ? demoPrFiles[n] : [] };
      },
      async repo() { return { ok: true, data: { allowMerge: true, allowSquash: true, allowRebase: true } }; },
      async merge(n) {
        const i = demoPulls.findIndex(p => p.number === n);
        if (i >= 0) demoPulls.splice(i, 1); // a merged pull request is no longer open
        return { ok: true, data: { merged: true, message: 'Merged' } };
      },
      async comments(n) { return { ok: true, data: [...(demoPrComments[n] || [])] }; }, // a copy, as IPC would give
      async comment(n, body) {
        const c: GhComment = { id: Date.now(), author: current?.login || current?.name || 'you', avatar: null, body, createdAt: new Date().toISOString(), url: '' };
        (demoPrComments[n] ||= []).push(c);
        return { ok: true, data: c };
      },
      async approve() {
        return { ok: true as const, data: { approved: true } };
      },
      async close(n) {
        const i = demoPulls.findIndex(p => p.number === n);
        if (i >= 0) demoPulls.splice(i, 1);
        return { ok: true, data: { closed: true } };
      },
      // A made-up year, quiet early on and busier lately, so the graph can be seen without the desktop app.
      async contributions(year) {
        if (current?.provider !== 'GitHub') return { ok: false, error: 'not-github' };
        const end = new Date(), start = new Date(end);
        start.setDate(start.getDate() - 364 - start.getDay());
        const weeks: GhContributions['weeks'] = [];
        let total = 0, seed = 7;
        const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
        for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          if (d.getDay() === 0 || !weeks.length) weeks.push([]);
          const lateness = (d.getTime() - start.getTime()) / (end.getTime() - start.getTime());
          const count = rand() < lateness * .9 ? Math.floor(rand() * 12 * lateness) : 0;
          total += count;
          weeks[weeks.length - 1].push({ date: d.toISOString().slice(0, 10), count, level: count ? Math.min(4, Math.ceil(count / 3)) : 0 });
        }
        return { ok: true, data: { login: 'demo', total, year: year ?? null, years: [end.getFullYear(), end.getFullYear() - 1], weeks } }; // shortcut: any year shows the same made-up data
      },
    },
    auth: {
      async user() { return current; },
      async accounts() { return { accounts, active: current ? accountKey(current) : null }; },
      async switchTo(id) {
        const u = accounts.find(a => accountKey(a) === id);
        if (!u) throw new Error('That account is no longer signed in');
        current = u;
        return u;
      },
      async start(provider) {
        const n = accounts.filter(a => a.provider === provider).length + 1;
        const user: User = { provider, name: `Demo ${provider} ${n}`, login: 'demo' + n };
        setTimeout(() => {
          accounts = [...accounts, user];
          current = user;
          authListeners.forEach(cb => cb({ t: 'done', user }));
        }, 1400);
        return { started: true };
      },
      async cancel() { /* the demo sign-in finishes by itself */ },
      async signOut() {
        accounts = accounts.filter(a => a !== current);
        current = accounts[0] ?? null;
        return current;
      },
      async remove(id) {
        accounts = accounts.filter(a => accountKey(a) !== id);
        if (current && accountKey(current) === id) current = accounts[0] ?? null;
        return current;
      },
      onEvent(cb) { authListeners.push(cb); return () => { }; },
    },
    // Browser preview: "connecting" opens the site in a new tab; the feed itself only plays in the desktop app.
    vibe: {
      async status() { return feeds(); },
      async connect(id) {
        const site = SOCIAL_SITES.find(s => s.id === id);
        if (site) window.open(site.url, '_blank', 'noopener');
        store.set('breeze.demoVibe', { ...feeds(), [id]: true });
        // The desktop app resolves when the sign-in view is closed; the preview waits for the close button too.
        return new Promise<boolean>(resolve => { demoConnectDone = () => resolve(true); });
      },
      async connectBounds() { /* no view in the browser */ },
      async connectClose() { demoConnectDone?.(); demoConnectDone = null; },
      async disconnect(id) { store.set('breeze.demoVibe', { ...feeds(), [id]: false }); },
      async show() { /* placeholder only */ },
      async bounds() { /* placeholder only */ },
      async mute() { /* placeholder only */ },
      async hide() { /* placeholder only */ },
    },
    // Emmet runs in the desktop app's main process; the browser preview has no engine for it.
    emmet: {
      async expand() { return null; },
    },
    dictate: {
      async status() { return { supported: false, ready: false }; },
      async install() { throw new Error('Voice typing is available in the desktop app'); },
      async transcribe() { return ''; },
      onProgress() { return () => { /* nothing to stop */ }; },
    },
    discord: {
      async set() { return { user: null }; },
      async clear() { /* nothing to clear in the browser */ },
    },
    // The browser can't tell the page about the battery: the saver is on only when chosen, for this visit.
    power: (() => {
      const info = (mode: PowerMode): PowerInfo => ({ mode, saver: mode === 'on', onBattery: false, lowEnd: false, reason: mode === 'on' ? 'forced' : null });
      return { async get() { return info('auto'); }, async setMode(mode: PowerMode) { return info(mode); }, onChange() { return () => { /* nothing to stop */ }; } };
    })(),
    win: {
      async reload() { location.reload(); },
      async toggleDevTools() { toast('Developer tools are available in the desktop app'); },
      async memory() { return null; },
      async quit() { window.close(); },
      edit: demoEdit,
      async theme() { /* the browser draws its own title bar */ },
      async glass() { return true; /* the page's own see-through panels show over the tab */ },
      async backdropWhere() { return null; },
      async pickBackdrop() { toast('Custom backgrounds are available in the desktop app'); return null; },
      async devIcon() { /* the tab keeps its favicon */ },
      // Nor are there window buttons: the page shows none in the browser.
      async minimize() { /* */ },
      async toggleMaximize() { /* */ },
      async close() { window.close(); },
      async isMaximized() { return false; },
      async newTerminal() { toast('Terminal windows are available in the desktop app'); },
      onMaximized() { return () => { /* */ }; },
      async termPopup() { /* */ },
      onTermMaximized() { return () => { /* */ }; },
      // No splash window in the browser: the page plays the whole launch itself (init.ts).
      async launchWait() { return null; },
      async launchShow() { /* the page is already showing */ },
      async launchFade() { /* nothing to fade over */ },
    },
  };
}

// The feeds Vibe Mode can play. Sign-in and the feed itself are handled by main.js in the desktop app.
interface SocialSite { id: string; name: string; mark: string; url: string; }
const SOCIAL_SITES: SocialSite[] = [
  { id: 'instagram', name: 'Instagram Reels', mark: '◎', url: 'https://www.instagram.com/reels/' },
  { id: 'facebook', name: 'Facebook Reels', mark: 'f', url: 'https://www.facebook.com/reel/' },
];

// Brand artwork for agents and feeds, keyed by the same id as the tint class. Anything without a file falls back to its letter or symbol.
const BRAND_ICONS: Record<string, string> = {
  codex: 'codex.png',
  claude: 'claude_white.png', // white mark on the orange tile (breeze.css)
  antigravity: 'antigravity.png',
  opencode: 'opencode.svg',
  copilot: 'githubcopilot_white.png', // light theme swaps in githubcopilot.png (breeze.css)
  instagram: 'instagram.png', facebook: 'facebook.png',
  local: 'ollama.svg',
  ollama: 'ollama.svg',
  gemini: 'gemini.svg',
  deepseek: 'deepseek.svg',
  dsh: 'deepseek.svg',
  openrouter: 'openrouter_mark.png', // light theme swaps in openrouter_mark_dark.svg (breeze.css)
};
// Browser preview only: each API agent's canned models once "connected". Ollama keeps its old storage key.
const DEMO_LLMS: Record<string, { url: string; models: string[] }> = {
  local: { url: 'http://127.0.0.1:11434/v1', models: ['llama3.1', 'qwen2.5-coder'] },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai', models: ['gemini-2.5-flash', 'gemini-2.5-pro'] },
  openrouter: { url: 'https://openrouter.ai/api/v1', models: ['google/gemini-2.5-flash', 'anthropic/claude-sonnet-4.5', 'openai/gpt-5-mini', 'x-ai/grok-4'] },
  deepseek: { url: 'https://api.deepseek.com', models: ['deepseek-flash', 'deepseek-v4-pro'] },
};
const demoLlmKey = (provider: string) => (provider === 'local' ? 'breeze.demoLlm' : `breeze.demoLlm.${provider}`);
// Logos that are a shape rather than a square tile; they show whole instead of clipped to the tile's corners.
const BARE_ICONS = new Set(['facebook']);
function brandMark(cls: string, id: string, fallback: string): string {
  const file = BRAND_ICONS[id];
  const inner = file ? `<img class="brand-img" src="../../assets/icons/${file}" alt="" draggable="false">` : esc(fallback);
  return `<span class="${cls} tint-${id}${file ? ' has-img' : ''}${file && BARE_ICONS.has(id) ? ' bare' : ''}">${inner}</span>`;
}

/* ----- Line icons: 24×24 grid in Lucide's IconNode format, so morphicons can morph one into another ----- */
type IconNode = ReadonlyArray<readonly [string, Record<string, string | number>]>;
const SPEAKER = 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z';
const LINE_ICONS: Record<string, IconNode> = {
  plus: [['path', { d: 'M5 12h14' }], ['path', { d: 'M12 5v14' }]],
  arrowUp: [['path', { d: 'm5 12 7-7 7 7' }], ['path', { d: 'M12 19V5' }]],
  clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 6v6l4 2' }]],
  mic: [['path', { d: 'M12 19v3' }], ['path', { d: 'M19 10v2a7 7 0 0 1-14 0v-2' }], ['rect', { x: 9, y: 2, width: 6, height: 13, rx: 3 }]],
  shield: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }]],
  shieldCheck: [['path', { d: 'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z' }], ['path', { d: 'm9 12 2 2 4-4' }]],
  monitor: [['rect', { x: 2, y: 3, width: 20, height: 14, rx: 2 }], ['path', { d: 'M8 21h8' }], ['path', { d: 'M12 17v4' }]],
  atSign: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8' }]],
  minus: [['path', { d: 'M5 12h14' }]],
  x: [['path', { d: 'M18 6 6 18' }], ['path', { d: 'm6 6 12 12' }]],
  paperclip: [['path', { d: 'm16 6-8.414 8.586a2 2 0 0 0 2.829 2.829l8.414-8.586a4 4 0 1 0-5.657-5.657l-8.379 8.551a6 6 0 1 0 8.485 8.485l8.379-8.551' }]],
  check: [['path', { d: 'M20 6 9 17l-5-5' }]],
  external: [['path', { d: 'M7 7h10v10' }], ['path', { d: 'M7 17 17 7' }]],
  rotateCcw: [['path', { d: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8' }], ['path', { d: 'M3 3v5h5' }]],
  rotateCw: [['path', { d: 'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8' }], ['path', { d: 'M21 3v5h-5' }]],
  squareMinus: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M8 12h8' }]],
  // The window's maximize and restore marks, edge to edge like Minimize and Close beside them; one morphs into the other.
  winMaximize: [['rect', { x: 1.2, y: 1.2, width: 21.6, height: 21.6, rx: 3.6 }]],
  winRestore: [['rect', { x: 1.2, y: 6, width: 16.8, height: 16.8, rx: 3.6 }], ['path', { d: 'M6 1.2h13.2a3.6 3.6 0 0 1 3.6 3.6V18' }]],
  undo: [['path', { d: 'M9 14 4 9l5-5' }], ['path', { d: 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11' }]],
  stop: [['rect', { x: 6, y: 6, width: 12, height: 12, rx: 2, fill: 'currentColor' }]],
  play: [['path', { d: 'M6 3l14 9-14 9z', fill: 'currentColor' }]],
  pause: [['rect', { x: 6, y: 4, width: 4, height: 16, rx: 1, fill: 'currentColor' }], ['rect', { x: 14, y: 4, width: 4, height: 16, rx: 1, fill: 'currentColor' }]],
  // The debugger: the activity-bar bug and the step buttons (an arc over a line, into a line, out of one).
  bug: [['path', { d: 'm8 2 1.88 1.88' }], ['path', { d: 'M14.12 3.88 16 2' }], ['path', { d: 'M9 7.13v-1a3.003 3.003 0 1 1 6 0v1' }], ['path', { d: 'M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6' }], ['path', { d: 'M12 20v-9' }], ['path', { d: 'M6.53 9C4.6 8.8 3 7.1 3 5' }], ['path', { d: 'M6 13H2' }], ['path', { d: 'M3 21c0-2.1 1.7-3.9 3.8-4' }], ['path', { d: 'M20.97 5c0 2.1-1.6 3.8-3.5 4' }], ['path', { d: 'M22 13h-4' }], ['path', { d: 'M17.2 17c2.1.1 3.8 1.9 3.8 4' }]],
  stepOver: [['path', { d: 'M21 7v6h-6' }], ['path', { d: 'M3 17a9 9 0 0 1 9-9 9 9 0 0 1 6 2.3l3 2.7' }], ['circle', { cx: 12, cy: 19, r: 1.5, fill: 'currentColor' }]],
  stepInto: [['path', { d: 'M12 2v13' }], ['path', { d: 'm18 9-6 6-6-6' }], ['circle', { cx: 12, cy: 20.5, r: 1.5, fill: 'currentColor' }]],
  stepOut: [['path', { d: 'M12 15V2' }], ['path', { d: 'm6 8 6-6 6 6' }], ['circle', { cx: 12, cy: 20.5, r: 1.5, fill: 'currentColor' }]],
  send: [['path', { d: 'M3.714 3.048a.498.498 0 0 0-.683.627l2.843 7.627a2 2 0 0 1 0 1.396l-2.842 7.627a.498.498 0 0 0 .682.627l18-8.5a.5.5 0 0 0 0-.904z' }], ['path', { d: 'M6 12h16' }]],
  more: [['circle', { cx: 12, cy: 12, r: 1 }], ['circle', { cx: 19, cy: 12, r: 1 }], ['circle', { cx: 5, cy: 12, r: 1 }]],
  up: [['path', { d: 'm5 12 7-7 7 7' }], ['path', { d: 'M12 19V5' }]],
  arrowLeftRight: [['path', { d: 'M8 3 4 7l4 4' }], ['path', { d: 'M4 7h16' }], ['path', { d: 'm16 21 4-4-4-4' }], ['path', { d: 'M20 17H4' }]],
  columns: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M12 3v18' }]],
  down: [['path', { d: 'M12 5v14' }], ['path', { d: 'm19 12-7 7-7-7' }]],
  chevronRight: [['path', { d: 'm9 18 6-6-6-6' }]],
  arrowRight: [['path', { d: 'M5 12h14' }], ['path', { d: 'm12 5 7 7-7 7' }]],
  chevronDown: [['path', { d: 'm6 9 6 6 6-6' }]],
  pin: [['path', { d: 'M12 17v5' }], ['path', { d: 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z' }]],
  chevronLeft: [['path', { d: 'm15 18-6-6 6-6' }]],
  sparkles: [['path', { d: 'm12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z' }], ['path', { d: 'M5 3v4' }], ['path', { d: 'M19 17v4' }], ['path', { d: 'M3 5h4' }], ['path', { d: 'M17 19h4' }]],
  backspace: [['path', { d: 'M10 5a2 2 0 0 0-1.344.519l-6.328 5.74a1 1 0 0 0 0 1.481l6.328 5.741A2 2 0 0 0 10 19h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2z' }], ['path', { d: 'm12 9 6 6' }], ['path', { d: 'm18 9-6 6' }]],
  volume: [['path', { d: SPEAKER }], ['path', { d: 'M16 9a5 5 0 0 1 0 6' }], ['path', { d: 'M19.364 18.364a9 9 0 0 0 0-12.728' }]],
  volumeOff: [['path', { d: SPEAKER }], ['path', { d: 'm22 9-6 6' }], ['path', { d: 'm16 9 6 6' }]],
  volumeMin: [['path', { d: SPEAKER }]],
  volumeLow: [['path', { d: SPEAKER }], ['path', { d: 'M16 9a5 5 0 0 1 0 6' }]],
  eye: [['path', { d: 'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  gear: [['path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  user: [['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }], ['circle', { cx: 12, cy: 7, r: 4 }]],
  pencil: [['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z' }], ['path', { d: 'm15 5 4 4' }]],
  terminal: [['path', { d: 'M4 17l6-6-6-6' }], ['path', { d: 'M12 19h8' }]],
  code: [['path', { d: 'm16 18 6-6-6-6' }], ['path', { d: 'm8 6-6 6 6 6' }]],
  search: [['circle', { cx: 11, cy: 11, r: 8 }], ['path', { d: 'm21 21-4.3-4.3' }]],
  globe: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20' }], ['path', { d: 'M2 12h20' }]],
  todo: [['path', { d: 'm3 17 2 2 4-4' }], ['path', { d: 'm3 7 2 2 4-4' }], ['path', { d: 'M13 6h8' }], ['path', { d: 'M13 12h8' }], ['path', { d: 'M13 18h8' }]],
  diamond: [['path', { d: 'M2.7 10.3a2.41 2.41 0 0 0 0 3.41l7.59 7.59a2.41 2.41 0 0 0 3.41 0l7.59-7.59a2.41 2.41 0 0 0 0-3.41l-7.59-7.59a2.41 2.41 0 0 0-3.41 0Z' }]],
  dot: [['circle', { cx: 12, cy: 12, r: 2 }]],
  timer: [['path', { d: 'M10 2h4' }], ['path', { d: 'M12 14l3-3' }], ['circle', { cx: 12, cy: 14, r: 8 }]],
  info: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'M12 16v-4' }], ['path', { d: 'M12 8h.01' }]],
  keyboard: [['rect', { x: 2, y: 5, width: 20, height: 14, rx: 2 }], ['path', { d: 'M6 9h.01M10 9h.01M14 9h.01M18 9h.01M8 13h.01M12 13h.01M16 13h.01M7 16h10' }]],
  palette: [['path', { d: 'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z' }], ['circle', { cx: 13.5, cy: 6.5, r: .5, fill: 'currentColor' }], ['circle', { cx: 17.5, cy: 10.5, r: .5, fill: 'currentColor' }], ['circle', { cx: 6.5, cy: 12.5, r: .5, fill: 'currentColor' }], ['circle', { cx: 8.5, cy: 7.5, r: .5, fill: 'currentColor' }]],
  alert: [['path', { d: 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3' }], ['path', { d: 'M12 9v4' }], ['path', { d: 'M12 17h.01' }]],
  circleX: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', { d: 'm15 9-6 6' }], ['path', { d: 'm9 9 6 6' }]],
  gitBranch: [['path', { d: 'M6 3v12' }], ['circle', { cx: 18, cy: 6, r: 3 }], ['circle', { cx: 6, cy: 18, r: 3 }], ['path', { d: 'M18 9a9 9 0 0 1-9 9' }]],
  circle: [['circle', { cx: 12, cy: 12, r: 9 }]],
  copy: [['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2 }], ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }]],
  download: [['path', { d: 'M12 15V3' }], ['path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' }], ['path', { d: 'm7 10 5 5 5-5' }]],
  circleDot: [['circle', { cx: 12, cy: 12, r: 9 }], ['circle', { cx: 12, cy: 12, r: 3, fill: 'currentColor' }]],
  phone: [['rect', { x: 5, y: 2, width: 14, height: 20, rx: 2 }], ['path', { d: 'M12 18h.01' }]],
  trash: [['path', { d: 'M3 6h18' }], ['path', { d: 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6' }], ['path', { d: 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2' }], ['path', { d: 'M10 11v6' }], ['path', { d: 'M14 11v6' }]],
  plug: [['path', { d: 'M12 22v-5' }], ['path', { d: 'M9 8V2' }], ['path', { d: 'M15 8V2' }], ['path', { d: 'M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z' }]],
  brain: [['path', { d: 'M12 18V5' }], ['path', { d: 'M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4' }], ['path', { d: 'M17.598 6.5A3 3 0 1 0 12 5a3 3 0 1 0-5.598 1.5' }], ['path', { d: 'M17.997 5.125a4 4 0 0 1 2.526 5.77' }], ['path', { d: 'M18 18a4 4 0 0 0 2-7.464' }], ['path', { d: 'M19.967 17.483A4 4 0 1 1 12 18a4 4 0 1 1-7.967-.517' }], ['path', { d: 'M6 18a4 4 0 0 1-2-7.464' }], ['path', { d: 'M6.003 5.125a4 4 0 0 0-2.526 5.77' }]],
  blocks: [['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ['path', { d: 'M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3' }]],
  puzzle: [['path', { d: 'M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z' }]],
  panelLeft: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', { d: 'M9 3v18' }]],
  folder: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }]],
  folderPlus: [['path', { d: 'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z' }], ['path', { d: 'M12 10v6' }], ['path', { d: 'M9 13h6' }]],
  file: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }]],
  filePlus: [['path', { d: 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z' }], ['path', { d: 'M14 2v4a2 2 0 0 0 2 2h4' }], ['path', { d: 'M12 12v6' }], ['path', { d: 'M9 15h6' }]],
  mouse: [['rect', { x: 5, y: 2, width: 14, height: 20, rx: 7 }], ['path', { d: 'M12 6v4' }]],
  layoutGrid: [['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }], ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }]],
  maximize: [['path', { d: 'M8 3H5a2 2 0 0 0-2 2v3' }], ['path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3' }], ['path', { d: 'M3 16v3a2 2 0 0 0 2 2h3' }], ['path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3' }]],
  minimize: [['path', { d: 'M8 3v3a2 2 0 0 1-2 2H3' }], ['path', { d: 'M21 8h-3a2 2 0 0 1-2-2V3' }], ['path', { d: 'M3 16h3a2 2 0 0 1 2 2v3' }], ['path', { d: 'M16 21v-3a2 2 0 0 1 2-2h3' }]],
  home: [['path', { d: 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8' }], ['path', { d: 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z' }]],
};
const formatAttr = ([k, v]: [string, string | number]): string => `${k}="${v}"`;
const iconBody = (name: string): string =>
  (LINE_ICONS[name] ?? LINE_ICONS.dot)
    .map(([tag, a]) => {
      const attrs = Object.entries(a).map(formatAttr).join(' ');
      return `<${tag} ${attrs}/>`;
    })
    .join('');
// The speaker shows the level: muted, then no, one or two waves.
const volumeIcon = (v: number): string => (v <= 0 ? 'volumeOff' : v < 34 ? 'volumeMin' : v < 67 ? 'volumeLow' : 'volume');
function svgIcon(name: string, size = 16): string {
  return `<svg class="ico-svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" data-icon="${name}" aria-hidden="true">${iconBody(name)}</svg>`;
}
// Fills the empty <svg data-i="name"> placeholders written in breeze.html.
function paintIcons(root: ParentNode = document): void {
  root.querySelectorAll<SVGSVGElement>('svg[data-i]').forEach(s => {
    const name = s.dataset.i ?? 'dot';
    const size = s.dataset.size ?? '16';
    s.classList.add('ico-svg');
    for (const [k, v] of Object.entries({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    s.dataset.icon = name;
    s.innerHTML = iconBody(name);
    delete s.dataset.i;
  });
}
// A control that changes state morphs its icon; without the library (or offline) the icon just swaps.
interface MorphHandle { morphTo(icon: IconNode, spring?: 'smooth' | 'snappy' | 'bouncy'): void; set(icon: IconNode): void; }
interface MorphLib { createMorph(el: Element, icon: IconNode, options?: { strokeWidth?: number }): MorphHandle; }
// From the page (src/renderer/breeze.html) up to the app root's node_modules. Resolved against the page: a bare
// relative import() resolves against this script's own folder.
const MORPH_URL = new URL('../../node_modules/morphicons/dist/dom.js', document.baseURI).href;
let morphLib: Promise<MorphLib | null> | null = null;
const loadMorph = (): Promise<MorphLib | null> => (morphLib ??= import(MORPH_URL).catch(() => null));
const morphs = new WeakMap<Element, MorphHandle>();
paintIcons();
void loadMorph(); // loaded up front, so the first morph starts on the frame its control shows
// Shows `from` and morphs into the icon the control already has: a view's header taking over from the last one's.
// Snappy, so it settles in about a fifth of a second. Without the library the icon simply stays.
async function morphIconFrom(host: Element, from: string): Promise<void> {
  const svg = host.querySelector<SVGSVGElement>('svg.ico-svg');
  const name = svg?.dataset.icon;
  if (!svg || !name || from === name || !LINE_ICONS[from] || !LINE_ICONS[name]) return;
  const lib = await loadMorph();
  if (!lib) return;
  let m = morphs.get(svg);
  if (m) m.set(LINE_ICONS[from]);
  else {
    svg.innerHTML = '<path/>';
    m = lib.createMorph(svg.firstElementChild as Element, LINE_ICONS[from], { strokeWidth: 1.5 });
    morphs.set(svg, m);
  }
  m.morphTo(LINE_ICONS[name], 'snappy');
}
async function setIcon(host: Element, name: string): Promise<void> {
  const svg = host.querySelector<SVGSVGElement>('svg.ico-svg');
  if (!svg || svg.dataset.icon === name || !LINE_ICONS[name]) return;
  const from = svg.dataset.icon ?? name;
  svg.dataset.icon = name;
  // The speaker gives a little bounce as its waves change: bigger going louder, a dip going quieter or muted.
  if (name.startsWith('volume') && from.startsWith('volume')) {
    const rank = (n: string) => ['volumeOff', 'volumeMin', 'volumeLow', 'volume'].indexOf(n);
    const up = rank(name) > rank(from);
    svg.animate([
      { transform: 'scale(1) rotate(0)' },
      { transform: up ? 'scale(1.28) rotate(-8deg)' : 'scale(.74) rotate(6deg)', offset: .4 },
      { transform: 'scale(1) rotate(0)' },
    ], { duration: 380, easing: 'cubic-bezier(.3, 1.4, .5, 1)' });
  }
  const lib = await loadMorph();
  if (!lib) { svg.innerHTML = iconBody(name); return; }
  let m = morphs.get(svg);
  if (!m) {
    svg.innerHTML = '<path/>';
    m = lib.createMorph(svg.firstElementChild as Element, LINE_ICONS[from] ?? LINE_ICONS[name], { strokeWidth: 1.5 });
    morphs.set(svg, m);
  }
  m.morphTo(LINE_ICONS[name]);
}

const isDesktop = !!window.breeze;
const api: BreezeApi = window.breeze ?? demoApi();

/* ----- Window buttons: drawn by the page on Windows and Linux, so they match it; macOS keeps its traffic lights ----- */
if (isDesktop && api.platform === 'darwin') document.documentElement.classList.add('mac'); // room for them (breeze.css)
if (isDesktop && api.platform !== 'darwin') {
  document.documentElement.classList.add('own-win-controls');
  $('#winControls').classList.remove('hidden');
  const max = $('#winMax');
  const showMaximized = (on: boolean) => {
    void setIcon(max, on ? 'winRestore' : 'winMaximize'); // morphs between the square and the two squares
    max.title = on ? 'Restore' : 'Maximize';
    max.setAttribute('aria-label', max.title);
  };
  $('#winMin').onclick = () => background(api.win.minimize());
  max.onclick = () => background(api.win.toggleMaximize());
  $('#winClose').onclick = () => background(api.win.close());
  api.win.onMaximized(showMaximized);
  background(api.win.isMaximized().then(showMaximized));
  // Maximizing, restoring or snapping is instant: nothing on the page animates its way to the new size. The window
  // itself resizing already makes the panels, text and chips take their new sizes at once (markWinResizing,
  // layout.ts), and such a jump (one big change after a quiet moment, unlike a drag's run of small steps) is marked
  // win-jump, so Home's cards don't glide to their new rows either (glideOnReflow, setup.ts). A ResizeObserver hears of
  // the new size in the same frame it is laid out, before it is painted; the resize event comes a frame later.
  let seen = { w: innerWidth, h: innerHeight }; // the last size handled, so the observer and the event never both act
  let lastResize = -Infinity;
  let jumpTimer: TimeoutId | undefined;
  const onSize = () => {
    const size = { w: innerWidth, h: innerHeight };
    if (size.w === seen.w && size.h === seen.h) return;
    const jump = Math.max(Math.abs(size.w - seen.w), Math.abs(size.h - seen.h)) >= 24;
    seen = size;
    markWinResizing();
    const now = performance.now();
    if (now - lastResize > 250 && jump) {
      document.documentElement.classList.add('win-jump');
      clearTimeout(jumpTimer);
      jumpTimer = setTimeout(() => document.documentElement.classList.remove('win-jump'), 300);
    }
    lastResize = now;
  };
  new ResizeObserver(onSize).observe(document.documentElement);
  addEventListener('resize', onSize); // a change the observer didn't see (the page's height didn't follow the window's)
}
const appVersion = api.version || '0.5.2';

