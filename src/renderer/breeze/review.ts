/* ================= Review an agent's changes ================= */
// The Review button under a reply that changed files (teams.ts): its test results, each file's diff, and keeping
// (staging) or discarding one. All of it is read from the chat and git when it opens, so a chat brought back works too.
type ReviewState = 'changed' | 'new' | 'staged' | 'same' | 'outside';
interface ReviewFile { path: string; state: ReviewState; git?: GitFile }
const REVIEW_STATES: Record<ReviewState, string> = { changed: 'Changed', new: 'New', staged: 'Kept', same: 'No changes left', outside: 'Outside this folder' };
// What git says now about each file the agent edited, in the order it edited them.
function reviewFiles(paths: string[], status: GitFile[]): ReviewFile[] {
  const now = new Map(status.map(f => [f.path, f]));
  return [...new Set(paths.map(p => p.replaceAll('\\', '/')))].map(path => {
    if (/^(?:[a-z]:|\/|\.\.\/)/i.test(path)) return { path, state: 'outside' };
    const git = now.get(path);
    if (!git) return { path, state: 'same' };
    return { path, git, state: git.x === '?' || git.y === '?' ? 'new' : git.y !== ' ' ? 'changed' : 'staged' };
  });
}
// The last test results of each runner between the request and this reply: what the agent's code did when last tested.
function reviewTests(from: Element): string[] {
  let el = from;
  while (el.parentElement && !el.parentElement.querySelector(':scope > .msg.user')) el = el.parentElement;
  const found = new Map<string, string>();
  for (let e = el.previousElementSibling; e && !e.matches('.msg.user'); e = e.previousElementSibling) {
    const lines = e.matches('.tests-line') ? [e] : [...e.querySelectorAll('.tests-line')].reverse();
    for (const t of lines) {
      const runner = t.querySelector('.t-runner')?.textContent ?? '';
      if (!found.has(runner)) found.set(runner, t.outerHTML);
    }
  }
  return [...found.values()].reverse();
}
async function openReview(from: HTMLElement): Promise<void> {
  if (!rootInfo) { toast('Open the project first'); return; }
  const paths = $$<HTMLElement>('[data-edit-file], [data-review-file]', from).map(e => (e.dataset.editFile ?? e.dataset.reviewFile) as string);
  const tests = reviewTests(from);
  let st: GitStatus;
  try { st = await api.git.status(); } catch (e) { toastError(errMsg(e)); return; }
  if (!st.repo) { toast('Reviewing needs a git repository. Start one from Source Control'); return; }
  let files = reviewFiles(paths, st.files ?? []), at = Math.max(0, files.findIndex(f => f.state === 'changed' || f.state === 'new'));
  openModal(`<h3>Review changes</h3>
    <div class="review-tests">${tests.join('') || '<p class="sub">No test results in this reply.</p>'}</div>
    <div class="review">
      <div class="review-files" role="listbox" aria-label="Changed files"></div>
      <div class="review-diff"><div class="diff" tabindex="0"></div></div>
    </div>
    <p class="sub review-note">Compared with your last commit, or what you kept since. Edits you made yourself before the agent started show here too.</p>
    <div class="row end review-acts"></div>`, m => {
    m.classList.add('review-modal');
    const list = $('.review-files', m), diff = $('.diff', m), acts = $('.review-acts', m);
    const drawList = () => {
      list.innerHTML = files.map((f, i) => `<button class="review-file" type="button" role="option" aria-selected="${i === at}" data-i="${i}" title="${escAttr(f.path)}"><span class="ico">${fileIcon(f.path)}</span><span class="review-name">${esc(baseName(f.path))}</span><span class="review-state ${f.state}">${REVIEW_STATES[f.state]}</span></button>`).join('');
    };
    const drawDiff = async () => {
      const f = files[at];
      let rows: string[];
      if (!f?.git) rows = [`<div class="dl">${f?.state === 'outside' ? 'This file is outside the open folder, so git has nothing to compare it with.' : 'Nothing differs from your last commit.'}</div>`];
      else try { rows = diffRows(await diffLinesOf(f.git, f.state === 'staged')); } catch (e) { rows = [`<div class="dl">${esc(errMsg(e))}</div>`]; }
      if (files[at] !== f) return; // another file was picked meanwhile
      fillDiff(diff, rows);
      diff.scrollTop = 0;
    };
    const drawActs = (sure = false) => {
      const f = files[at], open = f?.state === 'changed' || f?.state === 'new';
      if (sure) {
        acts.innerHTML = `<span class="review-sure">${f.state === 'new' ? `${esc(baseName(f.path))} goes to the ${binName()}.` : 'All of its edits since you last kept it are lost, yours too.'}</span><button class="btn" data-rv="back">Cancel</button><button class="btn btn-danger" data-rv="discard">Discard</button>`;
        $('[data-rv="back"]', acts).focus();
        return;
      }
      const left = files.filter(x => x.state === 'changed' || x.state === 'new').length;
      acts.innerHTML = `${open ? '<button class="btn" data-rv="ask">Discard</button>' : ''}${f && f.state !== 'outside' ? '<button class="btn" data-rv="open">Open File</button>' : ''}
        ${left > 1 ? `<button class="btn" data-rv="all">Keep all ${left}</button>` : ''}${open ? '<button class="btn btn-primary" data-rv="keep">Keep</button>' : '<button class="btn btn-primary" data-rv="done">Done</button>'}`;
    };
    const draw = () => { drawList(); drawActs(); void drawDiff(); };
    // After git has done it: what's left is read again, and the next file still to review comes up.
    const run = async (op: () => Promise<unknown>) => {
      if (!await gitOp(op) || !m.isConnected) return;
      files = reviewFiles(paths, gitState.files ?? []);
      const next = [...files.keys()].map(i => (at + i) % files.length).find(i => files[i].state === 'changed' || files[i].state === 'new');
      at = next ?? at;
      draw();
      acts.querySelector<HTMLElement>('.btn-primary')?.focus();
    };
    list.onclick = e => {
      const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
      if (i == null) return;
      at = Number(i);
      draw();
      list.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
    };
    acts.onclick = e => {
      const f = files[at];
      switch ((e.target as HTMLElement).closest<HTMLElement>('[data-rv]')?.dataset.rv) {
        case 'ask': drawActs(true); return;
        case 'back': drawActs(); return;
        case 'open': closeModal(); openFile(f.path); return;
        case 'done': closeModal(); return;
        case 'keep': void run(() => api.git.stage([f.path])); return;
        case 'all': void run(() => api.git.stage(files.filter(x => x.state === 'changed' || x.state === 'new').map(x => x.path))); return;
        case 'discard': void run(() => api.git.discard([{ path: f.path, untracked: f.state === 'new' }])); return;
      }
    };
    // A failed test opens its file, which is behind this.
    $('.review-tests', m).addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-test-file]')) closeModal(); });
    draw();
  }, undefined, 'top');
}
document.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-review]');
  const from = b?.closest<HTMLElement>('.run-edits, .team-summary');
  if (from) void openReview(from);
});
