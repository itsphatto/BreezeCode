/* ================= Home: the prompt box ================= */
// "What should we build?": asks an agent from Home. Sending opens the folder named under the box and starts a new chat
// there. The folder is the one picked last, else the open project, else the most recent one. One picked with
// "Choose folder…" is held as it was opened, so sending loads it straight away.
let homeAskPicked: RootInfo | null = null;
const homeInput = $<HTMLTextAreaElement>('#homeAskInput');
function homeAskDir(): string | null {
  const saved = store.get<string | null>('breeze.homeAskDir', null);
  const known = (p: string | null): p is string => !!p && (homeAskPicked?.root === p || rootInfo?.root === p || !!homeRecent?.some(r => r.path === p && !r.missing));
  if (known(saved)) return saved;
  return rootInfo?.root ?? homeRecent?.find(r => !r.missing)?.path ?? null;
}
function renderHomeAsk(): void {
  const dir = homeAskDir();
  $('#homeAskDirName').textContent = dir ? baseName(dir.replaceAll('\\', '/').replace(/\/+$/, '')) || dir : 'Choose a folder';
  $('#homeAskDir').title = dir ? `The agent works in ${dir}` : 'Pick the folder the agent works in';
  // The agent that will answer, with its model and effort, as in the Agents panel's box; a click changes either.
  const box = $('#homeAskModels'), a = selectedAgent();
  let chip = box.querySelector<HTMLElement>('.prompt-model');
  if (a && (a.models?.length || a.version)) {
    if (!chip) {
      box.innerHTML = '<button type="button" class="prompt-model" aria-haspopup="menu"></button>';
      chip = box.querySelector<HTMLElement>('.prompt-model')!;
    }
    chip.dataset.agent = a.id;
    chip.setAttribute('aria-label', `${agentShortName(a)}: change model${hasEffort(a) ? ' or effort' : ''}`);
    morphChip(chip, promptModelHtml(a));
  } else chip?.remove();
  refreshComposers();
}
$('#homeAskModels').addEventListener('click', e => {
  const chip = (e.target as HTMLElement).closest<HTMLElement>('.prompt-model');
  const ag = chip && appState.detect?.agents.find(x => x.id === chip.dataset.agent);
  if (chip && ag) openChipMenu(chip, modelPickerItems(ag, false, undefined, switchToAgentModel));
});

/* ----- Access: the same switch as Settings → Agents → Full access, kept by main ----- */
function showHomeAccess(full: boolean): void {
  const btn = $('#homeAccess');
  btn.dataset.full = String(full);
  $('span', btn).textContent = full ? 'Full access' : 'Ask first';
}
const readHomeAccess = () => background(api.agent.fullAccess().then(showHomeAccess));
$('#homeAccess').onclick = () => {
  const btn = $('#homeAccess');
  const pick = (full: boolean): MenuItem => ({
    label: full ? 'Full access' : 'Ask first',
    tip: full ? 'Agents can change any file on this computer and run any command without asking.' : 'Each agent keeps its own limits.',
    checked: () => (btn.dataset.full === 'true') === full,
    run: () => background(api.agent.fullAccess(full).then(showHomeAccess)),
  });
  openChipMenu(btn, [pick(false), pick(true)]);
};

/* ----- The folder ----- */
function pickHomeAskDir(dir: string): void {
  store.set('breeze.homeAskDir', dir);
  renderHomeAsk();
}
async function chooseHomeAskFolder(): Promise<string | null> {
  const r = await api.fs.openFolder();
  if (!r) return null;
  homeAskPicked = r;
  pickHomeAskDir(r.root);
  return r.root;
}
$('#homeAskDir').onclick = () => {
  const cur = homeAskDir();
  const item = (label: string, path: string): MenuItem => ({ label, tip: path, checked: () => cur === path, run: () => pickHomeAskDir(path) });
  const recents = (homeRecent ?? []).filter(r => !r.missing).slice(0, 8);
  const items = recents.map(r => item(r.name, r.path));
  for (const open of [homeAskPicked, rootInfo]) if (open && !recents.some(r => r.path === open.root)) items.unshift(item(open.name, open.root));
  if (items.length) items.push({ sep: true });
  items.push({ label: 'Choose folder…', icon: svgIcon('folder', 14), run: () => background(chooseHomeAskFolder()) });
  openChipMenu($('#homeAskDir'), items);
};

