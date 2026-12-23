/* ================= SSH: saved hosts, ssh terminal tabs, port forwards ================= */
// Settings → Connections → SSH lists the saved hosts (kept and checked by main's ssh.ts) with Connect, which opens a terminal tab
// running the system's ssh. The panel's Ports tab (beside Terminal) holds the forwards: 127.0.0.1:<local> to
// localhost:<remote> on a host, each with Preview, Open in browser and Stop. ssh's questions (a new host key, a password) come up here as dialogs; answers go straight
// back to ssh and are not kept.
let sshHosts: SshHost[] = [];
let sshTunnels: SshTunnel[] = [];
let sshEditing: string | null = null; // the id of the host in the form, '' for a new one, null while it is closed

function refreshSshPane(): void {
  if (settingsShows('ssh')) refreshSettings();
}
background(api.ssh.hosts().then(list => { sshHosts = list; refreshSshPane(); renderPortsPane(); }));
background(api.ssh.tunnels().then(list => { sshTunnels = list; renderRemoteButton(); renderPortsList(); }));
api.ssh.onTunnels(list => {
  const opened = list.filter(t => t.state === 'open' && sshTunnels.find(o => o.id === t.id)?.state === 'starting');
  const failed = list.filter(t => t.state === 'failed' && sshTunnels.find(o => o.id === t.id)?.state === 'starting');
  sshTunnels = list;
  renderRemoteButton();
  for (const t of opened) toast(`Forwarding 127.0.0.1:${t.localPort} to ${t.hostName}:${t.remotePort}`);
  for (const t of failed) toast(`Forward to ${t.hostName} stopped: ${t.error ?? 'ssh exited'}`);
  renderPortsList(); // only the list: the ports being typed into the form stay
});

api.ssh.onHosts(list => { sshHosts = list; refreshSshHosts(); renderPortsPane(); });

const sshWhere = (h: SshHost) => `${h.user ? `${h.user}@` : ''}${h.host}${h.port !== 22 ? `:${h.port}` : ''}`;
const isThisPc = (h: SshHost) => h.name === 'This PC' && h.host === '127.0.0.1';

// Key sign-in per host: running while set up, and the last word on it, shown under the host's address.
const sshKeyBusy = new Set<string>();
const sshKeyNote = new Map<string, { ok: boolean; text: string }>();

function sshHostRowsHtml(): string {
  if (!sshHosts.length) return '<p class="set-sub">No hosts yet. Add one to open a terminal on another computer.</p>';
  return sshHosts.map(h => {
    const note = sshKeyNote.get(h.id);
    const sub = esc(sshWhere(h) + (h.identity ? ` · ${baseName(h.identity.replaceAll('\\', '/'))}` : ''))
      + (note ? `<span class="ssh-note ${note.ok ? 'ok' : 'err'}">${esc(note.text)}</span>` : '');
    return settingRow(esc(h.name), sub, `<button class="btn btn-sm" data-ssh-connect="${escAttr(h.id)}" aria-label="Connect to ${escAttr(h.name)}">Connect</button><button class="icon-btn" data-ssh-more="${escAttr(h.id)}" title="More" aria-label="More for ${escAttr(h.name)}" aria-haspopup="menu">${svgIcon('more', 16)}</button>`);
  }).join('');
}
// Only the host list and the This PC row are redrawn on their own, so a half-typed Add host form keeps its text.
function refreshSshHosts(): void {
  const box = settingsShows('ssh') ? $('.ssh-hosts', settingsRoot() ?? document) : null;
  if (!box) return;
  box.innerHTML = sshHostRowsHtml();
  bindSshHostRows(box);
}

