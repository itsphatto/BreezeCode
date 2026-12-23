/* ================= Source control (git) ================= */
let gitState: GitStatus = { repo: false };
// False from opening a folder until its first git status arrives; the panel shows placeholders meanwhile.
let gitLoaded = false;
let gitLog: { head: string | null; commits: GitCommit[]; stamp?: number } = { head: null, commits: [] };
let gitBusy = false;
let openCommit: string | null = null;
const commitDetails = new Map<string, GitCommitDetail>();
const scmCollapsed = new Set<string>(store.get<string[]>('breeze.scmCollapsed', []));
let gitTimer: TimeoutId | undefined;
function queueGitRefresh(): void { clearTimeout(gitTimer); gitTimer = setTimeout(() => void refreshGit(true), 400); }
// Not for the focus the window takes as it shows at launch: start-up has just read the status.
window.addEventListener('focus', () => { if (rootInfo && !launching) queueGitRefresh(); });

// `quiet`: nothing was done here, only files changed or the window came back, so the same answer again draws nothing.
async function refreshGit(quiet = false): Promise<void> {
  if (!rootInfo) { gitState = { repo: false }; gitLoaded = true; renderScm(); renderBranch(); return; }
  const was = gitLoaded ? JSON.stringify(gitState) : '', wasLog = gitLog;
  // The branch and the changed files, everywhere but in Source Control.
  let shown = '';
  const showStatus = () => { shown = JSON.stringify(gitState); renderBranch(); renderTree(); renderTabs(); refreshHeadTexts(); };
  try {
    // Both at once: the log is thrown away when there's no repository or no commit yet.
    const log = api.git.log().catch(() => null);
    gitState = await api.git.status();
    // A folder just opened shows its status without waiting for its history, which takes longer.
    if (!gitLoaded) showStatus();
    const next = (gitState.repo && gitState.hasCommits ? await log : null) ?? { head: null, commits: [] };
    // The same log again (main keeps it until a ref moves): keep the old object, so the drawn graph is reused.
    if (!next.stamp || next.stamp !== gitLog.stamp) gitLog = next;
  } catch {
    gitState = { repo: false }; // git missing or not a repository: show the "initialize" panel
  }
  gitLoaded = true;
  if (!quiet || gitLog !== wasLog || JSON.stringify(gitState) !== was) {
    renderScm();
    if (JSON.stringify(gitState) !== shown) showStatus();
  }
  // A switched branch has other pull requests; the window focus and every git change come through here too. Only while
  // Source Control is open, so background git activity doesn't use up GitHub's rate limit; opening it asks afresh.
  if (scmPageOpen) void refreshPrs();
}
// Incoming files already announced, so a toast only fires when the remote brings something new.
let knownIncoming = new Set<string>();
function renderBranch(): void {
  const s = gitState;
  const ahead = s.ahead ? ` ↑${s.ahead}` : '';
  const behind = s.behind ? ` ↓${s.behind}` : '';
  const branchLabel = s.repo ? esc((s.branch || 'main') + ahead + behind) : 'no repository';
  $('#sbBranch').innerHTML = `${svgIcon('gitBranch', 14)}<span>${branchLabel}</span>`;
  if (typeof refreshComposers === 'function') refreshComposers();
  // Local changes take the badge's number; files waiting on the remote show as ↓N on their own, or as a dot beside the count.
  const n = s.files?.length ?? 0;
  const incoming = s.incoming ?? [];
  const inN = incoming.length;
  // The debugger's copy of the activity bar (debugview.ts) shows the same badge.
  $$('.act-btn:is([data-view=git], [data-rail-view=git]) .badge').forEach(badge => {
    // Popped from here, not by CSS: a CSS animation replays each time its screen is shown again.
    if (badge.classList.contains('hidden') && (n || inN)) badge.animate([{ transform: 'scale(.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 375, easing: SPRING_BOUNCE });
    rollCount(badge, n ? (n > 99 ? '99+' : String(n)) : inN ? `↓${inN > 99 ? '99+' : inN}` : '');
    badge.classList.toggle('hidden', !n && !inN);
    badge.classList.toggle('incoming', !n && !!inN);
    badge.classList.toggle('has-incoming', !!n && !!inN);
    badge.title = [n ? `${n} local change${n === 1 ? '' : 's'}` : '', inN ? `${inN} file${inN === 1 ? '' : 's'} changed on the remote, not pulled yet` : ''].filter(Boolean).join(' · ');
  });
  const fresh = incoming.filter(p => !knownIncoming.has(p));
  if (fresh.length) toast(fresh.length === 1 ? `${baseName(fresh[0])} changed on the remote. Pull to get it.` : `${fresh.length} files changed on the remote. Pull to get them.`);
  knownIncoming = new Set(incoming);
  renderPs();
}
// Explorer decorations: path -> status class, plus every folder that contains a change.
function gitDecor(): { files: Map<string, string>; dirs: Set<string>; ignored: Set<string>; incoming: Set<string>; incomingDirs: Set<string> } {
  const files = new Map<string, string>(), dirs = new Set<string>();
  const ignored = new Set<string>(gitState.ignored ?? []);
  for (const f of gitState.files ?? []) {
    files.set(f.path, statusOf(f).cls);
    for (let d = dirName(f.path); d; d = dirName(d)) dirs.add(d);
  }
  const incoming = new Set<string>(gitState.incoming ?? []), incomingDirs = new Set<string>();
  for (const p of incoming) for (let d = dirName(p); d; d = dirName(d)) incomingDirs.add(d);
  return { files, dirs, ignored, incoming, incomingDirs };
}
// Fetches quietly now and then, so files changed on the remote show M↓ before anyone pulls.
// Every 5 minutes, or every 15 under the power saver (power.ts): a fetch wakes the network and runs git.
let lastFetch = 0;
const fetchEvery = (): number => (powerSaver() ? 15 : 5) * 60_000;
function backgroundFetch(): void {
  if (!rootInfo || !gitState.repo || !gitState.upstream || Date.now() - lastFetch < fetchEvery()) return;
  lastFetch = Date.now();
  api.git.sync('fetch').then(() => queueGitRefresh(), () => { /* offline or no access: try again later */ });
}
setInterval(backgroundFetch, 60_000);
const GIT_STATUS: Record<string, { letter: string; cls: string; title: string }> = {
  A: { letter: 'A', cls: 'git-a', title: 'Added' },
  D: { letter: 'D', cls: 'git-d', title: 'Deleted' },
  R: { letter: 'R', cls: 'git-m', title: 'Renamed' },
  U: { letter: '!', cls: 'git-d', title: 'Conflict' },
};
function statusOf(f: GitFile, staged = false): { letter: string; cls: string; title: string } {
  if (f.x === '?' || f.y === '?') return { letter: 'U', cls: 'git-u', title: 'Untracked' };
  let c = f.y;
  if (staged || f.y === ' ') c = f.x;
  return GIT_STATUS[c] ?? { letter: 'M', cls: 'git-m', title: 'Modified' };
}

function syncLabel(s: GitStatus): string {
  if (!s.hasRemote) return '';
  if (!s.upstream) return 'Publish Branch';
  const ahead = s.ahead ? ` ↑${s.ahead}` : '';
  if (s.behind) return `Sync ↓${s.behind}${ahead}`;
  return s.ahead ? `Push${ahead}` : '';
}
function scmRowHtml(f: GitFile, inStaged: boolean): string {
  const st = statusOf(f, inStaged);
  const enter = seenScm.has(f.path + inStaged) ? '' : ' enter';
  const discard = inStaged ? '' : `<button class="icon-btn" data-scm="discard" title="Discard Changes">${svgIcon('undo')}</button>`;
  const toggle = inStaged
    ? `<button class="icon-btn" data-scm="unstage" title="Unstage Changes">${svgIcon('minus')}</button>`
    : `<button class="icon-btn" data-scm="stage" title="Stage Changes">${svgIcon('plus')}</button>`;
  return `<div class="scm-row ${st.cls}${enter}" data-file="${escAttr(f.path)}" data-staged="${inStaged ? 1 : ''}" title="${escAttr(f.path)} · ${st.title}">
    <span class="ico">${fileIcon(f.path)}</span><span class="nm">${fileNameHtml(baseName(f.path))}</span><span class="dir">${esc(dirName(f.path))}</span>
    <span class="acts"><button class="icon-btn" data-scm="open" title="Open File">${svgIcon('external')}</button>${discard}${toggle}</span><span class="st">${st.letter}</span></div>`;
}
function scmSectionHtml(key: string, title: string, list: GitFile[], inStaged: boolean, acts: string): string {
  if (!list.length) return '';
  const rows = list.map(f => scmRowHtml(f, inStaged)).join('');
  return `<div class="scm-sec ${scmCollapsed.has(key) ? 'closed' : ''}" data-sec="${key}">
    <div class="scm-head"><span class="chev"><svg width="10" height="10"><use href="#i-chev"/></svg></span><span class="title">${title}</span><span class="acts">${acts}</span><span class="count">${list.length}</span></div>
    <div class="scm-list">${rows}</div></div>`;
}
// The model a one-shot call to this agent uses: the one the user picked for it, else the lowest the agent offers. No effort is
// forced (every model works without one), so callers pass none.
function chosenModelFor(a: DetectedAgent): string | undefined {
  const userChosenModel = a.version?.trim() || undefined;
  const { model: fallbackModel } = lowestModelFor(a);
  return userChosenModel || fallbackModel || a.models?.[0];
}
function lowestModelFor(a: DetectedAgent): { model?: string } {
  if (a.id === 'antigravity') {
    const models = a.models ?? [];
    const low = models.find(m => /flash-low/i.test(m))
      || models.find(m => /flash-medium/i.test(m))
      || models.find(m => /flash/i.test(m))
      || models.at(-1);
    return { model: low || 'gemini-3.8-flash-low' };
  }
  if (a.id === 'codex') {
    const models = a.models ?? [];
    const low = models.find(m => /mini/i.test(m)) || models.at(-1);
    return { model: low || 'gpt-4o-mini' };
  }
  if (a.id === 'claude') return { model: 'haiku' };
  if (a.api) {
    const models = a.models ?? [];
    const low = models.find(m => /(1\.5b|3b|mini|small|lite|flash)/i.test(m)) || models[0];
    return { model: low || a.version || undefined };
  }
  return { model: a.models?.at(-1) };
}

function heuristicCommitMsg(files: GitFile[]): string {
  if (!files.length) return 'chore: update project';
  const names = files.map(f => baseName(f.path));
  const dirs = [...new Set(files.map(f => dirName(f.path)).filter(Boolean))];
  const scope = dirs.length === 1 ? `(${dirs[0].split(/[/\\]/).pop()})` : '';

  const isTestOnly = files.every(f => /test|\.spec\./i.test(f.path));
  if (isTestOnly) return `test${scope}: update tests for ${names.slice(0, 3).join(', ')}`;

  const isDocOnly = files.every(f => /\.(md|txt|doc)$/i.test(f.path));
  if (isDocOnly) return `docs${scope}: update documentation`;

  const isStyleOnly = files.every(f => /\.(css|scss|less)$/i.test(f.path));
  if (isStyleOnly) return `style${scope}: update styling in ${names.slice(0, 3).join(', ')}`;

  const isBuildOnly = files.every(f => /(package\.json|tsconfig|webpack|vite|rollup|build)/i.test(f.path));
  if (isBuildOnly) return `chore${scope}: update build and dependencies`;

  const hasNew = files.some(f => f.x === '?' || f.x === 'A');
  const type = hasNew ? 'feat' : 'fix';
  return `${type}${scope}: update ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` and ${names.length - 2} other file${names.length > 3 ? 's' : ''}` : ''}`;
}

function autoResizeScmMsg(el?: HTMLTextAreaElement | null): void {
  const msg = el || ($('#scmMsg') as HTMLTextAreaElement | null);
  if (!msg) return;
  msg.style.height = 'auto';
  // An empty box sizes to its placeholder, which wraps onto two lines in a narrow side bar (scrollHeight ignores it).
  const empty = !msg.value;
  if (empty) msg.value = msg.placeholder;
  const need = msg.scrollHeight;
  if (empty) msg.value = '';
  const target = Math.min(160, Math.max(28, need));
  msg.style.height = `${target}px`;
  msg.style.overflowY = need > 160 ? 'auto' : 'hidden';
}
// The side bar can be resized (and starts hidden), which rewraps the text, so the box re-fits whenever its width changes
// (only its width: its own height easing below resizes it every frame).
let scmMsgW = 0;
const scmMsgWidth = new ResizeObserver(entries => {
  for (const e of entries) {
    const w = e.contentRect.width;
    if (w && w !== scmMsgW) { scmMsgW = w; autoResizeScmMsg(e.target as HTMLTextAreaElement); }
  }
});
// Typing onto a new line (or back off one) eases the box to its new height, like the agent prompt.
let scmMsgAnim: Animation | null = null;
function fitScmMsgEased(msg: HTMLTextAreaElement): void {
  const fromH = msg.getBoundingClientRect().height;
  scmMsgAnim?.cancel(); // measure the new height without it
  autoResizeScmMsg(msg);
  const toH = msg.offsetHeight;
  if (Math.abs(toH - fromH) < 1) return;
  scmMsgAnim = msg.animate([{ height: `${fromH}px` }, { height: `${toH}px` }], { duration: 300, easing: SPRING });
}

function currentActiveAgent(): DetectedAgent | null {
  try {
    const list = surfaceTabs !== undefined ? surfaceTabs['ide'] : null;
    const curId = activeTabId !== undefined ? activeTabId['ide'] : null;
    const ideTab = list?.find(t => t.id === curId);
    const agentId = ideTab?.agentId || appState.agent;
    const found = appState.detect?.agents.find(a => a.id === agentId && a.found);
    if (found) return found;
  } catch {}
  return selectedAgent();
}

function updateScmGenBtn(): void {
  const btn = $('#scmGenMsg') as HTMLButtonElement | null;
  if (!btn) return;
  const a = currentActiveAgent() || appState.detect?.agents.find(x => x.found);
  btn.classList.remove('hidden');
  const tip = a?.found ? `Generate commit message (${a.name})` : 'Generate commit message';
  btn.title = tip;
  btn.dataset.tooltip = tip;
}

// The generated message types itself into the box, like an agent's edit to a file. Typing in the box yourself
// (or a newer message) stops it where it is.
let scmTypeRun = 0;
function typeScmMsg(text: string): void {
  const run = ++scmTypeRun;
  const step = Math.max(1, Math.ceil(text.length / 90)); // about 1.5 s at most
  let i = 0, frames = 0, shown = '';
  const tick = () => {
    const msg = $<HTMLTextAreaElement>('#scmMsg'); // the panel may have redrawn the box meanwhile
    if (run !== scmTypeRun || !msg) return;
    if (msg.value !== shown && i > 0) return; // typed over
    i = Math.min(text.length, i + step);
    shown = text.slice(0, i);
    msg.value = shown;
    setScmDraft(shown);
    autoResizeScmMsg(msg);
    if (document.activeElement !== msg) msg.focus();
    msg.setSelectionRange(i, i);
    if (++frames % 3 === 0 || i === text.length) sfx.play('key');
    if (i < text.length) requestAnimationFrame(tick);
  };
  tick();
}
async function generateCommitMsg(): Promise<void> {
  if (commitMsgPending) return; // one at a time: a second, later answer would type itself into the box again
  const currentFiles = gitState.files ?? [];
  if (!currentFiles.length) {
    toast('No changes to generate commit message for');
    return;
  }
  let activeAg = currentActiveAgent();
  if (!activeAg?.found) {
    activeAg = appState.detect?.agents?.find(a => a.found) || null;
  }
  const isStaged = currentFiles.some(f => f.x !== ' ' && f.x !== '?');
  const genBtnEl = $('#scmGenMsg') as HTMLButtonElement | null;
  if (genBtnEl) {
    genBtnEl.disabled = true;
    genBtnEl.classList.add('busy'); // the sparkles turn into the spinner (breeze.css)
  }
  commitMsgPending = true;
  try {
    if (!activeAg?.found) {
      const fallbackMsg = heuristicCommitMsg(currentFiles);
      typeScmMsg(fallbackMsg);
      toast('Commit message generated');
      return;
    }

    // With anything staged, the commit holds only that, so the message is written from only that.
    const diffText = await api.git.diff([], isStaged).catch(() => '');
    const summary = currentFiles.filter(f => !isStaged || (f.x !== ' ' && f.x !== '?')).map(f => `${statusOf(f, isStaged).title}: ${f.path}`).join('\n');
    const shownDiff = fairDiff((diffText || '').trim(), 12000) || summary;

    const chosenModel = chosenModelFor(activeAg);

    const prevCommit = gitLog.commits?.[0];
    const prevCommitContext = prevCommit
      ? `Previous commit (${prevCommit.hash.slice(0, 7)}): ${prevCommit.subject}\n`
      : 'Repository has no previous commits (Initial commit).\n';

    const prompt = `You are an expert developer generating a concise Git commit message.
Summarize every change in the diff below, accurately and completely. Everything you need is in this message: do not run commands, read files or use any tools.

Context:
${prevCommitContext}
Changed files:
${summary}

Diff:
${shownDiff}

Instructions:
- Follow Conventional Commits format (e.g. feat: ..., fix: ..., chore: ..., refactor: ..., docs: ..., style: ..., test: ...).
- If there are multiple distinct changes, provide a concise summary title, followed by an empty line and short bullet points (- ...) detailing the key changes.
- Output ONLY the commit message itself. Do NOT output code blocks, quotes, or conversational preamble.`;

    sfx.play('think');
    humWhileThinking();
    const res = await api.git.genCommitMsg({
      agent: activeAg.id,
      prompt,
      model: chosenModel,
      effort: undefined, // No forced effort requirement: every model works smoothly
    });
    if (res) {
      typeScmMsg(res.trim());
      toast(`Commit message generated with ${activeAg.name}`);
    }
  } catch (err: unknown) {
    const fallbackMsg = heuristicCommitMsg(currentFiles);
    typeScmMsg(fallbackMsg);
    toastError(`Commit message generated (${errMsg(err)})`);
  } finally {
    commitMsgPending = false;
    if (genBtnEl) {
      genBtnEl.disabled = false;
      genBtnEl.classList.remove('busy');
    }
  }
}

/* ----- Redraws morph: the panel is drawn from HTML each time, so it is noted just before (shootScm) and compared just
   after, before any paint (playScm). Only what changed animates: a new block (a file that just changed) grows in, one
   that's gone (the last change committed) shrinks away where it was, a file moving between Changes and Staged (or
   changing status) slides from where it was, and the commit button's new label comes into focus. Blocks that are the
   same but merely pushed along by those changes take their new place at once. */
const SCM_BLOCKS = '.commit-box, .scm-sec:not(.graph):not(.prs) > .scm-head, .scm-sec:not(.graph):not(.prs) .scm-row, .scm-sec.graph, .scm-sec.prs, #scm > .side-note';
type ScmSync = { el: HTMLElement; w: number };
type ScmShot = { blocks: Map<string, { el: HTMLElement; r: DOMRect; sig: string }>; label: string; sync: ScmSync | null };
function scmBlockKey(el: HTMLElement): string {
  const sec = el.closest<HTMLElement>('.scm-sec')?.dataset.sec;
  if (el.matches('.scm-row')) return `row:${el.dataset.file ?? `${sec}:${el.title}`}`;
  if (el.matches('.scm-head')) return `head:${sec}`;
  if (el.matches('.scm-sec')) return `sec:${sec}`;
  return el.matches('.side-note') ? 'note' : 'commit';
}
function scmBlocks(): Map<string, HTMLElement> {
  return new Map($$<HTMLElement>(SCM_BLOCKS, $('#scm')).filter(b => b.getClientRects().length).map(b => [scmBlockKey(b), b]));
}
// What makes a block count as changed: only a file row can be (moved between sections, or a new status); '' never is.
const scmSig = (el: HTMLElement) => el.matches('.scm-row') ? `${el.dataset.staged}|${el.querySelector('.st')?.textContent}` : '';
const scmLabel = () => document.querySelector('#scm [data-act="git.commit"]')?.textContent ?? '';
function shootScm(): ScmShot | null {
  const el = $('#scm');
  if (!scmPageOpen || !el.querySelector('.commit-box') || !el.offsetParent || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
  const sync = el.querySelector<HTMLElement>('[data-act="git.sync"]');
  const beside = sync && sync.offsetTop === el.querySelector<HTMLElement>('[data-act="git.commit"]')?.offsetTop;
  return { blocks: new Map(Array.from(scmBlocks(), ([k, b]) => [k, { el: b, r: b.getBoundingClientRect(), sig: scmSig(b) }])), label: scmLabel(), sync: beside ? { el: sync, w: sync.getBoundingClientRect().width } : null };
}
// Push (or Sync) comes and goes by growing out of Commit's right edge and folding back into it; Commit, which fills the
// row, follows on its own. It starts from the width just measured, so a redraw in the middle carries on instead of snapping.
function morphScmSync(was: ScmSync | null, easing: string): void {
  const commit = document.querySelector<HTMLElement>('#scm [data-act="git.commit"]'), row = commit?.parentElement;
  if (!commit || !row) return;
  const now = row.querySelector<HTMLElement>('[data-act="git.sync"]'), btn = now ?? was?.el;
  if (!btn || (now && now.offsetTop !== commit.offsetTop)) return; // a narrow panel wraps it onto its own line: nothing to morph
  const gap = parseFloat(getComputedStyle(row).columnGap), full = (row.getBoundingClientRect().width - gap) / 2;
  const from = was?.w ?? 0, to = now ? full : 0;
  if (Math.abs(from - to) < 1) return;
  if (!now) { btn.inert = true; row.append(btn); } // the old button itself, put back to fold away
  btn.getAnimations().forEach(a => a.cancel());
  const pad = parseFloat(getComputedStyle(btn).paddingLeft);
  const morph = btn.animate([scmSyncFrame(from, full, gap, pad), scmSyncFrame(to, full, gap, pad)], { duration: 510, easing, fill: now ? 'none' : 'forwards' });
  if (now) return;
  morph.onfinish = () => btn.remove();
  setTimeout(() => btn.remove(), 560); // a hidden window runs no animations
}
function playScm(shot: ScmShot | null): void {
  if (!shot) return;
  const host = $('#scm'), hr = host.getBoundingClientRect(), now = scmBlocks();
  const ease = SPRING;
  // `translate` and `scale` rather than `transform`, which the rows pin with !important (breeze.css) and so beats any animation.
  const grow: Keyframe[] = [{ opacity: 0, scale: '.96', filter: 'blur(2px)' }, { opacity: 1, scale: '1', filter: 'blur(0)' }];
  for (const [k, b] of now) {
    const was = shot.blocks.get(k);
    if (!was) { b.animate(grow, { duration: 450, easing: ease }); continue; }
    if (!was.sig || was.sig === scmSig(b)) continue; // unchanged: no animation, even if it moved
    const r = b.getBoundingClientRect(), dx = was.r.left - r.left, dy = was.r.top - r.top;
    if (Math.abs(dx) > .5 || Math.abs(dy) > .5) b.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 510, easing: ease });
  }
  // The old element itself (redrawing detached it), put back where it was over the new panel while it goes.
  for (const [k, was] of shot.blocks) {
    if (now.has(k)) continue;
    const ghost = was.el;
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, { position: 'absolute', left: `${was.r.left - hr.left + host.scrollLeft}px`, top: `${was.r.top - hr.top + host.scrollTop}px`, width: `${was.r.width}px`, height: `${was.r.height}px`, margin: '0', pointerEvents: 'none', zIndex: '1' });
    host.append(ghost);
    ghost.animate([...grow].reverse(), { duration: 220, easing: SPRING, fill: 'forwards' }).onfinish = () => ghost.remove();
  }
  morphScmSync(shot.sync, ease);
  const btn = document.querySelector<HTMLElement>('#scm [data-act="git.commit"]');
  if (btn && shot.label && btn.textContent !== shot.label) {
    const fg = getComputedStyle(btn).color;
    btn.animate([{ color: 'transparent', textShadow: `0 0 6px ${fg}` }, { color: fg, textShadow: `0 0 0 ${fg}` }], { duration: 260, easing: ease });
  }
}

let graphDrawnFor: typeof gitLog | null = null;
function renderScm(): void {
  const el = $('#scm');
  if (!rootInfo) { el.innerHTML = restoringWorkspace ? skeletonRows(6) : '<p class="side-note">Open a folder to use source control.</p>'; return; }
  if (!gitLoaded) { el.innerHTML = skeletonRows(6); return; }
  if (!gitState.repo) {
    el.innerHTML = `<div class="side-note">This folder isn't a git repository yet. Turn it on to save checkpoints you can always go back to.<button class="btn btn-primary btn-sm" data-act="git.init">Initialize Repository</button></div>`;
    return;
  }
  const files = gitState.files ?? [];
  const staged = files.filter(f => f.x !== ' ' && f.x !== '?');
  const changes = files.filter(f => f.y !== ' ' || f.x === '?');
  const commitLabel = (!staged.length && changes.length ? 'Commit All' : 'Commit') + (gitState.hasRemote ? ' & Push' : '');
  const sync = syncLabel(gitState);
  const syncBtn = sync ? `<button class="btn btn-sm commit-btn" data-act="git.sync">${sync}</button>` : '';
  const empty = files.length ? '' : gitState.incoming?.length ? '<p class="side-note">No local changes. The remote has files you haven’t pulled yet.</p>' : '<p class="side-note">No changes. Everything is saved in a checkpoint.</p>';
  const shot = shootScm();
  // The graph is most of the panel; when its log hasn't changed, the drawn section is moved over instead of rebuilt.
  const keptGraph = graphDrawnFor === gitLog ? el.querySelector<HTMLElement>(':scope > .scm-sec.graph') : null;
  el.innerHTML = `
    <div class="commit-box">
      <textarea class="input" id="scmMsg" rows="1" data-no-grow aria-label="Commit message" placeholder="Message (Ctrl+Enter to commit on ‘${escAttr(gitState.branch || 'main')}’)"></textarea>
      <div class="row gap-6">
        <button class="btn btn-primary btn-sm commit-btn" data-act="git.commit" ${files.length ? '' : 'disabled'}>${commitLabel}</button>
        ${syncBtn}
      </div>
    </div>
    ${scmSectionHtml('staged', 'Staged Changes', staged, true, `<button class="icon-btn" data-scm-all="unstage" title="Unstage All">${svgIcon('minus')}</button>`)}
    ${scmSectionHtml('changes', 'Changes', changes, false, `<button class="icon-btn" data-scm-all="discard" title="Discard All Changes">${svgIcon('undo')}</button><button class="icon-btn" data-scm-all="stage" title="Stage All Changes">${svgIcon('plus')}</button>`)}
    ${incomingSectionHtml()}
    ${empty}
    ${prSectionHtml()}
    ${keptGraph ? '<i id="scmGraphSlot"></i>' : `<div class="scm-sec graph ${scmCollapsed.has('graph') ? 'closed' : ''}" data-sec="graph">
      <div class="scm-head"><span class="chev"><svg width="10" height="10"><use href="#i-chev"/></svg></span><span class="title">Checkpoints</span><span class="count">${gitLog.commits.length}</span></div>
      <div class="scm-list">${renderGraphRows()}</div>
    </div>`}`;
  if (keptGraph) $('#scmGraphSlot', el).replaceWith(keptGraph);
  graphDrawnFor = gitLog;
  watchMoreCommits();
  seenScm.clear();
  for (const f of staged) seenScm.add(f.path + true);
  for (const f of changes) seenScm.add(f.path + false);
  const msg = $<HTMLTextAreaElement>('#scmMsg', el);
  msg.value = scmDraft();
  if (scmPageOpen) autoResizeScmMsg(msg); // out of sight it has no size: the observer fits it once the page opens
  scmMsgWidth.disconnect();
  scmMsgW = 0;
  scmMsgWidth.observe(msg);
  msg.oninput = () => {
    setScmDraft(msg.value);
    fitScmMsgEased(msg);
  };
  msg.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run('git.commit'); } };

  updateScmGenBtn();
  playScm(shot);
}
// Files the remote changed since this branch last pulled; Sync brings them in.
function incomingSectionHtml(): string {
  const list = gitState.incoming ?? [];
  if (!list.length) return '';
  const rows = list.map(p => `<div class="scm-row git-in" title="${escAttr(p)} · Changed on the remote, not pulled yet">
    <span class="ico">${fileIcon(p)}</span><span class="nm">${fileNameHtml(baseName(p))}</span><span class="dir">${esc(dirName(p))}</span><span class="st">M↓</span></div>`).join('');
  return `<div class="scm-sec ${scmCollapsed.has('incoming') ? 'closed' : ''}" data-sec="incoming">
    <div class="scm-head"><span class="chev"><svg width="10" height="10"><use href="#i-chev"/></svg></span><span class="title">Incoming (not pulled)</span><span class="acts"><button class="icon-btn" data-act="git.sync" title="Pull">${svgIcon('down')}</button></span><span class="count">${list.length}</span></div>
    <div class="scm-list">${rows}</div></div>`;
}
// The commit message being written, kept per folder until it is committed (a restart or another page keeps it).
const scmDraftKey = () => `breeze.draft:commit:${rootInfo?.root ?? ''}`;
const scmDraft = () => store.get<string>(scmDraftKey(), '');
function setScmDraft(text: string): void { if (text.trim()) store.set(scmDraftKey(), text); else store.del(scmDraftKey()); }
const seenScm = new Set<string>();