/* ----- Sending ----- */
let homeSending = false;
async function sendFromHome(): Promise<void> {
  const text = homeInput.value.trim();
  if ((!text && !homeAskFiles.length) || homeSending) return;
  if (!selectedAgent()) { openAgentPicker(); return; }
  homeSending = true;
  try {
    const dir = homeAskDir() ?? await chooseHomeAskFolder();
    if (!dir) return;
    if (rootInfo?.root !== dir) {
      if (!(await confirmDiscard())) return;
      await loadWorkspace(homeAskPicked?.root === dir ? homeAskPicked : await api.fs.openRecent(dir));
    }
    enterIde();
    if (!layout.agentsOpen) commands['view.toggleAgents']();
    const s = SURFACES.ide;
    newAgentTabAction(s); // its own chat: one already open may be busy, or hold a message half written
    homeInput.value = '';
    saveDraft(homeInput);
    const files = homeAskFiles.splice(0);
    renderHomeAskFiles();
    if (files.length) await attachFilesToAgent(files, s);
    // The panel's own Send does the rest: the chosen agent, @mentions, the chat's title.
    s.prompt.value = text;
    s.prompt.dispatchEvent(new Event('input', { bubbles: true }));
    surface = s;
    await sendPrompt();
  } catch (e) { toastError(errMsg(e)); } finally { homeSending = false; }
}
const homeAskFiles: File[] = [];
function renderHomeAskFiles(): void {
  const el = $('#homeAskFiles');
  el.classList.toggle('hidden', !homeAskFiles.length);
  el.innerHTML = homeAskFiles.map((f, i) => `<span class="attachment-chip"><span class="attachment-thumb attachment-icon file-icon">${svgIcon(f.type.startsWith('image/') ? 'eye' : 'file', 13)}</span><span class="attachment-name">${esc(f.name)}</span><button type="button" class="attachment-del" data-i="${i}" aria-label="Remove ${escAttr(f.name)}">×</button></span>`).join('');
}
$('#homeAskFiles').addEventListener('click', e => {
  const del = (e.target as HTMLElement).closest<HTMLElement>('.attachment-del');
  if (!del) return;
  homeAskFiles.splice(Number(del.dataset.i), 1);
  renderHomeAskFiles();
});
wireSlash({ prompt: homeInput }); // these two before the send key below, so Enter picks from their menus
wireMentions({ prompt: homeInput }, () => (appState.detect?.agents ?? []).filter(a => a.found));
wireComposer({
  box: $('#homeAskBox'), meta: $('#homeAsk .cmp-meta'), folder: homeAskDir,
  attach: files => { homeAskFiles.push(...files); renderHomeAskFiles(); },
});
$('#homeAskBox').addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); $('#homeAskBox').classList.add('drag-over'); } });
$('#homeAskBox').addEventListener('dragleave', () => $('#homeAskBox').classList.remove('drag-over'));
$('#homeAskBox').addEventListener('drop', e => {
  $('#homeAskBox').classList.remove('drag-over');
  if (!e.dataTransfer?.files.length) return;
  e.preventDefault();
  e.stopPropagation();
  homeAskFiles.push(...e.dataTransfer.files);
  renderHomeAskFiles();
});
keepDraft(homeInput, () => 'breeze.draft:home');
$('#homeAsk').addEventListener('submit', e => { e.preventDefault(); background(sendFromHome()); });
homeInput.addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
  e.preventDefault();
  background(sendFromHome());
});
renderHomeAsk();
readHomeAccess();
