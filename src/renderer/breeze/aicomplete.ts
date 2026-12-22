/* ================= AI code suggestions ================= */
// Grey ghost text after the caret, as GitHub Copilot draws it in VS Code: a short pause in typing asks for the rest of
// the line (or a few lines), Tab puts it in, and typing, Esc, a click or leaving the editor drops it.
// GitHub Copilot answers when it is installed: through its language server (main/copilotls.ts, the one VS Code uses,
// under a second) once signed in there, else through a one-shot Copilot CLI run (seconds). Without Copilot the default
// agent answers. Settings → Agents can pick another agent and its model (aiPrefs). The prompt and the clean-up of a
// reply live in aicompletecore.ts.

interface AiCompletePrefs { on: boolean; agent: string; models: Record<string, string> } // agent 'auto': Copilot, else the default agent
const AI_COMPLETE_KEY = 'breeze.aiComplete';
const AI_DELAY = 600;    // ms of no typing before asking an agent (a CLI run)
const AI_DELAY_LS = 250; // and before asking one that answers in about a second (aiAgentFast)
// Agents that answer a suggestion in about a second: Copilot's language server, Claude Code's warm process (main/
// claudewarm.ts) and the API agents. The rest start a CLI for each one, which takes seconds.
function aiAgentFast(a: DetectedAgent | null): boolean {
  if (!a) return false;
  if (a.id === 'copilot') return copilotLsReady();
  return a.id === 'claude' || !!a.api;
}
let aiPrefs: AiCompletePrefs = (() => {
  const s = store.get<Partial<AiCompletePrefs>>(AI_COMPLETE_KEY, {}) ?? {};
  return { on: s.on ?? true, agent: typeof s.agent === 'string' && s.agent ? s.agent : 'auto', models: s.models && typeof s.models === 'object' ? s.models : {} };
})();
function setAiComplete(p: Partial<AiCompletePrefs>): void {
  aiPrefs = { ...aiPrefs, ...p };
  store.set(AI_COMPLETE_KEY, aiPrefs);
  if (!aiPrefs.on) dropAiHint();
}