function toggleScmSection(head: HTMLElement): void {
  const sec = head.parentElement as HTMLElement;
  const key = sec.dataset.sec as string;
  const list = sec.querySelector<HTMLElement>('.scm-list');
  if (sec.classList.contains('closing') || sec.classList.contains('opening') || !list) return;
  const isClosing = !sec.classList.contains('closed');
  if (isClosing) {
    scmCollapsed.add(key);
    sec.classList.add('closing');
    const startH = list.scrollHeight;
    list.style.overflow = 'hidden';
    list.style.maxHeight = startH + 'px';
    list.style.opacity = '1';
    list.style.transform = 'translateY(0)';
    const _reflow = list.offsetHeight;
    list.style.transition = 'max-height .33s var(--spring), opacity .18s ease, transform .33s var(--spring)';
    list.style.maxHeight = '0px';
    list.style.opacity = '0';
    list.style.transform = 'translateY(-4px)';
    const cleanup = () => {
      sec.classList.remove('closing');
      sec.classList.add('closed');
      list.style.overflow = '';
      list.style.maxHeight = '';
      list.style.opacity = '';
      list.style.transform = '';
      list.style.transition = '';
    };
    setTimeout(cleanup, 340);
  } else {
    scmCollapsed.delete(key);
    sec.classList.remove('closed');
    sec.classList.add('opening');
    list.style.overflow = 'hidden';
    list.style.maxHeight = '0px';
    list.style.opacity = '0';
    list.style.transform = 'translateY(-4px)';
    const _reflow = list.offsetHeight;
    const targetH = list.scrollHeight;
    list.style.transition = 'max-height .33s var(--spring), opacity .22s ease, transform .33s var(--spring)';
    list.style.maxHeight = targetH + 'px';
    list.style.opacity = '1';
    list.style.transform = 'translateY(0)';
    const cleanup = () => {
      sec.classList.remove('opening');
      list.style.overflow = '';
      list.style.maxHeight = '';
      list.style.opacity = '';
      list.style.transform = '';
      list.style.transition = '';
    };
    setTimeout(cleanup, 340);
  }
  store.set('breeze.scmCollapsed', [...scmCollapsed]);
}
function scmAll(kind: string | undefined): void {
  const files = gitState.files ?? [];
  if (kind === 'stage') void gitOp(() => api.git.stage(files.filter(f => f.y !== ' ' || f.x === '?').map(f => f.path)));
  if (kind === 'unstage') void gitOp(() => api.git.unstage(files.filter(f => f.x !== ' ' && f.x !== '?').map(f => f.path), !!gitState.hasCommits));
  if (kind === 'discard') confirmDiscardChanges(files.filter(f => f.y !== ' ' || f.x === '?'));
}
function scmRowAction(t: HTMLElement, rowEl: HTMLElement): void {
  const path = rowEl.dataset.file as string;
  const f = (gitState.files ?? []).find(x => x.path === path);
  const act = t.closest<HTMLElement>('[data-scm]')?.dataset.scm;
  if (act === 'open') openFile(path);
  else if (act === 'stage') void gitOp(() => api.git.stage([path]));
  else if (act === 'unstage') void gitOp(() => api.git.unstage([path], !!gitState.hasCommits));
  else if (act === 'discard' && f) confirmDiscardChanges([f]);
  else if (f) void showDiff(f, !!rowEl.dataset.staged);
}
$('#scm').addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const head = t.closest<HTMLElement>('.scm-head');
  if (head && !t.closest('button')) { toggleScmSection(head); return; }
  const all = t.closest<HTMLElement>('[data-scm-all]');
  if (all) { scmAll(all.dataset.scmAll); return; }
  const commitRow = t.closest<HTMLElement>('[data-commit]');
  if (commitRow) { void toggleCommit(commitRow.dataset.commit as string); return; }
  const rowEl = t.closest<HTMLElement>('.scm-row');
  if (rowEl) scmRowAction(t, rowEl);
});
$('#scm').addEventListener('pointerover', e => {
  const commitRow = (e.target as HTMLElement).closest<HTMLElement>('[data-commit]');
  if (!commitRow) return;
  const hash = commitRow.dataset.commit;
  if (hash && !commitDetails.has(hash)) {
    api.git.show(hash).then(d => {
      commitDetails.set(hash, d);
      if (openCommit === hash) placeCommitDetail(hash);
    }).catch(() => {});
  }
});

