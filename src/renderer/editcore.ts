/* ================= Editor core: pure position logic (no DOM) ================= */
// Shared global scope with the breeze/ files: no imports or exports here.
interface Sel { anchor: number; head: number }
type NavKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Home' | 'End' | 'PageUp' | 'PageDown';

// (lastIndexOf clamps -1 to 0, so offset 0 would find a leading '\n' and say line 2.)
const lineStart = (v: string, pos: number) => (pos > 0 ? v.lastIndexOf('\n', pos - 1) + 1 : 0);
const lineEnd = (v: string, pos: number) => { const i = v.indexOf('\n', pos); return i === -1 ? v.length : i; };
// The line starts of the last two texts asked about, so the open file's lines are found once per edit, not per
// call. Two, because mid-edit the buffer still has the text from before while the editor surface has the new one.
let lineMemo = { text: '', starts: [0] }, lineMemoOld = lineMemo;
function lineStartsOf(text: string): number[] {
  if (lineMemo.text === text) return lineMemo.starts;
  if (lineMemoOld.text === text) [lineMemo, lineMemoOld] = [lineMemoOld, lineMemo];
  else rememberLineStarts(text, lineStarts(text));
  return lineMemo.starts;
}
function visualCol(lineText: string, col: number): number {
  let v = 0;
  for (let i = 0; i < col; i++) v = lineText[i] === '\t' ? v + 4 - (v % 4) : v + 1;
  return v;
}
function lineStarts(text: string): number[] {
  const s = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) s.push(i + 1);
  return s;
}
// What changed from `a` to `b`, as one edit in `a`'s offsets: the span between their shared start and end.
// Compared in chunks first, so a big file's unchanged parts are skipped quickly.
interface TextEdit { start: number; end: number; text: string }
function textEdit(a: string, b: string): TextEdit {
  const n = Math.min(a.length, b.length);
  let p = 0;
  for (const step of [65536, 4096, 256]) while (p + step <= n && a.slice(p, p + step) === b.slice(p, p + step)) p += step;
  while (p < n && a[p] === b[p]) p++;
  let s = 0;
  const most = n - p;
  for (const step of [65536, 4096, 256]) while (s + step <= most && a.slice(a.length - s - step, a.length - s) === b.slice(b.length - s - step, b.length - s)) s += step;
  while (s < most && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  return { start: p, end: a.length - s, text: b.slice(p, b.length - s) };
}
// A language server's edits (line and column ranges) as offsets of `text`, first to last. Two at one spot keep their order.
interface PosEdit { start: { line: number; character: number }; end: { line: number; character: number }; text: string }
function posEdits(text: string, edits: PosEdit[]): TextEdit[] {
  const starts = lineStartsOf(text);
  const at = (p: { line: number; character: number }) => Math.min(text.length, (starts[p.line] ?? text.length) + p.character);
  return edits.map(e => ({ start: at(e.start), end: at(e.end), text: e.text })).sort((a, c) => a.start - c.start);
}
// All of those made at once: every offset is the text's before any of them.
function applyPosEdits(text: string, edits: PosEdit[]): string {
  let out = '', from = 0;
  for (const e of posEdits(text, edits)) { out += text.slice(from, e.start) + e.text; from = Math.max(from, e.end); }
  return out + text.slice(from);
}
// Where a caret at `off` ends up after them: beside the same characters.
function caretAfterEdits(text: string, edits: PosEdit[], off: number): number {
  let moved = off;
  for (const e of posEdits(text, edits)) {
    if (e.start >= off) break;
    moved += e.text.length - (Math.min(e.end, off) - e.start);
  }
  return moved;
}
// How a file is indented: tabs, or how many spaces a level is (the step seen most often). An unindented file gets `fallback`.
function indentStyle(text: string, fallback: number): { tabSize: number; insertSpaces: boolean } {
  const steps = new Map<number, number>();
  let tabs = 0, spaces = 0, last = 0;
  for (const line of text.slice(0, 200_000).split('\n')) {
    const ws = /^[ \t]*/.exec(line)![0];
    if (ws.length === line.length) continue;
    if (ws.startsWith('\t')) { tabs++; continue; }
    if (ws) spaces++;
    const step = Math.abs(ws.length - last);
    if (step >= 2 && step <= 8) steps.set(step, (steps.get(step) ?? 0) + 1);
    last = ws.length;
  }
  if (tabs > spaces) return { tabSize: 4, insertSpaces: false };
  const [best] = [...steps].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return { tabSize: best?.[0] ?? fallback, insertSpaces: true };
}
const applyEdit = (t: string, e: TextEdit) => t.slice(0, e.start) + e.text + t.slice(e.end);

// The line starts after replacing [start, end) with `text`, from the ones before, without rescanning the file.
// A new array: the old one may still belong to a cached copy of the old text.
function shiftLineStarts(starts: number[], start: number, end: number, text: string): number[] {
  const delta = text.length - (end - start);
  const a = lineOfOffset(starts, start) + 1; // first start after the edit begins
  let b = a;
  while (b < starts.length && starts[b] <= end) b++; // starts inside the replaced span go
  const out = starts.slice(0, a);
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) out.push(start + i + 1);
  for (let i = b; i < starts.length; i++) out.push(starts[i] + delta);
  return out;
}
// Lets the editor surface hand over line starts it already has, so the same text isn't scanned twice.
function rememberLineStarts(text: string, starts: number[]): void {
  if (lineMemo.text !== text) lineMemoOld = lineMemo;
  lineMemo = { text, starts };
}
function lineOfOffset(starts: number[], off: number): number {
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; }
  return lo;
}

