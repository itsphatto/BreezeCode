/* ================= Home: open chats and agent usage, under the sky ================= */
/* ----- Open chats ----- */
// The latest chats of every folder, the ones that need you or are at work first. A click opens the chat on the board;
// one still working in the editor's Agents panel opens there, where it is running.
const HOME_CHATS = 5;
type HomeState = 'needs' | 'working' | 'done';
const HOME_STATES: Record<HomeState, [string, string]> = {
  needs: ['Needs you', '<i class="home-dot"></i>'], working: ['Working', '<span class="spinner sm" aria-hidden="true"></span>'], done: ['Done', ''],
};
let homeChatList: ChatEntry[] = [];
let homeChatsHtml = '';
const homeShown = () => !!$('.home-main').getClientRects().length;
const chatTabOf = (id: string) => Object.values(surfaceTabs).flat().find(t => t?.historyId === id);
function homeStateOf(e: ChatEntry): HomeState {
  const t = chatTabOf(e.id);
  return !t ? 'done' : tabNeedsYou(t) ? 'needs' : tabBusy(t) ? 'working' : 'done';
}
// Read once per visit (every saved chat list is parsed): statuses change on the same rows after that.
function readHomeChats(): void {
  const all = new Map(boardSideEntries().map(e => [e.id, e]));
  for (const key of historyKeys()) {
    const at = key.slice('breeze.history:'.length);
    for (const e of store.get<ChatEntry[]>(key, [])) if (!all.has(e.id)) all.set(e.id, { ...e, folder: e.folder ?? (at && at !== 'box' ? at : null) });
  }
  homeChatList = [...all.values()].filter(canOpenChat).map(spellFolder);
}
function sortedHomeChats(): ChatEntry[] {
  const rank = { needs: 0, working: 1, done: 2 };
  return homeChatList.map(e => ({ e, r: rank[homeStateOf(e)] })).sort((a, b) => a.r - b.r || b.e.at - a.e.at).map(x => x.e);
}
function homeChatHtml(e: ChatEntry): string {
  const state = homeStateOf(e), [word, mark] = HOME_STATES[state];
  const agent = e.agent ? agentNameOf(e.agent) : '', where = folderName(e.folder);
  return `<div role="listitem"><button class="home-chat" type="button" data-home-chat="${escAttr(e.id)}" title="${escAttr([e.title, [agent, where, timeAgo(e.at)].filter(Boolean).join(' · ')].join('\n'))}">
    ${brandMark('home-logo', e.agent ?? '', agent[0] ?? '?')}<span class="nm">${esc(e.title || 'Chat')}</span><span class="dir">${esc(where)}</span><span class="home-state" data-state="${state}">${mark || svgIcon('check', 15)}${word}</span></button></div>`;
}
const homeChatsSkeleton = () => skelList(HOME_CHATS, 'listitem', 'Loading chats', i =>
  `<div class="home-chat">${skelBar('home-logo')}<span class="nm">${skelBar(i)}</span><span class="dir">${skelBar('tag')}</span><span class="home-state">${skelBar('tag')}</span></div>`);