// "Trust this repository?": a repository whose own git settings or hooks can run programs (a folder whose .git came
// from someone else) is asked about once, before Breeze runs git there in a way that would run them. Until then main
// (gittrust.ts) refuses those calls; status, diffs and history still show, with the programs switched off.
// Resolves true when git may go ahead. Callers at the same time share one question.
const UNTRUSTED_GIT = /isn't trusted yet/;
let gitTrustAsk: Promise<boolean> | null = null;
function ensureGitTrust(): Promise<boolean> {
  gitTrustAsk ??= (async () => {
    const info = await api.git.trustInfo().catch((): GitTrustInfo => ({ needed: false })); // main still refuses if it must
    return info.needed ? askGitTrust(info) : true;
  })().finally(() => { gitTrustAsk = null; });
  return gitTrustAsk;
}
function gitTrustItemHtml(i: GitTrustItem): string {
  const where = i.where === 'config' ? '' : ` <small>${esc(i.where)}</small>`;
  const detail = i.kind === 'hook' ? '<span class="plain">A hook: runs by itself on git actions</span>' : `<span>${esc(i.detail)}</span>`;
  return `<li><code>${esc(i.name)}</code>${where}${detail}</li>`;
}
function askGitTrust(info: GitTrustInfo): Promise<boolean> {
  return new Promise(resolve => {
    let answered = false;
    const answer = (ok: boolean) => { if (!answered) { answered = true; resolve(ok); } };
    if (info.unreadable) {
      openModal(`<h3>Git can't read this repository</h3>
        <p class="sub">Breeze won't run git here until its settings can be read.</p>
        <pre class="git-err">${esc(info.unreadable)}</pre>
        <div class="row end"><button class="btn btn-primary" data-close>OK</button></div>`, undefined, () => answer(false));
      return;
    }
    const items = info.items ?? [];
    const more = info.more ? `<p class="git-trust-more">and ${plural(info.more, 'more setting')}</p>` : '';
    openModal(`<h3>Trust this repository?</h3>
      <p class="sub">Its own git settings or hooks can run programs when Breeze stages, commits, switches branches or syncs. Trust it only if you know where this folder came from.</p>
      <ul class="git-trust-list">${items.map(gitTrustItemHtml).join('')}</ul>${more}
      <p class="git-trust-note">Breeze asks again if these change.</p>
      <div class="row end"><button class="btn" data-close>Not now</button><button class="btn btn-primary" id="gitTrustOk">Trust repository</button></div>`, m => {
      const ok = $<HTMLButtonElement>('#gitTrustOk', m);
      ok.onclick = async () => {
        ok.disabled = true;
        try {
          await api.git.trust(info.fingerprint ?? '');
          answer(true);
          closeModal();
          toast('Repository trusted');
        } catch (e) {
          answer(false);
          closeModal();
          toastError(errMsg(e)); // it changed while open: the next git action asks with what is there now
        }
      };
    }, () => answer(false));
  });
}