// The char index in a line whose visual column is nearest `vcol` (ties go left), never inside a surrogate pair.
function colAtVisual(lineText: string, vcol: number): number {
  let best = 0, bestDist = Math.abs(vcol), v = 0;
  for (let i = 0; i < lineText.length && v < vcol; i++) {
    v = lineText[i] === '\t' ? v + 4 - (v % 4) : v + 1;
    const c = lineText.charCodeAt(i), next = lineText.charCodeAt(i + 1);
    if (c >= 0xD800 && c < 0xDC00 && next >= 0xDC00 && next < 0xE000) continue;
    const d = Math.abs(vcol - v);
    if (d < bestDist) { best = i + 1; bestDist = d; }
  }
  return best;
}

// One char left of `off`, stepping over a whole surrogate pair.
function prevChar(text: string, off: number): number {
  if (off <= 0) return 0;
  const lo = text.charCodeAt(off - 1), hi = text.charCodeAt(off - 2);
  return lo >= 0xDC00 && lo < 0xE000 && hi >= 0xD800 && hi < 0xDC00 ? off - 2 : off - 1;
}
// One char right of `off`, stepping over a whole surrogate pair.
function nextChar(text: string, off: number): number {
  if (off >= text.length) return text.length;
  const hi = text.charCodeAt(off), lo = text.charCodeAt(off + 1);
  return hi >= 0xD800 && hi < 0xDC00 && lo >= 0xDC00 && lo < 0xE000 ? off + 2 : off + 1;
}

const isWordCh = (c: string) => /[\w$]/.test(c);
const isBlankCh = (c: string) => c === ' ' || c === '\t';
// The next word stop to the right: a newline is one step; else skip blanks, then one word or punctuation run.
function wordRight(text: string, off: number): number {
  if (text[off] === '\n') return off + 1;
  let i = off;
  while (i < text.length && isBlankCh(text[i])) i++;
  if (i >= text.length || text[i] === '\n') return i;
  const word = isWordCh(text[i]);
  while (i < text.length && text[i] !== '\n' && !isBlankCh(text[i]) && isWordCh(text[i]) === word) i++;
  return i;
}
// The next word stop to the left, mirroring wordRight.
function wordLeft(text: string, off: number): number {
  if (text[off - 1] === '\n') return off - 1;
  let i = off;
  while (i > 0 && isBlankCh(text[i - 1])) i--;
  if (i <= 0 || text[i - 1] === '\n') return i;
  const word = isWordCh(text[i - 1]);
  while (i > 0 && text[i - 1] !== '\n' && !isBlankCh(text[i - 1]) && isWordCh(text[i - 1]) === word) i--;
  return i;
}