// rise: the rows come in one after another, as the Tools window's do (coming to Home, the list first arriving).
function renderHomeChats(rise = false): void {
  // Bars until the folders and the agents' logs are both read, so the list comes in once, whole.
  const ready = !!homeRecent && boardLogsRead;
  const rows = ready ? sortedHomeChats().slice(0, HOME_CHATS).map(homeChatHtml).join('') : '';
  const html = rows || (ready ? '' : homeChatsSkeleton()) || '<p class="home-empty">Your chats show up here. Ask for something above to start one.</p>';
  if (html === homeChatsHtml && !rise) return;
  homeChatsHtml = html;
  const list = $('#homeChatList');
  if (rise || !list.querySelector('[data-home-chat]')) { list.innerHTML = html; staggerIn(list.children); return; }
  flip(() => $$<HTMLElement>('[data-home-chat]', list), () => { list.innerHTML = html; }, el => el.dataset.homeChat ?? '');
}
function loadHomeChats(rise: boolean): void {
  readHomeChats();
  renderHomeChats(rise);
  loadBoardLogs(); // Claude Code's and Codex's own chats: listed once read (afterBoardLogs)
}
// A chat started, finished or asked something. Many of these come at once while an agent works.
let homeChatsTimer: TimeoutId | undefined;
function homeChatsSoon(): void {
  if (homeChatsTimer || !homeShown()) return;
  homeChatsTimer = setTimeout(() => { homeChatsTimer = undefined; if (homeShown()) { readHomeChats(); renderHomeChats(); } }, 400);
}
async function openFrom(el: Element, open: () => unknown): Promise<void> {
  popFrom = el.getBoundingClientRect();
  try { await open(); } finally { popFrom = null; }
}
async function openHomeChat(e: ChatEntry): Promise<void> {
  const tab = chatTabOf(e.id);
  if (tab && !isBoardSurface(tab.surfaceName) && homeStateOf(e) !== 'done') {
    enterIde();
    if (!layout.agentsOpen) commands['view.toggleAgents']();
    switchAgentTab(SURFACES[tab.surfaceName], tab.id);
    return;
  }
  // Read before the page opens, so it opens with the chat already in it.
  if ((e.log || e.old) && !e.html) {
    const html = await (e.old ? oldChatHtml(e.id) : logChatHtml(e));
    if (!html) { toastError('That chat could not be read'); return; }
    e = { ...e, html };
  }
  if (!chatInOpenFolder(e) && !(await openChatFolder(e))) return;
  if (!rootInfo) {
    try { await loadWorkspace(await api.fs.openNoFolder()); } catch (err) { toastError(errMsg(err)); return; }
  }
  appState.onboarded = true;
  saveApp();
  openBoard();
  reopenInBox(e, undefined, undefined, true);
}
$('#homeChatList').addEventListener('click', ev => {
  const row = (ev.target as HTMLElement).closest<HTMLElement>('[data-home-chat]');
  const e = homeChatList.find(x => x.id === row?.dataset.homeChat);
  if (row && e) background(openFrom(row, () => openHomeChat(e)));
});
$('#homeChatSearch').onclick = () => {
  const row = (e: ChatEntry): MenuItem => ({ label: e.title || 'Chat', icon: brandMark('menu-ico', e.agent ?? '', '?'), key: folderName(e.folder), run: () => background(openFrom($('#homeChatSearch'), () => openHomeChat(e))) });
  const search = (q: string): MenuItem[] => {
    const hits = sortedHomeChats().filter(e => `${e.title}\n${folderName(e.folder)}`.toLowerCase().includes(q.toLowerCase())).slice(0, 12);
    return hits.length ? hits.map(row) : [{ label: q ? 'No chats match' : 'No chats yet', enabled: () => false }];
  };
  openChipMenu($('#homeChatSearch'), [{ label: 'Search chats', searchFirst: true, search }, ...search('')]);
};
// The second brain is on the board's page: that opens first, for the folder Home names.
$('#homeBrain').onclick = () => background(openFrom($('#homeBrain'), async () => {
  const dir = homeAskDir();
  if (!dir) { toast('Open a folder first'); return; }
  if (rootInfo?.root !== dir) {
    if (!(await confirmDiscard())) return;
    await loadWorkspace(homeAskPicked?.root === dir ? homeAskPicked : await api.fs.openRecent(dir));
  }
  openBoard();
  await openSecondBrain(dir);
}));