/* ----- GitHub Copilot's language server: sign-in state ----- */
// Null until first asked (asking starts the server, so only once Copilot is the agent and something needs it).
let copilotAuth: { installed: boolean; status: string; user?: string } | null = null;
let copilotAuthAsk: Promise<void> | null = null;
let copilotSignInCode = ''; // the device code while a sign-in waits on GitHub
const copilotLsReady = () => !!copilotAuth?.installed && copilotAuth.status === 'OK';
function refreshCopilotAuth(): Promise<void> {
  copilotAuthAsk ??= api.agent.copilotStatus()
    .then(a => { copilotAuth = a; if (copilotLsReady()) void api.agent.copilotSetModel(aiPrefs.models['copilot:ls'] ?? ''); })
    .catch(() => { copilotAuth = { installed: false, status: 'Error' }; })
    .finally(() => { copilotAuthAsk = null; });
  return copilotAuthAsk;
}
api.agent.onCopilotAuth(a => {
  const was = copilotLsReady();
  copilotAuth = { installed: true, ...a };
  copilotSignInCode = '';
  if (copilotLsReady() && !was) {
    void api.agent.copilotSetModel(aiPrefs.models['copilot:ls'] ?? '');
    toast(`Signed in to GitHub Copilot${a.user ? ` as ${a.user}` : ''}. Code suggestions now come from its fast server.`);
  }
  refreshSettings();
});
async function copilotSignIn(): Promise<void> {
  let r: Awaited<ReturnType<typeof api.agent.copilotSignIn>>;
  try { r = await api.agent.copilotSignIn(); } catch (err) { toastError(`Couldn’t start the GitHub sign-in: ${errMsg(err)}`); return; }
  if (r.status === 'AlreadySignedIn' || r.status === 'OK') {
    copilotAuth = { installed: true, status: 'OK', user: r.user };
    refreshSettings();
    return;
  }
  if (!r.userCode || !r.verificationUri || !/^https:\/\/github\.com\//.test(r.verificationUri)) { toast('GitHub didn’t give a sign-in code. Try again.'); return; }
  copilotSignInCode = r.userCode;
  refreshSettings();
  await navigator.clipboard.writeText(r.userCode).catch(() => undefined);
  toast(`Code ${r.userCode} copied. Paste it on the GitHub page that opened to sign in to Copilot.`);
  void api.sys.openExternal(r.verificationUri);
}

// The agent that answers: the one picked in Settings when it is installed, else GitHub Copilot, else the default agent.
function aiCompleteAgent(): DetectedAgent | null {
  const found = (id: string | null | undefined) => appState.detect?.agents.find(a => a.id === id && a.found) ?? null;
  if (aiPrefs.agent !== 'auto') { const a = found(aiPrefs.agent); if (a) return a; }
  return found('copilot') ?? found(appState.agent) ?? currentActiveAgent();
}
// Copilot's language server has its own completion models, apart from the CLI's: each keeps its own pick.
const aiModelKey = (a: DetectedAgent) => a.id === 'copilot' && copilotLsReady() ? 'copilot:ls' : a.id;
// The model picked for the agent in Settings; else Copilot's own pick (auto), or the agent's quickest model.
function aiCompleteModel(a: DetectedAgent): string | undefined {
  const picked = aiPrefs.models[aiModelKey(a)];
  if (picked) return picked;
  return a.id === 'copilot' ? undefined : lowestModelFor(a).model;
}

let aiTimer = 0;
let aiSeq = 0; // the newest request; an older answer is dropped
let aiInFlight = 0; // requests still waiting on an answer: the editor shows a thinking mark meanwhile
let aiAgain: { b: EditorBuffer; ta: CodeSurface } | null = null; // asked for while one was running (not Copilot)
const aiToldModel = new Set<string>(); // agent:model pairs already reported as unavailable
// The ghost: `text` goes in at `pos` and replaces up to `end`; `command` tells Copilot's server it was taken. `tail`:
// closing brackets and the like after the caret (`println!(|)`), which the suggestion goes in front of. `shown`: what
// the ghost element holds, to tell whether something else has drawn over it since.
let aiHint: { ta: CodeSurface; pos: number; end: number; value: string; text: string; tail: string; shown: string; command?: unknown } | null = null;
// What may follow the caret on its line for a suggestion to show: nothing, or only closing brackets, quotes and the like,
// which the editor puts in on its own (Rust's `println!()`, `vec![]`).
const AI_CLOSERS = /^[\s)\]}>"'`;,]*$/;

