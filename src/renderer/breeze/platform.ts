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
  let current: User | null = null;
  const under = (p: string, rel: string) => (rel ? p.startsWith(rel + '/') : true);
  const exists = (p: string) => files.has(p) || dirs.has(p);
  const inside = (k: string, rel: string) => k === rel || k.startsWith(rel + '/');
  const needOpen = () => { if (!store.get('breeze.demoOpen', false)) throw new Error('No folder is open'); };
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
      async cloneInto() { return { path: 'demo:/Documents', name: 'Documents' }; },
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
      closeFolder() { store.del('breeze.demoOpen'); return Promise.resolve(true); },
      async checkFolders() { return { moved: [], gone: [] }; },
      // Empty until a folder has been opened, so a first visit starts with no recent projects.
      recent() {
        const at = store.get<number>('breeze.demoOpenedAt', 0);
        return Promise.resolve(at ? [{ path: info.root, name: info.name, openedAt: at }] : []);
      },
      forgetRecent() { store.del('breeze.demoOpenedAt'); return Promise.resolve(); },
      openRecent() { store.set('breeze.demoOpen', true); markOpened(); return Promise.resolve(info); },
      openNoFolder() { store.set('breeze.demoOpen', true); return Promise.resolve({ ...info, noFolder: true }); },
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
      async search(query, matchCase, regex) {
        const out: SearchHit[] = [];
        const find = searchRegex(query, matchCase, !!regex);
        for (const [path, text] of files) {
          if (binary.has(path)) continue;
          text.split('\n').forEach((line, i) => {
            const col = line.search(find);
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
      async warm() { /* nothing runs in the browser */ },
      async complete(word) {
        const names = [...new Set([...files.keys(), ...dirs].map(p => p.split('/')[0]))];
        return names.filter(n => n.toLowerCase().startsWith(word.toLowerCase())).sort((a, b) => a.localeCompare(b)).map(n => ({ text: dirs.has(n) ? n + '/' : n, dir: dirs.has(n) }));
      },
      onData() { return () => { }; },
      onExit() { return () => { }; },
    },
    run: { file() { return Promise.resolve({ error: 'Programs run only in the Breeze desktop app (npm start).' }); } },
    // Hosts are kept for the page's life so Settings → Connections → SSH can be tried; nothing connects in the browser.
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
      // Set-up in the browser: a pretend key and a pretend Windows PC, so every state of that page can be seen.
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
      async setMode() { return true; },
      async modes() { return {}; },
      // Canned replies for the conflict Duel: an advocate argues its side; the judge merges the two versions it was shown
      // (ours, then theirs' lines that ours doesn't have) in a fenced block.
      async complete() { return ''; },
      async warm() { /* nothing to start in the demo */ },
      async copilotModels() { return []; },
      async copilotStatus() { return { installed: false, status: 'NotInstalled' }; },
      async copilotSignIn() { return { status: 'NotInstalled' }; },
      async copilotSignOut() { return { status: 'NotInstalled' }; },
      async copilotInline() { return null; },
      async copilotAccepted() { /* demo */ },
      async copilotLsModels() { return []; },
      async copilotSetModel() { /* demo */ },
      onCopilotAuth() { return () => undefined; },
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
      async ready() { },
      async remoteControl() { return true; },
      async fullAccess(on?: boolean) { if (typeof on === 'boolean') store.set('breeze.demoFullAccess', on); return store.get<boolean>('breeze.demoFullAccess', true); },
      async deviceControl(on?: boolean) { if (typeof on === 'boolean') store.set('breeze.demoDevice', on); return store.get<boolean>('breeze.demoDevice', false) === true; },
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
      async format() { return []; },
      async symbols() { return []; },
      async signature() { return null; },
      async typeHints() { return []; },
      onDiagnostics() { return () => { /* no language servers in the browser */ }; },
    },
    nb: {
      async run() { throw new Error('Running notebooks needs the desktop app'); },
      async stop() { },
      onMessage() { return () => { /* no kernels in the browser */ }; },
      onState() { return () => { /* no kernels in the browser */ }; },
    },
    // The text engine is a program that ships with the desktop app.
    collab: {
      async share() { return { error: 'Collaborative sessions need the desktop app', code: 'not-configured' }; },
      async approve() {}, async setRole() {}, async kick() {}, async end() {},
      async join() { return { error: 'Collaborative sessions need the desktop app', code: 'not-configured' }; },
      async copied() { return null; },
      async leave() {},
      async open() { return { error: 'Collaborative sessions need the desktop app', code: 'not-configured' }; },
      async close() {}, async save() {}, async create() {}, async move() {}, async edit() {}, async cursor() {},
      async state() { return { mode: null, participants: null, shared: null }; },
      async pendingInvite() { return null; },
      async docText() { return null; },
      async reply() {},
      on() { return () => {}; }, onBufferRequest() { return () => {}; }, onSaveRequest() { return () => {}; }, onMoveRequest() { return () => {}; },
    },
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
      async replaceAll() { throw new Error('Large files need the desktop app'); },
      async lint() { throw new Error('Large files need the desktop app'); },
      async hlDefine() { throw new Error('Large files need the desktop app'); },
      async tokens() { throw new Error('Large files need the desktop app'); },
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
      async start(provider) {
        const user: User = { provider, name: `Demo ${provider}`, login: 'demo' };
        setTimeout(() => {
          current = user;
          authListeners.forEach(cb => cb({ t: 'done', user }));
        }, 1400);
        return { started: true };
      },
      async cancel() { /* the demo sign-in finishes by itself */ },
      async signOut() { current = null; },
      onEvent(cb) { authListeners.push(cb); return () => { }; },
    },
    // Emmet runs in the desktop app's main process; the browser preview has no engine for it.
    emmet: {
      async expand() { return null; },
    },
    dictate: {
      async status() { return { supported: false, ready: false }; },
      async install() { throw new Error('Voice typing is available in the desktop app'); },
      async warm() { /* no model here */ },
      async transcribe() { return { text: '', ms: 0 }; },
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
      async showLog() { toast('The log file is kept by the desktop app'); },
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
      async launchShow() { return false; }, // the page is already showing
      async launchFade() { /* nothing to fade over */ },
    },
  };
}