/* ----- Tokens a day, every agent together: in the calendar's place when there is no GitHub one ----- */
function loadHomeTokens(): void {
  if (!contribOut) { $('#homeTokens').classList.add('hidden'); return; }
  // The first read after a launch goes through every log (seconds, with a lot of them): the last visit's stands meanwhile.
  drawHomeTokens(dashHistory ?? store.get<AgentHistory | null>('breeze.homeTokens', null));
  $('#homeTokens').classList.remove('hidden');
  background(api.agent.history().then(h => {
    dashHistory = h;
    store.set('breeze.homeTokens', h);
    drawHomeTokens(h);
  }));
}
function drawHomeTokens(h: AgentHistory | null): void {
  const days = dashAllDays(), totals = days.map(d => Object.values(h?.agents ?? {}).reduce((n, a) => n + dayTotal(a.days[d]), 0));
  const max = Math.max(...totals), sum = totals.reduce((x, y) => x + y, 0), bars = $('#homeTokenBars');
  $('#homeTokensTitle').textContent = sum ? `${compact(sum)} tokens in the last ${days.length} days` : h ? 'No tokens used yet' : 'Counting your tokens…';
  bars.setAttribute('aria-label', `${compact(sum)} tokens over the last ${days.length} days`);
  if (bars.childElementCount !== days.length) bars.innerHTML = '<span><i></i></span>'.repeat(days.length);
  const cols = $$<HTMLElement>('i', bars), was = cols.map(b => b.getBoundingClientRect()), changed = bars.dataset.drawn !== totals.join();
  bars.dataset.drawn = totals.join();
  days.forEach((d, i) => {
    const col = bars.children[i] as HTMLElement;
    shadeBar(cols[i], totals[i], max);
    cols[i].style.height = `${max ? totals[i] / max * 100 : 0}%`; // from script: the page's CSP blocks inline styles
    col.classList.toggle('none', !totals[i]);
    if (totals[i]) col.dataset.tooltip = `${compact(totals[i])} tokens on ${new Date(`${d}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}`;
    else delete col.dataset.tooltip;
  });
  if (changed) glideBars(cols, was);
  $('#homeTokenDays').innerHTML = `<span>${esc(dashDayLabel(days[0]))}</span>${max ? `<span>Busiest: ${esc(dashDayLabel(days[totals.indexOf(max)]))}, ${esc(compact(max))}</span>` : ''}<span>Today</span>`;
}
window.addEventListener('focus', () => { if (homeShown()) { loadHomeTokens(); background(offerInvite()); } });

/* ----- An invite you copied: a card in the corner ----- */
// The clipboard doesn't say when something was copied, so the card never guesses: the relay is asked whether the session
// is still going, and an old invite whose session has ended shows nothing. Each invite is offered until it is answered.
let inviteAsk = 0;
async function offerInvite(): Promise<void> {
  const card = $('#homeInvite'), ask = ++inviteAsk;
  const c = await api.collab.copied();
  if (ask !== inviteAsk) return;
  const host = c?.state === 'open' ? c.host : null;
  if (!c || inviteSeen(c.id) || !(host || c.state === 'unknown')) { card.hidden = true; return; }
  if (!card.hidden && card.dataset.id === c.id) return;
  card.dataset.id = c.id;
  const who = host ? host.avatar ? `<img src="${escAttr(host.avatar)}" alt="">` : `<span class="home-invite-pic">${esc(initialsOf(host.name))}</span>` : `<span class="home-invite-pic">${svgIcon('users', 20)}</span>`;
  card.innerHTML = `${who}<div><b>${host ? `${esc(host.name)} wants to code with you` : 'You copied an invite'}</b><small>${host ? 'The invite you copied is still open' : 'Join if they’re still sharing'}</small></div>
    <button class="icon-btn" type="button" data-no title="Close" aria-label="Close">${svgIcon('x', 18)}</button>
    <div class="home-invite-btns"><button class="home-invite-btn" type="button" data-no>Not now</button><button class="home-invite-btn go" type="button">Join</button></div>`;
  $$<HTMLElement>('[data-no]', card).forEach(b => { b.onclick = () => { seeInvite(c.id); card.hidden = true; }; });
  $('.go', card).onclick = () => { card.hidden = true; background(joinFromHome(c.link, toastError)); };
  card.hidden = false;
}

/* ----- Agent usage: what is left of each agent's plan ----- */
// An agent's tightest limit; one without a plan (an API key, a local model) shows this month's tokens instead. The
// numbers are the prompt boxes' own (agentUsage), refreshed after each run and when the window comes back.
const HOME_LIMITS = 3;
let homeLimitsHtml = '';
function renderHomeLimits(): void {
  const u = agentUsage;
  const list = dashAgents().map(a => ({ a, limit: (u?.limits[a.id] ?? []).reduce<LimitWindow | null>((m, w) => (!m || w.used > m.used ? w : m), null), month: u?.usage[a.id] ?? 0 }));
  const busy = list.filter(x => x.limit || x.month);
  const shown = (busy.length ? busy : list.slice(0, 1)).slice(0, HOME_LIMITS);
  const html = shown.map(({ a, limit, month }) => {
    const left = limit ? Math.max(0, Math.min(100, 100 - Math.round(limit.used))) : 0;
    const reset = limit ? dashResetText(limit.resetsAt) : '';
    const value = limit ? `${left}% left` : u ? `${compact(month)} tokens` : '';
    const note = limit ? `${limit.label} limit${reset ? `, ${reset[0].toLowerCase()}${reset.slice(1)}` : ''}` : u ? 'This month' : '';
    return `<button class="home-limit" type="button" data-home-agent="${escAttr(a.id)}" title="See how much ${escAttr(agentShortName(a))} has used">
      <span class="top">${brandMark('home-logo', a.id, a.name[0] ?? '?')}<span class="nm">${esc(agentShortName(a))}</span><span>${esc(value)}</span></span>
      ${limit ? `<span class="home-meter" aria-hidden="true"><i data-left="${left}"></i></span>` : ''}<small>${esc(note)}</small></button>`;
  }).join('');
  if (html === homeLimitsHtml) return;
  homeLimitsHtml = html;
  const el = $('#homeLimits');
  el.innerHTML = html;
  $$<HTMLElement>('.home-meter i', el).forEach(i => { i.style.width = `${i.dataset.left}%`; }); // the page's CSP blocks inline styles
}
$('#homeLimits').addEventListener('click', e => {
  const id = (e.target as HTMLElement).closest<HTMLElement>('[data-home-agent]')?.dataset.homeAgent;
  if (!id) return;
  dashAgent = id;
  showHomeView('agent');
});