// With the word list open, a suggestion shows only when it goes on from the word picked there (the list's own ghost),
// as in VS Code: Tab then puts the word in, and the rest of the suggestion stays (typing through it, aiCompleteSoon).
function aiFitsWordList(text: string): boolean {
  return !suggest || !!aiHint || text.startsWith(editorGhost.textContent ?? '');
}
function aiHintLive(ta: CodeSurface): boolean {
  const h = aiHint;
  return !!h && h.ta === ta && editorGhost.textContent === h.shown && ta.value === h.value && ta.selectionStart === h.pos && ta.selectionEnd === h.pos;
}
// With closers after the caret the ghost can't sit on top of them. Like VS Code, the suggestion goes into the line and
// pushes them right: a copy of the line (its syntax colours and all) with the ghost text at the caret is drawn over the
// real one, which is hidden meanwhile (.ai-inline). Null when the drawn line isn't plain text to copy.
function aiInlineLineHtml(ta: CodeSurface, pos: number, end: number, ghost: string): string | null {
  if (ta !== activeText()?.ta) return null;
  const row = hlInner.querySelector<HTMLElement>('.ln.cur-line');
  if (!row) return null;
  const v = ta.value, ls = lineStart(v, pos), le = v.indexOf('\n', pos);
  const copy = row.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.diag-msg, .type-hint, .fold-chip').forEach(e => e.remove());
  if (copy.textContent !== v.slice(ls, le < 0 ? undefined : le)) return null;
  let left = pos - ls;
  const walk = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null) {
    if (left <= n.length) {
      const rest = n.splitText(left);
      const g = document.createElement('span');
      g.className = 'ai-ghost-text';
      g.textContent = ghost;
      rest.parentNode!.insertBefore(g, rest);
      // Characters the suggestion replaces (closers it writes itself) are left out of the copy.
      let cut = end - pos;
      walk.currentNode = rest;
      for (let m: Text | null = rest; m && cut > 0; m = walk.nextNode() as Text | null) {
        const k = Math.min(cut, m.length);
        m.deleteData(0, k);
        cut -= k;
      }
      return copy.innerHTML;
    }
    left -= n.length;
  }
  return null;
}
function clearAiInline(): void {
  editorGhost.classList.remove('ai-inline');
  $('#editor').classList.remove('ai-inline');
}
function showAiHint(h: NonNullable<typeof aiHint>): void {
  clearAiInline();
  const ghost = aiGhostText(h.text);
  const html = h.tail ? aiInlineLineHtml(h.ta, h.pos, h.end, ghost) : null;
  if (html != null) {
    editorGhost.innerHTML = html;
    editorGhost.classList.add('ai-inline');
    $('#editor').classList.add('ai-inline');
  } else editorGhost.textContent = ghost;
  h.shown = editorGhost.textContent ?? '';
  aiHint = h;
  // A half-written line is usually a syntax error; its message would sit under the ghost text (as with the word list).
  $('#editor').classList.add('suggesting');
  placeAiHint();
}
function placeAiHint(): void {
  const h = aiHint;
  if (!h || !aiHintLive(h.ta)) return;
  const v = h.ta.value, ls = lineStart(v, h.pos), r = h.ta.getBoundingClientRect();
  const col = editorGhost.classList.contains('ai-inline') ? 0 : visualCol(v.slice(ls, h.pos), h.pos - ls); // a whole line starts at its start
  editorGhost.style.translate = '';
  editorGhost.style.left = `${r.left + 4 + col * measureChar() - h.ta.scrollLeft}px`;
  editorGhost.style.top = `${r.top + 10 + h.ta.folds.row(lineAt(v, h.pos)) * LINE_H - h.ta.scrollTop}px`;
}
// Stops a request on its way and takes the ghost away, if it is ours.
function dropAiHint(): void {
  aiSeq++;
  clearTimeout(aiTimer);
  if (aiHint) {
    if (editorGhost.textContent === aiHint.shown) {
      editorGhost.textContent = '';
      if (!suggest) $('#editor').classList.remove('suggesting'); // the line's error message shows again
    }
    clearAiInline(); // the real line shows again, whatever has drawn into the ghost since
  }
  aiHint = null;
}
// Called after every edit: keeps the ghost while the user types what it says, else asks again once typing pauses.
function aiCompleteSoon(b: EditorBuffer): void {
  const prev = aiHint;
  dropAiHint();
  if (!aiPrefs.on || !b.ta) return;
  const ta = b.ta, seq = aiSeq;
  if (prev && prev.ta === ta && ta.selectionStart === ta.selectionEnd) {
    const next = aiTypeThrough(prev.value, prev, ta.value, ta.selectionStart);
    if (next) {
      const v = ta.value, nl = v.indexOf('\n', next.pos);
      const rest = v.slice(next.pos, nl < 0 ? undefined : nl);
      // After the editor has drawn the line as it is now: the inline ghost copies it (aiInlineLineHtml).
      requestAnimationFrame(() => {
        if (seq !== aiSeq || ta.value !== v || ta.selectionStart !== next.pos || !aiFitsWordList(next.text)) return;
        showAiHint({ ...prev, ...next, value: v, tail: rest.trim() ? rest : '', shown: '' });
      });
      return;
    }
  }
  aiWarm();
  aiTimer = window.setTimeout(() => { void aiComplete(b, ta, seq, false); }, aiAgentFast(aiCompleteAgent()) ? AI_DELAY_LS : AI_DELAY);
}
// Starts the agent's suggestion process ahead of the first suggestion (Claude Code takes two or three seconds to start).
// Main does nothing when the process is already up for that model and folder; this only keeps it to one call in ten
// seconds while typing.
let aiWarmedAt = 0;
function aiWarm(): void {
  const a = aiCompleteAgent();
  if (!a || a.id !== 'claude' || Date.now() - aiWarmedAt < 10000) return;
  aiWarmedAt = Date.now();
  void api.agent.warm({ agent: a.id, model: aiCompleteModel(a) }).catch(() => { aiWarmedAt = 0; });
}
// Suggestions already had for a spot (aiCacheKey), by agent and model.
const aiCache = new AiCache<{ text: string; skip: number; command?: unknown }>();
// Alt+\ asks right away, even with the word list open (it closes).
function aiCompleteNow(b: EditorBuffer): void {
  dropAiHint();
  if (!b.ta) return;
  hideSuggest();
  void aiComplete(b, b.ta, aiSeq, true);
}