async function gitOp(fn: () => Promise<unknown>, done?: string): Promise<boolean> {
  if (gitBusy) return false;
  gitBusy = true;
  $('#scm').classList.add('busy');
  try {
    if (!(await ensureGitTrust())) return false;
    await fn();
    if (done) toast(done);
    return true;
  } catch (e) {
    const m = errMsg(e);
    // Its settings changed since it was trusted (or since the question): ask about what is there now.
    if (UNTRUSTED_GIT.test(m)) { void ensureGitTrust(); return false; }
    if (m.length > 90 || m.includes('\n')) openModal(`<h3>Git said no</h3><pre class="git-err">${esc(m)}</pre><div class="row end"><button class="btn btn-primary" data-close>OK</button></div>`);
    else toast(m);
    return false;
  } finally {
    gitBusy = false;
    $('#scm').classList.remove('busy');
    await refreshGit();
  }
}
function confirmDiscardChanges(files: GitFile[]): void {
  if (!files.length) return;
  const untracked = files.filter(f => f.x === '?').length;
  const what = files.length === 1 ? 'changes in ' + esc(baseName(files[0].path)) : plural(files.length, 'change');
  const goes = untracked > 1 ? 's go' : ' goes';
  const bin = untracked ? `${untracked} new file${goes} to the Recycle Bin. ` : '';
  openModal(`<h3>Discard ${what}?</h3>
    <p class="sub">${bin}Edits to tracked files go back to the last checkpoint. This can't be undone with Ctrl+Z.</p>
    <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn btn-danger" id="discardOk">Discard</button></div>`, m => {
    $('#discardOk', m).onclick = () => {
      closeModal();
      void gitOp(() => api.git.discard(files.map(f => ({ path: f.path, untracked: f.x === '?' }))));
    };
  });
}
function diffLineClass(l: string): string {
  if (l.startsWith('@@')) return 'hunk';
  if (l.startsWith('+')) return 'add';
  return l.startsWith('-') ? 'del' : '';
}
// The pieces of a diff view compared between files, matched by place within each group (header, lines, buttons), so a
// longer or shorter diff doesn't shift the buttons out of line.
const diffParts = (view: Element) => ['.diff-head > *', '.diff > .dl', '.row.end > .btn'].map(q => $$<HTMLElement>(q, view));
function fadeChangedParts(now: HTMLElement[][], was: string[][]): void {
  const changed = now.flatMap((group, g) => group.filter((e, i) => e.outerHTML !== was[g][i]));
  const lines = changed.filter(e => e.matches('.dl'));
  // shortcut: past a few hundred changed lines the diff fades as one box (unchanged lines in it too), as one animation per line would stall.
  const targets = lines.length > 300 ? [...changed.filter(e => !e.matches('.dl')), lines[0].parentElement!] : changed;
  for (const e of targets) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: 'ease-out' });
}
// A changed file's diff, line by line; a new file is all added lines.
async function diffLinesOf(f: GitFile, staged: boolean): Promise<string[]> {
  if (f.x === '?') {
    const r = await api.fs.readFile(f.path);
    return (r.text ?? '(binary file)').split('\n').map(l => '+' + l);
  }
  return (await api.git.diff(f.path, staged)).split('\n').filter(l => !/^(?:diff --git|index |--- |\+\+\+ )/.test(l));
}
async function showDiff(f: GitFile, staged: boolean): Promise<void> {
  let rows: string[];
  try { rows = diffRows(await diffLinesOf(f, staged)); } catch (e) { toastError(errMsg(e)); return; }
  const html = `<div class="diff-head"><span class="ico">${fileIcon(f.path)}</span><b>${esc(f.path)}</b><span class="pill">${staged ? 'Staged' : statusOf(f).title}</span></div>
    <div class="diff"></div>
    <div class="row end mt-12"><button class="btn" id="diffOpen">Open File</button><button class="btn btn-primary" id="diffStage">${staged ? 'Unstage' : 'Stage'}</button></div>`;
  const toggleStage = () => void gitOp(() => (staged ? api.git.unstage([f.path], !!gitState.hasCommits) : api.git.stage([f.path])));
  // On the Source Control page the diff sits beside the changes; anywhere else it's a modal.
  if (scmPageOpen) {
    // Switching from another file's diff: only the parts that differ fade in (the rest stays still); a first diff fades whole.
    const before = document.querySelector<HTMLElement>('#scmDetail .scm-diff-view');
    const was = before && diffParts(before).map(g => g.map(e => e.outerHTML));
    showScmDetail(`<div class="scm-diff-view${was ? ' diff-swap' : ''}">${html}</div>`, el => {
      fillDiff($('.diff', el), rows);
      if (was) fadeChangedParts(diffParts(el), was);
      $('#diffOpen', el).onclick = () => openFile(f.path); // beside the changes, which stay open
      // The file moves to the other list once staged or unstaged, so what's shown no longer matches it.
      $('#diffStage', el).onclick = () => { scmEmptyDetail(); toggleStage(); };
    });
    return;
  }
  openModal(html, m => {
    fillDiff($('.diff', m), rows);
    $('#diffOpen', m).onclick = () => { closeModal(); openFile(f.path); };
    $('#diffStage', m).onclick = () => { closeModal(); toggleStage(); };
  }, undefined, 'top');
}