/* ----- Key sign-in on a saved host ----- */
// Asks the server type, says what the key is, then main puts Breeze's key on the host (the password is asked once,
// through the usual ssh question dialog) and checks a key-only sign-in before the host's identity file changes.
function openKeySetup(hostId: string): void {
  const h = sshHosts.find(x => x.id === hostId);
  if (!h) { toast('That host is no longer saved'); return; }
  let kind: 'posix' | 'windows' = 'posix';
  openModal(`<h3>Set up key sign-in</h3>
    <p class="sub">Breeze puts its own key on ${esc(h.name)}, so you can sign in without a password. You type the server's password once, here in Breeze.</p>
    <div class="ssh-field"><span>Server type</span>${segHtml('sshKind', [['posix', 'Linux or macOS'], ['windows', 'Windows']], kind)}</div>
    <p class="sub ssh-warn">The key (~/.ssh/breeze_ed25519) has no passphrase. Anyone who can copy that file can use it to sign in.</p>
    <p class="sub">If your provider takes a pasted key in its dashboard instead, copy the public key there, then choose Use Breeze's key.</p>
    <div class="row ssh-key-acts"><button class="btn btn-sm" id="sshCopyKey" type="button">Copy public key</button><button class="btn btn-sm" id="sshUseKey" type="button">Use Breeze's key</button>
      <span class="ssh-grow"></span><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="sshKeyGo">Set up</button></div>`, m => {
    $$<HTMLButtonElement>('#sshKind button', m).forEach(b => b.onclick = () => {
      kind = b.dataset.v === 'windows' ? 'windows' : 'posix';
      $$<HTMLElement>('#sshKind button', m).forEach(x => x.classList.toggle('on', x === b));
    });
    $('#sshCopyKey', m).onclick = () => background(api.ssh.keyInfo(true).then(r => {
      if (!r.publicKey) { toastError(r.error ?? 'Breeze could not make its key'); return; }
      return navigator.clipboard.writeText(r.publicKey).then(() => toast('Public key copied'), () => toastError('Couldn’t copy to the clipboard'));
    }));
    $('#sshUseKey', m).onclick = () => background(api.ssh.useKey(h.id).then(r => {
      if (!r.hosts) { toastError(r.error ?? 'Could not set the key'); return; }
      sshHosts = r.hosts; closeModal(); refreshSshHosts(); renderPortsPane();
      toast(`${h.name} now signs in with Breeze's key`);
    }));
    $('#sshKeyGo', m).onclick = () => { closeModal(); void runKeySetup(h.id, kind); };
  });
}
async function runKeySetup(hostId: string, kind: 'posix' | 'windows'): Promise<void> {
  const name = sshHosts.find(x => x.id === hostId)?.name ?? 'the host';
  sshKeyBusy.add(hostId); sshKeyNote.delete(hostId); refreshSshHosts();
  const r = await api.ssh.setupKey(hostId, kind).catch((err: unknown) => ({ error: errMsg(err) }) as { ok?: boolean; hosts?: SshHost[]; error?: string });
  sshKeyBusy.delete(hostId);
  if (r.hosts) sshHosts = r.hosts;
  sshKeyNote.set(hostId, r.ok ? { ok: true, text: 'Key sign-in is ready' } : { ok: false, text: r.error ?? 'Key sign-in did not work' });
  (r.ok ? toast : toastError)(r.ok ? `Key sign-in is ready for ${name}` : (r.error ?? 'Key sign-in did not work'));
  refreshSshHosts(); renderPortsPane();
}

/* ----- This PC (Windows only) ----- */
// The row's state is read by main without elevation. Everything set up or turn off would change is listed before
// the button, which raises the one Windows (UAC) prompt.
let sshLocal: SshLocalState | null = null;
let sshLocalAt = 0;
let sshLocalLoading = false;
let sshLocalError = '';
let sshPcOpen = false; // Set up was pressed: what it changes shows, with the button that does it
function loadSshLocal(force = false): void {
  if (sshLocalLoading || (!force && Date.now() - sshLocalAt < 8000)) return;
  sshLocalLoading = true;
  background(api.ssh.local().then(s => { sshLocal = s; sshLocalAt = Date.now(); }).finally(() => { sshLocalLoading = false; renderSshPc(); }));
}
api.ssh.onLocalState(s => { sshLocal = s; sshLocalAt = Date.now(); renderSshPc(); });
api.ssh.onLocalDone(r => {
  sshLocalError = r.ok || r.cancelled ? '' : (r.error ?? 'That did not work');
  if (r.cancelled) toast(r.message ?? 'Cancelled. Nothing changed.');
  else if (!r.ok) toastError(r.error ?? 'That did not work');
  else if (r.action === 'off') toast('The SSH server on this PC is off');
  else if (r.verified === false) { sshLocalError = `The SSH server is on, but key sign-in did not work yet${r.note ? `: ${r.note}` : '.'}`; toast(sshLocalError); }
  else toast('This PC is ready. Choose Connect to open a terminal on it.');
  loadSshLocal(true);
});

function sshPcChanges(s: SshLocalState): string[] {
  const keyLine = `Makes Breeze's key if you don't have it (~/.ssh/breeze_ed25519, no passphrase) and lets it sign in as ${s.user || 'you'}.`;
  const save = 'Saves a host named This PC (127.0.0.1, port 22).';
  if (s.state === 'missing') return [
    'Installs the Windows SSH server (OpenSSH Server). This can take 15 minutes.',
    'Turns off its Windows Firewall rule, so only this PC can connect to it.',
    'Starts the SSH server. Its startup setting stays as Windows sets it, so it does not start again after a restart.',
    keyLine, save];
  const lines = s.state === 'off' ? ['Starts the SSH server. Its startup setting stays as it is.'] : [];
  lines.push(keyLine, save);
  return lines;
}
const sshPcNeedsUac = (s: SshLocalState) => s.state !== 'on' || !!s.admin;