// The run (word, punctuation or whitespace) under `off`; blank space after a word or the end of the text picks the word before it.
function wordAt(text: string, off: number): [number, number] {
  off = Math.max(0, Math.min(off, text.length));
  const kind = (c: string) => isWordCh(c) ? 0 : isBlankCh(c) ? 1 : c === '\n' ? 2 : 3;
  let at = off;
  if (off >= text.length || kind(text[off]) === 1 || kind(text[off]) === 2) {
    if (off > 0 && (off >= text.length || kind(text[off]) === 1) && kind(text[off - 1]) === 0) at = off - 1;
    else if (off >= text.length) at = off - 1;
  }
  if (at < 0 || at >= text.length) return [off, off];
  const k = kind(text[at]);
  if (k === 2) return [at, at + 1];
  let a = at, b = at + 1;
  while (a > 0 && kind(text[a - 1]) === k) a--;
  while (b < text.length && kind(text[b]) === k) b++;
  return [a, b];
}

// Where a navigation key takes the caret. `goal` is the visual column vertical moves aim for; horizontal moves reset it.
function moveCaret(text: string, starts: number[], sel: Sel, key: NavKey, mods: { shift: boolean; ctrl: boolean }, page: number, goal: number | null, folds = new FoldMap()): { sel: Sel; goal: number | null } {
  const { head } = sel, lo = Math.min(sel.anchor, head), hi = Math.max(sel.anchor, head);
  const done = (to: number, g: number | null) => ({ sel: { anchor: mods.shift ? sel.anchor : to, head: to }, goal: g });
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    const left = key === 'ArrowLeft';
    if (!mods.shift && lo !== hi && !mods.ctrl) return done(left ? lo : hi, null);
    let to = mods.ctrl ? (left ? wordLeft(text, head) : wordRight(text, head)) : (left ? prevChar(text, head) : nextChar(text, head));
    const run = folds.run(lineOfOffset(starts, to)); // folded lines are stepped over
    if (run) to = left ? lineEnd(text, starts[run.first - 1]) : starts[run.last + 1] ?? head;
    return done(to, null);
  }
  const line = lineOfOffset(starts, head), ls = starts[line], le = lineEnd(text, ls);
  if (key === 'Home' || key === 'End') {
    if (mods.ctrl) return done(key === 'Home' ? 0 : text.length, null);
    if (key === 'End') return done(le, null);
    let first = ls;
    while (first < le && isBlankCh(text[first])) first++;
    return done(head === first ? ls : first, null);
  }
  const rows = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : key === 'PageUp' ? -page : page;
  const g = goal ?? visualCol(text.slice(ls, le), head - ls);
  const row = folds.row(line) + rows;
  if (row < 0) return done(0, g);
  if (row >= folds.count(starts.length)) return done(folds.hides(starts.length - 1) ? head : text.length, g);
  const ts = starts[folds.line(row)];
  return done(ts + colAtVisual(text.slice(ts, lineEnd(text, ts)), g), g);
}

// The range a Backspace or Delete removes: the selection, else one char (or one word with ctrl).
function deleteSpan(text: string, sel: Sel, key: 'Backspace' | 'Delete', ctrl: boolean): [number, number] {
  const { head } = sel;
  if (sel.anchor !== head) return [Math.min(sel.anchor, head), Math.max(sel.anchor, head)];
  if (key === 'Backspace') return [ctrl ? wordLeft(text, head) : prevChar(text, head), head];
  return [head, ctrl ? wordRight(text, head) : nextChar(text, head)];
}

