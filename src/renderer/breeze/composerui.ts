/* ================= Composer: the one prompt-box layout every agent prompt shares ================= */
// Home, the Agents panel and each Agent board box draw the same box (breeze.html, board.ts):
//   [+] [access ▾] ……… [model ▾] [mic] (↑)
//   folder · Local · branch ……………………… usage limit ▭ 28%
// This file wires the buttons and fills the line under the box. Each composer registers once with wireComposer;
// refreshComposers redraws every line when what they show changes (branch, folder, access, the plan's usage).

interface Composer {
  box: HTMLElement;                          // the .composer-box
  meta: HTMLElement;                         // the .cmp-meta line under it
  surface?: Surface;                         // its chat surface; Home has none (it sends through the Agents panel, homeask.ts)
  agent?: () => string | null | undefined;   // the agent it sends to, whose plan usage the meter shows; the chosen agent by default
  folder?: () => string | null;              // the folder it sends to; the open project by default
  attach: (files: File[]) => void;
  skills?: boolean;                          // the "+" menu offers "/" skills (default on)
  send?: () => Promise<void>;                // sends what is in the prompt (a queued message goes out through it)
  tab?: () => AgentTabState | undefined;     // the chat it sends to; the surface's active tab by default
}
const composers: Composer[] = [];

const composerTab = (c: Composer) => (c.tab ? c.tab() : c.surface ? getActiveTab(c.surface) : undefined);
const composerOf = (s: Surface) => composers.find(c => c.surface === s);
const composerAgent = (c: Composer) => (c.agent ? c.agent() : selectedAgent()?.id ?? appState.agent);
const composerFolder = (c: Composer) => (c.folder ? c.folder() : rootInfo?.root ?? null);