function sshPcHtml(): string {
  const s = sshLocal;
  if (!s) return settingRow('Sign in to this PC', '<span class="shimmer-text">Checking the SSH server</span>', '');
  const err = sshLocalError ? `<p class="set-sub ssh-err">${esc(sshLocalError)}</p>` : '';
  if (s.busy) {
    const what = s.busy === 'off' ? 'Turning off the SSH server' : s.installing
      ? 'Installing, this can take 15 minutes. You can close Settings and keep working: Breeze tells you when it is done.'
      : 'Setting up the SSH server';
    return settingRow('Sign in to this PC', `<span class="shimmer-text">${esc(what)}</span>`, '');
  }
  if (s.state === 'unknown') return settingRow('Sign in to this PC', 'Breeze could not read the SSH server’s state.', '<button class="btn btn-sm" id="sshPcCheck" type="button">Check again</button>') + err;
  const offBtn = s.state === 'on' || s.state === 'working' ? '<button class="btn btn-sm" id="sshPcOff" type="button">Turn off</button>' : '';
  if (s.state === 'working') {
    const pc = sshHosts.find(isThisPc);
    return settingRow('Sign in to this PC', 'Working. Turn off stops the SSH server and removes Breeze’s key. The server stays installed',
      `${offBtn}${pc ? `<button class="btn btn-sm" data-ssh-connect="${escAttr(pc.id)}">Connect</button>` : ''}`) + err;
  }
  if (s.startType === 'disabled') return settingRow('Sign in to this PC', 'Windows is set never to start the SSH server, and Breeze leaves that alone. To fix: in Windows Services, set OpenSSH SSH Server to Manual', '') + err;
  const sub = { missing: 'Opens a terminal signed in to this PC, with no password', off: 'The SSH server is installed but not running', on: 'The SSH server is running, but Breeze’s key does not sign in to it yet' }[s.state as 'missing' | 'off' | 'on'];
  const label = s.state === 'off' ? 'Turn on' : 'Set up';
  return settingRow('Sign in to this PC', esc(sub), `${offBtn}<button class="btn btn-sm" id="sshPcOpen" type="button" aria-expanded="${sshPcOpen}">${sshPcOpen ? 'Cancel' : label}</button>`) + err
    + settingsMore('ssh-pc', sshPcOpen, `<div class="set-panel"><p class="set-title">${esc(label)} does this</p><ul>${sshPcChanges(s).map(l => `<li>${esc(l)}</li>`).join('')}</ul>
      ${s.state === 'missing' ? '' : '<p class="set-sub ssh-warn">The SSH server was already installed, so Breeze leaves its firewall rule as it is. Other devices on your network may be able to reach it.</p>'}
      <p class="set-sub">${sshPcNeedsUac(s) ? 'Windows asks you to approve this once.' : 'No administrator approval is needed.'}</p>
      <div class="row end"><button class="btn btn-primary" id="sshPcGo" type="button">${esc(label)}</button></div></div>`);
}
function renderSshPc(): void {
  const box = settingsShows('ssh') ? $('#sshPc', settingsRoot() ?? document) : null;
  if (!box) return;
  box.innerHTML = sshPcHtml();
  bindSshPc(box);
}
function bindSshPc(box: HTMLElement): void {
  const open = $('#sshPcOpen', box);
  if (open) open.onclick = () => { sshPcOpen = !sshPcOpen; refreshSettings(); };
  const go = $<HTMLButtonElement>('#sshPcGo', box);
  if (go) go.onclick = () => {
    go.disabled = true; sshLocalError = ''; sshPcOpen = false;
    background(api.ssh.localSetup().then(r => { if (r.error) { toastError(r.error); go.disabled = false; } }));
  };
  const off = $<HTMLButtonElement>('#sshPcOff', box);
  if (off) off.onclick = () => {
    off.disabled = true; sshLocalError = '';
    background(api.ssh.localOff().then(r => { if (r.error) { toastError(r.error); off.disabled = false; } }));
  };
  const check = $('#sshPcCheck', box);
  if (check) check.onclick = () => loadSshLocal(true);
  $$<HTMLElement>('[data-ssh-connect]', box).forEach(b => b.onclick = () => { closeModal(); void openSshTerminal(b.dataset.sshConnect ?? ''); });
}