/* ----- Commit graph ----- */
const LANE_COLORS = ['#7aa9ff', '#c4b5fd', '#86efac', '#fdba74', '#f9a8d4', '#7dd3fc'];
interface GraphRow { c: GitCommit; lane: number; before: (string | null)[]; after: (string | null)[]; merges: number[]; forks: number[]; }
// The first free lane (or a new one) for a commit.
function claimLane(lanes: (string | null)[], hash: string): number {
  let i = lanes.indexOf(hash);
  if (i !== -1) return i;
  i = lanes.indexOf(null);
  if (i === -1) i = lanes.length;
  lanes[i] = hash;
  return i;
}
function layoutGraph(commits: GitCommit[]): GraphRow[] {
  const lanes: (string | null)[] = [];
  return commits.map(c => {
    const lane = claimLane(lanes, c.hash);
    const before = lanes.slice();
    const merges = before.map((h, i) => (h === c.hash && i !== lane ? i : -1)).filter(i => i >= 0);
    merges.forEach(i => { lanes[i] = null; });
    lanes[lane] = c.parents[0] ?? null;
    const forks = c.parents.slice(1).map(p => claimLane(lanes, p));
    while (lanes.length && lanes.at(-1) == null) lanes.pop();
    return { c, lane, before, after: lanes.slice(), merges, forks };
  });
}
const laneColor = (i: number) => LANE_COLORS[i % LANE_COLORS.length];
// The top row's lines start a pixel down so their round caps aren't clipped flat by the svg edge.
function graphSvg(r: GraphRow, H: number, X: (i: number) => number, top = false): string {
  const mid = H / 2, y0 = top ? 1 : 0;
  const isHead = r.c.hash === gitLog.head;
  const rad = isHead ? 5 : 4;
  // The commit's own lines stop at its ring rather than its centre: the ring's inside stays empty (under Glass its
  // fill is see-through, and a line ran through it). The round caps reach the ring's stroke.
  const top0 = mid - rad - 1, bot0 = mid + rad + 1;
  const paths = r.before.map((h, i) => {
    if (!h) return '';
    if (i === r.lane) return `<path d="M${X(i)} ${y0}V${top0}" stroke="${laneColor(i)}"/>`;
    if (r.merges.includes(i)) return `<path d="M${X(i)} ${y0}C${X(i)} ${mid} ${X(r.lane)} ${mid / 2} ${X(r.lane)} ${top0}" stroke="${laneColor(i)}"/>`;
    return `<path d="M${X(i)} ${y0}V${H}" stroke="${laneColor(i)}"/>`;
  });
  if (r.after[r.lane]) paths.push(`<path d="M${X(r.lane)} ${bot0}V${H}" stroke="${laneColor(r.lane)}"/>`);
  for (const f of r.forks) paths.push(`<path d="M${X(r.lane)} ${bot0}C${X(r.lane)} ${H} ${X(f)} ${mid} ${X(f)} ${H}" stroke="${laneColor(f)}"/>`);
  const fill = isHead ? laneColor(r.lane) : 'var(--bg-1)';
  paths.push(`<circle cx="${X(r.lane)}" cy="${mid}" r="${rad}" fill="${fill}" stroke="${laneColor(r.lane)}" stroke-width="2"/>`);
  return paths.join('');
}
function refClass(ref: string): string {
  if (ref.startsWith('HEAD')) return 'head';
  if (ref.startsWith('tag: ')) return 'tag';
  return ref.includes('/') ? 'remote' : 'branch';
}
function detailGraphSvg(r: GraphRow, X: (i: number) => number): string {
  const lines: string[] = [];
  r.after.forEach((h, i) => {
    if (h) {
      // A line to 100% rather than a viewBox stretched to the card: a stretched non-scaling stroke draws thinner and paler.
      lines.push(`<line x1="${X(i)}" y1="0" x2="${X(i)}" y2="100%" stroke="${laneColor(i)}" stroke-width="2"/>`);
    }
  });
  return lines.join('');
}
function commitDetailWrapHtml(r: GraphRow, width: number, X: (i: number) => number, d?: GitCommitDetail): string {
  return `<div class="commit-detail-row" data-detail-hash="${r.c.hash}">
    <div class="detail-graph-col">
      <svg class="detail-graph" width="${width}">${detailGraphSvg(r, X)}</svg>
    </div>
    ${commitDetailHtml(r.c, d)}
  </div>`;
}
// The graph is at most six lanes (80px) wide; past six the lanes squeeze closer so every one stays in view.
function graphGeometry(rows: GraphRow[]): { width: number; X: (i: number) => number } {
  // A loop, not Math.max(...rows): spreading a history of 100k+ commits overflows the call stack.
  const lanes = rows.reduce((n, r) => Math.max(n, r.before.length, r.after.length, r.lane + 1), 1);
  const step = lanes > 6 ? 60 / (lanes - 1) : 12;
  return { width: Math.min(6, lanes) * 12 + 8, X: i => 10 + i * step };
}
// The whole history is laid out once per log, but its rows are drawn a page at a time as the list scrolls toward the
// end, so a long history opens as fast as a short one.
const COMMIT_PAGE = 60;
let shownCommits = COMMIT_PAGE;
let graphCache: { commits: GitCommit[]; rows: GraphRow[]; width: number; X: (i: number) => number } | null = null;
function commitGraph(): NonNullable<typeof graphCache> {
  if (graphCache?.commits !== gitLog.commits) {
    const rows = layoutGraph(gitLog.commits);
    graphCache = { commits: gitLog.commits, rows, ...graphGeometry(rows) };
  }
  return graphCache;
}
// Watches the last drawn row, with a margin so the next page is in place before the list runs out (and a jump to the
// bottom still lands on it).
const moreCommits = new IntersectionObserver(entries => {
  if (!entries.some(e => e.isIntersecting)) return;
  const { rows } = commitGraph();
  const from = Math.min(shownCommits, rows.length);
  const last = commitRow(rows[from - 1]?.c.hash ?? '');
  if (!last) return;
  shownCommits = from + COMMIT_PAGE;
  const after = isDetailEl(last.nextElementSibling) ? last.nextElementSibling : last;
  after.insertAdjacentHTML('afterend', commitRowsHtml(from, shownCommits));
  watchMoreCommits();
}, { root: $('#scm'), rootMargin: '0px 0px 1200px 0px' });
function watchMoreCommits(): void {
  moreCommits.disconnect();
  const { rows } = commitGraph();
  if (shownCommits >= rows.length) return;
  const last = commitRow(rows[shownCommits - 1].c.hash);
  if (last) moreCommits.observe(last);
}
function renderGraphRows(): string {
  if (!gitLog.commits.length) return '<p class="side-note">No checkpoints yet. Commit your changes to save the first one.</p>';
  return commitRowsHtml(0, shownCommits);
}
function commitRowsHtml(from: number, to: number): string {
  const H = 36, { rows, width, X } = commitGraph();
  return rows.slice(from, to).map((r, k) => {
    const idx = from + k;
    const refs = r.c.refs.map(ref => `<span class="ref ${refClass(ref)}">${esc(ref.replace(/^HEAD -> /, '').replace(/^tag: /, ''))}</span>`).join('');
    const open = openCommit === r.c.hash;
    const detail = open ? commitDetailWrapHtml(r, width, X, commitDetails.get(r.c.hash)) : '';
    const tipText = `${r.c.subject} (${r.c.hash.slice(0, 7)} · ${r.c.author} · ${r.c.when})`;
    return `<div class="commit ${open ? 'on' : ''}" data-commit="${r.c.hash}" data-tooltip="${escAttr(tipText)}">
      <svg width="${width}" height="${H}" fill="none" stroke-width="2" stroke-linecap="round">${graphSvg(r, H, X, idx === 0)}</svg>
      <div class="msgline"><div>${refs}<span class="subj">${esc(r.c.subject)}</span></div><small>${esc(r.c.author)} · ${esc(r.c.when)}</small></div>
    </div>${detail}`;
  }).join('');
}
function splitFilePath(p: string): { name: string; ext: string } {
  const slash = p.lastIndexOf('/');
  const dot = p.lastIndexOf('.');
  if (dot > slash + 1) {
    return { name: p.slice(0, dot), ext: p.slice(dot) };
  }
  return { name: p, ext: '' };
}
function commitDetailHtml(c: GitCommit, d?: GitCommitDetail): string {
  const files = d
    ? d.files.map(f => {
        const { name, ext } = splitFilePath(f.path);
        return `<div class="file" data-open-file="${escAttr(f.path)}" title="${escAttr(f.path)}"><span class="ico">${fileIcon(f.path)}</span><span class="fp"><span class="fp-name">${esc(name)}</span><span class="fp-ext">${esc(ext)}</span></span><span class="file-stats"><span class="add">+${f.added}</span> <span class="del">−${f.removed}</span></span></div>`;
      }).join('')
    : '<div class="side-note shimmer-text">Loading changed files</div>';
  // The whole checkpoint at a glance: how many files, and the lines added and removed across all of them.
  const added = d ? d.files.reduce((n, f) => n + f.added, 0) : 0;
  const removed = d ? d.files.reduce((n, f) => n + f.removed, 0) : 0;
  const total = d?.files.length ? `<div class="cd-total"><span>${plural(d.files.length, 'file')} changed</span><span class="file-stats"><span class="add">+${added}</span> <span class="del">−${removed}</span></span></div>` : '';
  return `<div class="commit-detail">
    <div class="cd-msg selectable">${esc(d ? d.message : c.subject)}</div>
    <div class="cd-meta">${esc(d ? d.author : c.author)} · ${esc(d ? d.when : c.when)} · <code>${c.hash.slice(0, 8)}</code></div>
    ${total}
    ${files}
    <div class="row mt-8 commit-actions"><button class="btn btn-sm" data-branch-from="${c.hash}">Branch from here</button><button class="btn btn-sm" data-copy-hash="${c.hash}">Copy id</button></div>
  </div>`;
}
// Opens or closes one checkpoint's details in place; the rest of the panel is left alone.
const commitRow = (hash: string) => $(`#scm .commit[data-commit="${hash}"]`);
// Details open and close by sliding their height (one compositor-friendly Web Animation, not a max-height guess),
// with the card inside fading a beat behind, so the rows below glide instead of jumping.
const DETAIL_EASE = SPRING;
const isDetailEl = (el: Element | null): el is HTMLElement => !!el && (el.classList.contains('commit-detail-row') || el.classList.contains('commit-detail'));
function slideDetailHeight(el: HTMLElement, from: number, to: number, done?: () => void): void {
  el.getAnimations().forEach(a => a.cancel());
  el.style.overflow = 'hidden';
  const a = el.animate([{ height: `${from}px` }, { height: `${to}px` }], { duration: 450, easing: DETAIL_EASE, fill: done ? 'forwards' : 'none' });
  a.onfinish = () => { if (done) done(); else el.style.overflow = ''; };
}
function closeCommitDetail(hash: string, instant = false): void {
  const row = commitRow(hash);
  row?.classList.remove('on');
  const d = row?.nextElementSibling ?? null;
  if (!isDetailEl(d) || d.dataset.closing) return;
  if (instant) { d.remove(); return; }
  d.dataset.closing = '1';
  const card = d.querySelector('.commit-detail') ?? d;
  card.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px) scale(.985)' }], { duration: 180, easing: SPRING, fill: 'forwards' });
  slideDetailHeight(d, d.getBoundingClientRect().height, 0, () => d.remove());
}
function placeCommitDetail(hash: string): void {
  const row = commitRow(hash);
  if (!row) return;
  const { rows, width, X } = commitGraph();
  const r = rows.find(x => x.c.hash === hash);
  if (!r) return;
  const holder = document.createElement('div');
  holder.innerHTML = commitDetailWrapHtml(r, width, X, commitDetails.get(hash));
  const fresh = holder.firstElementChild as HTMLElement;
  const old = row.nextElementSibling;
  // Loading → loaded swaps the contents only and slides from the old height to the new one.
  if (isDetailEl(old) && !old.dataset.closing) {
    const from = old.getBoundingClientRect().height;
    const card = old.querySelector('.commit-detail') || old;
    const freshCard = fresh.querySelector('.commit-detail') || fresh;
    card.innerHTML = freshCard.innerHTML;
    const graphCol = old.querySelector('.detail-graph-col');
    const freshGraphCol = fresh.querySelector('.detail-graph-col');
    if (graphCol && freshGraphCol) graphCol.innerHTML = freshGraphCol.innerHTML;
    old.getAnimations().forEach(a => a.cancel());
    const to = old.getBoundingClientRect().height;
    if (Math.abs(to - from) > 1) slideDetailHeight(old, from, to);
    card.querySelectorAll<HTMLElement>('.file, .commit-actions').forEach((el, i) =>
      el.animate([{ opacity: 0, transform: 'translateY(-3px)' }, { opacity: 1, transform: 'none' }], { duration: 330, delay: i * 25, easing: DETAIL_EASE, fill: 'backwards' }));
  } else {
    if (isDetailEl(old)) old.remove();
    row.after(fresh);
    slideDetailHeight(fresh, 0, fresh.getBoundingClientRect().height);
    (fresh.querySelector('.commit-detail') ?? fresh).animate(
      [{ opacity: 0, transform: 'translateY(-6px) scale(.985)' }, { opacity: 1, transform: 'none' }],
      { duration: 420, delay: 40, easing: DETAIL_EASE, fill: 'backwards' });
  }
  row.classList.add('on');
}
async function toggleCommit(hash: string): Promise<void> {
  const was = openCommit;
  openCommit = openCommit === hash ? null : hash;
  if (was) closeCommitDetail(was);
  if (!openCommit) return;
  placeCommitDetail(hash);
  if (commitDetails.has(hash)) return;
  try { commitDetails.set(hash, await api.git.show(hash)); } catch (e) {
    toastError(errMsg(e));
    if (openCommit === hash) { openCommit = null; closeCommitDetail(hash, true); }
    return;
  }
  if (openCommit === hash) placeCommitDetail(hash);
}
$('#scm').addEventListener('click', e => {
  const t = e.target as HTMLElement;
  const f = t.closest<HTMLElement>('[data-open-file]');
  if (f) { e.stopPropagation(); openFile(f.dataset.openFile as string); }
  const b = t.closest<HTMLElement>('[data-branch-from]');
  if (b) { e.stopPropagation(); void newBranch(b.dataset.branchFrom); }
  const c = t.closest<HTMLElement>('[data-copy-hash]');
  if (c) { e.stopPropagation(); background(navigator.clipboard.writeText(c.dataset.copyHash ?? '').then(() => toast('Commit id copied'))); }
}, true);

