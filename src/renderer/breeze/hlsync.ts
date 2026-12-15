/* ================= Syntax colours from the engine ================= */
// For a file the engine holds (b.doc), the engine lexes the text with the page's own regexes (HL_SOURCES, engine/src/hl.rs)
// and sends the tokens for the lines asked for. The page keeps what it got for the whole text, plain where it never
// asked, and while an answer is on its way draws the last tokens moved along by the edits since (shiftToks).
// Null from engineHl means the page lexes the file itself, as before.
// Loaded after languages.ts and docsync.ts; editor.ts's redraws are only called from answers.

interface HlGot { text: string; starts: number[]; kinds: (string | null)[]; covered: [number, number][]; }
interface HlWant { first: number; count: number; exact: boolean; retried?: boolean; }
interface HlState { lexer: string; got: HlGot | null; shown: (HlToks & { text: string; from: HlGot }) | null; want: HlWant | null; busy: boolean; off: boolean; exactTimer?: TimeoutId; }
const hlStates = new WeakMap<EditorBuffer, HlState>();
// The lexers sent to the engine, and the ones it couldn't compile (those stay on the page). Null until defined.
let hlDefining: Promise<Set<string> | null> | null = null;
let hlFailed: Set<string> | null = null;
const HL_DELAY_EXACT = 400;

function hlReady(): Promise<Set<string> | null> {
  return hlDefining ??= api.doc.hlDefine(HL_SOURCES()).then(r => (hlFailed = new Set(r.failed)), () => { hlDefining = null; return null; });
}
// The engine forgot the lexers (it restarted): send them again on the next request.
function hlEngineReset(): void { hlDefining = null; }

// The tokens to draw b.text with, the lines first .. first+count fetched (or on their way). `lines`: b.text's line starts.
function engineHl(b: EditorBuffer, lexer: string, lines: number[], first: number, count: number): (HlToks & { key: object }) | null {
  if (b.doc == null || engineOff || !LEXERS[lexer] || b.text.length > HL_MAX || hlFailed?.has(lexer)) return null;
  let st = hlStates.get(b);
  if (!st || st.lexer !== lexer) hlStates.set(b, st = { lexer, got: null, shown: null, want: null, busy: false, off: false });
  if (st.off) return null;
  first = Math.max(0, Math.min(first, lines.length - 1));
  count = Math.max(1, Math.min(count, lines.length - first));
  const from = lines[first], to = first + count < lines.length ? lines[first + count] : b.text.length;
  const got = st.got;
  if (!(got?.text === b.text && got.covered.some(([f, t]) => f <= from && to <= t))) {
    st.want = { first, count, exact: false };
    void hlFetch(b, st);
  }
  if (!got) return null; // the first answer isn't in: the page lexes this draw itself
  if (got.text === b.text) return { starts: got.starts, kinds: got.kinds, key: got };
  if (st.shown?.from !== got || st.shown.text !== b.text) st.shown = { text: b.text, from: got, ...shiftToks({ text: got.text, starts: got.starts, kinds: got.kinds } as HlDoc, b.text) };
  return { starts: st.shown.starts, kinds: st.shown.kinds, key: st.shown };
}

// One request in flight per buffer; a newer want replaces one that hasn't gone yet. Each asks once every edit sent so far
// has reached the engine (as engineLint does), so the answer is for exactly b.text as of the request.
async function hlFetch(b: EditorBuffer, st: HlState): Promise<void> {
  if (st.busy) return;
  st.busy = true;
  try {
    for (let w = st.want; w; w = st.want) {
      st.want = null;
      if (!(await hlReady()) || hlFailed?.has(st.lexer) || hlStates.get(b) !== st) return;
      const q = b.docQ;
      if (!q || b.doc == null) return;
      await q.flush();
      if (b.docQ !== q || !q.idle || b.doc == null) { st.want ??= w; continue; } // reopened, or edits pushed during the wait
      const text = b.text, lexer = st.lexer;
      let r: Awaited<ReturnType<typeof api.doc.tokens>>;
      try { r = await api.doc.tokens(b.doc, lexer, w.first, w.count, w.exact); } catch (e) {
        if (!/Unknown lexer/.test(errMsg(e)) || w.retried) return;
        hlEngineReset();
        st.want ??= { ...w, retried: true };
        continue;
      }
      if (r.skipped) { st.off = true; return; }
      const lines = lineStartsOf(text);
      if (r.lines !== lines.length || hlStates.get(b) !== st) continue; // the engine's copy isn't the page's
      hlMerge(st, text, lines, w, r.starts, r.kinds);
      // A big HTML or CSS file is only shifted by the engine while typing; its exact colours follow on a pause.
      if (!w.exact && !INCREMENTAL.has(lexer) && text.length > HL_EXACT_MAX) {
        clearTimeout(st.exactTimer);
        st.exactTimer = setTimeout(() => { if (b.text === text) { st.want = { first: w.first, count: w.count, exact: true }; void hlFetch(b, st); } }, HL_DELAY_EXACT);
      }
      if (b.path === active) queueRender();
      if (b.path === splitPath) paintSplit();
    }
  } finally { st.busy = false; }
}

// Puts the tokens for lines first .. first+count into what the buffer has for `text` (starting afresh for a new text).
function hlMerge(st: HlState, text: string, lines: number[], w: HlWant, starts: number[], kinds: (string | null)[]): void {
  const from = lines[w.first] ?? 0, to = w.first + w.count < lines.length ? lines[w.first + w.count] : text.length;
  const old = st.got?.text === text ? st.got : { text, starts: [0], kinds: [null], covered: [] };
  const s: number[] = [], k: (string | null)[] = [];
  const push = (at: number, kind: string | null) => {
    if (s.length && s[s.length - 1] >= at) { if (s[s.length - 1] === at) k[k.length - 1] = kind; return; }
    s.push(at); k.push(kind);
  };
  let j = 0;
  for (; j < old.starts.length && old.starts[j] < from; j++) push(old.starts[j], old.kinds[j]);
  for (let i = 0; i < starts.length && starts[i] < to; i++) push(Math.max(starts[i], from), kinds[i]);
  if (to < text.length) {
    push(to, old.kinds[lineOfOffset(old.starts, to)]);
    for (j = lineOfOffset(old.starts, to) + 1; j < old.starts.length; j++) push(old.starts[j], old.kinds[j]);
  }
  if (!s.length) push(0, null);
  st.got = { text, starts: s, kinds: k, covered: [...old.covered, [from, to]] };
}
