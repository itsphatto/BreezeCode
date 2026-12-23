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
  renderHomeDirs();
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

/* ----- The folders ----- */
// The latest few as buttons: a click opens one. "All folders" lists the rest, and picks where the agent works without
// opening it; the empty prompt box names that folder.
interface HomeFolder { path: string; name: string; openedAt?: number | null; missing?: boolean; listed: boolean }
const HOME_DIRS = 4;
let homeDirsHtml = '';
function homeFolders(): HomeFolder[] {
  const list: HomeFolder[] = (homeRecent ?? []).map(r => ({ ...r, listed: true }));
  for (const open of [homeAskPicked, rootInfo]) if (open && !list.some(r => r.path === open.root)) list.unshift({ path: open.root, name: folderName(open.root) || open.name, listed: false });
  return list;
}
// Two of the same name also say where they are.
function homeFolderIn(r: HomeFolder, all: HomeFolder[]): string {
  return all.some(x => x.path !== r.path && x.name === r.name) ? parentDir(r.path).split(/[\\/]/).pop() ?? '' : '';
}
function renderHomeDirs(): void {
  const dir = homeAskDir(), all = homeFolders(), shown = all.filter(r => !r.missing).slice(0, HOME_DIRS);
  homeInput.placeholder = dir && !isNoFolderPath(dir) ? `What should we build in ${folderName(dir)}?` : 'What should we build?';
  $('#homeAskDirName').textContent = all.length ? 'All folders' : 'Choose a folder';
  const html = shown.map(r => {
    const where = homeFolderIn(r, all);
    return `<span class="home-dir"><button type="button" class="home-chip" data-dir="${escAttr(r.path)}" title="${escAttr(`Open ${r.path}`)}">${svgIcon('folder', 15)}<span class="nm">${esc(r.name)}${where ? ` <small>in ${esc(where)}</small>` : ''}</span></button></span>`;
  }).join('');
  // Start-up draws Home more than once; redrawing the same buttons would make them flicker.
  if (html === homeDirsHtml) return;
  homeDirsHtml = html;
  const el = $('#homeRecent'), at = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('#homeRecent [data-dir]')?.dataset.dir;
  el.innerHTML = html;
  if (at) $$<HTMLElement>('[data-dir]', el).find(b => b.dataset.dir === at)?.focus(); // the keyboard stays where it was
}
{
  const el = $('#homeRecent');
  const dirOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.home-dir')?.querySelector<HTMLElement>('[data-dir]')?.dataset.dir;
  el.addEventListener('click', e => {
    const dir = dirOf(e);
    if (dir) background(isNoFolderPath(dir) ? openNoFolderBoard() : openFromHome(dir, (e.target as HTMLElement).closest<HTMLElement>('.home-dir')!));
  });
  el.addEventListener('contextmenu', e => {
    const dir = dirOf(e);
    if (!dir) return;
    e.preventDefault();
    popupMenu(e.clientX, e.clientY, [
      { label: 'Open in the editor', enabled: () => !isNoFolderPath(dir), run: () => background(openFromHome(dir)) },
      { label: 'Remove from this list', enabled: () => !!homeRecent?.some(r => r.path === dir), run: () => forgetFromHome(dir) },
    ]);
  });
  // The arrow keys move between them.
  el.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const all = $$<HTMLElement>('[data-dir]', el), i = all.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length].focus();
  });
}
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
  const cur = homeAskDir(), all = homeFolders();
  const items: MenuItem[] = all.map(r => {
    const where = homeFolderIn(r, all);
    return {
      label: where ? `${r.name} in ${where}` : r.name, icon: svgIcon('folder', 14),
      key: r.missing ? 'Not found' : r.openedAt ? recentDay(r.openedAt) : undefined,
      checked: () => cur === r.path,
      run: () => (r.missing ? background(openFromHome(r.path)) : pickHomeAskDir(r.path)),
      forget: r.listed ? () => forgetFromHome(r.path) : undefined,
    };
  });
  if (items.length) items.push({ sep: true });
  items.push({ label: 'Choose folder…', icon: svgIcon('folderPlus', 14), run: () => background(chooseHomeAskFolder()) });
  items.push({ label: 'No folder', icon: svgIcon('plus', 14), run: () => background(openNoFolderBoard()) });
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