async function commitNow(): Promise<void> {
  const msg = scmDraft().trim();
  if (!msg) { toast('Write a short message describing this checkpoint'); $('#scmMsg')?.focus(); return; }
  await saveAll();
  // An unsaved file would be left out of the commit (a never-saved Untitled one isn't part of the folder).
  if ([...buffers.values()].some(b => isDirty(b) && !b.untitled)) { toastError('Not committed: some files could not be saved'); return; }
  await refreshGit(); // the saves above, or an agent's `git add`, may not be in the last status yet
  const files = gitState.files ?? [];
  if (!files.length) { toast('Nothing to commit'); return; }
  const staged = files.filter(f => f.x !== ' ' && f.x !== '?').length;
  const left = files.filter(f => f.y !== ' ' || f.x === '?').length;
  const all = !staged || (left ? await askCommitScope(left) : false);
  if (all === null) return;
  let hash = '';
  if (!(await gitOp(async () => { hash = await api.git.commit(msg, all); }))) return;
  sfx.play('save');
  setScmDraft('');
  renderScm();
  // A checkpoint is committed and pushed in one go (pulling first if the branch is behind).
  if (!gitState.hasRemote) { toast(`Checkpoint saved · ${hash} (no remote to push to yet)`); return; }
  toast(`Checkpoint saved · ${hash} — pushing`);
  const behind = !!gitState.behind;
  await gitOp(async () => {
    if (behind) await api.git.sync('pull');
    await api.git.sync('push');
  }, `Checkpoint ${hash} saved and pushed`);
}
// Something is staged and something isn't (an agent's `git add`, a failed commit, edits made after staging): committing
// only the staged part without a word looks like lost work. true: everything, false: staged only, null: cancelled.
function askCommitScope(left: number): Promise<boolean | null> {
  return new Promise(res => {
    const finish = settleOnce(res);
    openModal(`<h3>Commit all changes?</h3>
      <p class="sub">${plural(left, 'file')} ${left === 1 ? 'has' : 'have'} changes that aren't staged. Committing only what's staged leaves them out.</p>
      <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn" id="commitStaged">Staged only</button><button class="btn btn-primary" id="commitAll">Commit all</button></div>`, m => {
      $('#commitStaged', m).onclick = () => { finish(false); closeModal(); };
      $('#commitAll', m).onclick = () => { finish(true); closeModal(); };
    }, () => finish(null));
  });
}
async function newBranch(from?: string): Promise<void> {
  const name = await askName(from ? 'New branch from this checkpoint' : 'New branch', '', 'Create');
  if (!name) return;
  await gitOp(() => api.git.switchTo(name, true, from), `Switched to new branch ${name}`);
}
function branchListHtml(branches: string[], q: string): string {
  const create = q && !branches.includes(q)
    ? `<div class="qo-item" data-new="1"><span class="qo-title">${svgIcon('plus', 14)} <span>Create branch “${esc(q)}”</span></span></div>`
    : '';

  const rows = branches.filter(b => b.toLowerCase().includes(q.toLowerCase())).map(b => {
    const current = b === gitState.branch;
    const del = current
      ? ''
      : `<button class="br-del" data-del="${escAttr(b)}" title="Hold for 5 seconds to delete" aria-label="Hold for 5 seconds to delete ${escAttr(b)}">${svgIcon('trash', 14)}</button>`;
    return `<div class="qo-item ${current ? 'on' : ''}" data-br="${escAttr(b)}"><span class="qo-title">${svgIcon('gitBranch', 14)} <span>${esc(b)}</span></span>${current ? '<small class="qo-badge">current</small>' : ''}${del}</div>`;
  });

  return create + rows.join('');
}