async function aiComplete(b: EditorBuffer, ta: CodeSurface, seq: number, force: boolean): Promise<void> {
  const stillHere = () => seq === aiSeq && ta === b.ta && document.activeElement === ta.input && ta.selectionStart === ta.selectionEnd;
  if (!stillHere() || ta.multi) return;
  if (!force && lineHintLive(ta)) return; // the next-line hint has the spot
  const v = ta.value, pos = ta.selectionStart;
  if (!v.trim()) return;
  // Only where nothing follows on the line but closers (AI_CLOSERS), which the suggestion goes in front of.
  const le = v.indexOf('\n', pos);
  const lineRest = v.slice(pos, le < 0 ? undefined : le);
  if (!AI_CLOSERS.test(lineRest)) return;
  const tail = lineRest.trim() ? lineRest : '';
  const agent = aiCompleteAgent();
  if (!agent) { if (force) toast('No AI agent is installed for code suggestions'); return; }
  if (agent.id === 'copilot' && !copilotAuth) { await refreshCopilotAuth(); if (!stillHere() || ta.value !== v) return; }
  const viaLs = agent.id === 'copilot' && copilotLsReady();
  const model = aiCompleteModel(agent);
  // The same spot as before (backspaced and typed again, undo): the answer it had, at once.
  const cacheKey = `${aiModelKey(agent)}:${model ?? ''}\n${aiCacheKey(b.path, v, pos)}`;
  const cached = aiCache.get(cacheKey);
  if (cached) { showAiHint({ ta, pos, end: pos + cached.skip, value: v, text: cached.text, tail, shown: '', command: cached.command }); return; }
  // Copilot's older request is stopped (in main, or by its server); other agents can't be, so they get one at a time:
  // a pause while one runs asks again once it answers.
  if (aiInFlight && agent.id !== 'copilot') { aiAgain = { b, ta }; return; }
  const { before, after } = aiCompleteContext(v, pos);
  aiInFlight++;
  $('#editor').classList.add('ai-thinking');
  let hint: { text: string; end: number; command?: unknown } | null = null;
  try {
    if (viaLs) {
      const r = await api.agent.copilotInline({
        path: b.path, text: v, line: lineAt(v, pos), character: pos - lineStart(v, pos),
        tabSize: INDENT.length, insertSpaces: true, automatic: !force, // the editor indents with spaces (INDENT)
      });
      const at = r && aiFromRange(v, pos, aiOffsetAt(v, r.start.line, r.start.character), aiOffsetAt(v, r.end.line, r.end.character), r.text);
      hint = at ? { ...at, command: r!.command } : null;
    } else {
      const prompt = aiCompletePrompt({ path: b.path, lang: langOf(b.path)[1], before, after });
      const ask = async (p: string) => String(await api.agent.complete({ agent: agent.id, prompt: p, model }) ?? '');
      let reply = await ask(prompt);
      // Cleaned up, prose dropped, and joined with the closers after the caret the way that keeps the line valid.
      hint = aiSuggestion(v, pos, reply, aiLangKind(b.path));
      // Now and then the model talks about the code instead (one reply in sixty): asked once more, firmly.
      if (!hint && aiLooksLikeProse(reply) && stillHere() && ta.value === v) {
        reply = await ask(`${prompt}\n\nReply with the code to insert only. No sentences, even if you are unsure.`);
        hint = aiSuggestion(v, pos, reply, aiLangKind(b.path));
      }
    }
  } catch (err) {
    const why = errMsg(err) || 'no answer';
    // A model the plan doesn't include fails every time: said once, not on every pause.
    const key = `${aiModelKey(agent)}:${model ?? ''}`;
    if (/not available|not supported|unknown model|invalid model/i.test(why) && !aiToldModel.has(key)) {
      aiToldModel.add(key);
      toast(`${model ?? 'This model'} isn’t available for ${agent.name}. Pick another model in Settings → Agents → AI code suggestions.`);
    } else if (force && seq === aiSeq) toastError(`${agent.name} couldn’t suggest code: ${why}`);
    return;
  } finally {
    if (--aiInFlight === 0) {
      $('#editor').classList.remove('ai-thinking');
      const again = aiAgain;
      aiAgain = null;
      if (again && again.ta === again.b.ta) void aiComplete(again.b, again.ta, aiSeq, false);
    }
  }
  if (!hint) return;
  aiCache.set(cacheKey, { text: hint.text, skip: hint.end - pos, command: hint.command });
  // The user went on typing while it was asked, and typed what it suggests: the rest of it shows now.
  const now = ta.value, caret = ta.selectionStart;
  if (now !== v && !aiHint && ta === b.ta && document.activeElement === ta.input && caret === ta.selectionEnd) {
    const next = aiTypeThrough(v, { pos, end: hint.end, text: hint.text }, now, caret);
    if (next && aiFitsWordList(next.text)) {
      clearTimeout(aiTimer); // what it would ask is this
      const nl = now.indexOf('\n', caret), rest = now.slice(caret, nl < 0 ? undefined : nl);
      showAiHint({ ta, ...next, value: now, tail: rest.trim() ? rest : '', shown: '', command: hint.command });
      return;
    }
  }
  if (!stillHere() || ta.value !== v || ta.selectionStart !== pos || !aiFitsWordList(hint.text)) return;
  showAiHint({ ta, pos, end: hint.end, value: v, text: hint.text, tail, shown: '', command: hint.command });
}

