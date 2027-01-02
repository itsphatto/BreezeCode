/* ================= Home: recent files and folders, tokens a day, a copied invite ================= */
const homeShown = () => !!$('.home-main').getClientRects().length;

/* ----- Recent ----- */
const HOME_RECENT = 5;
let homeTokensUsed: boolean | null = null; // null until the agents' logs are read the first time
const shownRecent = () => (homeRecent ?? []).filter(r => !r.missing).slice(0, HOME_RECENT);
let homeRecentHtml = '';
function renderHomeRecent(): void {
  const html = shownRecent().map(r => `<button type="button" data-recent="${escAttr(r.path)}" title="${escAttr(`Open ${r.path}`)}">${svgIcon(r.file ? 'hgFile' : 'hgFolder', 19)}<span>${esc(r.name)}</span><small>${esc(r.place ?? r.path.replace(/[^\\/]+$/, ''))}</small></button>`).join('')
    || '<p class="home-none">Files and folders you open show up here</p>';
  layHome();
  // Start-up draws Home more than once; redrawing the same rows would make them flicker.
  if (html === homeRecentHtml) return;
  homeRecentHtml = html;
  $('#homeRecent').innerHTML = html;
}
// No chart under the lists: they sit in the middle of the window's height. Nothing opened yet either: only the start
// list shows. Both only once that is certain, or the lists would jump when the chart lands.
function layHome(): void {
  if (!homeRecent) return;
  const fresh = homeTokensUsed === false && !shownRecent().length;
  $('#homeLayout').classList.toggle('fresh', fresh);
  $('#homeLayout').classList.toggle('mid', fresh || (homeTokensUsed === false && contribOut));
}
$('#homeRecent').addEventListener('click', e => {
  const p = (e.target as HTMLElement).closest<HTMLElement>('[data-recent]')?.dataset.recent;
  if (p) background(openFromHome(p));
});
$('#homeRecent').addEventListener('contextmenu', e => {
  const p = (e.target as HTMLElement).closest<HTMLElement>('[data-recent]')?.dataset.recent;
  if (!p) return;
  e.preventDefault();
  popupMenu(e.clientX, e.clientY, [{ label: 'Open', run: () => background(openFromHome(p)) }, { label: 'Remove from this list', run: () => forgetFromHome(p) }]);
});

/* ----- Tokens a day, every agent together: in the calendar's place when there is no GitHub one ----- */
function loadHomeTokens(): void {
  // The first read after a launch goes through every log (seconds, with a lot of them): the last visit's stands meanwhile.
  drawHomeTokens(dashHistory ?? store.get<AgentHistory | null>('breeze.homeTokens', null));
  background(api.agent.history().then(h => {
    dashHistory = h;
    store.set('breeze.homeTokens', h);
    drawHomeTokens(h);
  }));
}
function drawHomeTokens(h: AgentHistory | null): void {
  const days = dashAllDays(), totals = days.map(d => Object.values(h?.agents ?? {}).reduce((n, a) => n + dayTotal(a.days[d]), 0));
  const max = Math.max(...totals), sum = totals.reduce((x, y) => x + y, 0), bars = $('#homeTokenBars');
  homeTokensUsed = h && sum > 0;
  layHome();
  $('#homeTokens').classList.toggle('hidden', !contribOut || !homeTokensUsed);
  $('#homeTokensTitle').textContent = `${compact(sum)} tokens in the last ${days.length} days`;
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