const HOLD_MS = 5000;//hold time duration
// Fires onDone only if the button is held for the full 5 seconds; releasing, leaving the button or losing focus cancels.
function holdToDelete(btn: HTMLElement, onDone: () => void): void {
  btn.dataset.hold = '';
  let timer: TimeoutId | undefined
  const stop = (early: boolean) => {
    if (timer == null) return;
    clearTimeout(timer); timer = undefined;
    btn.classList.remove('holding');
    if (early) toast(`Keep holding for 5 seconds to ${(btn.getAttribute('aria-label') ?? '').includes('to remove') ? 'remove' : 'delete'}`);
  };
  const start = () => {
    if (timer != null) return;
    btn.classList.add('holding');
    timer = setTimeout(() => {
      timer = undefined;
      btn.classList.remove('holding');
      if (btn.isConnected) {
        sfx.play('trash');
        onDone();
      }
    }, HOLD_MS);
  };
  btn.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    btn.setPointerCapture(e.pointerId);
    start();
  };
  btn.onpointermove = e => { const r = btn.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) stop(false); };
  btn.onpointerup = () => stop(true);
  btn.onpointercancel = () => stop(false);
  btn.onblur = () => stop(false);
  btn.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) start(); } };
  btn.onkeyup = () => stop(true);
  btn.onclick = e => e.stopPropagation(); // never let it count as picking the row
}