// A composer sits at the bottom of its page, so its menus open upwards from the button.
function composerMenu(btn: HTMLElement, items: MenuItem[]): void {
  if (menuWasOpen(btn)) { closeMenu(); return; }
  closeMenu();
  btn.classList.add('open');
  const r = btn.getBoundingClientRect();
  popupMenu(r.left, r.top - 8, items, () => btn.classList.remove('open'), btn);
  const m = $('#menuRoot .menu');
  if (!m) return;
  m.classList.add('up');
  m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`;
  m.style.top = `${Math.max(8, r.top - m.offsetHeight - 6)}px`;
}

// Types `text` where the caret is, with a space before it when it would run into a word, as typing would.
function insertAtCaret(ta: HTMLTextAreaElement, text: string): void {
  ta.focus();
  const before = ta.value.slice(0, ta.selectionStart);
  const add = (before && !/\s$/.test(before) ? ' ' : '') + text;
  if (!document.execCommand('insertText', false, add)) {
    ta.setRangeText(add, ta.selectionStart, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

// An agent takes one to three seconds to start, so it starts while its message is typed (agent:ready in main). Asked
// once for each message (sending one clears `aheadFor`), again when another model or effort is picked (its chip), and
// each minute the typing goes on: main lets go of one that waits too long.
let aheadFor = '', aheadAt = 0;
function startAhead(c: Composer): void {
  const ta = $<HTMLTextAreaElement>('textarea', c.box);
  if (!ta.value.trim() || document.activeElement !== ta) return; // nothing typed, or a draft put back
  const agent = composerAgent(c), tab = composerTab(c), name = c.surface?.name, box = name && isBoardSurface(name) ? boxKeyOf(name) : undefined;
  const folder = (box && c.surface?.folder) || composerFolder(c);
  if (!agent || !folder || (tab && tabBusy(tab))) return;
  const opts = { agent, folder, session: tab?.sessions[agent] ?? null, chat: tab?.historyId, remote: appState.claudeRemote, ...(box ? { boxKey: box, ...boardPickOf(box, agent) } : {}) };
  const key = JSON.stringify([opts, c.box.querySelector('.prompt-model')?.textContent]);
  if (key === aheadFor && Date.now() - aheadAt < 60_000) return;
  aheadFor = key;
  aheadAt = Date.now();
  api.agent.ready(opts).catch(() => { /* only a head start: sending the message says what is wrong */ });
}

function wireComposer(c: Composer): void {
  composers.push(c);
  paintIcons(c.box);
  paintIcons(c.meta);
  const ta = $<HTMLTextAreaElement>('textarea', c.box);
  ta.addEventListener('input', () => startAhead(c));
  const plus = $<HTMLButtonElement>('.cmp-plus', c.box);
  const pick = $<HTMLInputElement>('.cmp-attach-pick', c.box);
  pick.onchange = () => {
    const files = [...(pick.files ?? [])];
    pick.value = ''; // picking the same file again still fires
    if (files.length) c.attach(files);
  };
  plus.onclick = () => {
    const items: MenuItem[] = [
      { label: 'Attach photos or files', icon: svgIcon('paperclip', 14), run: () => pick.click() },
      { label: 'Mention a file or agent', icon: svgIcon('atSign', 14), key: '@', run: () => insertAtCaret(ta, '@') },
    ];
    if (c.skills !== false) items.push({ label: 'Use a skill', icon: svgIcon('sparkles', 14), key: '/', run: () => insertAtCaret(ta, '/') });
    const s = c.surface;
    if (s) {
      items.push({ sep: true }, {
        label: 'Improve prompt', icon: svgIcon('pencil', 14),
        enabled: () => !!ta.value.trim() && !plus.classList.contains('busy'),
        run: () => void improvePrompt(s, plus),
      });
    }
    composerMenu(plus, items);
  };
  // The usage meter's arrow opens a bar for every plan window (the 5-hour one, the week's), not just the tightest.
  // The bar, the % and the arrow are one button, so the whole meter is the hitbox.
  const meterEl = $('.cmp-ctx', c.meta);
  meterEl.insertAdjacentHTML('beforebegin', `<button type="button" class="cmp-ctx-more hidden" aria-label="Show all usage limits" aria-haspopup="menu"></button>`);
  const more = $<HTMLButtonElement>('.cmp-ctx-more', c.meta);
  more.append(meterEl);
  more.insertAdjacentHTML('beforeend', svgIcon('chevronDown', 12));
  more.onclick = () => {
    const id = composerAgent(c);
    const wins = (id && agentUsage?.limits[id]) || [];
    if (!wins.length) return;
    composerMenu(more, [{ label: 'Usage limits', enabled: () => false }]);
    const m = $('#menuRoot .menu');
    if (!m || !more.classList.contains('open')) return; // the click closed it
    const name = appState.detect?.agents.find(a => a.id === id)?.name ?? 'Agent';
    m.classList.add('cmp-usage-menu');
    m.innerHTML = `<div class="cmp-usage-head">${esc(name)} usage</div>` + wins.map(w => {
      const pct = Math.max(0, Math.min(100, Math.round(w.used)));
      return `<div class="cmp-usage-row${pct >= 80 ? ' high' : ''}"><span class="lbl">${esc(w.label)}</span><span class="cmp-ctx-bar"><i data-w="${pct}"></i></span><span class="pct">${pct}%</span>${w.resetsAt ? `<small>resets ${esc(resetText(w.resetsAt))}</small>` : ''}</div>`;
    }).join('');
    // The CSP blocks inline style attributes; the fill's colour follows what's left (breeze.css).
    $$<HTMLElement>('.cmp-ctx-bar i', m).forEach(i => { i.style.width = `${i.dataset.w}%`; i.style.setProperty('--usage-left', String(100 - Number(i.dataset.w))); });
    const r = more.getBoundingClientRect();
    m.style.left = `${Math.max(8, Math.min(r.right - m.offsetWidth, innerWidth - m.offsetWidth - 8))}px`;
    dropMenu(m, r.bottom + 6, r.top - 6); // drops down under the meter, like the model card
  };
  const mic = $<HTMLButtonElement>('.cmp-mic', c.box);
  // Voice typing runs on the PC; where it can't (the browser build, non-Windows) the system's dictation still works.
  mic.hidden = true;
  setMic(mic, 'idle');
  api.dictate.status().then(s => { mic.hidden = !s.supported; }).catch(() => { /* stays hidden */ });
  mic.onclick = () => void toggleVoice(mic, ta);
  mic.onpointerleave = () => { if (!mic.classList.contains('busy')) mic.classList.remove('no-tip'); };
  mic.oncontextmenu = e => { e.preventDefault(); void pickMicrophone(mic); };
  // One made after start-up (a board box) paints at once; the first ones wait for git.js and settings.js to run.
  if (composersReady) paintComposer(c);
}
let composersReady = false;

/* ----- Voice typing -----
   Click the mic to talk, click again (or Enter / Escape) to stop. Main writes the recording out on this PC (dictate.ts)
   and the words land at the caret. The first click offers the download of the speech model (1.4 GB, once). */
interface VoiceTake { mic: HTMLButtonElement; ta: HTMLTextAreaElement; texts: string[]; stop: () => Promise<void>; cancel: () => void }
let voice: VoiceTake | null = null;
let voiceOpening = false; // a second click before the microphone is open would start a second recording
const VOICE_RATE = 16000;

async function toggleVoice(mic: HTMLButtonElement, ta: HTMLTextAreaElement): Promise<void> {
  if (voiceOpening || mic.classList.contains('busy')) return;
  if (voice) { const same = voice.mic === mic; await finishVoice(); if (same) return; }
  voiceOpening = true;
  try {
    const s = await api.dictate.status();
    if (!s.ready) { installVoice(mic); return; }
    voice = await startVoice(mic, ta);
  } catch (e) { setMic(mic, 'idle'); toastError(voiceError(e)); } finally { voiceOpening = false; }
}

function setMic(mic: HTMLButtonElement, state: 'idle' | 'recording' | 'busy'): void {
  // Done talking: no tip until the pointer has left. The spinner coming and going under it would count as a new hover.
  if (state !== 'recording' && mic.classList.contains('recording')) mic.classList.add('no-tip');
  if (state === 'idle' && !mic.matches(':hover')) mic.classList.remove('no-tip');
  mic.classList.toggle('recording', state === 'recording');
  mic.classList.toggle('busy', state === 'busy');
  mic.setAttribute('aria-pressed', String(state === 'recording'));
  mic.setAttribute('aria-busy', String(state === 'busy'));
  mic.removeAttribute('title'); // else the system's own tip shows it
  mic.dataset.tooltip = state === 'recording' ? 'Stop and type it (Enter)' : 'Voice typing (right-click to choose a microphone)';
}

// Asks first: 1.4 GB is a lot on some connections. The dialog counts it up, and can be closed meanwhile. A download that
// broke off goes on from where it stopped.
function installVoice(mic: HTMLButtonElement): void {
  openModal(`<h3>Set up voice typing?</h3>
    <p class="sub">Breeze writes down what you say, on this PC: your voice never leaves it. That takes a one-time <b>1.4 GB</b> download, and 1.5 GB of memory while you use it.</p>
    <div class="row end"><button class="btn" data-close>Close</button><button class="btn btn-primary" id="voiceGet">Download</button></div>`, m => {
    const get = $<HTMLButtonElement>('#voiceGet', m);
    get.onclick = async () => {
      const show = (text: string) => { get.textContent = text; mic.dataset.tooltip = `Voice typing: ${text}`; };
      get.disabled = true;
      setMic(mic, 'busy');
      show('Downloading…');
      $('.sub', m).textContent = 'You can close this and keep working. The mic is ready once the download is done.';
      const off = api.dictate.onProgress(p => show(`Downloading… ${Math.floor((p.done / p.total) * 100)}%`));
      try {
        await api.dictate.install();
        if (m.isConnected) closeModal();
        toast('Voice typing is ready. Click the mic and talk.');
      } catch (e) {
        get.disabled = false;
        get.textContent = 'Try again';
        toastError(voiceError(e));
      } finally { off(); setMic(mic, 'idle'); }
    };
  });
}

// The microphone the person chose (right-click the mic); empty is the system's default.
const MIC_KEY = 'breeze.micId';
async function pickMicrophone(btn: HTMLButtonElement): Promise<void> {
  if (menuWasOpen(btn)) { closeMenu(); return; }
  let devices: MediaDeviceInfo[] = [];
  try {
    const list = async () => (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
    devices = await list();
    // Names stay blank until the page has been let into a microphone once.
    if (devices.length && !devices.some(d => d.label)) {
      (await navigator.mediaDevices.getUserMedia({ audio: true })).getTracks().forEach(t => t.stop());
      devices = await list();
    }
  } catch (e) { toastError(voiceError(e)); return; }
  if (!devices.length) { toast('No microphone found.'); return; }
  const chosen = store.get<string>(MIC_KEY, '');
  const set = (id: string) => store.set(MIC_KEY, id);
  const known = devices.some(d => d.deviceId === chosen);
  composerMenu(btn, [
    { label: 'System default', checked: () => !known, run: () => set('') },
    { sep: true },
    ...devices.map((d, i) => ({ label: d.label || `Microphone ${i + 1}`, checked: () => d.deviceId === chosen, run: () => set(d.deviceId) })),
  ]);
}

async function startVoice(mic: HTMLButtonElement, ta: HTMLTextAreaElement): Promise<VoiceTake> {
  // The microphone as it is: the model makes fewer mistakes without the browser's echo, noise and volume clean-up.
  const audio: MediaTrackConstraints = { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false };
  const wanted = store.get<string>(MIC_KEY, '');
  // A microphone that was unplugged since it was chosen falls back to the default.
  const stream = await (wanted ? navigator.mediaDevices.getUserMedia({ audio: { ...audio, deviceId: { exact: wanted } } }).catch(() => null) : Promise.resolve(null))
    ?? await navigator.mediaDevices.getUserMedia({ audio });
  void api.dictate.warm();
  // The recorder runs beside the page, so nothing is lost while the page is busy.
  const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=pcm' });
  const stopped = new Promise(r => { rec.onstop = r; });
  const parts: Blob[] = [], PART_MS = 4000;
  const soFar = async (): Promise<Float32Array> => {
    const a = await new OfflineAudioContext(1, 1, VOICE_RATE).decodeAudioData(await new Blob(parts).arrayBuffer());
    const x = a.getChannelData(0);
    if (a.numberOfChannels > 1) a.getChannelData(1).forEach((v, i) => { x[i] = (x[i] + v) / 2; });
    return x;
  };
  // A long recording is written out while it is made, so stopping only waits for the end of it: each stretch gives the text
  // up to its last finished sentence, and the rest goes along with the next one.
  // shortcut: each stretch decodes the recording from its start, a tenth of a second per minute; fine up to an hour or so.
  const texts: string[] = [];
  let sent = 0, work: Promise<void> = Promise.resolve();
  const writeOut = (end: boolean): Promise<void> => work = work.catch(() => { /* tried again now */ }).then(async () => {
    if (!end && parts.length * PART_MS / 1000 - sent / VOICE_RATE < STRETCH_S) return;
    const x = await soFar();
    if (end && x.length < VOICE_RATE * .6) return; // a stray click, not speech
    const { text, ms } = await api.dictate.transcribe(x.slice(sent), !end);
    texts.push(text);
    sent += Math.round(ms * VOICE_RATE / 1000);
  });
  rec.ondataavailable = e => { parts.push(e.data); writeOut(false).catch(() => { /* the next part tries again */ }); };
  rec.start(PART_MS);
  const ctx = new AudioContext({ sampleRate: VOICE_RATE });
  const src = ctx.createMediaStreamSource(stream);
  const stopWave = showWave(mic, ta, ctx, src);
  const close = () => {
    stopWave();
    src.disconnect();
    stream.getTracks().forEach(t => t.stop());
    void ctx.close();
    document.removeEventListener('keydown', keys, true);
  };
  // Enter stops and types it; Escape throws it away. Both are kept from the prompt, so Enter doesn't send.
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { voice?.cancel(); voice = null; } else void finishVoice();
  };
  document.addEventListener('keydown', keys, true);
  setMic(mic, 'recording');
  ta.focus();
  return {
    mic, ta, texts,
    stop: async () => {
      await new Promise(r => setTimeout(r, 250)); // people stop while still on the last word
      rec.ondataavailable = e => { parts.push(e.data); }; // the last part starts no stretch of its own
      if (rec.state !== 'inactive') rec.stop();
      await stopped;
      close();
      await writeOut(true);
    },
    cancel: () => { rec.ondataavailable = null; close(); setMic(mic, 'idle'); },
  };
}

const STRETCH_S = 28; // seconds; the model takes in up to 35 at a time

/* While the mic listens, a live waveform takes the row's middle (in place of the model chip) and the prompt says
   "Listening…": the newest level enters at the right, older ones scroll left, silence is a dotted line. */
function showWave(mic: HTMLButtonElement, ta: HTMLTextAreaElement, ctx: AudioContext, src: MediaStreamAudioSourceNode): () => void {
  const row = mic.closest<HTMLElement>('.cmp-row')!;
  const cv = document.createElement('canvas');
  cv.className = 'cmp-wave';
  cv.setAttribute('aria-hidden', 'true');
  row.insertBefore(cv, row.querySelector('.flex-1'));
  const placeholder = ta.placeholder;
  ta.placeholder = 'Listening…';
  const an = ctx.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const STEP = 5, BAR_MS = 70; // px and ms per bar
  const levels: number[] = [];
  let last = 0, raf = 0, level = 0;
  const color = getComputedStyle(cv).color;
  const draw = (t: number) => {
    raf = requestAnimationFrame(draw);
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    const now = Math.min(1, (sum / buf.length) ** .25 * 2); // the root of the level, so that a quiet microphone shows too
    // Rises fast, falls slowly, so bars don't flicker between frames.
    level += (now - level) * (now > level ? 0.5 : 0.12);
    if (!last) last = t;
    while (t - last >= BAR_MS) { levels.push(level); last += BAR_MS; }
    const dpr = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = color;
    const n = Math.floor(w / STEP) + 1;
    if (levels.length > n) levels.splice(0, levels.length - n);
    // The whole row glides left between bars instead of jumping a bar at a time.
    const shift = ((t - last) / BAR_MS) * STEP;
    for (let i = 0; i < n; i++) {
      const lv = levels[levels.length - n + i] ?? 0;
      const x = i * STEP + 1 - shift;
      if (x < 0) continue;
      const bh = Math.max(1.5, lv * (h - 4));
      g.beginPath();
      g.roundRect(x, (h - bh) / 2, 1.5, bh, 0.75);
      g.fill();
    }
  };
  raf = requestAnimationFrame(draw);
  return () => { cancelAnimationFrame(raf); an.disconnect(); cv.remove(); ta.placeholder = placeholder; };
}

async function finishVoice(): Promise<void> {
  const take = voice;
  if (!take) return;
  voice = null;
  setMic(take.mic, 'busy');
  try {
    await take.stop();
    if (take.texts.length && !take.texts.some(Boolean)) toast('Didn’t catch that. Try again a little closer to the mic.');
  } catch (e) { toastError(voiceError(e)); } finally {
    const text = take.texts.filter(Boolean).join(' '); // what was written out is typed, also when the end of it failed
    if (text) insertAtCaret(take.ta, text);
    setMic(take.mic, 'idle');
    take.ta.focus();
  }
}

function voiceError(e: unknown): string {
  const name = (e as { name?: string })?.name;
  if (name === 'NotAllowedError') return 'Breeze can’t use the microphone. Allow it in Windows Settings › Privacy › Microphone.';
  if (name === 'NotFoundError') return 'No microphone found.';
  return errMsg(e);
}

/* ----- A second message while the agent works -----
   Enter adds it to the task the agent is on (Claude Code takes it mid-task; agent:steer in main). Ctrl+Enter, or an
   agent that can't take one mid-task, queues it instead: it waits above the prompt and goes out as the next message
   when the agent finishes. Stop keeps the queue; the next finish sends it. */
interface QueuedMsg { text: string; attachments: AgentAttachment[] }

// The prompt's Enter: true when it was handled here (the agent is working); false sends it the usual way.
function submitWhileBusy(s: Surface, tab: AgentTabState, queueIt: boolean, busy = tabBusy(tab)): boolean {
  if (!busy) return false;
  const text = s.prompt.value.trim();
  const attachments = [...(attachmentsMap[s.name] || [])];
  if (!text && !attachments.length) return true;
  s.prompt.value = '';
  s.prompt.dispatchEvent(new Event('input', { bubbles: true }));
  attachmentsMap[s.name] = [];
  renderAttachments(s);
  tab.promptDraft = '';
  tab.attachments = [];
  const msg: QueuedMsg = { text, attachments };
  if (queueIt || !(tab.runId && tab.runId > 0)) { enqueueMsg(tab, msg); return true; }
  const body = withAttachments(attachmentHeaders(attachments), text);
  background(api.agent.steer(tab.runId, body).then(ok => {
    if (!ok) {
      enqueueMsg(tab, msg);
      // Claude refuses one only once its turn is over; the others never take one mid-task.
      const id = tab.run?.agent ?? tab.agentId;
      const who = appState.detect?.agents.find(a => a.id === id)?.name ?? 'This agent';
      toast(id === 'claude' ? `${who} is wrapping up, so your message is queued as the next one` : `${who} can’t take a message mid-task, so it’s queued for when it finishes`);
      return;
    }
    sfx.play('send');
    userMsg(text, attachments, tab);
    const last = tab.panel.querySelectorAll('.msg.user');
    last[last.length - 1]?.classList.add('steered');
  }));
  return true;
}

function enqueueMsg(tab: AgentTabState, m: QueuedMsg): void {
  (tab.queue ??= []).push(m);
  renderQueue(tab);
}

// The queued messages, above the prompt of the chat they belong to: each can come back to the prompt or go.
function renderQueue(tab: AgentTabState): void {
  const s = SURFACES[tab.surfaceName];
  const c = s && composerOf(s);
  if (!c || composerTab(c) !== tab) return;
  let strip = c.box.querySelector<HTMLElement>('.cmp-queue');
  const list = tab.queue ?? [];
  if (!list.length) { strip?.remove(); return; }
  if (!strip) {
    strip = document.createElement('div');
    strip.className = 'cmp-queue';
    strip.setAttribute('aria-label', 'Queued messages');
    c.box.prepend(strip);
    strip.addEventListener('click', e => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-q]');
      const t = composerTab(c);
      if (!btn || !t?.queue) return;
      const i = Number(btn.dataset.i);
      const [m] = t.queue.splice(i, 1);
      if (m && btn.dataset.q === 'edit') {
        // Back in the prompt, after anything typed there already.
        s.prompt.value = [s.prompt.value.trim(), m.text].filter(Boolean).join('\n');
        s.prompt.dispatchEvent(new Event('input', { bubbles: true }));
        attachmentsMap[s.name] = [...(attachmentsMap[s.name] || []), ...m.attachments];
        renderAttachments(s);
        s.prompt.focus();
      }
      renderQueue(t);
    });
  }
  strip.innerHTML = `<div class="cmp-queue-head">${svgIcon('clock', 12)}<span>Queued · sends when the agent finishes</span></div>`
    + list.map((m, i) => `<div class="cmp-queue-item"><span class="cmp-queue-text">${esc(m.text || m.attachments.map(a => a.name).join(', '))}</span>`
      + (m.attachments.length ? `<span class="cmp-queue-att">${svgIcon('paperclip', 11)}${m.attachments.length}</span>` : '')
      + `<button type="button" class="icon-btn" data-q="edit" data-i="${i}" title="Edit: move it back to the prompt" aria-label="Edit queued message">${svgIcon('pencil', 12)}</button>`
      + `<button type="button" class="icon-btn" data-q="drop" data-i="${i}" title="Remove from the queue" aria-label="Remove queued message">${svgIcon('x', 12)}</button></div>`).join('');
}

// The next queued message goes out once the chat is free and on screen where it can be sent. Whatever is being typed
// in the prompt meanwhile stays there.
let flushing = false;
async function flushQueue(tab: AgentTabState): Promise<void> {
  const s = SURFACES[tab.surfaceName];
  const c = s && composerOf(s);
  if (flushing || !c?.send || !tab.queue?.length || tabBusy(tab) || composerTab(c) !== tab) return;
  if (!s.name.startsWith('board:') && s !== surface) return; // sendPrompt sends from the surface on screen
  flushing = true;
  const m = tab.queue.shift()!;
  renderQueue(tab);
  const draft = s.prompt.value, draftAtt = attachmentsMap[s.name] || [];
  s.prompt.value = m.text;
  attachmentsMap[s.name] = m.attachments;
  try { await c.send(); } finally { flushing = false; }
  // A send empties the prompt. Still there (no agent picked, say): it goes back to the front of the queue.
  if (s.prompt.value === m.text && (m.text || m.attachments.length)) { tab.queue.unshift(m); renderQueue(tab); }
  s.prompt.value = draft;
  attachmentsMap[s.name] = draftAtt;
  renderAttachments(s);
  s.prompt.dispatchEvent(new Event('input', { bubbles: true }));
}

// Its line's parts come and go and change their words as a morph (ui.ts), once ui.js has loaded: an early repaint
// (an answer arriving while the page still loads) just sets them.
const cmpShow = (el: HTMLElement, on: boolean) => composersReady ? morphShow(el, on) : el.classList.toggle('hidden', !on);
const cmpText = (el: HTMLElement, text: string) => { if (composersReady) swapText(el, text); else el.textContent = text; };
function paintComposer(c: Composer): void {
  // Folder: a composer that owns its folder chip (Home) names it itself.
  const dir = composerFolder(c);
  const name = c.meta.querySelector<HTMLElement>('.cmp-folder-name');
  if (name) {
    const text = rootInfo ? rootInfo.name : 'No folder';
    cmpText(name, text);
    name.parentElement!.title = rootInfo ? `Agents work in ${rootInfo.root}` : 'No folder open';
  }

  // Branch: the open project's, so only where this composer sends to that project.
  const br = $('.cmp-branch', c.meta);
  const showBranch = !!rootInfo && !!gitState.repo && dir === rootInfo.root;
  if (showBranch) {
    const b = gitState.branch || 'main';
    cmpText($('.cmp-branch-name', br), b);
    br.title = `On branch ${b}`;
  }
  cmpShow(br, showBranch);

  // Usage: how much of its plan's limit the agent has used. Claude shows its 5-hour window; other agents show their
  // tightest window (the arrow lists every one). Hidden for an agent with no plan limit (a local model, an API key).
  const meter = $('.cmp-ctx', c.meta);
  const id = composerAgent(c);
  const wins = (id && agentUsage?.limits[id]) || [];
  cmpShow(meter, !!wins.length);
  cmpShow($('.cmp-ctx-more', c.meta), !!wins.length);
  if (wins.length) {
    const tight = (id === 'claude' && wins.find(w => w.label === '5-hour')) || wins.reduce((a, w) => (w.used > a.used ? w : a));
    const pct = Math.max(0, Math.min(100, Math.round(tight.used)));
    const fill = $<HTMLElement>('.cmp-ctx-bar i', meter);
    fill.style.width = `${pct}%`;
    fill.style.setProperty('--usage-left', String(100 - pct));
    cmpText($('.cmp-ctx-lbl', meter), `${tight.label} limit`);
    cmpText($('.cmp-ctx-pct', meter), `${pct}%`);
    meter.setAttribute('aria-valuenow', String(pct));
    const name = appState.detect?.agents.find(a => a.id === id)?.name ?? 'This agent';
    meter.title = `${name} usage limit used\n` + wins.map(w => `${w.label}: ${Math.round(w.used)}% used${w.resetsAt ? ` · resets ${resetText(w.resetsAt)}` : ''}`).join('\n');
    meter.classList.toggle('high', pct >= 80);
  }
}

function refreshComposers(): void {
  for (let i = composers.length - 1; i >= 0; i--) {
    const c = composers[i];
    // A hidden page's composer is still in the page and repaints. A closed board box's has left it: gone for good,
    // unless its agent is still working out of sight (board.ts parkedBoxes), whose queue goes out through it.
    if (!c.box.isConnected && !parkedTab(composerTab(c))) { composers.splice(i, 1); continue; }
    paintComposer(c);
  }
  if (typeof renderHomeLimits === 'function') renderHomeLimits(); // the same numbers, for every agent
}

// The Agents panel; each board box registers in board.ts.
{
  const s = SURFACES.ide;
  const box = s.prompt.closest<HTMLElement>('.composer-box')!;
  wireComposer({ box, meta: box.parentElement!.querySelector<HTMLElement>('.cmp-meta')!, surface: s, send: () => sendPrompt(), attach: files => background(attachFilesToAgent(files, s)) });
}
// After every script has run (git.js and settings.js own what the line shows).
// Plan usage, fetched when the app starts, after each run, and when the window comes back (at most every 30 s).
let composerUsageAt = 0;
function refreshComposerUsage(force = false): void {
  if (!force && Date.now() - composerUsageAt < 30_000) return;
  composerUsageAt = Date.now();
  background(api.agent.usage().then(u => { agentUsage = u; refreshComposers(); }));
}
window.addEventListener('focus', () => refreshComposerUsage());
document.addEventListener('DOMContentLoaded', () => { composersReady = true; refreshComposers(); refreshComposerUsage(true); });