// Tab: puts the suggestion in. False when there is none, so Tab goes on as usual.
function acceptAiHint(ta: CodeSurface): boolean {
  if (!aiHintLive(ta)) return false;
  const { pos, end, text, command } = aiHint!;
  aiHint = null;
  editorGhost.textContent = '';
  clearAiInline();
  $('#editor').classList.remove('suggesting');
  replaceRange(ta, pos, end, text);
  if (command) void api.agent.copilotAccepted(command);
  return true;
}

/* ----- Settings → Agents: on or off, which agent, which model, Copilot's sign-in ----- */
function aiModelOptionsHtml(a: DetectedAgent | null): string {
  if (!a) return '<option value="">No agent installed</option>';
  const picked = aiPrefs.models[aiModelKey(a)] ?? '';
  const first = a.id === 'copilot' ? (copilotLsReady() ? 'Default (Copilot picks)' : 'Auto (Copilot picks)') : `Fastest${lowestModelFor(a).model ? ` (${lowestModelFor(a).model})` : ''}`;
  // Copilot's lists come in after the pane is drawn (fillAiCopilotModels); the saved pick shows meanwhile.
  const models = a.id === 'copilot' ? (picked ? [picked] : []) : [...new Set([...(a.models ?? []), ...(picked ? [picked] : [])])];
  return [`<option value="">${esc(first)}</option>`, ...models.map(m => `<option value="${escAttr(m)}"${m === picked ? ' selected' : ''}>${esc(m)}</option>`)].join('');
}
// The row under the agent when Copilot answers: signed in to its fast server or not, and the button for it.
function copilotSignInRowHtml(): string {
  if (!copilotAuth) return settingRow('Fast suggestions', '<span class="shimmer-text">Checking GitHub Copilot’s sign-in</span>', '');
  if (!copilotAuth.installed) return settingRow('Fast suggestions', 'GitHub Copilot’s language server is missing from this install, so suggestions come from Copilot CLI (a few seconds each).', '');
  if (copilotLsReady()) return settingRow('Fast suggestions', `On: GitHub Copilot’s language server, as in VS Code${copilotAuth.user ? `. Signed in as ${esc(copilotAuth.user)}` : ''}.`, '<button class="btn btn-sm" id="sCopilotOut">Sign out</button>');
  if (copilotSignInCode) return settingRow('Fast suggestions', `Enter the code <b>${esc(copilotSignInCode)}</b> on the GitHub page that opened (it is copied). This updates by itself once you’re done.`, '<button class="btn btn-sm" id="sCopilotIn">New code</button>');
  return settingRow('Fast suggestions', 'Sign in to GitHub once for suggestions in under a second, as in VS Code. Until then they come from Copilot CLI (a few seconds each).', '<button class="btn btn-sm btn-primary" id="sCopilotIn">Sign in</button>');
}
function aiCompleteSettingsHtml(): string {
  const found = (appState.detect?.agents ?? []).filter(a => a.found);
  const copilot = found.find(a => a.id === 'copilot');
  const fallback = found.find(a => a.id === appState.agent) ?? currentActiveAgent();
  const autoName = copilot ? 'GitHub Copilot' : fallback ? `${fallback.name} (Copilot not installed)` : 'none installed';
  const agentOpts = [`<option value="auto"${aiPrefs.agent === 'auto' ? ' selected' : ''}>Auto · ${esc(autoName)}</option>`,
    ...found.map(a => `<option value="${escAttr(a.id)}"${aiPrefs.agent === a.id ? ' selected' : ''}>${esc(a.name)}</option>`)].join('');
  const a = aiCompleteAgent();
  const off = aiPrefs.on ? '' : 'off';
  return `<h5>AI code suggestions</h5>
    ${settingRow('Code suggestions', 'Grey text after the caret as you type, like GitHub Copilot in VS Code. Tab accepts, Esc dismisses, Alt+\\ asks right away.', switchHtml('sAiComplete', aiPrefs.on, 'AI code suggestions'))}
    <div class="set-dim ${off}"${off ? ' inert' : ''}>
    ${settingRow('Agent', 'Auto uses GitHub Copilot when it is installed, else your default agent.', `<select class="select" id="sAiAgent" aria-label="Agent for code suggestions">${agentOpts}</select>`)}
    ${a?.id === 'copilot' ? copilotSignInRowHtml() : ''}
    ${settingRow('Model', a ? `The model ${esc(a.name)} suggests code with.${a.id === 'copilot' && !copilotLsReady() ? '' : ' A fast one keeps suggestions quick.'}` : 'Install an agent first.', `<select class="select" id="sAiModel" aria-label="Model for code suggestions">${aiModelOptionsHtml(a)}</select>`)}
    </div>`;
}
// Called when Settings → Agents is drawn.
function bindAiCompleteSettings(pane: HTMLElement): void {
  const agentSel = $<HTMLSelectElement>('#sAiAgent', pane), modelSel = $<HTMLSelectElement>('#sAiModel', pane);
  if (!agentSel || !modelSel) return;
  agentSel.onchange = () => {
    if (agentSel.value === aiPrefs.agent) return; // the dropdown reports a pick twice
    setAiComplete({ agent: agentSel.value });
    refreshSettings(); // the sign-in row and the model list follow the agent
  };
  modelSel.onchange = () => {
    const a = aiCompleteAgent();
    if (!a) return;
    const key = aiModelKey(a);
    if ((aiPrefs.models[key] ?? '') === modelSel.value) return;
    setAiComplete({ models: { ...aiPrefs.models, [key]: modelSel.value } });
    if (key === 'copilot:ls') void api.agent.copilotSetModel(modelSel.value);
  };
  const signIn = $<HTMLButtonElement>('#sCopilotIn', pane), signOut = $<HTMLButtonElement>('#sCopilotOut', pane);
  if (signIn) signIn.onclick = () => { signIn.disabled = true; void copilotSignIn(); };
  if (signOut) signOut.onclick = () => {
    signOut.disabled = true;
    void api.agent.copilotSignOut().then(a => { copilotAuth = { installed: true, ...a }; refreshSettings(); }, () => refreshSettings());
  };
  // The sign-in state, once: the row is redrawn when it arrives.
  if (aiCompleteAgent()?.id === 'copilot' && !copilotAuth && aiPrefs.on) void refreshCopilotAuth().then(refreshSettings);
  void fillAiCopilotModels(modelSel);
}
async function fillAiCopilotModels(sel: HTMLSelectElement): Promise<void> {
  if (aiCompleteAgent()?.id !== 'copilot' || !copilotAuth) return;
  const ls = copilotLsReady();
  const list = ls
    ? (await api.agent.copilotLsModels().catch(() => [])).map(m => ({ id: m.id, name: m.name }))
    : (await api.agent.copilotModels().catch(() => [] as string[])).map(m => ({ id: m, name: m }));
  if (!sel.isConnected || aiCompleteAgent()?.id !== 'copilot' || copilotLsReady() !== ls) return;
  const have = new Set([...sel.options].map(o => o.value));
  const picked = aiPrefs.models[ls ? 'copilot:ls' : 'copilot'] ?? '';
  for (const m of list) if (!have.has(m.id)) sel.add(new Option(m.name, m.id, false, m.id === picked));
  sel.value = picked;
}