async function pickBranch(): Promise<void> {
  if (!gitState.repo) { showView('git', true); return; }
  const branches = await api.git.branches().catch(() => [] as string[]);
  openModal(`<input class="input w-full" id="brIn" aria-label="Branch name" placeholder="Switch to a branch, or type a new name" spellcheck="false"><div class="qo-list" id="brList"></div>`, m => {
    const input = $<HTMLInputElement>('#brIn', m);
    input.focus();
    const switchTo = (name: string, create: boolean) => {
      closeModal();
      const msg = create ? `Switched to new branch ${name}` : `Switched to ${name}`;
      if (create || name !== gitState.branch) void gitOp(() => api.git.switchTo(name, create), msg);
    };
    const remove = async (name: string) => {
      if (!(await gitOp(() => api.git.deleteBranch(name), `Deleted branch ${name}`))) return;
      const i = branches.indexOf(name);
      if (i >= 0) branches.splice(i, 1);
      render();
    };

    const render = () => {
      const q = input.value.trim();
      $('#brList', m).innerHTML = branchListHtml(branches, q);
      $$('[data-br]', m).forEach(el => el.onclick = () => switchTo(el.dataset.br as string, false));
      $$('[data-del]', m).forEach(btn => holdToDelete(btn, () => void remove(btn.dataset.del as string)));
      $('[data-new]', m)?.addEventListener('click', () => switchTo(q, true));
    };
    input.oninput = render;
    input.onkeydown = e => { if (e.key === 'Enter') ($('[data-new], [data-br]', m) as HTMLElement | null)?.click(); };
    render();
  }, undefined, 'top');
}
$('#sbBranch').onclick = () => void pickBranch();
async function syncBranch(): Promise<boolean> {
  const s = gitState;
  if (!s.upstream) return gitOp(() => api.git.sync('push'), 'Branch published');
  if (!s.behind) return gitOp(() => api.git.sync('push'), 'Pushed');
  return gitOp(async () => {
    await api.git.sync('pull');
    if (s.ahead) await api.git.sync('push');
  }, 'In sync');
}
Object.assign(commands, {
  'git.refresh': refreshGit,
  'git.init': () => gitOp(() => api.git.init(), 'Repository created'),
  'git.commit': commitNow,
  'git.sync': syncBranch,
  'git.genCommitMsg': () => void generateCommitMsg(),
  'git.more': () => {
    const btn = $('[data-act="git.more"]');
    if (btn && menuWasOpen(btn)) {
      closeMenu();
      return;
    }
    closeMenu();
    btn?.classList.add('open');
    const r = btn.getBoundingClientRect();
    popupMenu(r.left, r.bottom + 4, [
      { label: 'Pull', run: () => void gitOp(() => api.git.sync('pull'), 'Pulled') },
      { label: 'Push', run: () => void gitOp(() => api.git.sync('push'), 'Pushed') },
      { label: 'Fetch', run: () => void gitOp(() => api.git.sync('fetch'), 'Fetched') },
      { sep: true },
      { label: 'Switch Branch', run: () => void pickBranch() },
      { label: 'Create Branch', run: () => void newBranch() },
    ], () => btn?.classList.remove('open'), btn);
  },
});


/* ----- Change marks in the editor gutter ----- */
// A green bar beside lines added or changed since the last commit, and a red notch where lines were removed.
type ChangeMark = 'add' | 'del';
// Each file's text as of the last commit: missing until git answers, null when there is nothing to compare with.
const headTexts = new Map<string, string | null>();
const headAsked = new Set<string>();
let headRoot: string | null = null;
const markCache = new WeakMap<EditorBuffer, { text: string; head: string; marks: Map<number, ChangeMark>; rough?: boolean }>();
function headTextOf(path: string): string | null | undefined {
  if (rootInfo?.root !== headRoot) { headRoot = rootInfo?.root ?? null; headTexts.clear(); headAsked.clear(); }
  if (!headAsked.has(path)) {
    headAsked.add(path);
    const asked = headRoot;
    api.git.headText(path).then(t => {
      if (asked !== headRoot || headTexts.get(path) === t) return;
      headTexts.set(path, t);
      if (path === active) queueRender();
      if (path === splitPath) paintSplit();
    }, () => { headTexts.set(path, null); });
  }
  return headTexts.get(path);
}
// After a commit, checkout or pull: ask again. The old marks stay up until the answer comes.
function refreshHeadTexts(): void {
  headAsked.clear();
  for (const p of new Set([active, splitPath])) if (p) headTextOf(p);
}
function changeMarks(b: EditorBuffer): Map<number, ChangeMark> | undefined {
  const head = headTextOf(b.path);
  if (head == null || b.text.length > 2_000_000) return undefined;
  const c = markCache.get(b);
  if (c?.head === head) {
    if (c.text === b.text && !(c.rough && typingPaused(b))) return c.marks;
    // Typing inside a line only marks that line; the two texts are compared again once typing pauses.
    const typed = c.text !== b.text && !typingPaused(b) ? linesEdited(c.text, b.text, b.ta?.lastEdits ?? null) : null;
    if (typed) {
      for (const line of typed) c.marks.set(line, 'add');
      c.text = b.text; c.rough = true;
      return c.marks;
    }
  }
  const marks = lineChanges(head, b.text);
  markCache.set(b, { text: b.text, head, marks });
  return marks;
}
// Line diff of the committed text against the editor's: the shared start and end are skipped, the middle is
// matched by longest common subsequence (or all marked, when it is too big to match quickly).
function lineChanges(head: string, text: string): Map<number, ChangeMark> {
  const linesOf = (t: string) => (t.includes('\r') ? t.replace(/\r/g, '') : t).split('\n');
  const a = linesOf(head), b = linesOf(text), marks = new Map<number, ChangeMark>();
  if (!head) { b.forEach((_l, i) => marks.set(i, 'add')); return marks; }
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - s, m = eb - s;
  // Lines removed next to added ones are a change, already shown by the bar.
  const removedAt = (j: number) => { const at = Math.min(j, b.length - 1); if (!marks.has(at) && marks.get(j - 1) !== 'add') marks.set(at, 'del'); };
  if (!n && !m) return marks;
  if (n * m > 2_000_000) {
    for (let j = s; j < eb; j++) marks.set(j, 'add');
    if (!m) removedAt(s);
    return marks;
  }
  const w = m + 1;
  const lcs = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i * w + j] = a[s + i] === b[s + j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
    }
  }
  let i = 0, j = 0, removed = false;
  while (i < n || j < m) {
    if (i < n && j < m && a[s + i] === b[s + j]) {
      if (removed) removedAt(s + j);
      removed = false; i++; j++;
    } else if (j < m && (i >= n || lcs[i * w + j + 1] >= lcs[(i + 1) * w + j])) {
      marks.set(s + j, 'add'); removed = false; j++;
    } else { removed = true; i++; }
  }
  if (removed) removedAt(s + m);
  return marks;
}