/* ----- ssh's own failures, in plain words (terminal tabs and the Ports tab) ----- */
const SSH_REJECTED = /Permission denied/i;
function sshWatchOutput(session: TermSession, chunk: string): void {
  if (!session.sshHostId || session.sshNoted) return;
  const text = (session.sshTail ?? '') + chunk;
  session.sshTail = text.slice(-200);
  const h = sshHosts.find(x => x.id === session.sshHostId);
  if (!h) return;
  if (SSH_REJECTED.test(text)) { session.sshNoted = true; sshTermNotice(session, 'The server rejected the sign-in.', 'Set up key sign-in', () => openKeySetup(h.id)); }
  else if (isThisPc(h) && /Connection refused/i.test(text)) { session.sshNoted = true; sshTermNotice(session, 'The SSH server on this PC is not on.', 'Turn on', () => openSshSettings()); }
  else if (SSH_UNREACHABLE.test(text)) {
    session.sshNoted = true;
    sshTermNotice(session, `Can't reach ${h.host} on port ${h.port}. Check the address, that the computer is on, and that its SSH server is running.`, 'Edit host', () => { sshEditing = h.id; openSshSettings(); });
  }
}
// ssh's own words when nothing answered at that address (ConnectTimeout is 20 s, commonArgs in main's ssh.ts).
const SSH_UNREACHABLE = /Connection timed out|Operation timed out|No route to host|Network is unreachable|Could not resolve hostname|Connection refused/i;
// Until ssh prints anything, the tab says it is still trying: a host that doesn't answer is silent for 20 seconds.
function sshClearWait(session: TermSession): void {
  if (!session.sshWait) return;
  termDrop(session.sshWait);
  session.sshWait = null;
}
function sshTermNotice(session: TermSession, text: string, action: string, run: () => void): void {
  const div = document.createElement('div');
  div.className = 'term-ssh-note';
  div.innerHTML = `<span>${esc(text)}</span><button class="btn btn-sm" type="button">${esc(action)}</button>`;
  $('button', div).onclick = run;
  termAppend(div, session);
}

function sshFormHtml(): string {
  const h = sshHosts.find(x => x.id === sshEditing);
  const field = (id: string, label: string, value: string, extra = '') =>
    `<label class="ssh-field"><span>${label}</span><input class="input" id="${id}" value="${escAttr(value)}" aria-label="${escAttr(label)}" autocomplete="off" spellcheck="false" ${extra}></label>`;
  return `<div class="set-panel ssh-form" id="sshForm">
    <label class="ssh-field ssh-wide"><span>Paste an SSH command, or fill in the boxes</span>
      <input class="input" id="sshPaste" aria-label="Paste an SSH command or address" placeholder="ssh -p 2222 user@example.com" autocomplete="off" spellcheck="false" maxlength="2000"></label>
    <p class="set-sub ssh-wide ssh-paste-note" id="sshPasteNote" aria-live="polite"></p>
    ${field('sshName', 'Name', h?.name ?? '', 'placeholder="Work server" maxlength="60"')}
    ${field('sshUser', 'User', h?.user ?? '', 'placeholder="Optional"')}
    ${field('sshHost', 'Host', h?.host ?? '', 'placeholder="example.com or 10.0.0.5"')}
    ${field('sshPort', 'Port', String(h?.port ?? 22), 'inputmode="numeric" maxlength="5"')}
    <label class="ssh-field ssh-wide"><span>Key file</span><span class="ssh-pick">
      <input class="input" id="sshIdentity" value="${escAttr(h?.identity ?? '')}" aria-label="Key file" placeholder="Optional: ~/.ssh/id_ed25519" autocomplete="off" spellcheck="false">
      <button class="btn" id="sshBrowse" type="button">Browse</button></span></label>
    <div class="row end ssh-wide"><button class="btn" id="sshCancel" type="button">Cancel</button><button class="btn btn-primary" id="sshSave" type="button">Save host</button></div>
  </div>`;
}

function sshSettingsHtml(): string {
  return `<div class="ssh-hosts">${sshHostRowsHtml()}</div>
    <div class="set-row"${sshEditing == null ? '' : ' hidden'}><button class="btn" id="sshAdd">${svgIcon('plus', 14)} Add host</button></div>
    ${settingsMore('ssh-form', sshEditing != null, sshFormHtml())}
    ${sshLocal?.supported === false ? '' : `<div id="sshPc">${sshPcHtml()}</div>`}
    ${settingRow('Forwarded ports', 'In the Ports tab beside the terminal', '<button class="btn btn-sm" id="sshPorts" type="button">Open</button>')}
    <p class="set-sub">Uses the ssh installed on this computer. Passwords are asked for each time and never saved. The first time you connect, you check the host’s key.</p>`;
}