// Brand artwork for agents, keyed by the same id as the tint class. Anything without a file falls back to its letter or symbol.
const BRAND_ICONS: Record<string, string> = {
  codex: 'codex.svg',
  claude: 'claude-mark.svg', // the orange mark alone, no tile behind it
  antigravity: 'antigravity.png',
  opencode: 'opencode.svg',
  copilot: 'githubcopilot_white.png', // light theme swaps in githubcopilot.png (breeze.css)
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
// An agent's logo in one colour (.board-mark in breeze.css), or '' for an agent without one.
const MONO_MARKS = new Set(['claude', 'codex', 'antigravity', 'opencode', 'copilot', 'local', 'gemini', 'openrouter', 'deepseek', 'dsh']);
const monoMark = (id: string | null | undefined, cls = ''): string => id && MONO_MARKS.has(id) ? `<span class="board-mark board-mark-${id}${cls}" aria-hidden="true"></span>` : '';
function brandMark(cls: string, id: string, fallback: string): string {
  const file = BRAND_ICONS[id];
  const inner = file ? `<img class="brand-img" src="../../assets/icons/${file}" alt="" draggable="false">` : esc(fallback);
  return `<span class="${cls} tint-${id}${file ? ' has-img' : ''}">${inner}</span>`;
}

/* ----- Line icons: Hugeicons stroke-rounded (@hugeicons/core-free-icons, name in each comment), 24×24 IconNode format so morphicons can morph one into another ----- */
type IconNode = ReadonlyArray<readonly [string, Record<string, string | number>]>;
const SPEAKER = 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z';
const LINE_ICONS: Record<string, IconNode> = {
  plus: [['path', { d: 'M5 12h14' }], ['path', { d: 'M12 5v14' }]],
  arrowUp: [['path', { d: 'm5 12 7-7 7 7' }], ['path', { d: 'M12 19V5' }]],
  arrowLeft: [['path', { d: 'm12 19-7-7 7-7' }], ['path', { d: 'M19 12H5' }]],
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
  // The window's buttons, all drawn in the same 16-unit box; maximize and restore morph into one another.
  winMinimize: [['path', { d: 'M4 12H20' }]],
  winMaximize: [['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2.7 }]],
  winRestore: [['rect', { x: 4, y: 7.5, width: 12.5, height: 12.5, rx: 2.7 }], ['path', { d: 'M7.5 4h9.8a2.7 2.7 0 0 1 2.7 2.7V16.5' }]],
  winClose: [['path', { d: 'M4 4L20 20M20 4L4 20' }]],
  // Setup's steps, from the design system (the app's own copies of these are drawn a little differently).
  obCheck: [['path', { d: 'M5 13.2592L7.58583 15.9568C8.2525 16.6523 8.58583 17 9.00004 17C9.41425 17 9.74759 16.6523 10.4143 15.9568L19 7' }]],
  obAlert: [['path', { d: 'M13.9248 21H10.0752C5.44476 21 3.12955 21 2.27636 19.4939C1.42317 17.9879 2.60736 15.9914 4.97574 11.9985L6.90057 8.75333C9.17559 4.91778 10.3131 3 12 3C13.6869 3 14.8244 4.91777 17.0994 8.75332L19.0243 11.9985C21.3926 15.9914 22.5768 17.9879 21.7236 19.4939C20.8704 21 18.5552 21 13.9248 21Z' }], ['path', { d: 'M12 9V13' }], ['path', { d: 'M12.125 16.75H12' }], ['path', { d: 'M12.25 16.75C12.25 16.8881 12.1381 17 12 17C11.8619 17 11.75 16.8881 11.75 16.75C11.75 16.6119 11.8619 16.5 12 16.5C12.1381 16.5 12.25 16.6119 12.25 16.75Z' }]],
  obCopy: [['path', { d: 'M7.5 14.5C7.5 11.2002 7.5 9.55025 8.52513 8.52513C9.55025 7.5 11.2002 7.5 14.5 7.5C17.7998 7.5 19.4497 7.5 20.4749 8.52513C21.5 9.55025 21.5 11.2002 21.5 14.5C21.5 17.7998 21.5 19.4497 20.4749 20.4749C19.4497 21.5 17.7998 21.5 14.5 21.5C11.2002 21.5 9.55025 21.5 8.52513 20.4749C7.5 19.4497 7.5 17.7998 7.5 14.5Z' }], ['path', { d: 'M7.5 16.5C6.10355 16.5 5.40533 16.5 4.84402 16.3036C3.83866 15.9518 3.0482 15.1613 2.69641 14.156C2.5 13.5947 2.5 12.8964 2.5 11.5V9.5C2.5 6.20017 2.5 4.55025 3.52513 3.52513C4.55025 2.5 6.20017 2.5 9.5 2.5H11.5C12.8964 2.5 13.5947 2.5 14.156 2.69641C15.1613 3.0482 15.9518 3.83866 16.3036 4.84402C16.5 5.40533 16.5 6.10355 16.5 7.5' }]],
  obExternal: [['path', { d: 'M9 6.65032C9 6.65032 15.9383 6.10759 16.9154 7.08463C17.8924 8.06167 17.3496 15 17.3496 15M16.5 7.5L6.5 17.5' }]],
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
  gear: [['path', { d: 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z' }], ['circle', { cx: 12, cy: 12, r: 3 }]],
  user: [['path', { d: 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2' }], ['circle', { cx: 12, cy: 7, r: 4 }]],
  users: [['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }], ['circle', { cx: 9, cy: 7, r: 4 }], ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }], ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }]],
  pencil: [['path', { d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z' }], ['path', { d: 'm15 5 4 4' }]],
  terminal: [['path', { d: 'M4 17l6-6-6-6' }], ['path', { d: 'M12 19h8' }]],
  code: [['path', { d: 'm16 18 6-6-6-6' }], ['path', { d: 'm8 6-6 6 6 6' }]],
  zap: [['path', { d: 'M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z' }]],
  infinity: [['path', { d: 'M6 16c5 0 7-8 12-8a4 4 0 0 1 0 8c-5 0-7-8-12-8a4 4 0 1 0 0 8' }]],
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
  pointer: [['path', { d: 'M4.037 4.688a.495.495 0 0 1 .651-.651l16 6.5a.5.5 0 0 1-.063.947l-6.124 1.58a2 2 0 0 0-1.438 1.435l-1.579 6.126a.5.5 0 0 1-.947.063z' }]],
  move: [['path', { d: 'M12 2v20' }], ['path', { d: 'm15 19-3 3-3-3' }], ['path', { d: 'm19 9 3 3-3 3' }], ['path', { d: 'M2 12h20' }], ['path', { d: 'm5 9-3 3 3 3' }], ['path', { d: 'm9 5 3-3 3 3' }]],
  arrowUpRight: [['path', { d: 'M7 7h10v10' }], ['path', { d: 'M7 17 17 7' }]],
  square: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }]],
  type: [['path', { d: 'M12 4v16' }], ['path', { d: 'M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2' }], ['path', { d: 'M9 20h6' }]],
  stickyNote: [['path', { d: 'M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3Z' }], ['path', { d: 'M15 3v6h6' }]],
  image: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['circle', { cx: 9, cy: 9, r: 2 }], ['path', { d: 'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21' }]],
  redo: [['path', { d: 'm15 14 5-5-5-5' }], ['path', { d: 'M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13' }]],
  droplet: [['path', { d: 'M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z' }]],
  whiteboard: [['path', { d: 'M2 3h20' }], ['path', { d: 'M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3' }], ['path', { d: 'm7 21 5-5 5 5' }]],
  eraser: [['path', { d: 'm7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21' }], ['path', { d: 'M22 21H7' }], ['path', { d: 'm5 11 9 9' }]],
  highlighter: [['path', { d: 'm9 11-6 6v3h9l3-3' }], ['path', { d: 'm22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4' }]],
  layoutGrid: [['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }], ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }]],
  maximize: [['path', { d: 'M8 3H5a2 2 0 0 0-2 2v3' }], ['path', { d: 'M21 8V5a2 2 0 0 0-2-2h-3' }], ['path', { d: 'M3 16v3a2 2 0 0 0 2 2h3' }], ['path', { d: 'M16 21h3a2 2 0 0 0 2-2v-3' }]],
  minimize: [['path', { d: 'M8 3v3a2 2 0 0 1-2 2H3' }], ['path', { d: 'M21 8h-3a2 2 0 0 1-2-2V3' }], ['path', { d: 'M3 16h3a2 2 0 0 1 2 2v3' }], ['path', { d: 'M16 21v-3a2 2 0 0 1 2-2h3' }]],
  // Home and the page switch: Hugeicons (MIT), as the design was drawn with.
  hgFileAdd: [['path', { d: 'M4 12.0005L4 14.5446C4 17.7896 4 19.4122 4.88607 20.5111C5.06508 20.7331 5.26731 20.9354 5.48933 21.1144C6.58831 22.0005 8.21082 22.0005 11.4558 22.0005C12.1614 22.0005 12.5141 22.0005 12.8372 21.8865C12.9044 21.8627 12.9702 21.8355 13.0345 21.8047C13.3436 21.6569 13.593 21.4075 14.0919 20.9086L18.8284 16.172C19.4065 15.594 19.6955 15.3049 19.8478 14.9374C20 14.5699 20 14.1611 20 13.3436V10.0005C20 6.22922 20 4.34361 18.8284 3.17203C17.7693 2.11287 16.1265 2.01125 13.0345 2.0015M13 21.5005V21.0005C13 18.172 13 16.7578 13.8787 15.8791C14.7574 15.0005 16.1716 15.0005 19 15.0005H19.5' }], ['path', { d: 'M12 5.99954H4M8 1.99954V9.99954' }]],
  hgFile: [['path', { d: 'M8 7L16 7' }], ['path', { d: 'M8 11L12 11' }], ['path', { d: 'M13 21.5V21C13 18.1716 13 16.7574 13.8787 15.8787C14.7574 15 16.1716 15 19 15H19.5M20 13.3431V10C20 6.22876 20 4.34315 18.8284 3.17157C17.6569 2 15.7712 2 12 2C8.22877 2 6.34315 2 5.17157 3.17157C4 4.34314 4 6.22876 4 10L4 14.5442C4 17.7892 4 19.4117 4.88607 20.5107C5.06508 20.7327 5.26731 20.9349 5.48933 21.1139C6.58831 22 8.21082 22 11.4558 22C12.1614 22 12.5141 22 12.8372 21.886C12.9044 21.8623 12.9702 21.835 13.0345 21.8043C13.3436 21.6564 13.593 21.407 14.0919 20.9081L18.8284 16.1716C19.4065 15.5935 19.6955 15.3045 19.8478 14.9369C20 14.5694 20 14.1606 20 13.3431Z' }]],
  hgFolderAdd: [['path', { d: 'M13 20H8C5.17157 20 3.75736 20 2.87868 19.1213C2 18.2426 2 16.8284 2 14V8.49183C2 6.15409 2 4.98521 2.61604 4.17881C2.7778 3.96706 2.96706 3.7778 3.17881 3.61604C3.98521 3 5.15409 3 7.49183 3C8.16633 3 8.50358 3 8.81392 3.10442C8.8976 3.13257 8.97932 3.16623 9.05854 3.20518C9.35239 3.34965 9.59179 3.58719 10.0706 4.06227L10.8483 4.83389C11.4254 5.4066 11.714 5.69295 12.08 5.8437C12.446 5.99446 12.8525 5.99446 13.6656 5.99446H16C18.8284 5.99446 20.2426 5.99446 21.1213 6.87314C22 7.75182 22 9.16603 22 11.9945V12.5' }], ['path', { d: 'M19 15V21M22 18H16' }]],
  hgFolder: [['path', { d: 'M13.6656 6.49446H16C18.8284 6.49446 20.2426 6.49446 21.1213 7.37314C22 8.25182 22 9.66603 22 12.4945V14.5C22 17.3284 22 18.7426 21.1213 19.6213C20.2426 20.5 18.8284 20.5 16 20.5H8C5.17157 20.5 3.75736 20.5 2.87868 19.6213C2 18.7426 2 17.3284 2 14.5V8.99183C2 6.65409 2 5.48521 2.61604 4.67881C2.7778 4.46706 2.96706 4.2778 3.17881 4.11604C3.98521 3.5 5.15409 3.5 7.49183 3.5C8.16633 3.5 8.50358 3.5 8.81392 3.60442C8.8976 3.63257 8.97932 3.66623 9.05854 3.70518C9.35239 3.84965 9.59179 4.08719 10.0706 4.56227L10.8483 5.33389C11.4254 5.9066 11.714 6.19295 12.08 6.3437C12.446 6.49446 12.8525 6.49446 13.6656 6.49446Z' }]],
  hgBranch: [['path', { d: 'M7 19H13C15.8284 19 17.2426 19 18.1213 18.1213C19 17.2426 19 15.8284 19 13V10M19 10C19.7002 10 21.0085 11.9943 21.5 12.5M19 10C18.2998 10 16.9915 11.9943 16.5 12.5' }], ['path', { d: 'M5 7L5 17' }], ['circle', { cx: '5', cy: '5', r: '2' }], ['circle', { cx: '19', cy: '5', r: '2' }], ['circle', { cx: '5', cy: '19', r: '2' }]],
  hgUsers: [['path', { d: 'M16 21C15.7668 18.0685 13.3422 15.7477 10.3085 15.5521L9.49999 15.5C9.21121 15.5076 8.94209 15.5178 8.68816 15.5298C5.68124 15.6723 3.23089 18.0974 3 21' }], ['path', { d: 'M12.75 9.75C12.75 11.5449 11.2949 13 9.5 13C7.70508 13 6.25 11.5449 6.25 9.75C6.25 7.95507 7.70508 6.5 9.5 6.5C11.2949 6.5 12.75 7.95507 12.75 9.75Z' }], ['path', { d: 'M21 17.501C20.7709 14.6314 18.4541 12.2748 15.5 11.9961' }], ['path', { d: 'M15.9877 9C16.8965 8.42434 17.5001 7.40788 17.5001 6.25C17.5001 4.45507 16.0496 3 14.2602 3C13.3811 3 12.5838 3.35121 12.0001 3.92139' }]],
  hgChat: [['path', { d: 'M12 21.5C17.2467 21.5 21.5 17.2467 21.5 12C21.5 6.75329 17.2467 2.5 12 2.5C6.75329 2.5 2.5 6.75329 2.5 12C2.5 13.3377 2.66372 14.5604 3.1189 15.6954C3.81756 17.4374 3.68195 18.9241 2.5 20.5C3.86146 21.1644 5.86811 21.1419 7 20.0725C8.45323 20.9748 10.1636 21.5 12 21.5Z' }], ['path', { d: 'M12.2 12.0002H12M7.69961 11.9999H7.49961M16.6996 11.9999H16.4996M12.4 12.0002C12.4 12.2212 12.2209 12.4002 12 12.4002C11.7791 12.4002 11.6 12.2212 11.6 12.0002C11.6 11.7793 11.7791 11.6002 12 11.6002C12.2209 11.6002 12.4 11.7793 12.4 12.0002ZM7.89961 11.9999C7.89961 12.2208 7.72052 12.3999 7.49961 12.3999C7.2787 12.3999 7.09961 12.2208 7.09961 11.9999C7.09961 11.7789 7.2787 11.5999 7.49961 11.5999C7.72052 11.5999 7.89961 11.7789 7.89961 11.9999ZM16.8996 11.9999C16.8996 12.2208 16.7205 12.3999 16.4996 12.3999C16.2787 12.3999 16.0996 12.2208 16.0996 11.9999C16.0996 11.7789 16.2787 11.5999 16.4996 11.5999C16.7205 11.5999 16.8996 11.7789 16.8996 11.9999Z' }]],
  hgCode: [['path', { d: 'M17 8L18.8398 9.85008C19.6133 10.6279 20 11.0168 20 11.5C20 11.9832 19.6133 12.3721 18.8398 13.1499L17 15' }], ['path', { d: 'M7 8L5.16019 9.85008C4.38673 10.6279 4 11.0168 4 11.5C4 11.9832 4.38673 12.3721 5.16019 13.1499L7 15' }], ['path', { d: 'M14.5 4L9.5 20' }]],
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