/* ----- Closing tags ----- */
const VOID_HTML = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
// The innermost element still open at `pos`, as it was written, or null (also inside a comment).
// Void and self-closing tags never open; in HTML the body of <script> and <style> is raw text.
function openTagAt(text: string, pos: number, xml: boolean): string | null {
  const re = /<!--[\s\S]*?(?:-->|$)|<(\/?)([A-Za-z][\w:.-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  const stack: { name: string; written: string }[] = [];
  for (let m = re.exec(text); m && m.index < pos; m = re.exec(text)) {
    const comment = m[0].startsWith('<!--');
    if (comment && (m.index + m[0].length > pos || !m[0].endsWith('-->'))) return null;
    if (m.index + m[0].length > pos) break; // a tag still being typed at the caret
    if (comment) continue;
    const name = xml ? m[2] : m[2].toLowerCase();
    if (m[1]) {
      const at = stack.map(s => s.name).lastIndexOf(name);
      if (at !== -1) stack.length = at; // anything opened after it was left open
    } else if (!m[3].endsWith('/') && (xml || !VOID_HTML.has(name))) {
      stack.push({ name, written: m[2] });
      if (!xml && (name === 'script' || name === 'style')) {
        const close = text.slice(re.lastIndex, pos).search(new RegExp(String.raw`</${name}\b`, 'i'));
        if (close === -1) return m[2];
        re.lastIndex += close;
      }
    }
  }
  return stack.at(-1)?.written ?? null;
}
// The element whose opening tag `>` would finish at the end of `before`, or null: <div class="a" + '>' closes div.
// `jsx`: in code a '<' after a name or bracket is a comparison or a generic (a<b>, Array<T>), and <T,> is a generic.
function tagToAutoClose(before: string, xml: boolean, jsx = false): string | null {
  const lt = before.lastIndexOf('<');
  if (lt === -1 || before.lastIndexOf('<!--') > before.lastIndexOf('-->')) return null;
  if (jsx && /[\w$)\].]/.test(before[lt - 1] ?? '')) return null;
  const m = /^<([A-Za-z][\w:.-]*)((?:\s(?:"[^"]*"|'[^']*'|\{[^{}]*\}|[^>"'{}])*)?)$/.exec(before.slice(lt));
  if (!m || m[2].trimEnd().endsWith('/')) return null;
  if (!xml && VOID_HTML.has(m[1].toLowerCase())) return null;
  return m[1];
}
// When [start, end] lies in the name of a tag that has a partner (<a>…</a>), both name ranges: the edited tag's
// (`self`) and its partner's (`other`). An empty name pairs too, so a renamed <>…</> keeps following.
function tagPairAt(text: string, start: number, end: number, xml: boolean): { self: [number, number]; other: [number, number] } | null {
  const re = /<!--[\s\S]*?(?:-->|$)|<(\/?)([A-Za-z][\w:.-]*)?((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  const stack: { key: string; at: [number, number] }[] = [];
  const inside = (r: [number, number]) => start >= r[0] && end <= r[1];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0].startsWith('<!--')) continue;
    const name = m[2] ?? '';
    if (!name && m[3].trim()) { re.lastIndex = m.index + 1; continue; } // a < b > c: no tag
    const ns = m.index + 1 + m[1].length, at: [number, number] = [ns, ns + name.length];
    const key = xml ? name : name.toLowerCase();
    if (m[1]) {
      const i = stack.map(s => s.key).lastIndexOf(key);
      if (i === -1) { if (inside(at)) return null; continue; }
      const open = stack[i];
      for (const s of stack.slice(i + 1)) if (inside(s.at)) return null; // left open: no partner
      stack.length = i;
      if (inside(open.at)) return { self: open.at, other: at };
      if (inside(at)) return { self: at, other: open.at };
    } else if (!m[3].trimEnd().endsWith('/') && (xml || !VOID_HTML.has(key))) {
      stack.push({ key, at });
      if (!xml && (key === 'script' || key === 'style')) {
        const close = text.slice(re.lastIndex).search(new RegExp(String.raw`</${key}\b`, 'i'));
        if (close !== -1) re.lastIndex += close;
      }
    } else if (inside(at)) return null;
    if (m.index > end && !stack.some(s => inside(s.at))) return null; // past the caret, with nothing left to match
  }
  return null;
}

/* ----- Fuzzy matching ----- */
// Case-insensitive subsequence match of `query` in `label`, or null. `hits` are the matched indices.
// Scores +1 per hit, +5 for one right after the previous hit, +8 for one at a word start.
function fuzzyScore(label: string, query: string): { score: number; hits: number[] } | null {
  const q = query.toLowerCase();
  const eq = (i: number, j: number) => label[i].toLowerCase() === q[j];
  const wordStart = (i: number) => i === 0 || ' :.-_/'.includes(label[i - 1]) ||
    (label[i - 1] !== label[i - 1].toUpperCase() && label[i] !== label[i].toLowerCase());
  // The latest index each query char may take while the rest of the query still fits after it.
  const limit: number[] = [];
  let left = q.length;
  for (let i = label.length - 1; i >= 0 && left > 0; i--) if (eq(i, left - 1)) limit[--left] = i;
  if (left) return null;
  const hits: number[] = [];
  let score = 0;
  for (let j = 0, from = 0; j < q.length; j++) {
    let at = -1;
    for (let i = from; i <= limit[j] && at < 0; i++) if (wordStart(i) && eq(i, j)) at = i; // a word start first,
    for (let i = from; i <= limit[j] && at < 0; i++) if (eq(i, j)) at = i; // else any occurrence
    score += 1 + (j && at === from ? 5 : 0) + (wordStart(at) ? 8 : 0);
    hits.push(at);
    from = at + 1;
  }
  return { score, hits };
}

/* ----- Emmet ----- */
const EMMET_WORDS = new Set(('a div span p ul ol li img input button form table tr td th section header footer nav main article aside ' +
  'h1 h2 h3 h4 h5 h6 label select option textarea script style link meta br hr canvas video audio iframe svg lorem !').split(' '));
const EMMET_CLOSE: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
// The abbreviation ending at `col` of `line`, or null. Markup abbreviations may hold balanced (), [] and {} groups
// (their contents are free text); a bare word must be a known tag. A stylesheet abbreviation must start a declaration.
function emmetAbbrBefore(line: string, col: number, kind: 'markup' | 'stylesheet'): { abbr: string; start: number } | null {
  let start = col;
  if (kind === 'stylesheet') {
    while (start > 0 && /[A-Za-z0-9\-:!#.%]/.test(line[start - 1])) start--;
    const before = line.slice(0, start).trimEnd();
    return start < col && (!before || before.endsWith('{') || before.endsWith(';')) ? { abbr: line.slice(start, col), start } : null;
  }
  // Tags already on the line are off limits, and so is the inside of one still being typed.
  const left = line.slice(0, col);
  let floor = 0;
  for (const m of left.matchAll(/<\/?[A-Za-z][\w:.-]*(?:"[^"]*"|'[^']*'|[^>"'])*>/g)) floor = m.index + m[0].length;
  if (/<[/A-Za-z]/.test(left.slice(floor))) return null;
  while (start > floor) {
    const c = line[start - 1];
    const open = EMMET_CLOSE[c];
    if (open) {
      let depth = 0, i = start - 1;
      for (; i >= floor; i--) {
        if (line[i] === c) depth++;
        else if (line[i] === open && !--depth) break;
      }
      if (i < floor) break;
      start = i;
    } else if (/[A-Za-z0-9.#>+^*$@\-:!_=%]/.test(c)) start--;
    else break;
  }
  const abbr = line.slice(start, col);
  if (!abbr || (!/[.#>+^*[{(:!]/.test(abbr) && !EMMET_WORDS.has(abbr))) return null;
  return { abbr, start };
}

// Lays an expansion out at `indent` and strips its ${N} / ${N:placeholder} fields. The caret goes to the
// lowest-numbered field (so `${0}` when present), or to the end when there is none.
function emmetInsert(expansion: string, indent: string): { text: string; caret: number } {
  const src = expansion.split('\n').join('\n' + indent);
  let text = '', last = 0, caret = -1, best = Infinity;
  for (const m of src.matchAll(/\$\{(\d+)(?::([^}]*))?\}/g)) {
    text += src.slice(last, m.index);
    const n = +m[1];
    if (caret < 0 || n < best) { best = n; caret = text.length; }
    text += m[2] ?? '';
    last = m.index + m[0].length;
  }
  text += src.slice(last);
  return { text, caret: caret < 0 ? text.length : caret };
}

/* ----- Multiple selections ----- */
// Clamped, in document order, with overlapping ranges and carets on the same spot merged into one. A merged
// selection takes the direction of the later one; ranges that only touch stay apart.
function normalizeSels(sels: Sel[], len: number): Sel[] {
  const clamp = (n: number) => Math.max(0, Math.min(n, len));
  const rs = sels.map(s => ({ lo: clamp(Math.min(s.anchor, s.head)), hi: clamp(Math.max(s.anchor, s.head)), back: s.head < s.anchor }));
  rs.sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  const out: typeof rs = [];
  for (const r of rs) {
    const prev = out[out.length - 1];
    if (prev && (r.lo < prev.hi || (r.lo === prev.hi && r.lo === r.hi && prev.lo === prev.hi))) {
      prev.hi = Math.max(prev.hi, r.hi);
      prev.back = r.back;
    } else out.push({ ...r });
  }
  return out.map(r => r.back ? { anchor: r.hi, head: r.lo } : { anchor: r.lo, head: r.hi });
}

// All the edits at once, in one pass. `edits` are sorted and don't overlap; caret i ends up after edit i's text.
function applyEdits(text: string, edits: TextEdit[]): { text: string; carets: number[] } {
  let out = '', last = 0, delta = 0;
  const carets: number[] = [];
  for (const e of edits) {
    out += text.slice(last, e.start) + e.text;
    last = e.end;
    carets.push(e.start + delta + e.text.length);
    delta += e.text.length - (e.end - e.start);
  }
  return { text: out + text.slice(last), carets };
}

// Edits made ready for applyEdits: sorted, with overlapping ones joined (texts end to end) and touching deletes too.
// Overlaps come from deletes: Ctrl+Backspace at two carets in one word reaches back over the same span. Touching
// edits that insert stay apart, so each cursor keeps its own text.
function mergeEdits(edits: TextEdit[]): TextEdit[] {
  const out: TextEdit[] = [];
  for (const e of edits.map(e => ({ ...e })).sort((a, b) => a.start - b.start || a.end - b.end)) {
    const prev = out[out.length - 1];
    if (prev && (e.start < prev.end || (e.start === prev.end && !e.text && !prev.text))) {
      prev.end = Math.max(prev.end, e.end);
      prev.text += e.text;
    } else out.push(e);
  }
  return out;
}

/* ----- Code folding: a fold keeps lines `from` and `to` on screen and hides the ones between ----- */
interface Fold { from: number; to: number }
// Where each line sits on screen once the folded ones are taken out. With no folds a line's row is its number.
class FoldMap {
  // The hidden runs of lines, in order and apart from each other; `before` counts the lines hidden ahead of each.
  private readonly runs: { first: number; last: number; before: number }[] = [];
  readonly key: string; // changes whenever what is hidden does

  constructor(folds: readonly Fold[] = []) {
    for (const f of folds.slice().sort((a, b) => a.from - b.from)) {
      const first = f.from + 1, last = f.to - 1, prev = this.runs[this.runs.length - 1];
      if (last < first) continue;
      if (prev && first <= prev.last + 1) prev.last = Math.max(prev.last, last);
      else this.runs.push({ first, last, before: 0 });
    }
    let before = 0;
    for (const r of this.runs) { r.before = before; before += r.last - r.first + 1; }
    this.key = this.runs.map(r => r.first + '-' + r.last).join();
  }
  // The last run that passes `ok`, which holds for a leading stretch of them.
  private find(ok: (r: { first: number; last: number; before: number }) => boolean) {
    let lo = 0, hi = this.runs.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ok(this.runs[mid])) lo = mid + 1; else hi = mid; }
    return this.runs[lo - 1];
  }
  // The hidden run holding `line`, if it is folded away.
  run(line: number) { const r = this.find(x => x.first <= line); return r && line <= r.last ? r : undefined; }
  hides(line: number): boolean { return !!this.run(line); }
  // A folded line sits on the row of the line that folded it.
  row(line: number): number {
    const r = this.find(x => x.first <= line);
    if (!r) return line;
    return line <= r.last ? r.first - 1 - r.before : line - r.before - (r.last - r.first + 1);
  }
  line(row: number): number {
    const r = this.find(x => x.first - x.before <= row);
    return r ? row + r.before + (r.last - r.first + 1) : row;
  }
  // How many of the first `lines` lines are on screen.
  count(lines: number): number {
    const r = this.find(x => x.first < lines);
    return r ? lines - r.before - (Math.min(r.last, lines - 1) - r.first + 1) : lines;
  }
}

// Where 0-based lines (marks, breakpoints) go after `edits`, given in `before`'s offsets and not overlapping. Each
// edit moves the lines below it by the newlines it adds or removes. A line whose start an edit replaces lands on
// the edit's first line, or on the matching new line while the edit puts newlines back. Sorted, without duplicates.
function shiftLinesByEdits(lines: number[], before: string, edits: readonly TextEdit[]): number[] {
  const starts = lineStartsOf(before);
  const es = edits.slice().sort((a, b) => a.start - b.start || a.end - b.end).map(e => {
    const line = lineOfOffset(starts, e.start);
    let added = 0;
    for (let i = e.text.indexOf('\n'); i !== -1; i = e.text.indexOf('\n', i + 1)) added++;
    return { start: e.start, end: e.end, line, added, delta: added - (lineOfOffset(starts, e.end) - line) };
  });
  const out = new Set<number>();
  for (const l of lines) {
    const s = l < starts.length ? starts[l] : Infinity;
    let shift = 0, to = -1;
    for (const e of es) {
      if (e.end <= s) { shift += e.delta; continue; } // above the line, or inserting right at its start
      if (e.start <= s) to = e.line + shift + Math.min(l - e.line, e.added);
      break;
    }
    out.add(to >= 0 ? to : l + shift);
  }
  return [...out].sort((a, b) => a - b);
}

// Where `s` went among normalised `sels`: the one at the same place, else the one that swallowed it, else the first.
function selIndexOf(sels: Sel[], s: Sel): number {
  const lo = Math.min(s.anchor, s.head), hi = Math.max(s.anchor, s.head);
  const at = sels.findIndex(t => Math.min(t.anchor, t.head) === lo && Math.max(t.anchor, t.head) === hi);
  return at >= 0 ? at : Math.max(0, sels.findIndex(t => Math.min(t.anchor, t.head) <= lo && hi <= Math.max(t.anchor, t.head)));
}

// A navigation key for every selection; cursors that land on each other become one.
function moveSels(text: string, starts: number[], sels: Sel[], key: NavKey, mods: { shift: boolean; ctrl: boolean }, page: number, folds?: FoldMap): Sel[] {
  return normalizeSels(sels.map(s => moveCaret(text, starts, s, key, mods, page, null, folds).sel), text.length);
}

// True when text[p, p + len) has no word character right before or after it.
const wholeWordAt = (text: string, p: number, len: number) => !(p > 0 && isWordCh(text[p - 1])) && !(p + len < text.length && isWordCh(text[p + len]));

// The next place to add a cursor (Ctrl+D): the word under the last-added caret, else the next copy of the text
// it has selected, wrapping round and passing over copies already selected (and, with wholeWord, copies inside a
// longer word). null when there are none left.
function nextOccurrence(text: string, sels: Sel[], wholeWord = false): Sel | null {
  const last = sels[sels.length - 1];
  if (!last) return null;
  const lo = Math.min(last.anchor, last.head), hi = Math.max(last.anchor, last.head);
  if (lo === hi) {
    // The word touching the caret: the one it is in or before, else the one that ends at it. Never a newline or blanks.
    const at = hi < text.length && isWordCh(text[hi]) ? hi : hi > 0 && isWordCh(text[hi - 1]) ? hi - 1 : -1;
    if (at < 0) return null;
    const [a, b] = wordAt(text, at);
    return { anchor: a, head: b };
  }
  const needle = text.slice(lo, hi), taken = sels.filter(s => s.anchor !== s.head);
  const free = (p: number) => !taken.some(s => p < Math.max(s.anchor, s.head) && p + needle.length > Math.min(s.anchor, s.head));
  for (const [from, wrapped] of [[hi, false], [0, true]] as const)
    for (let p = text.indexOf(needle, from); p !== -1 && !(wrapped && p >= hi); p = text.indexOf(needle, p + 1))
      if (free(p) && (!wholeWord || wholeWordAt(text, p, needle.length))) return { anchor: p, head: p + needle.length };
  return null;
}

// Every copy of `needle` (Ctrl+Shift+L), not overlapping each other, case-sensitive; with wholeWord, only the
// copies that aren't part of a longer word.
function allOccurrences(text: string, needle: string, wholeWord = false): Sel[] {
  const out: Sel[] = [];
  if (!needle) return out;
  for (let p = text.indexOf(needle); p !== -1; ) {
    if (wholeWord && !wholeWordAt(text, p, needle.length)) { p = text.indexOf(needle, p + 1); continue; }
    out.push({ anchor: p, head: p + needle.length });
    p = text.indexOf(needle, p + needle.length);
  }
  return out;
}

// What each of `n` cursors pastes: one line each when the clipboard has exactly n lines, else all of it to each.
// (A lone cursor always gets the clipboard whole, so a copied line keeps its newline.)
function splitPaste(clip: string, n: number): string[] {
  if (n > 1) {
    const lines = clip.replace(/\r?\n$/, '').split(/\r?\n/);
    if (lines.length === n) return lines;
  }
  return Array.from({ length: n }, () => clip);
}

// How far a selection drag scrolls sideways this frame, in px: half the pointer's distance past the viewport's edge,
// rounded away from 0 so a slow drag still moves. The right edge counts 12px early: an editor against the screen's
// side leaves the pointer nowhere further to go.
function dragScrollX(x: number, left: number, right: number): number {
  const edge = right - 12, past = x < left ? x - left : x > edge ? x - edge : 0;
  return Math.sign(past) * Math.ceil(Math.abs(past) / 2);
}

// The cursors of a box drag: one per line between the two corners, each from the `from` visual column to the `to`
// one, cut short where a line is shorter. The anchor is on the `from` side, so a leftward drag selects backward.
function columnSels(text: string, starts: number[], fromLine: number, fromVcol: number, toLine: number, toVcol: number): Sel[] {
  const top = Math.max(0, Math.min(fromLine, toLine)), bottom = Math.min(starts.length - 1, Math.max(fromLine, toLine));
  const out: Sel[] = [];
  for (let l = top; l <= bottom; l++) {
    const ls = starts[l], line = text.slice(ls, lineEnd(text, ls));
    out.push({ anchor: ls + colAtVisual(line, fromVcol), head: ls + colAtVisual(line, toVcol) });
  }
  return out;
}

// One axis of the minimap, in map px. `pos`, `view`, `overflow` and `pad` are the editor's scroll position, viewport,
// furthest scroll and padding before the text; `scale` is map px per editor px, `full` the whole content on the map and
// `box` the map itself. Content bigger than the map pans with the scroll (`offset`), so its far end arrives as the
// scroll does; `start` and `size` are the shaded box, `perPx` the scroll px per map px of a box drag, and `centreOn`
// the scroll that centres the view on a map spot. Nothing to scroll: the box fills the axis. A box with hardly any room
// to travel can't track the pointer (a pixel would be the whole scroll), so its drag goes at the map's own scale.
function mapAxis(pos: number, view: number, overflow: number, pad: number, scale: number, full: number, box: number) {
  if (overflow <= 0) return { offset: 0, start: 0, size: box, perPx: 0, centreOn: (_at: number) => 0 };
  const offset = Math.max(0, full - box) * pos / overflow;
  const size = Math.min(box, Math.max(8, view * scale)); // 8: still big enough to grab
  const travel = Math.min(full, box) - size;
  return {
    offset, size,
    start: Math.max(0, Math.min(box - size, (pos - pad) * scale - offset)),
    perPx: travel >= size / 4 ? overflow / travel : 1 / scale,
    centreOn: (at: number) => (at + offset) / scale + pad - view / 2,
  };
}

// Walks a line (offsets `at` to `end`) to visual column `first`, so tabs land on their stops: the offset and column reached.
// shortcut: past 4096 chars a tab counts as one column to keep huge lines cheap, walk the whole line if that ever shows.
function walkToCol(text: string, at: number, end: number, first: number): { at: number; col: number } {
  let col = 0;
  for (const stop = Math.min(end, at + 4096); at < stop && col < first; at++) col += text.charCodeAt(at) === 9 ? 4 - (col % 4) : 1;
  return col < first ? { at: at + first - col, col: first } : { at, col };
}

/* ----- Project search and replace ----- */
const searchRegex = (query: string, matchCase: boolean, regex: boolean): RegExp =>
  new RegExp(regex ? query : query.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`), matchCase ? 'g' : 'gi');
// Line by line, as the search finds them, so ^ and $ mean a line's ends and the line endings stay as they are. Plain text
// goes in as typed; a regex's replacement may use $1 and $&.
function replaceInText(text: string, find: RegExp, rep: string, regex: boolean): { text: string; count: number } {
  let count = 0;
  const out = text.split(/(\r?\n)/).map((line, i) => {
    const n = i % 2 ? 0 : line.match(find)?.length ?? 0;
    count += n;
    if (!n) return line;
    return regex ? line.replace(find, rep) : line.replace(find, () => rep);
  });
  return { text: out.join(''), count };
}