function bindSshHostRows(root: HTMLElement): void {
  $$<HTMLElement>('[data-ssh-connect]', root).forEach(b => b.onclick = () => { closeModal(); void openSshTerminal(b.dataset.sshConnect ?? ''); });
  $$<HTMLElement>('[data-ssh-more]', root).forEach(b => b.onclick = () => {
    if (menuWasOpen(b)) { closeMenu(); return; }
    const id = b.dataset.sshMore ?? '', r = b.getBoundingClientRect(), busy = sshKeyBusy.has(id);
    popupMenu(r.left, r.bottom + 4, [
      { label: busy ? 'Setting up key sign-in' : 'Set up key sign-in', enabled: () => !busy, run: () => openKeySetup(id) },
      { label: 'Edit', run: () => { sshEditing = id; refreshSettings(); $('#sshName', settingsRoot() ?? document)?.focus(); } },
      { label: 'Remove', run: () => background(api.ssh.removeHost(id).then(list => {
        sshHosts = list; renderPortsPane();
        if (sshEditing && !list.some(h => h.id === sshEditing)) sshEditing = null;
        refreshSettings();
      })) },
    ], undefined, b);
  });
}

function bindSshSettings(pane: HTMLElement): void {
  const val = (id: string) => $<HTMLInputElement>(`#${id}`, pane)?.value ?? '';
  const hostsBox = $('.ssh-hosts', pane);
  if (hostsBox) bindSshHostRows(hostsBox);
  const pc = $('#sshPc', pane);
  if (pc) { bindSshPc(pc); loadSshLocal(); }
  // Paste to fill: the text is only taken apart (sshcore.ts), never run; Save still checks every field in main.
  const paste = $<HTMLInputElement>('#sshPaste', pane);
  if (paste) paste.oninput = () => {
    const note = $('#sshPasteNote', pane);
    const text = paste.value;
    if (!text.trim()) { note.textContent = ''; note.classList.remove('ssh-err'); return; }
    const r = parseSshPaste(text);
    note.classList.toggle('ssh-err', !!r.error);
    if (r.error) { note.textContent = r.error; return; }
    const set = (id: string, v: string) => { const el = $<HTMLInputElement>(`#${id}`, pane); if (el) el.value = v; };
    set('sshUser', r.user ?? '');
    set('sshHost', r.host ?? '');
    set('sshPort', String(r.port ?? 22));
    if (r.identity) set('sshIdentity', r.identity);
    if (!val('sshName').trim() && r.host) set('sshName', r.host.slice(0, 60));
    note.textContent = sshIgnoredLine(r.ignored);
  };
  const add = $('#sshAdd', pane);
  if (add) add.onclick = () => { sshEditing = ''; refreshSettings(); $('#sshName', settingsRoot() ?? document)?.focus(); };
  const cancel = $('#sshCancel', pane);
  if (cancel) cancel.onclick = () => { sshEditing = null; refreshSettings(); };
  const browse = $('#sshBrowse', pane);
  if (browse) browse.onclick = () => background(api.ssh.pickIdentity().then(p => { const el = $<HTMLInputElement>('#sshIdentity', pane); if (p && el) el.value = p; }));
  const save = $<HTMLButtonElement>('#sshSave', pane);
  if (save) save.onclick = () => {
    save.disabled = true;
    const host: Partial<SshHost> = { name: val('sshName'), user: val('sshUser'), host: val('sshHost'), port: Number(val('sshPort')) || (val('sshPort').trim() ? NaN : 22), identity: val('sshIdentity') };
    if (sshEditing) host.id = sshEditing;
    background(api.ssh.saveHost(host).then(r => {
      save.disabled = false;
      if (r.error || !r.hosts) { toastError(r.error ?? 'Could not save the host'); return; }
      sshHosts = r.hosts; sshEditing = null; renderPortsPane();
      toast('Host saved');
      refreshSettings();
    }, err => { save.disabled = false; toastError(errMsg(err)); }));
  };
  $$<HTMLInputElement>('#sshForm input', pane).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); save?.click(); } }));
  const ports = $('#sshPorts', pane);
  if (ports) ports.onclick = () => { closeModal(); openPorts(); };
}

// A new terminal tab named after the host, running ssh there. Typing goes to the remote shell, which echoes it.
async function openSshTerminal(hostId: string): Promise<void> {
  const h = sshHosts.find(x => x.id === hostId);
  if (!h) { toast('That host is no longer saved'); return; }
  run('term.new');
  const session = activeTermSession;
  if (!session || session.proc != null) return;
  session.name = h.name;
  renderTermTabs();
  termWrite(`ssh ${sshWhere(h)}\n`, 'cmd', session);
  session.sshMidLine = false;
  session.sshWait = termWrite('Connecting… (gives up after 20 seconds)\n', 'term-ssh-wait', session);
  const r = await api.ssh.connect(h.id).catch((err: unknown) => ({ error: errMsg(err) }) as { id?: number; error?: string });
  if (r.error || r.id == null) { sshClearWait(session); termWrite((r.error ?? 'ssh did not start') + '\n', 'err', session); return; }
  session.proc = r.id;
  session.remote = true;
  session.sshHostId = h.id; session.sshNoted = false; session.sshTail = '';
  if (session === activeTermSession) $('#termPs').classList.add('busy', 'remote');
  renderTermTabs();
  termInput.focus();
}

function previewSshTunnel(t: SshTunnel): void {
  closeModal();
  if (!rootInfo) { background(api.sys.openExternal(t.url)); return; } // the preview pane is part of an open project
  void idePreview.openUrl(t.url);
}

// ssh's questions. A host key: shown whole, so its fingerprint can be checked, with Connect or Cancel.
// Anything else (a password, a passphrase, a code): a hidden field. Closing the dialog is Cancel.
api.ssh.onAsk(q => {
  const finish = settleOnce<string | null>(a => background(api.ssh.answer(q.id, a)));
  const body = q.kind === 'confirm'
    ? `<h3>Check this host key</h3>
      <p class="sub">${esc(q.label)}: ssh has not seen this host's key before. Connect only if the fingerprint matches the one the host's owner gave you.</p>
      <pre class="ssh-prompt">${esc(q.prompt.trim())}</pre>
      <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="sshAskYes">Connect</button></div>`
    : `<h3>${esc(q.label)}</h3>
      <pre class="ssh-prompt">${esc(q.prompt.trim())}</pre>
      <input class="input w-full" id="sshAskSecret" type="password" aria-label="${escAttr(q.prompt.trim())}" autocomplete="off" spellcheck="false">
      <p class="sub">Sent to ssh only. Breeze does not save it.</p>
      <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="sshAskOk">Continue</button></div>`;
  openModal(body, m => {
    const done = (a: string | null) => { modalOnClose = null; closeModal(); finish(a); };
    const yes = $('#sshAskYes', m);
    if (yes) yes.onclick = () => done('yes');
    const input = $<HTMLInputElement>('#sshAskSecret', m);
    if (input) {
      $('#sshAskOk', m).onclick = () => done(input.value);
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); done(input.value); } });
      setTimeout(() => input.focus(), 50);
    }
  }, () => finish(null));
});

// Terminal → Forward Port and the remote menu's settings rows: Settings → Connections → SSH.
const openSshSettings = (addHost = false) => {
  if (addHost) sshEditing = '';
  openSettings($('#settingsBtn'), 'connections', 'ssh');
  if (addHost) setTimeout(() => $<HTMLInputElement>('#sshName', settingsRoot() ?? document)?.focus(), 60);
};
commands['ssh.open'] = () => openSshSettings();
commands['ports.open'] = () => openPorts();

// The status bar's remote button (and Terminal → New SSH Terminal): a short menu in the title bar's search field.
function openRemoteMenu(): void {
  const items: CmdPickItem[] = [
    ...sshHosts.map(h => ({ label: `Connect to ${h.name}`, detail: sshWhere(h), section: 'SSH', icon: 'terminal', run: () => void openSshTerminal(h.id) })),
    { label: 'Add New SSH Host…', section: 'SSH', icon: 'plus', run: () => openSshSettings(true) },
    { label: 'Forward a Port…', section: 'SSH', icon: 'globe', run: () => openPorts() },
    ...sshTunnels.filter(t => t.state === 'open').map(t => ({
      label: `Preview 127.0.0.1:${t.localPort}`, detail: `${t.hostName}:${t.remotePort}`, section: 'Forwarded ports', icon: 'eye', run: () => previewSshTunnel(t),
    })),
    { label: 'SSH Settings', section: 'Settings', icon: 'gear', run: () => openSshSettings() },
  ];
  if (!cmdCenters().some(c => c.checkVisibility())) { openSshSettings(); return; }
  openCmdCenter('', { placeholder: 'Select an option to open a remote connection', items });
}
commands['remote.menu'] = openRemoteMenu;

// The button shows how many forwards are open, so a running one isn't forgotten.
function renderRemoteButton(): void {
  const btn = document.getElementById('sbRemote');
  if (!btn) return;
  const open = sshTunnels.filter(t => t.state === 'open').length;
  btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg>${open ? `<span>${open} forward${open > 1 ? 's' : ''}</span>` : ''}`;
  btn.classList.toggle('on', open > 0);
}
{
  const btn = document.getElementById('sbRemote');
  if (btn) btn.onclick = e => { e.stopPropagation(); openRemoteMenu(); };
  renderRemoteButton();
}

/* ----- The panel's tabs: Terminal and Ports ----- */
// Ports lists the forwards as a table (port, address, host, state) with a row to add one; the terminal's own buttons
// in the header hide while it shows.
type PanelView = 'term' | 'ports';
let panelView: PanelView = 'term';
function setPanelView(view: PanelView, reveal = true): void {
  const term = $('#terminal');
  if (panelView !== view) {
    panelView = view;
    term.classList.toggle('show-ports', view === 'ports');
    for (const b of $$<HTMLElement>('.panel-tab', term)) {
      const on = b.dataset.ptab === view;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    }
  }
  if (reveal && !termPopped() && !layout.termOpen) { terminalHere(); layout.termOpen = true; applyLayoutAnimated(); }
}
function openPorts(): void {
  setPanelView('ports');
  requestAnimationFrame(() => (sshHosts.length ? $<HTMLInputElement>('#portRemote') : $<HTMLElement>('#portsAddHost'))?.focus());
}
for (const b of $$<HTMLElement>('.panel-tab', $('#terminal'))) {
  b.onclick = () => {
    const view = b.dataset.ptab as PanelView;
    // The tab on show, clicked while the panel is open, folds it away like the header does.
    if (view === panelView && layout.termOpen && !termPopped()) { run('term.toggle'); return; }
    setPanelView(view);
    if (view === 'term') termInput.focus(); else openPorts();
  };
}
// Anything that works on the terminal brings its tab back first.
for (const act of ['term.new', 'term.focus', 'term.clear', 'term.kill']) {
  const orig = commands[act];
  if (orig) commands[act] = () => { setPanelView('term', false); return orig(); };
}

function portsRowsHtml(): string {
  if (!sshTunnels.length) return '<div class="ports-empty">No forwarded ports</div>';
  return sshTunnels.map(t => {
    const state = t.state === 'open' ? '<span class="pill ok">Open</span>'
      : t.state === 'starting' ? '<span class="pill">Connecting</span>' : `<span class="pill warn" title="${escAttr(t.error ?? 'ssh exited')}">Stopped</span>`;
    const open = t.state === 'open'
      ? `<button class="icon-btn" data-port-preview="${t.id}" title="Preview in Breeze" aria-label="Preview in Breeze">${svgIcon('eye', 14)}</button>`
        + `<button class="icon-btn" data-port-browser="${t.id}" title="Open in browser" aria-label="Open in browser">${svgIcon('globe', 14)}</button>` : '';
    const stop = t.state === 'failed' ? 'Dismiss' : 'Stop forwarding';
    // A forward that stopped because the sign-in was refused says so, with the way to fix it.
    const h = sshHosts.find(x => x.id === t.hostId);
    const why = t.state !== 'failed' || !h ? ''
      : SSH_REJECTED.test(t.error ?? '') ? `<div class="ports-note" role="row"><span role="cell">The server rejected the sign-in.</span><button class="btn btn-sm" data-port-key="${escAttr(h.id)}" type="button">Set up key sign-in</button></div>`
        : isThisPc(h) && /Connection refused/i.test(t.error ?? '') ? `<div class="ports-note" role="row"><span role="cell">The SSH server on this PC is not on.</span><button class="btn btn-sm" data-port-pc type="button">Turn on</button></div>` : '';
    return `<div class="ports-row" role="row">
      <span role="cell" class="ports-port">${t.remotePort}</span>
      <span role="cell" class="ports-addr">${t.state === 'open' ? `<a href="#" data-port-browser="${t.id}">127.0.0.1:${t.localPort}</a>` : `127.0.0.1:${t.localPort}`}</span>
      <span role="cell" class="ports-host">${esc(t.hostName)}</span>
      <span role="cell">${state}</span>
      <span role="cell" class="ports-acts">${open}<button class="icon-btn" data-port-stop="${t.id}" title="${stop}" aria-label="${stop}">${svgIcon('x', 14)}</button></span>
    </div>${why}`;
  }).join('');
}

function renderPortsList(): void {
  const list = document.getElementById('portsList');
  if (list) { list.innerHTML = portsRowsHtml(); bindPortRows(list); }
  const open = sshTunnels.filter(t => t.state === 'open').length;
  const count = document.getElementById('portsCount');
  if (count) { count.textContent = String(open); count.classList.toggle('hidden', !open); }
}

function renderPortsPane(): void {
  const pane = document.getElementById('portsPane');
  if (!pane) return;
  const keep = sshHosts.some(h => h.id === $<HTMLSelectElement>('#portHost', pane)?.value) ? $<HTMLSelectElement>('#portHost', pane)!.value : '';
  const options = sshHosts.map(h => `<option value="${escAttr(h.id)}"${h.id === keep ? ' selected' : ''}>${esc(h.name)}</option>`).join('');
  const add = sshHosts.length
    ? `<div class="ports-add">
        <span class="ports-add-label">Forward a port</span>
        <input class="input" id="portRemote" inputmode="numeric" maxlength="5" placeholder="Remote port" aria-label="Port on the host" autocomplete="off">
        <span class="ports-on">on</span>
        <select class="input" id="portHost" aria-label="Host">${options}</select>
        <span class="ports-on">to 127.0.0.1:</span>
        <input class="input" id="portLocal" inputmode="numeric" maxlength="5" placeholder="Local port" aria-label="Local port" autocomplete="off">
        <button class="btn btn-sm btn-primary" id="portForward" type="button">Forward</button>
      </div>`
    : `<div class="ports-add"><span class="ports-add-label">Add an SSH host to forward its ports here.</span><button class="btn btn-sm" id="portsAddHost" type="button">Add SSH Host</button></div>`;
  pane.innerHTML = `<div class="ports-table" role="table" aria-label="Forwarded ports">
      <div class="ports-row ports-headrow" role="row"><span role="columnheader">Port</span><span role="columnheader">Forwarded address</span><span role="columnheader">Host</span><span role="columnheader">State</span><span></span></div>
      <div id="portsList" role="rowgroup"></div>
    </div>${add}`;
  renderPortsList();
  const addHost = $('#portsAddHost', pane);
  if (addHost) addHost.onclick = () => openSshSettings(true);
  const fwd = $<HTMLButtonElement>('#portForward', pane);
  if (!fwd) return;
  const val = (id: string) => $<HTMLInputElement>(`#${id}`, pane)?.value.trim() ?? '';
  fwd.onclick = () => {
    const remote = Number(val('portRemote'));
    // The local port is the remote one unless another is typed, the way it usually goes.
    const local = val('portLocal') ? Number(val('portLocal')) : remote;
    if ([local, remote].some(n => !Number.isInteger(n) || n < 1 || n > 65535)) { toast('Ports are whole numbers from 1 to 65535'); return; }
    fwd.disabled = true;
    background(api.ssh.forward(val('portHost'), local, remote).then(r => {
      fwd.disabled = false;
      if (r.error) { toastError(r.error); return; }
      if (r.tunnel && !sshTunnels.some(t => t.id === r.tunnel!.id)) sshTunnels = [...sshTunnels, r.tunnel];
      for (const id of ['portRemote', 'portLocal']) { const el = $<HTMLInputElement>(`#${id}`, pane); if (el) el.value = ''; }
      renderPortsList();
      renderRemoteButton();
    }, err => { fwd.disabled = false; toastError(errMsg(err)); }));
  };
  $$<HTMLInputElement>('.ports-add input', pane).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fwd.click(); } }));
}

function bindPortRows(root: HTMLElement): void {
  const byId = (v: string | undefined) => sshTunnels.find(t => t.id === Number(v));
  $$<HTMLElement>('[data-port-stop]', root).forEach(b => b.onclick = () => background(api.ssh.stopTunnel(Number(b.dataset.portStop)).then(list => {
    sshTunnels = list;
    renderPortsList();
    renderRemoteButton();
  })));
  $$<HTMLElement>('[data-port-key]', root).forEach(b => b.onclick = () => { openSshSettings(); setTimeout(() => openKeySetup(b.dataset.portKey ?? ''), 80); });
  $$<HTMLElement>('[data-port-pc]', root).forEach(b => b.onclick = () => openSshSettings());
  $$<HTMLElement>('[data-port-preview]', root).forEach(b => b.onclick = () => { const t = byId(b.dataset.portPreview); if (t) previewSshTunnel(t); });
  $$<HTMLElement>('[data-port-browser]', root).forEach(b => b.onclick = e => { e.preventDefault(); const t = byId(b.dataset.portBrowser); if (t) background(api.sys.openExternal(t.url)); });
}
renderPortsPane();
