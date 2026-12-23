/* ================= Code editor ================= */
// 21px at the default 13px font: the line height keeps that ratio as Settings → Look changes the size.
const lineHeightFor = (size: number) => Math.round(size * 21 / 13);
let LINE_H = lineHeightFor(codeSize);
function showCodeSize(): void {
  const root = document.documentElement.style;
  root.setProperty('--code-size', `${codeSize}px`);
  root.setProperty('--code-line', `${LINE_H}px`);
}
showCodeSize();
function setCodeSize(size: number): void {
  const next = clamp(Math.round(size), CODE_SIZE_MIN, CODE_SIZE_MAX);
  if (next === codeSize) return;
  codeSize = next;
  LINE_H = lineHeightFor(next);
  store.set('breeze.codeSize', next);
  showCodeSize();
  redrawCodeText();
}
function redrawCodeText(): void {
  charW = 0; swatchW = 0; // measured again in the new size or font
  for (const b of buffers.values()) { if (b.kind === 'text') b.ta?.refresh(); b.big?.surface.refresh(); }
  splitTa.refresh();
  dbgTa.refresh();
  renderCode();
}
// Settings → Look: the code font (editors, terminal, debugger) and the interface font.
function setCodeFont(id: string): void {
  const next = pickFont(CODE_FONTS, id)[0];
  if (next === codeFont) return;
  codeFont = next;
  store.set('breeze.codeFont', next);
  showFonts();
  redrawCodeText();
  // A font that still has to load measures the fallback first: measure again once it's in.
  void document.fonts?.load(`${codeSize}px ${pickFont(CODE_FONTS, next)[2]}`).then(() => redrawCodeText(), () => { /* system font */ });
}
function setUiFont(id: string): void {
  const next = pickFont(UI_FONTS, id)[0];
  if (next === uiFont) return;
  uiFont = next;
  store.set('breeze.uiFont', next);
  showFonts();
}
const INDENT = '  ';

const hlInner = document.createElement('div');
$('#hl').appendChild(hlInner);
hlInner.style.position = 'relative';
const hlLines = document.createElement('div');   // the rendered window of lines
hlLines.style.position = 'relative';
const hlBoxes = document.createElement('div');   // find hits, squiggles, tag pairs
hlInner.append(hlLines, hlBoxes);
const gutInner = document.createElement('div');
$('#gutter').appendChild(gutInner);
const gutLines = document.createElement('div');
gutLines.style.position = 'relative';
gutInner.append(gutLines);

let charW = 0; //variable
let curLine = -1;//variable
let renderQueued = false;//variable

const activeBuf = (): EditorBuffer | undefined => (active ? buffers.get(active) : undefined);
function activeText(): (EditorBuffer & { ta: CodeSurface }) | undefined {
  const b = activeBuf();
  return b?.kind === 'text' && b.ta ? b as EditorBuffer & { ta: CodeSurface } : undefined;
}
function measureChar(): number {
  if (charW) return charW;
  const s = document.createElement('span');
  s.textContent = 'x'.repeat(1000);
  s.style.visibility = 'hidden';
  hlInner.appendChild(s);
  // offsetWidth is the laid-out width: a scale animation around the editor (the IDE zooming in as a folder opens)
  // would shrink getBoundingClientRect's, and that wrong width would stay cached. 1000 chars keep its whole-pixel
  // rounding under 0.001px a char.
  const w = s.offsetWidth / 1000;
  s.remove();
  // Hidden (#ide not shown yet) measures 0, and before the code font loads it measures the fallback font:
  // use either for now, but measure again next time.
  if (w > 0 && (!document.fonts || document.fonts.check(`12px ${pickFont(CODE_FONTS, codeFont)[2]}`) || document.fonts.status === 'loaded')) charW = w;
  return w || 7.8;
}
void document.fonts?.ready.then(() => {
  charW = 0; swatchW = 0; renderCode(); activeText()?.ta.refresh(); splitTa.refresh();
  for (const b of buffers.values()) b.big?.surface.refresh();
});

// The caret stops of a line: 0, each grapheme's end. Remembered for the last line asked about (clicks and drags repeat it).
const graphemeSeg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
let graphemeMemo = { text: '', cuts: [0] };
function graphemeCuts(text: string): number[] {
  if (graphemeMemo.text !== text) {
    const cuts = [0];
    for (const g of graphemeSeg.segment(text)) cuts.push(g.index + g.segment.length);
    graphemeMemo = { text, cuts };
  }
  return graphemeMemo.cuts;
}

// Where the caret goes on lines the char grid can't place (Thai marks, CJK, emoji): measured on the drawn
// line itself. Pure-ASCII lines, and lines not drawn or drawn from other text, return null (the grid is exact there).
function lineMeasurer(lines: HTMLElement, first: () => number, text: () => string, rowOf = (line: number) => line): Pick<SurfaceOpts, 'xAt' | 'colAt'> {
  const lineText = (line: number): string | null => {
    const t = text(), starts = lineStartsOf(t); // memoized, and shared with the rest of the editor
    return line < starts.length ? t.slice(starts[line], lineEnd(t, starts[line])) : null;
  };
  // The drawn line's text nodes, without the error message drawn after it; null unless it shows exactly `want`.
  const nodesOf = (line: number, want: string): Text[] | null => {
    const el = lines.children[rowOf(line) - first()];
    if (!el) return null;
    const out: Text[] = [], walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let drawn = '';
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (n.parentElement?.closest('.diag-msg, .type-hint')) continue;
      out.push(n as Text); drawn += (n as Text).data;
    }
    return drawn === want ? out : null;
  };
  const measure = (nodes: Text[], col: number): number => {
    let n = 0;
    while (n < nodes.length - 1 && col > nodes[n].length) col -= nodes[n++].length;
    const r = document.createRange();
    r.setStart(nodes[n], Math.min(col, nodes[n].length));
    return r.getBoundingClientRect().left - lines.getBoundingClientRect().left + 4; // 4 = pad.left
  };
  const measured = (line: number): Text[] | null => {
    const t = lineText(line);
    if (t == null) return null;
    // Lines with colour boxes too: the boxes push the text after them right.
    const boxed = t.includes('#') && !!lines.children[rowOf(line) - first()]?.querySelector('.color-swatch');
    return boxed || /[^\x00-\x7f]/.test(t) ? nodesOf(line, t) : null;
  };
  return {
    xAt(line, col) {
      const nodes = measured(line);
      return nodes ? measure(nodes, col) : null;
    },
    colAt(line, x) {
      const nodes = measured(line);
      if (!nodes) return null;
      // Only grapheme boundaries: a caret inside an emoji's surrogate pair or a Thai mark's cluster would split it.
      const cuts = graphemeCuts(lineText(line)!);
      let lo = 0, hi = cuts.length - 1;
      while (lo < hi) { // the first boundary at or right of x
        const mid = (lo + hi) >> 1;
        if (measure(nodes, cuts[mid]) < x) lo = mid + 1; else hi = mid;
      }
      return lo > 0 && x - measure(nodes, cuts[lo - 1]) < measure(nodes, cuts[lo]) - x ? cuts[lo - 1] : cuts[lo];
    },
  };
}

function lineAt(v: string, pos: number): number {
  if (v.length > 20000) return lineOfOffset(lineStartsOf(v), pos);
  let n = 0;
  for (let i = v.indexOf('\n'); i !== -1 && i < pos; i = v.indexOf('\n', i + 1)) n++;
  return n;
}
function offsetOf(v: string, line: number, col: number): number {
  let off = 0;
  for (let i = 0; i < line; i++) {
    const nl = v.indexOf('\n', off);
    if (nl === -1) return v.length;
    off = nl + 1;
  }
  return Math.min(off + col, lineEnd(v, off));
}

function editorNote(b: EditorBuffer): string {
  if (b.kind === 'binary') return 'This file is binary, so Breeze can\'t show it as text.';
  if (b.kind === 'image') return 'Breeze couldn\'t load this image.';
  if (b.kind === 'video') return 'Breeze couldn\'t play this video.';
  if (b.kind === 'pdf') return 'Breeze couldn\'t show this PDF.';
  if (b.bigError) return `${b.bigError} (${(b.size / 1048576).toFixed(1)} MB)`;
  return `This file is too large to open (${(b.size / 1048576).toFixed(1)} MB).`;
}
function renderEditor(): void {
  hideSuggest();
  const b = activeBuf();
  const big = showBig(b);
  for (const x of buffers.values()) x.ta?.classList.toggle('hidden', x !== b);
  const empty = $('#editorEmpty');
  // A notebook shows as cells (notebook.ts), and a Word/PowerPoint/Excel/PDF file as a document (docview.ts), over the
  // editor, which keeps their source. Both are asked, so the one not showing hides.
  if ([renderNotebook(b), renderDocFile(b)].some(Boolean)) {
    b?.ta?.classList.add('hidden');
    empty.classList.add('hidden');
    hlLines.replaceChildren(); hlBoxes.replaceChildren(); gutLines.replaceChildren();
    closeFind();
    queueMinimap();
    updateStatus();
    return;
  }
  // A huge file shows its BigSurface in #bigHost, over the code layers (bigfile.ts).
  if (big) {
    empty.classList.add('hidden');
    hlLines.replaceChildren(); hlBoxes.replaceChildren(); gutLines.replaceChildren();
    if (typeHand) typeHand.el.hidden = true;
    updateSliders();
    updateStatus();
    // As for code below: only take focus from nothing or another editor, never from a field being typed in.
    if (document.activeElement === document.body || (document.activeElement?.classList.contains('ta') && document.activeElement !== splitTa.input)) b!.big!.surface.focus();
    return;
  }
  if (b?.kind !== 'text') {
    const wasHidden = empty.classList.contains('hidden');
    empty.classList.remove('hidden');
    if (b?.kind === 'image' && b.url) showImage(empty, b);
    else if (b?.kind === 'video' && b.url) showVideo(empty, b);
    else if (b?.kind === 'pdf' && b.url) showPdf(empty, b);
    else {
      empty.classList.remove('img-mode');
      delete empty.dataset.img;
      empty.innerHTML = b ? fileNoteHtml(b.path, editorNote(b)) : welcomeHtml();
    }
    if (wasHidden || !b) {
      empty.classList.remove('enter');
      const _reflow = empty.offsetWidth;
      empty.classList.add('enter');
      empty.addEventListener('animationend', () => empty.classList.remove('enter'), { once: true });
    }
    hlLines.replaceChildren(); hlBoxes.replaceChildren(); gutLines.replaceChildren();
    if (typeHand) typeHand.el.hidden = true;
    updateSliders();
    closeFind();
    updateStatus();
    return;
  }
  empty.classList.add('hidden');
  empty.classList.remove('enter');
  if (findOpen) void runFind(false);
  renderCode();
  if (document.activeElement === document.body || (document.activeElement?.classList.contains('ta') && document.activeElement !== splitTa.input)) b.ta?.focus({ preventScroll: true });
}
const fileNoteHtml = (path: string, note: string) => `<div><h4>${esc(baseName(path))}</h4><div>${esc(note)}</div></div>`;
function fmtSize(n: number): string {
  if (n < 1024) return `${n} B`;
  return n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`;
}
// Videos open in a player fitted to the editor; Chromium streams the file, so size doesn't matter.
function showVideo(el: HTMLElement, b: EditorBuffer): void {
  el.classList.add('img-mode');
  if (el.dataset.img === b.url) return; // already showing it: keep its place
  el.dataset.img = b.url;
  el.innerHTML = `<div class="img-stage fit"><video src="${escAttr(b.url ?? '')}" controls preload="metadata"></video></div>
    <div class="img-meta"><span class="img-dims">Loading</span><span>${fmtSize(b.size)}</span></div>`;
  const v = $<HTMLVideoElement>('video', el);
  v.onloadedmetadata = () => { $('.img-dims', el).textContent = `${v.videoWidth} × ${v.videoHeight}`; };
  v.onerror = () => { el.classList.remove('img-mode'); delete el.dataset.img; el.innerHTML = fileNoteHtml(b.path, editorNote(b)); };
}
// PDFs open in Chromium's own viewer (pages, zoom, search, print), filling the editor.
function showPdf(el: HTMLElement, b: EditorBuffer): void {
  el.classList.add('img-mode');
  if (el.dataset.img === b.url) return; // already showing it: keep its page
  el.dataset.img = b.url;
  // Only a PDF Breeze can't open as text gets here (docview.ts shows the rest): one too big for the editor, or locked.
  const why = b.size > 25 * 1048576 ? `Too large to edit as code (${fmtSize(b.size)})` : 'Encrypted or damaged, so it can\'t be edited as code';
  el.innerHTML = `<div class="df-bar"><span class="df-kind">PDF</span><span class="df-end"></span><span class="df-note">${esc(why)}</span></div>
    <iframe class="pdf-frame" src="${escAttr(b.url ?? '')}" title="${escAttr(baseName(b.path))}"></iframe>`;
}
// Images open in a viewer: fitted to the editor, click to see them at actual size.
function showImage(el: HTMLElement, b: EditorBuffer): void {
  el.classList.add('img-mode');
  if (el.dataset.img === b.url) return; // already showing it: keep its zoom and scroll
  el.dataset.img = b.url;
  el.innerHTML = `<div class="img-stage fit"><img src="${escAttr(b.url ?? '')}" alt="${escAttr(baseName(b.path))}" draggable="false"></div>
    <div class="img-meta"><span class="img-dims">Loading</span><span>${fmtSize(b.size)}</span><span class="img-zoom hidden"></span></div>`;
  const stage = $('.img-stage', el), img = $<HTMLImageElement>('img', el), zoom = $('.img-zoom', el);
  const shrunk = () => img.naturalWidth > img.clientWidth + 1 || img.naturalHeight > img.clientHeight + 1;
  const hint = () => {
    const fit = stage.classList.contains('fit');
    zoom.textContent = fit ? 'Fit to window · click to zoom' : 'Actual size · click to fit';
    zoom.classList.toggle('hidden', fit && !shrunk());
    stage.classList.toggle('zoomable', !fit || shrunk());
  };
  img.onload = () => { $('.img-dims', el).textContent = `${img.naturalWidth} × ${img.naturalHeight}`; hint(); };
  img.onmouseenter = hint; // panels may have been resized since it loaded
  img.onerror = () => { el.classList.remove('img-mode'); el.innerHTML = fileNoteHtml(b.path, 'Breeze couldn\'t load this image.'); };
  img.onclick = e => {
    const fit = stage.classList.contains('fit');
    if (fit && !shrunk()) return;
    // Zoom in around the clicked point.
    const r = img.getBoundingClientRect(), s = stage.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    stage.classList.toggle('fit');
    if (fit) {
      stage.scrollLeft = img.offsetLeft + fx * img.naturalWidth - (e.clientX - s.left);
      stage.scrollTop = img.offsetTop + fy * img.naturalHeight - (e.clientY - s.top);
    }
    hint();
  };
}
function welcomeHtml(): string {
  const k = (keys: string, what: string) => `<span>${what}</span><kbd>${keys}</kbd>`;
  const keys = rootInfo
    ? k('Ctrl+P', 'Go to file') + k('Ctrl+N', 'New file') + k('Ctrl+Shift+F', 'Search files') + k('Ctrl+`', 'Terminal')
    : k('Ctrl+O', 'Open folder') + k('Ctrl+B', 'Toggle side bar') + k('Ctrl+Alt+B', 'Toggle agents');
  return `<div><img src="../../assets/brand/Agent.png" alt="" draggable="false"><h4>${rootInfo ? 'No file open' : 'Open a folder to start'}</h4><div class="keys">${keys}</div></div>`;
}
function queueRender(): void {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderCode(); });
}

// Overlay boxes (find hits, squiggles) are placed through the DOM, not style attributes.
function box(cls: string, top: number, left: number, width?: number): HTMLElement {
  const d = document.createElement('div');
  d.className = cls;
  d.style.top = `${top}px`;
  d.style.left = `${left}px`;
  if (width != null) d.style.width = `${width}px`;
  return d;
}
function findBoxes(b: EditorBuffer, cw: number): HTMLElement[] {
  if (!findOpen || !findLen || findQuery !== findInput.value || findQueryCase !== findCase) return [];
  let vis = findHits.length > 3000 ? findHits.slice(Math.max(0, findIdx - 1500), findIdx + 1500) : findHits;
  // Typed since the search: until the new hits come in, only the old ones the text still has are drawn.
  if (findText !== b.text) {
    const n = findCase ? findQuery : findQuery.toLowerCase();
    vis = vis.filter(off => { const got = b.text.slice(off, off + findLen); return (findCase ? got : got.toLowerCase()) === n; });
  }
  // Only the hits in the drawn window get a box.
  const starts = lineStartsOf(b.text);
  return vis.filter(off => inWindow(rowOn(b, lineOfOffset(starts, off)))).map(off => {
    const ln = lineOfOffset(starts, off), ls = starts[ln];
    const lt = b.text.slice(ls, lineEnd(b.text, ls));
    const x = codeX(lt, off - ls, cw), w = codeX(lt, off - ls + findLen, cw) - x;
    return box(off === findHits[findIdx] ? 'hit cur' : 'hit', rowOn(b, ln) * LINE_H, x, Math.max(w, 2));
  });
}
// Syntax errors: a red line, a squiggle under the mistake and the message after the code.
// While an edit has added or removed lines they wait for the next check instead of drifting.
function visibleDiags(b: EditorBuffer, lineCount: number): Map<number, Diag> {
  const errAt = new Map<number, Diag>();
  if (!b.diags?.length || b.diagLines !== lineCount) return errAt;
  for (const d of b.diags) {
    const ln = Math.min(d.line, lineCount - 1);
    const cur = errAt.get(ln);
    if (!cur || (cur.sev === 2 && d.sev !== 2)) errAt.set(ln, d); // an error outranks a warning on its line
  }
  return errAt;
}
function squiggles(b: EditorBuffer, cw: number): HTMLElement[] {
  if (!b.diags?.length) return [];
  const text = b.text, starts = lineStartsOf(text);
  if (b.diagLines !== starts.length) return [];
  // Only the drawn window's: a file full of problems rebuilt hundreds of boxes on every keystroke.
  const shown = b.diags.filter(d => inWindow(rowOn(b, Math.min(d.line, starts.length - 1))));
  return shown.map(d => {
    const ln = Math.min(d.line, starts.length - 1), lt = text.slice(starts[ln], lineEnd(text, starts[ln]));
    const from = Math.min(d.col, lt.length), to = Math.min(lt.length, d.col + d.len);
    const x = codeX(lt, from, cw);
    return box(d.sev === 2 ? 'squig warn' : 'squig', rowOn(b, ln) * LINE_H + LINE_H - 6, x, Math.max(codeX(lt, to, cw) - x, cw));
  });
}
/* ----- Matching tags: with the caret in an opening or closing tag, both halves light up ----- */
interface TagSpan { start: number; end: number; nameStart: number; nameEnd: number; }
// Pairs every opening tag with its closing tag (void and self-closing tags have no partner; stray closers are ignored).
function tagPairs(text: string, xml: boolean): [TagSpan, TagSpan][] {
  const re = /<!--[\s\S]*?(?:-->|$)|<(\/?)([A-Za-z][\w:.-]*)([^>]*)>/g;
  const stack: { name: string; span: TagSpan }[] = [];
  const pairs: [TagSpan, TagSpan][] = [];
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m[0].startsWith('<!--')) continue;
    const name = xml ? m[2] : m[2].toLowerCase();
    const nameStart = m.index + 1 + m[1].length;
    const span = { start: m.index, end: m.index + m[0].length, nameStart, nameEnd: nameStart + m[2].length };
    if (m[1]) {
      const at = stack.map(s => s.name).lastIndexOf(name);
      if (at === -1) continue;
      pairs.push([stack[at].span, span]);
      stack.length = at; // anything opened after it was left open
    } else if (!m[3].endsWith('/') && (xml || !VOID_HTML.has(name))) stack.push({ name, span });
  }
  return pairs;
}
// The buffer's tag pairs, found again only when its text changes (the caret moving doesn't rescan the file).
const tagCache = new WeakMap<EditorBuffer, { text: string; pairs: [TagSpan, TagSpan][] }>();
function tagPairsOf(b: EditorBuffer): [TagSpan, TagSpan][] {
  const c = tagCache.get(b);
  if (c?.text === b.text) return c.pairs;
  const pairs = tagPairs(b.text, ['xml', 'svg', 'jsx', 'tsx'].includes(extOf(b.path)));
  tagCache.set(b, { text: b.text, pairs });
  return pairs;
}
// The two tags around the caret as offset ranges to mark: exactly the tag names, so the boxes hug the letters.
function tagMarks(b: EditorBuffer): [number, number][] {
  const lexer = langOf(b.path)[0], ext = extOf(b.path);
  if ((lexer !== 'html' && ext !== 'jsx' && ext !== 'tsx') || b.text.length > 200000) return [];
  if (!b.ta) return [];
  const caret = b.ta.selectionStart;
  const hit = (t: TagSpan, strict: boolean) => (strict ? t.start < caret && caret < t.end : t.start <= caret && caret <= t.end);
  const pairs = tagPairsOf(b);
  const pair = pairs.find(p => p.some(t => hit(t, true))) ?? pairs.find(p => p.some(t => hit(t, false)));
  return pair ? pair.map(t => [t.nameStart, t.nameEnd] as [number, number]) : [];
}
function tagBoxes(b: EditorBuffer, cw: number): HTMLElement[] {
  return tagMarks(b).filter(([from]) => rowOn(b, lineAt(b.text, from)) >= 0).map(([from, to]) => {
    const ln = lineAt(b.text, from), ls = lineStart(b.text, from);
    const lt = b.text.slice(ls, lineEnd(b.text, ls));
    const x = codeX(lt, from - ls, cw);
    return box('tagpair', rowOn(b, ln) * LINE_H, x, Math.max(codeX(lt, to - ls, cw) - x, 2));
  });
}
/* ----- Scope guides: a thin line from a tag's or block's first line down to its end ----- */
// from/to are lines: the guide runs below line `from` and stops at the top of line `to`.
// gaps: runs of inner lines [a, b) whose text starts at or left of the guide, so the guide fades out behind them.
interface Block { from: number; to: number; start: number; end: number; col: number; gaps?: [number, number][]; }
const blockCache = new WeakMap<EditorBuffer, { text: string; lines: number; blocks: Block[] }>();
// Work on a whole file waits for typing to pause (a few ms a key in a long file): false from an edit until PAUSE_MS
// after it, when the editors draw again.
const PAUSE_MS = 250;
const pauses = new WeakMap<EditorBuffer, { text: string; over: boolean; timer: TimeoutId }>();
function typingPaused(b: EditorBuffer): boolean {
  const was = pauses.get(b);
  if (was?.text === b.text) return was.over;
  clearTimeout(was?.timer);
  const p = { text: b.text, over: false, timer: setTimeout(() => {
    p.over = true;
    if (b.path === active) queueRender();
    if (b.path === splitPath) paintSplit();
  }, PAUSE_MS) };
  pauses.set(b, p);
  return false;
}
// Every {} [] () pair as [open, close] offsets, skipping strings and comments.
const OPENER: Record<string, string> = { '}': '{', ']': '[', ')': '(' };
function bracketPairs(text: string): [number, number][] {
  const pairs: [number, number][] = [], stack: number[] = [];
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '/' && text[i + 1] === '/') {
      const nl = text.indexOf('\n', i);
      if (nl === -1) {
        break;
      }
      i = nl + 1;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      const e = text.indexOf('*/', i + 2);
      if (e === -1) {
        break;
      }
      i = e + 2;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      let j = i + 1;
      while (j < text.length && text[j] !== c && (c === '`' || text[j] !== '\n')) j += text[j] === '\\' ? 2 : 1;
      i = j + 1;
      continue;
    }
    if (c === '{' || c === '[' || c === '(') {
      stack.push(i);
    } else if (OPENER[c]) {
      let at = stack.length - 1;
      while (at >= 0 && text[stack[at]] !== OPENER[c]) at--;
      if (at !== -1) { pairs.push([stack[at], i]); stack.length = at; }
    }
    i++;
  }
  return pairs;
}
function blocksOf(b: EditorBuffer): Block[] {
  const c = blockCache.get(b);
  if (c?.text === b.text) return c.blocks;
  const lineCount = lineStartsOf(b.text).length;
  // Typing inside a line moves no block's first or last line, so the guides from before stand until typing pauses.
  if (c && c.lines === lineCount && !typingPaused(b)) return c.blocks;
  const text = b.text, lexer = langOf(b.path)[0], ext = extOf(b.path);
  const blocks: Block[] = [];
  if (text.length <= 200000) {
    const starts = lineStartsOf(text);
    const indentOf = (ln: number) => {
      const lt = text.slice(starts[ln], lineEnd(text, starts[ln]));
      return visualCol(lt, lt.length - lt.trimStart().length);
    };
    const add = (open: number, close: number) => {
      const from = lineOfOffset(starts, open), to = lineOfOffset(starts, close);
      if (to - from < 2) return;
      const col = Math.min(indentOf(from), indentOf(to)), gaps: [number, number][] = [];
      for (let j = from + 1; j < to; j++) {
        if (!text.slice(starts[j], lineEnd(text, starts[j])).trim() || indentOf(j) > col) continue;
        const g = gaps[gaps.length - 1];
        if (g && g[1] === j) g[1] = j + 1; else gaps.push([j, j + 1]);
      }
      blocks.push({ from, to, start: open, end: close + 1, col, gaps: gaps.length ? gaps : undefined });
    };
    if (lexer === 'html' || ext === 'jsx' || ext === 'tsx') {
      for (const [o, cl] of tagPairsOf(b)) add(o.start, cl.start);
    }
    if (['js', 'css', 'json', 'java', 'rs', 'cs', 'cpp', 'go', 'php', 'kt'].includes(lexer)) for (const [o, cl] of bracketPairs(text)) add(o, cl);
    if (lexer === 'py') {
      // Python blocks are the lines indented under a line that ends with ':'.
      const raw = text.split('\n');
      raw.forEach((lt, i) => {
        if (!/:\s*(?:#.*)?$/.test(lt) || !lt.trim()) return;
        const ind = indentOf(i);
        let last = i;
        for (let j = i + 1; j < raw.length; j++) {
          if (!raw[j].trim()) continue;
          if (indentOf(j) <= ind) break;
          last = j;
        }
        if (last > i) blocks.push({ from: i, to: last + 1, start: starts[i], end: starts[last] + raw[last].length, col: ind });
      });
    }
  }
  blockCache.set(b, { text, lines: lineCount, blocks });
  return blocks;
}
// Guides for the blocks in view; the innermost one around the caret is brighter.
function guideBoxes(b: EditorBuffer, caret: number, cw: number, first = winFirst, last = winLast, folds = new FoldMap()): HTMLElement[] {
  const blocks = blocksOf(b);
  let on: Block | undefined;
  for (const k of blocks) if (k.start <= caret && caret <= k.end && (!on || k.end - k.start < on.end - on.start)) on = k;
  return blocks.filter(k => !folds.hides(k.from) && folds.row(k.to) > first && folds.row(k.from) < last).map(k => {
    const top = folds.row(k.from) + 1;
    const d = box(k === on ? 'guide on' : 'guide', top * LINE_H, k.col * cw);
    d.style.height = `${(folds.row(k.to) - top) * LINE_H}px`;
    if (k.gaps) {
      // Soft cut: the line fades out a few px before the text and back in after it.
      const F = 4, stops = ['#000 0'];
      for (const [a, z] of k.gaps) {
        const y0 = (folds.row(a) - top) * LINE_H, y1 = (folds.row(z) - top) * LINE_H;
        if (y0 >= y1) continue; // folded away
        stops.push(`#000 ${y0 - F}px`, `transparent ${y0 + 2}px`, `transparent ${y1 - 2}px`, `#000 ${y1 + F}px`);
      }
      d.style.maskImage = `linear-gradient(${stops.join(', ')})`;
    }
    return d;
  });
}
let tagKey = '';
function lineHtml(h: string, i: number, add: Set<number> | undefined, d: Diag | undefined, del?: Set<number>, shut = false, types?: string): string {
  const cls = ['ln', add?.has(i) ? 'added' : '', del?.has(i) ? 'removed' : '', d ? (d.sev === 2 ? 'warn' : 'err') : '', i === curLine ? 'cur-line' : ''].filter(Boolean).join(' ');
  const msg = d ? `<span class="diag-msg">${esc(d.msg)}</span>` : types ? `<span class="type-hint">${esc(types)}</span>` : '';
  const chip = shut ? `<span class="fold-chip" data-unfold="${i}" title="Unfold"></span>` : '';
  return `<div class="${cls}">${h}${chip}${msg}</div>`;
}
function gutterHtml(path: string, i: number, d: Diag | undefined, mark?: ChangeMark, marked = false, fold?: 'open' | 'shut'): string {
  const cls = [i === curLine ? 'cur' : '', d ? (d.sev === 2 ? 'warn' : 'err') : '', mark ? `git-${mark}` : ''].filter(Boolean).join(' ');
  const attrs = (cls ? ` class="${cls}"` : '') + (d ? ` title="${escAttr(d.msg)}"` : '');
  const chevron = fold ? `<span class="fold-btn${fold === 'shut' ? ' shut' : ''}" data-fold="${i}" title="${fold === 'shut' ? 'Unfold (Ctrl+Shift+])' : 'Fold (Ctrl+Shift+[)'}"></span>` : '';
  return `<div${attrs}>${markDot(i, marked)}${lineNoHtml(path, i)}${chevron}</div>`;
}

/* ----- Code folding: a chevron beside the first line of each function, tag or block ----- */
// Each buffer's folds, first line → closing line, and the text they were last matched to.
const foldState = new WeakMap<EditorBuffer, { text: string; folds: Map<number, number> }>();
// First line → closing line of every block that can fold, the longest where several start on one line.
const foldableCache = new WeakMap<Block[], Map<number, number>>();
function foldable(b: EditorBuffer): Map<number, number> {
  const blocks = blocksOf(b);
  let m = foldableCache.get(blocks);
  if (!m) {
    m = new Map();
    for (const k of blocks) if (k.to - k.from >= 2 && k.to > (m.get(k.from) ?? 0)) m.set(k.from, k.to);
    foldableCache.set(blocks, m);
  }
  return m;
}
const isFolded = (b: EditorBuffer, line: number) => !!foldState.get(b)?.folds.has(line);
// The row a line is drawn on in the main editor, -1 when it is folded away.
const rowOn = (b: EditorBuffer, line: number): number => (b.ta?.folds.hides(line) ? -1 : b.ta?.folds.row(line) ?? line);
const inWindow = (row: number) => row >= winFirst && row < winLast;
function applyFolds(b: EditorBuffer): void {
  const map = new FoldMap([...(foldState.get(b)?.folds ?? [])].map(([from, to]) => ({ from, to })));
  if (b.ta && map.key !== b.ta.folds.key) b.ta.setFolds(map);
}
// Brings the folds up to the editor's text (moved with their lines, dropped when their block has gone).
function syncFolds(b: EditorBuffer): void {
  const st = foldState.get(b), ta = b.ta;
  if (!st || !ta) return;
  const text = ta.value;
  if (st.text !== text) {
    const edits = editsFor(st.text, text, ta.lastEdits);
    const move = (line: number) => shiftLinesByEdits([line], st.text, edits)[0];
    st.folds = new Map([...st.folds].map(([from, to]) => [move(from), move(to)]));
    st.text = text;
  }
  // The buffer catches up in the input handler; only then are the blocks those of this text.
  if (b.text === text && st.folds.size) {
    const now = foldable(b);
    for (const from of [...st.folds.keys()]) {
      const to = now.get(from);
      if (to == null) st.folds.delete(from); else st.folds.set(from, to);
    }
  }
  applyFolds(b);
}
// Opens every fold hiding one of these offsets (a jump, a find hit, an undo). True when one did.
function openFolds(b: EditorBuffer, offsets: number[]): boolean {
  const st = foldState.get(b), ta = b.ta;
  if (!st?.folds.size || !ta) return false;
  const starts = lineStartsOf(ta.value), lines = offsets.map(o => lineOfOffset(starts, o));
  const shut = [...st.folds].filter(([from, to]) => lines.some(l => l > from && l < to));
  if (!shut.length) return false;
  for (const [from] of shut) st.folds.delete(from);
  applyFolds(b);
  return true;
}
function setFolded(b: EditorBuffer, from: number, shut: boolean): void {
  const ta = b.ta;
  if (!ta) return;
  syncFolds(b);
  const st = foldState.get(b) ?? { text: ta.value, folds: new Map<number, number>() };
  if (shut) {
    const to = foldable(b).get(from);
    if (to == null) return;
    // A cursor inside would open it again at once: it moves to the end of the first line.
    const starts = lineStartsOf(ta.value), end = lineEnd(ta.value, starts[from]);
    const out = (o: number) => { const l = lineOfOffset(starts, o); return l > from && l < to ? end : o; };
    ta.setSelections(ta.selections.map(s => ({ anchor: out(s.anchor), head: out(s.head) })), ta.primaryIndex);
    st.folds.set(from, to);
  } else if (!st.folds.delete(from)) return;
  foldState.set(b, st);
  applyFolds(b);
  renderCode();
}
// Ctrl+Shift+[ folds the innermost block round the caret; Ctrl+Shift+] opens the one folded on its line.
function foldAtCaret(b: EditorBuffer, shut: boolean): void {
  const ta = b.ta;
  if (!ta) return;
  const line = lineOfOffset(lineStartsOf(ta.value), ta.selectionStart);
  if (!shut) { setFolded(b, line, false); return; }
  let best = -1;
  for (const [from, to] of foldable(b)) if (from <= line && line <= to && from > best && !isFolded(b, from)) best = from;
  if (best >= 0) setFolded(b, best, true);
}

/* ----- Line marks ----- */
// A dot before a line number: grey while the pointer is on the line, red once clicked, for marking lines to come
// back to. Kept per file in each folder, and moved with their lines as the file is edited.
const lineMarks = new Map<string, Set<number>>(); // path → 0-based lines
const marksKey = () => `breeze.marks:${rootInfo?.root ?? ''}`;
const markDot = (i: number, on: boolean) => `<span class="mark-dot${on ? ' on' : ''}" data-mark="${i}" title="${on ? 'Remove mark' : 'Mark this line'}"></span>`;
function loadMarks(): void {
  lineMarks.clear();
  for (const [p, lines] of Object.entries(store.get<Record<string, number[]>>(marksKey(), {}))) lineMarks.set(p, new Set(lines));
}
function saveMarks(): void {
  const saved = [...lineMarks].filter(([, s]) => s.size).map(([p, s]) => [p, [...s].sort((a, c) => a - c)]);
  store.set(marksKey(), Object.fromEntries(saved));
}
function repaintMarks(path: string): void {
  if (path === active) queueRender();
  if (path === splitPath) paintSplit();
}
function toggleMark(path: string | null, line: number): void {
  if (!path) return;
  const s = lineMarks.get(path) ?? new Set<number>();
  if (!s.delete(line)) s.add(line);
  lineMarks.set(path, s);
  saveMarks();
  repaintMarks(path);
}
// The edits that turn `before` into `after`, for moving marks and breakpoints (see shiftLinesByEdits). The surface's
// own edits, one per cursor, are used when they describe this change; otherwise the change is diffed into one edit.
function editsFor(before: string, after: string, edits: readonly TextEdit[] | null): readonly TextEdit[] {
  const fits = !!edits?.length && edits.reduce((n, e) => n + e.text.length - (e.end - e.start), before.length) === after.length;
  return fits ? edits! : [markEdit(before, after)];
}
// The lines edited, as numbered in `after`. Null when the edit joined or split lines.
function linesEdited(before: string, after: string, edits: readonly TextEdit[] | null): number[] | null {
  const lines: number[] = [];
  let by = 0;
  for (const e of editsFor(before, after, edits)) {
    if (e.text.includes('\n') || before.slice(e.start, e.end).includes('\n')) return null;
    lines.push(lineAt(after, e.start + by));
    by += e.text.length - (e.end - e.start);
  }
  return lines;
}
function shiftMarks(path: string, before: string, after: string, edits: readonly TextEdit[] | null = null): void {
  const s = lineMarks.get(path);
  if (!s?.size || before === after) return;
  const moved = shiftLinesByEdits([...s], before, editsFor(before, after, edits));
  if (moved.length === s.size && moved.every(m => s.has(m))) return;
  lineMarks.set(path, new Set(moved));
  saveMarks();
}
// One edit from `before` to `after`, its start found after the shared end (not textEdit's start-first), so a line
// added or removed that begins like the next one ("const a…", "const b…") counts as that line, not the text after it.
function markEdit(before: string, after: string): TextEdit {
  let suf = 0;
  while (suf < before.length && suf < after.length && before[before.length - 1 - suf] === after[after.length - 1 - suf]) suf++;
  const most = Math.min(before.length, after.length) - suf;
  let p = 0;
  while (p < most && before[p] === after[p]) p++;
  return { start: p, end: before.length - suf, text: after.slice(p, after.length - suf) };
}
// Next or previous mark from the caret, through every marked file in path order, round to the start again.
function jumpMark(dir: 1 | -1): void {
  const before = (a: { path: string; line: number }, b: { path: string; line: number }) => (a.path === b.path ? a.line - b.line : a.path < b.path ? -1 : 1);
  const all = [...lineMarks].flatMap(([path, s]) => [...s].map(line => ({ path, line }))).sort(before);
  if (!all.length) { toast('No marks yet. Click the dot before a line number to add one.'); return; }
  const b = activeText();
  const here = { path: active ?? '', line: b ? lineAt(b.text, b.ta.selectionStart) : -1 };
  const to = dir > 0 ? all.find(m => before(m, here) > 0) ?? all[0] : [...all].reverse().find(m => before(m, here) < 0) ?? all[all.length - 1];
  openFile(to.path, { line: to.line, col: 0 });
}
// A file or folder was moved: `move` maps each old path to its new one.
function renameMarks(move: (path: string) => string): void {
  const moved = [...lineMarks].map(([p, s]) => [move(p), s] as const);
  lineMarks.clear();
  for (const [p, s] of moved) lineMarks.set(p, s);
  saveMarks();
}
for (const [gutter, path] of [['#gutter', () => active], ['#splitGutter', () => splitPath]] as const) {
  $(gutter).addEventListener('click', e => {
    const dot = (e.target as HTMLElement).closest<HTMLElement>('[data-mark]');
    if (dot) { toggleMark(path(), Number(dot.dataset.mark)); return; }
    const no = (e.target as HTMLElement).closest<HTMLElement>('[data-bp]');
    if (no) { toggleBreakpoint(path(), Number(no.dataset.bp)); return; }
    const fold = (e.target as HTMLElement).closest<HTMLElement>('[data-fold]'), b = activeText();
    if (fold && b) setFolded(b, Number(fold.dataset.fold), !isFolded(b, Number(fold.dataset.fold)));
  });
}


const OVERSCAN = 40;
let winFirst = 0, winLast = 0, winTotal = 1;

const hlCache = new WeakMap<EditorBuffer, HlDoc>();
// Lines past the view whose engine colours are fetched with it, so the minimap and a short scroll have them.
const HL_MARGIN = 150;
// Re-lexes only when the text changed (and then only around the edit), so scrolling never re-highlights. A file the
// engine holds gets its tokens from there (hlsync.ts), for the lines around the ones `view` shows.
function highlighted(b: EditorBuffer, view: CodeSurface | null = b.ta): HlDoc {
  const lexer = langOf(b.path)[0];
  const c = hlCache.get(b);
  const text = b.text;
  if (b.doc != null && view) {
    const lines = c?.text === text ? c.lines : lineStartsOf(text);
    const rows = view.folds.count(lines.length), [vf, vl] = visibleLines(view, rows);
    const first = view.folds.line(Math.max(0, vf - HL_MARGIN)), last = view.folds.line(Math.max(0, Math.min(rows, vl + HL_MARGIN) - 1));
    const e = engineHl(b, lexer, lines, first, last - first + 1);
    if (e) {
      if (c?.text === text && c.lexer === lexer && c.eng === e.key) return c;
      const d: HlDoc = { text, lexer, starts: e.starts, kinds: e.kinds, lines, html: [], eng: e.key };
      hlCache.set(b, d);
      return d;
    }
  }
  if (c?.text === text && c.lexer === lexer && !c.eng) return c;
  // Engine tokens cover only the lines fetched, so they are never re-lexed from.
  const prev = c && !c.eng && c.lexer === lexer && LEXERS[lexer] && text.length <= HL_MAX && c.text.length <= HL_MAX ? c : undefined;
  let toks: HlToks;
  if (prev && INCREMENTAL.has(lexer)) toks = relex(prev, text);
  else if (prev && text.length > HL_EXACT_MAX) { toks = shiftToks(prev, text); exactLater(b); }
  else toks = fullToks(text, lexer);
  const d: HlDoc = { text, lexer, ...toks, lines: lineStartsOf(text), html: [] };
  hlCache.set(b, d);
  return d;
}
// After a pause in typing, a big HTML or CSS file gets its exact colours back.
const exactTimers = new WeakMap<EditorBuffer, TimeoutId>();
function exactLater(b: EditorBuffer): void {
  clearTimeout(exactTimers.get(b));
  exactTimers.set(b, setTimeout(() => {
    const c = hlCache.get(b);
    if (!c || c.text !== b.text) return; // highlighted() runs again on the next draw
    hlCache.set(b, { ...c, ...fullToks(c.text, c.lexer), html: [] });
    if (b.path === active) queueRender();
    if (b.path === splitPath) paintSplit();
  }, 400));
}
function visibleLines(ta: CodeSurface, total: number): [number, number] {
  const first = clamp(Math.floor((ta.scrollTop - 10) / LINE_H), 0, total - 1);
  const last = clamp(Math.ceil((ta.scrollTop + (ta.clientHeight || 800)) / LINE_H), 0, total);
  return [first, last];
}

/* ----- Very long lines: "Show more" ----- */
// How much of each long line the user has asked to see, per file (lineHtmlOf draws the rest as a chip).
const longShown = new WeakMap<EditorBuffer, Map<number, number>>();
const shownOf = (b: EditorBuffer, line: number) => longShown.get(b)?.get(line) ?? LONG_LINE;
// The chip sits in the drawn lines, under the editing surface that takes the pointer, so it is found by position.
const chipAt = (e: MouseEvent) => document.elementsFromPoint(e.clientX, e.clientY).find(el => el.matches('.show-more, .fold-chip')) as HTMLElement | undefined;
for (const [area, bufOf] of [[$('#editor .code'), activeBuf], [$('.split-editor .code'), () => splitBuf()]] as const) {
  let hot: HTMLElement | undefined;
  // Live lists: most files draw no chip, and then a mouse move skips the hit test of every element under the pointer.
  const folds = area.getElementsByClassName('fold-chip'), mores = area.getElementsByClassName('show-more');
  area.addEventListener('mousemove', e => {
    const chip = folds.length || mores.length ? chipAt(e) : undefined;
    if (chip === hot) return;
    hot?.classList.remove('hot');
    hot = chip;
    hot?.classList.add('hot');
    area.classList.toggle('over-more', !!hot);
  });
  area.addEventListener('mouseleave', () => { hot?.classList.remove('hot'); hot = undefined; area.classList.remove('over-more'); });
  // Capture: the chip's press must not also place the caret.
  area.addEventListener('pointerdown', e => {
    const chip = chipAt(e), b = bufOf();
    if (!chip || !b || e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (chip.dataset.unfold != null) { setFolded(b, Number(chip.dataset.unfold), false); return; }
    const line = Number(chip.dataset.more), m = longShown.get(b) ?? new Map<number, number>();
    m.set(line, shownOf(b, line) + LONG_LINE_STEP);
    longShown.set(b, m);
    hot = undefined; area.classList.remove('over-more');
    if (b.path === active) renderCode();
    if (b.path === splitPath) paintSplit();
  }, true);
}
function renderCode(): void {
  const b = activeText();
  if (!b) return;
  if (nbShown(b)) { renderNotebook(b); return; }
  if (dfShown(b)) { renderDocFile(b); return; }
  syncFolds(b);
  applyPendingScroll(b);
  const doc = highlighted(b);
  const count = doc.lines.length;
  const folds = b.ta.folds, shown = folds.count(count), can = foldable(b);
  winTotal = shown;
  curLine = lineOfOffset(doc.lines, b.ta.selectionStart);
  const cw = measureChar();
  const errAt = visibleDiags(b, count);
  const types = b.typeHints?.lines === count ? b.typeHints.at : undefined; // a new or removed line: until they're asked for again
  const add = added[b.path], del = removed[b.path];
  const marks = changeMarks(b), marked = lineMarks.get(b.path);
  const [vf, vl] = visibleLines(b.ta, shown);
  winFirst = Math.max(0, vf - OVERSCAN);
  winLast = Math.min(shown, vl + OVERSCAN);
  const rows: string[] = [], nums: string[] = [];
  swatchCss = CSS_FILE.test(b.path);
  for (let row = winFirst; row < winLast; row++) {
    const i = folds.line(row);
    const lt = doc.text.slice(doc.lines[i], lineEnd(doc.text, doc.lines[i]));
    const shut = isFolded(b, i);
    rows.push(lineHtml(withSwatches(lineHtmlOf(doc, i, shownOf(b, i)), lt), i, add, errAt.get(i), del, shut, types?.get(i)));
    nums.push(gutterHtml(b.path, i, errAt.get(i), marks?.get(i), !!marked?.has(i), shut ? 'shut' : can.has(i) ? 'open' : undefined));
  }
  patchRows(hlLines, rows);
  paintSwatches(hlLines);
  hlLines.style.top = `${winFirst * LINE_H}px`;
  patchRows(gutLines, nums);
  gutLines.style.top = `${winFirst * LINE_H}px`;
  paintBoxes(b, cw);
  placeTypeHand(b, cw);
  tagKey = `${b.path}:${b.ta.selectionStart}:${b.text.length}`;
  $('#gutter').style.width = `${Math.max(3, String(count).length) * 8 + 48}px`; // +8 each for the mark dot and the breakpoint dot
  // The surface painted before these lines were drawn; repaint so carets on measured (non-ASCII) lines match them.
  b.ta.refresh();
  syncScroll();
  updateStatus();
}
function paintBoxes(b: EditorBuffer & { ta: CodeSurface }, cw: number): void {
  patchBoxes(hlBoxes, [...guideBoxes(b, b.ta.selectionStart, cw, winFirst, winLast, b.ta.folds), ...findBoxes(b, cw), ...squiggles(b, cw), ...tagBoxes(b, cw), ...typingCaretBox(b, cw)]);
}
function syncScroll(): void {
  const b = activeText();
  if (!b) return;
  // Scrolled past the rendered window: draw the new one (cheap, the highlighting is cached).
  const [vf, vl] = visibleLines(b.ta, winTotal);
  if (vf < winFirst || vl > winLast) { renderCode(); return; }
  hlInner.style.transform = `translate(${-b.ta.scrollLeft}px, ${-b.ta.scrollTop}px)`;
  gutInner.style.transform = `translateY(${-b.ta.scrollTop}px)`;
  updateSliders(b.ta);
}

/* ----- Scroll sliders on an editor's right and bottom edges (native scrollbars are hidden) ----- */
// Returns the function that brings the slider up to date with its surface. The track runs the host's length on its
// axis less an inset at each end (SLIDER_INSET, as in .v-slider and .h-slider), so the thumb never touches the tab bar
// or the edges; its room is worked out from the host because the track itself measures 0 while it is hidden. The
// thumb is a quarter of the room at most, so it reads as a handle rather than a bar. The horizontal track also stops
// short of the right edge (H_SLIDER_END) so it never runs under the vertical one.
const SLIDER_INSET = 6, H_SLIDER_END = 18;
type SliderAxis = 'v' | 'h';
function scrollSlider(host: HTMLElement, surface: () => CodeSurface | undefined, axis: SliderAxis): (ta?: CodeSurface) => void {
  const v = axis === 'v';
  const track = document.createElement('div');
  track.className = `${axis}-slider`;
  const thumb = document.createElement('div');
  thumb.className = `${axis}-slider-thumb`;
  track.append(thumb);
  host.append(track);
  const room = (): number => v ? host.clientHeight - 2 * SLIDER_INSET : host.clientWidth - SLIDER_INSET - H_SLIDER_END;
  const size = (ta: CodeSurface) => v ? ta.scrollHeight : ta.scrollWidth;
  const view = (ta: CodeSurface) => v ? ta.clientHeight : ta.clientWidth;
  const pos = (ta: CodeSurface) => v ? ta.scrollTop : ta.scrollLeft;
  const setPos = (ta: CodeSurface, n: number): void => { if (v) ta.scrollTop = n; else ta.scrollLeft = n; };
  const update = (ta = surface()): void => {
    const r = room();
    const overflow = ta ? size(ta) - view(ta) : 0;
    track.classList.toggle('on', !!ta && overflow > 0 && r > 0);
    if (!ta || overflow <= 0 || r <= 0) return;
    const len = Math.max(24, Math.min(r / 4, r * view(ta) / size(ta)));
    const at = (r - len) * pos(ta) / overflow;
    if (v) { thumb.style.height = `${len}px`; thumb.style.transform = `translateY(${at}px)`; }
    else { thumb.style.width = `${len}px`; thumb.style.transform = `translateX(${at}px)`; }
  };
  thumb.addEventListener('pointerdown', e => {
    const ta = surface();
    if (!ta || e.button !== 0) return;
    const start = v ? e.clientY : e.clientX, startPos = pos(ta);
    try { thumb.setPointerCapture(e.pointerId); } catch { /* pointer already gone: the drag still follows moves over the thumb */ }
    track.classList.add('drag');
    const move = (ev: PointerEvent): void => {
      const travel = room() - (v ? thumb.offsetHeight : thumb.offsetWidth);
      if (travel > 0) setPos(ta, startPos + ((v ? ev.clientY : ev.clientX) - start) * (size(ta) - view(ta)) / travel);
    };
    const up = (): void => {
      track.classList.remove('drag');
      thumb.removeEventListener('pointermove', move);
      thumb.removeEventListener('pointerup', up);
      thumb.removeEventListener('pointercancel', up);
    };
    thumb.addEventListener('pointermove', move);
    thumb.addEventListener('pointerup', up);
    thumb.addEventListener('pointercancel', up);
    e.preventDefault();
  });
  // Clicking the track jumps there, centred on the click.
  track.addEventListener('pointerdown', e => {
    const ta = surface();
    if (e.target !== track || !ta || e.button !== 0) return;
    const r = track.getBoundingClientRect();
    const frac = v ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    setPos(ta, frac * size(ta) - view(ta) / 2);
    e.preventDefault();
  });
  // A panel resize changes the room without a scroll.
  new ResizeObserver(() => update()).observe(host);
  return update;
}
// Both sliders of one editor, updated together: typing a long line changes the width without a scroll.
function editorSliders(editor: HTMLElement, surface: () => CodeSurface | undefined): (ta?: CodeSurface) => void {
  const vert = scrollSlider(editor, surface, 'v');
  const horiz = scrollSlider(editor.querySelector<HTMLElement>('.code') ?? editor, surface, 'h');
  return ta => { vert(ta); horiz(ta); };
}
const editorSlidersOnly = editorSliders($('#editor'), () => activeText()?.ta);
// The sliders and the minimap follow the same scrolls and file switches.
const updateSliders = (ta?: CodeSurface): void => { editorSlidersOnly(ta); queueMinimap(); };

/* ----- Minimap: the whole file zoomed out beside the right slider (Settings → Look → Code) ----- */
// Each line is MM_LINE px tall and MM_COLS columns fit its width, drawn as tiny glyphs in their syntax colours. A
// file taller or wider than the map pans along with the editor, as the editor's scroll fraction. The shaded box is
// the part on screen, on both axes: drag it to scroll, or click anywhere on the map to jump there (and keep dragging).
// It only shows when the file is taller than the editor, and narrows (MM_WIDTH down to MM_MIN_WIDTH) for long lines.
const MM_LINE = 3, MM_COLS = 120, MM_SLIDER_LANE = 16, MM_FONT = 3, MM_WIDTH = 130, MM_MIN_WIDTH = 56;
let minimapOn = store.get<boolean>('breeze.minimap', true) !== false;
const mmEl = document.createElement('div');
mmEl.className = 'minimap';
mmEl.setAttribute('aria-hidden', 'true');
const mmCanvas = document.createElement('canvas');
const mmView = document.createElement('div');
mmView.className = 'minimap-view';
mmEl.append(mmCanvas, mmView);
$('#editor').append(mmEl);
let mmQueued = false;
// The map's glyphs, drawn ahead (minimapStrip).
type MmRow = { col: number; color: string; text: string }[];
let mmStrip: { doc: HlDoc; folds: string; key: string; first: number; rows: (MmRow | undefined)[]; squeeze: number; canvas: OffscreenCanvas } | null = null;
function setMinimap(on: boolean): void {
  minimapOn = on;
  store.set('breeze.minimap', on);
  queueMinimap();
}
// Once a frame at most. A scroll mostly copies from the drawn strip (minimapStrip), so it keeps up every frame; a text
// change draws glyphs again, which under the power saver (power.ts) waits for about eight a second.
const MM_SAVER_MS = 120;
function queueMinimap(): void {
  if (mmQueued) return;
  mmQueued = true;
  const draw = () => requestAnimationFrame(() => { mmQueued = false; drawMinimap(); });
  const b = activeText(), edited = !b || hlCache.get(b) !== mmStrip?.doc;
  if (powerSaver() && edited) setTimeout(draw, MM_SAVER_MS); else draw();
}
// Token colours come from the editor's own CSS (tk-* classes), read once per theme.
const mmColors = new Map<string, string>();
new MutationObserver(() => { mmColors.clear(); mmStrip = null; queueMinimap(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
function mmColor(kind: string | null): string {
  const key = kind ?? '';
  let c = mmColors.get(key);
  if (c) return c;
  const probe = document.createElement('span');
  if (kind) probe.className = `tk-${kind}`;
  $('#hl').append(probe);
  c = getComputedStyle(probe).color;
  probe.remove();
  mmColors.set(key, c);
  return c;
}
function mmGeometry(ta: CodeSurface, lines: number) {
  const h = mmEl.clientHeight, w = mmEl.clientWidth - MM_SLIDER_LANE, colW = w / MM_COLS;
  return {
    h, w, colW,
    x: mapAxis(ta.scrollLeft, ta.clientWidth, ta.scrollWidth - ta.clientWidth, ta.pad.left, colW / measureChar(), ta.widestCols * colW, w),
    y: mapAxis(ta.scrollTop, ta.clientHeight, ta.scrollHeight - ta.clientHeight, ta.pad.top, MM_LINE / LINE_H, lines * MM_LINE, h),
  };
}
function drawMinimap(): void {
  if (!booted) { queueMinimap(); return; } // notebook.ts (nbShown) and the first file aren't in yet
  const b = activeText();
  const show = minimapOn && !!b && !nbShown(b) && !dfShown(b) && b.ta.scrollHeight > b.ta.clientHeight;
  const editor = $('#editor'), code = b?.ta.root.parentElement;
  editor.classList.toggle('minimap-on', show);
  if (!show || !b || !code) return;
  const ta = b.ta, doc = highlighted(b), lines = ta.folds.count(doc.lines.length);
  editor.style.setProperty('--mm-width', `${clamp(editor.clientWidth - code.offsetLeft - ta.contentWidth, MM_MIN_WIDTH, MM_WIDTH)}px`);
  const dpr = devicePixelRatio || 1;
  const g = mmGeometry(ta, lines), w = g.w;
  if (!w || !g.h) return;
  if (mmCanvas.width !== Math.round(w * dpr) || mmCanvas.height !== Math.round(g.h * dpr)) {
    mmCanvas.width = Math.round(w * dpr); mmCanvas.height = Math.round(g.h * dpr);
    mmCanvas.style.width = `${w}px`; mmCanvas.style.height = `${g.h}px`;
  }
  const ctx = mmCanvas.getContext('2d');
  if (!ctx) return;
  const strip = minimapStrip(doc, g, dpr, ta.folds);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, mmCanvas.width, mmCanvas.height);
  if (strip) ctx.drawImage(strip.canvas, 0, (g.y.offset - strip.first * MM_LINE) * dpr, mmCanvas.width, mmCanvas.height, 0, 0, mmCanvas.width, mmCanvas.height);
  mmView.style.transform = `translate(${g.x.start}px, ${g.y.start}px)`;
  mmView.style.width = `${g.x.size}px`;
  mmView.style.height = `${g.y.size}px`;
}
// What one line of the map shows: its runs of glyphs between gaps, each in one colour.
function minimapRow(doc: HlDoc, line: number, colFrom: number, colEnd: number): MmRow {
  const { text, starts, kinds } = doc, row: MmRow = [];
  const end = line + 1 < doc.lines.length ? doc.lines[line + 1] - 1 : text.length;
  const entry = walkToCol(text, doc.lines[line], end, colFrom), to = Math.min(end, entry.at + MM_COLS * 2);
  let k = starts.length ? lineOfOffset(starts, entry.at) : -1, col = entry.col, from = -1, fromCol = 0, color = '';
  const flush = (at: number) => { if (from >= 0) row.push({ col: fromCol, color, text: text.slice(from, at) }); from = -1; };
  let at = entry.at;
  for (; at < to && col < colEnd; at++) {
    while (k >= 0 && k + 1 < starts.length && starts[k + 1] <= at) k++;
    const ch = text.charCodeAt(at);
    if (ch === 32 || ch === 9) { flush(at); col += ch === 9 ? 4 - (col % 4) : 1; continue; } // tabs stop every 4 columns, as .hl draws them
    const now = mmColor(k >= 0 && starts[k] <= at ? kinds[k] : null);
    if (now !== color) flush(at);
    if (from < 0) { from = at; fromCol = col; color = now; }
    col++;
  }
  flush(at);
  return row;
}
const sameMmRow = (a: MmRow, b: MmRow): boolean => a.length === b.length && a.every((r, i) => r.col === b[i].col && r.color === b[i].color && r.text === b[i].text);
// The map's glyphs for a window of lines about twice the view, in a canvas of their own that is copied onto the map per
// frame. Glyphs are the costly part, so a line is drawn when it first comes into view and again only when what it shows
// changed: typing draws the line typed on, a scroll the few it uncovers. `rows` is what is drawn, undefined where nothing is.
const MM_STRIP_MAX = 16000; // device px: much taller canvases are refused or slow
function minimapStrip(doc: HlDoc, g: ReturnType<typeof mmGeometry>, dpr: number, folds: FoldMap): typeof mmStrip {
  const lines = folds.count(doc.lines.length), perLine = MM_LINE * dpr, charW = g.colW;
  // Two lines more at each end: glyphs reach a little into the lines beside them.
  const from = Math.max(0, Math.floor(g.y.offset / MM_LINE) - 2), to = Math.ceil((g.y.offset + g.h) / MM_LINE) + 2;
  const family = getComputedStyle($('#hl')).fontFamily || 'monospace';
  const key = `${g.w}|${g.h}|${dpr}|${g.x.offset}|${family}`;
  let s = mmStrip;
  if (s?.key !== key) {
    const view = Math.ceil(g.h / MM_LINE) + 8, size = Math.max(view, Math.min(view * 2, Math.floor(MM_STRIP_MAX / perLine)));
    const canvas = s?.canvas ?? new OffscreenCanvas(1, 1);
    canvas.width = Math.max(1, Math.round(g.w * dpr));
    canvas.height = Math.max(1, Math.ceil(size * perLine));
    const c = canvas.getContext('2d');
    if (!c) return null;
    c.globalAlpha = .85;
    c.font = `${MM_FONT}px ${family}`;
    c.textBaseline = 'top';
    // Glyphs are squeezed sideways so each one fills exactly one column, like a monospace grid.
    s = mmStrip = { doc, folds: folds.key, key, first: 0, rows: new Array(size), squeeze: charW / (c.measureText('M').width || charW), canvas };
  }
  const { canvas, rows } = s, ctx = canvas.getContext('2d');
  if (!ctx) return null;
  if (from < s.first || to > s.first + rows.length) {
    // Out of the window: move it, along with what is drawn when that lands on whole pixels (every 4 lines at the usual scales).
    const first = Math.max(0, Math.floor((from + to - rows.length) / 2)) & ~3, by = first - s.first, px = by * perLine;
    const old = rows.slice(), keep = Number.isInteger(px) && Math.abs(by) < rows.length;
    ctx.save();
    ctx.globalAlpha = 1;
    if (keep) { ctx.globalCompositeOperation = 'copy'; ctx.drawImage(canvas, 0, -px); } else ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    for (let i = 0; i < rows.length; i++) rows[i] = keep ? old[i + by] : undefined;
    s.first = first;
  }
  const changed = s.doc !== doc || s.folds !== folds.key;
  if (changed) { rows.fill(undefined, 0, from - s.first); rows.fill(undefined, to - s.first); }
  s.doc = doc; s.folds = folds.key;
  const colFrom = Math.floor(g.x.offset / charW), colEnd = Math.ceil(g.x.offset / charW) + MM_COLS;
  const redraw: number[] = [];
  for (let i = from - s.first; i < to - s.first; i++) {
    const was = rows[i];
    if (was && !changed) continue;
    const row = i + s.first, now = row < lines ? minimapRow(doc, folds.line(row), colFrom, colEnd) : [];
    rows[i] = now; // even when it looks the same: its text is a slice that would keep the old document in memory
    if (!was || !sameMmRow(was, now)) redraw.push(i);
  }
  for (let n = 0; n < redraw.length;) {
    const a = redraw[n];
    let b = a + 1;
    while (++n < redraw.length && redraw[n] < b + 4) b = redraw[n] + 1;
    // Cleared with the lines beside it, on whole pixels, and every line that reaches into that box is drawn again.
    const top = Math.floor((a - 1) * perLine), height = Math.ceil((b + 1) * perLine) - top;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, canvas.width, height);
    ctx.clip();
    ctx.clearRect(0, top, canvas.width, height);
    ctx.setTransform(dpr * s.squeeze, 0, 0, dpr, 0, 0);
    for (let i = Math.max(0, a - 2); i < b + 2; i++) for (const r of rows[i] ?? []) { ctx.fillStyle = r.color; ctx.fillText(r.text, (r.col * charW - g.x.offset) / s.squeeze, i * MM_LINE); }
    ctx.restore();
  }
  return s;
}
mmEl.addEventListener('pointerdown', e => {
  const b = activeText();
  if (!b || e.button !== 0) return;
  e.preventDefault();
  const ta = b.ta, lines = ta.folds.count(highlighted(b).lines.length);
  const r = mmEl.getBoundingClientRect();
  let g = mmGeometry(ta, lines);
  // Off the box: centre the view on the clicked spot first.
  if (e.target !== mmView) {
    ta.scrollLeft = g.x.centreOn(e.clientX - r.left);
    ta.scrollTop = g.y.centreOn(e.clientY - r.top);
    g = mmGeometry(ta, lines);
  }
  // Then drag the box: its travel across the map maps onto the whole scroll.
  const startY = e.clientY, startLeft = ta.scrollLeft, startTop = ta.scrollTop;
  let startX = e.clientX, sideways = false;
  mmEl.classList.add('drag');
  try { mmEl.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  const move = (ev: PointerEvent) => {
    // A drag straight down wobbles a pixel or two, and on a map this narrow that pixel is a long way sideways.
    if (!sideways && Math.abs(ev.clientX - startX) >= 4) { sideways = true; startX = ev.clientX; }
    if (sideways) ta.scrollLeft = startLeft + (ev.clientX - startX) * g.x.perPx;
    ta.scrollTop = startTop + (ev.clientY - startY) * g.y.perPx;
  };
  const up = () => {
    mmEl.classList.remove('drag');
    mmEl.removeEventListener('pointermove', move);
    mmEl.removeEventListener('pointerup', up);
    mmEl.removeEventListener('pointercancel', up);
    ta.focus({ preventScroll: true });
  };
  mmEl.addEventListener('pointermove', move);
  mmEl.addEventListener('pointerup', up);
  mmEl.addEventListener('pointercancel', up);
});
mmEl.addEventListener('wheel', e => { const ta = activeText()?.ta; if (ta) { e.preventDefault(); ta.scrollTop += e.deltaY; } }, { passive: false });
new ResizeObserver(() => queueMinimap()).observe($('#editor'));



/* ----- Split editor: a second text file on the right, editing the same buffer as its tab ----- */
let splitPath: string | null = null;
const splitLines = document.createElement('div');
splitLines.style.position = 'relative';
const splitInner = document.createElement('div');
splitInner.style.position = 'relative';
splitInner.append(splitLines);
$('#splitHl').appendChild(splitInner);
const splitGutInner = document.createElement('div');
const splitGutLines = document.createElement('div');
splitGutLines.style.position = 'relative';
splitGutInner.append(splitGutLines);
$('#splitGutter').appendChild(splitGutInner);
let splitWin = { first: 0, last: 0, total: 1 };
const splitBuf = () => { const b = splitPath ? buffers.get(splitPath) : undefined; return b?.kind === 'text' ? b : undefined; };
// Measures against the surface's own text; the constructor paints before `splitTa` is assigned, hence the empty text then.
let splitSelf: CodeSurface | null = null;
const splitTa: CodeSurface = splitSelf = new CodeSurface($('.split-editor .code'), {
  get lineHeight() { return LINE_H; }, charWidth: measureChar, pad: { top: 10, left: 4, right: 24, bottom: 10 }, label: 'Right split editor',
  ...lineMeasurer(splitLines, () => splitWin.first, () => splitSelf?.value ?? ''),
});
const textTabs = () => openTabs.filter(p => buffers.get(p)?.kind === 'text');

function openSplit(path: string | null = active, exact = false): void {
  // Split the file next to the open one when possible, so the two sides start out different.
  const other = textTabs().find(p => p !== active);
  const target = exact || (path && path !== active) ? path : other ?? path;
  if (!target || buffers.get(target)?.kind !== 'text') { toast('Open a text file to split the editor'); return; }
  splitPath = target;
  const split = $('#split');
  // Slides in from the right edge (only when it wasn't already showing).
  if (split.classList.contains('hidden') || split.classList.contains('closing')) {
    split.classList.remove('hidden', 'closing');
    split.classList.add('opening');
    const end = (e?: AnimationEvent) => { if (!e || e.target === split) { split.classList.remove('opening'); split.removeEventListener('animationend', end); } };
    split.addEventListener('animationend', end);
    setTimeout(end, 600); // the animation didn't run (hidden window, reduced motion): settle anyway
  }
  $('#editorRow').classList.add('is-split');
  splitTa.value = '';
  renderSplit();
  splitTa.scrollTop = 0;
  splitTa.focus({ preventScroll: true });
  syncScroll();
}
function closeSplit(): void {
  splitPath = null;
  const split = $('#split');
  if (split.classList.contains('hidden')) return;
  // Slides back out to the right, then hides.
  split.classList.remove('opening');
  split.classList.add('closing');
  const done = () => {
    if (splitPath || !split.classList.contains('closing')) return; // reopened meanwhile
    split.classList.remove('closing');
    split.classList.add('hidden');
    $('#editorRow').classList.remove('is-split');
    splitLines.replaceChildren(); splitGutLines.replaceChildren();
    queueRender();
  };
  const end = (e: AnimationEvent) => { if (e.target === split) { split.removeEventListener('animationend', end); done(); } };
  split.addEventListener('animationend', end);
  setTimeout(done, 400); // no animation (reduced motion): hide anyway
}
// Brings the right side up to date with its buffer (after edits on the left, a save, or an agent's change).
function renderSplit(): void {
  if (!splitPath) return;
  const b = splitBuf();
  if (!b) { closeSplit(); return; }
  const sel = $<HTMLSelectElement>('#splitFile');
  const opts = textTabs();
  const html = opts.map(p => `<option value="${escAttr(p)}"${p === splitPath ? ' selected' : ''}>${esc(baseName(p))}${dirName(p) ? ` — ${esc(dirName(p))}` : ''}</option>`).join('');
  if (sel.innerHTML !== html) sel.innerHTML = html;
  sel.value = splitPath;
  $('#splitIco').innerHTML = fileIcon(splitPath);
  $('#splitDirty').classList.toggle('hidden', !isDirty(b));
  if (splitTa.value !== b.text) {
    const { selectionStart: s, selectionEnd: e, scrollTop } = splitTa;
    splitTa.value = b.text;
    splitTa.setSelectionRange(Math.min(s, b.text.length), Math.min(e, b.text.length));
    splitTa.scrollTop = scrollTop;
  }
  paintSplit();
}
function paintSplit(): void {
  const b = splitBuf();
  if (!b) return;
  const doc = highlighted(b, splitTa);
  const count = doc.lines.length;
  const cur = lineOfOffset(doc.lines, splitTa.selectionStart);
  const [vf, vl] = visibleLines(splitTa, count);
  splitWin = { first: Math.max(0, vf - OVERSCAN), last: Math.min(count, vl + OVERSCAN), total: count };
  const marks = changeMarks(b);
  const rows: string[] = [], nums: string[] = [];
  for (let i = splitWin.first; i < splitWin.last; i++) {
    rows.push(`<div class="ln${i === cur ? ' cur-line' : ''}">${lineHtmlOf(doc, i, shownOf(b, i))}</div>`);
    const cls = [i === cur ? 'cur' : '', marks?.has(i) ? `git-${marks.get(i)}` : ''].filter(Boolean).join(' ');
    nums.push(`<div${cls ? ` class="${cls}"` : ''}>${markDot(i, !!lineMarks.get(b.path)?.has(i))}${lineNoHtml(b.path, i)}</div>`);
  }
  patchRows(splitLines, rows);
  splitLines.style.top = splitGutLines.style.top = `${splitWin.first * LINE_H}px`;
  patchRows(splitGutLines, nums);
  $('#splitGutter').style.width = `${Math.max(3, String(count).length) * 8 + 48}px`; // +8 each for the mark dot and the breakpoint dot
  splitInner.querySelectorAll('.guide').forEach(g => g.remove());
  splitInner.append(...guideBoxes(b, splitTa.selectionStart, measureChar(), splitWin.first, splitWin.last));
  syncSplitScroll();
  splitTa.refresh(); // the caret was placed against the lines drawn before; measure it against these
}
function syncSplitScroll(): void {
  const [vf, vl] = visibleLines(splitTa, splitWin.total);
  if (vf < splitWin.first || vl > splitWin.last) { paintSplit(); return; }
  splitInner.style.transform = `translate(${-splitTa.scrollLeft}px, ${-splitTa.scrollTop}px)`;
  splitGutInner.style.transform = `translateY(${-splitTa.scrollTop}px)`;
  updateSplitSlider();
}
const updateSplitSlider = editorSliders($('.split-editor'), () => (splitBuf() ? splitTa : undefined));
splitTa.addEventListener('scroll', syncSplitScroll);
splitTa.addEventListener('input', () => {
  const b = splitBuf();
  if (!b) return;
  const wasDirty = isDirty(b);
  shiftMarks(b.path, b.text, splitTa.value, splitTa.lastEdits);
  shiftBreakpoints(b.path, b.text, splitTa.value, splitTa.lastEdits);
  const before = b.text;
  b.text = splitTa.value;
  docSync(b, before, b.text, splitTa.lastEdits);
  // The same file open on the left follows along, keeping its own caret.
  if (b.ta && b.ta.value !== b.text) {
    const { selectionStart: s, selectionEnd: e } = b.ta;
    b.ta.value = b.text;
    b.ta.setSelectionRange(Math.min(s, b.text.length), Math.min(e, b.text.length));
  }
  if (wasDirty !== isDirty(b)) { renderTabs(); renderTree(); }
  if (b.path === active) queueRender();
  paintSplit(); saveSession(); scheduleLint(b); autoSaveSoon();
  $('#splitDirty').classList.toggle('hidden', !isDirty(b));
});
splitTa.addEventListener('input', e => linkTagAfter(splitTa, e)); // after the handler above has taken the text
splitTa.addEventListener('beforeinput', e => { const b = splitBuf(); if (b) beforeEdit(b, e as InputEvent, splitTa); });
splitTa.addEventListener('selectionchange', paintSplit);
splitTa.addEventListener('keydown', (e: Event) => {
  const k = e as KeyboardEvent;
  if (k.isComposing) return;
  const b = splitBuf();
  if (!b) return;
  if (k.key === 'Escape') wordRun = null; // ends a whole-word Ctrl+D run, even with one selection left
  if (k.key === 'Escape' && splitTa.multi) { k.preventDefault(); splitTa.clearExtras(); return; } // back to one cursor
  // Ctrl+S goes through file.save, which saves this side's file while it has focus.
  if (k.key === 'Tab' && !k.ctrlKey && !k.altKey) {
    k.preventDefault();
    splitTa.insertText(INDENT);
  }
});
$<HTMLSelectElement>('#splitFile').onchange = e => { splitPath = (e.target as HTMLSelectElement).value; splitTa.value = ''; renderSplit(); splitTa.scrollTop = 0; };
$('#splitClose').onclick = closeSplit;
$('#splitSwap').onclick = () => {
  if (!splitPath) return;
  const left = active, right = splitPath;
  setActive(right);
  if (left && left !== right) { splitPath = left; splitTa.value = ''; renderSplit(); }
};
// Drag the split's left edge to share the width between the two sides.
$('#splitSash').addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  e.preventDefault();
  const row = $('#editorRow'), split = $('#split');
  const sx = e.clientX, startW = split.getBoundingClientRect().width;
  document.body.classList.add('resizing');
  const move = (ev: PointerEvent) => {
    const w = clamp(startW - (ev.clientX - sx), 200, row.clientWidth - 200);
    split.style.flexBasis = `${w}px`;
    paintSplit(); syncScroll();
  };
  const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); document.body.classList.remove('resizing'); };
  addEventListener('pointermove', move); addEventListener('pointerup', up);
});

function updateCaret(): void {
  const b = activeText();
  if (!b) return;
  syncFolds(b);
  // A cursor that has landed in folded lines opens them.
  if (openFolds(b, b.ta.selections.flatMap(s => [s.anchor, s.head]))) queueRender();
  const i = lineAt(b.text, b.ta.selectionStart);
  if (i !== curLine) {
    const was = rowOn(b, curLine) - winFirst, now = rowOn(b, i) - winFirst;
    for (const r of [was, now]) { forgetRow(hlLines.children[r]); forgetRow(gutLines.children[r]); }
    hlLines.children[was]?.classList.remove('cur-line');
    gutLines.children[was]?.classList.remove('cur');
    hlLines.children[now]?.classList.add('cur-line');
    gutLines.children[now]?.classList.add('cur');
    curLine = i;
  }
  // Clicking (or arrowing) into a tag marks it and its partner; the boxes are swapped without redrawing the code.
  // A queued render redraws them anyway (typing): skip the extra pass in the key's own event.
  const key = `${b.path}:${b.ta.selectionStart}:${b.text.length}`;
  if (key !== tagKey && !renderQueued) {
    tagKey = key;
    paintBoxes(b, measureChar());
  }
  if (!renderQueued) updateStatus();

}//end of update caret
function updateStatus(): void {
  const b = activeBuf();
  const tb = activeText();
  $('#sbPos').classList.toggle('hidden', !tb);
  putText($('#sbLang'), b ? langOf(b.path)[1] : '');
  $('#sbLang').classList.toggle('hidden', !b);
  const eol = b?.eol === '\r\n' ? 'CRLF' : 'LF';
  putText($('#sbEol'), b?.kind === 'text' ? `${eol} · UTF-8` : '');
  $('#sbEol').classList.toggle('hidden', b?.kind !== 'text');
  const problems = tb?.diags?.length ?? 0;
  const problemsHtml = `${svgIcon('circleX', 12)}<span>${plural(problems, 'problem')}</span>`;
  if ($('#sbProblems').dataset.html !== problemsHtml) { $('#sbProblems').innerHTML = problemsHtml; $('#sbProblems').dataset.html = problemsHtml; }
  $('#sbProblems').classList.toggle('hidden', !problems);
  const bb = activeBig();
  if (bb) {
    const c = bb.big!.surface.caret;
    $('#sbPos').classList.remove('hidden');
    putText($('#sbPos'), `Ln ${c.line + 1}, Col ${c.col + 1}`);
    putText($('#sbEol'), `${eol} · UTF-8 · ${fmtSize(bb.size)}${bb.big!.readOnly ? ' · Read only' : ''}`);
    $('#sbEol').classList.remove('hidden');
    return;
  }
  if (!tb) return;
  if (tb.ta.multi) { putText($('#sbPos'), plural(tb.ta.selections.length, 'selection')); return; }
  const { selectionStart: s, selectionEnd: e } = tb.ta;
  const ls = lineStart(tb.text, s);
  const selected = e > s ? ` (${e - s} selected)` : '';
  putText($('#sbPos'), `Ln ${lineAt(tb.text, s) + 1}, Col ${s - ls + 1}${selected}`);
}
// F8: move the caret to the next syntax error after it, wrapping around.
function nextProblem(): void {
  const b = activeText();
  if (!b?.diags?.length) { toast('No problems in this file'); return; }
  const offs = b.diags.map(d => offsetOf(b.text, d.line, d.col));
  const off = offs.find(o => o > b.ta.selectionStart) ?? offs[0];
  b.ta.focus();
  b.ta.setSelectionRange(off, off);
  revealOffset(b, off);
}
function revealOffset(b: EditorBuffer, off: number, ta: CodeSurface | null = b.ta): void {
  if (!ta) return;
  if (ta === b.ta && openFolds(b, [off])) renderCode();
  const top = ta.folds.row(lineAt(b.text, off)) * LINE_H;
  if (top < ta.scrollTop || top > ta.scrollTop + ta.clientHeight - LINE_H * 3) ta.scrollTop = Math.max(0, top - ta.clientHeight / 3);
  const ls = lineStart(b.text, off);
  const x = visualCol(b.text.slice(ls, lineEnd(b.text, ls)), off - ls) * measureChar();
  if (x < ta.scrollLeft || x > ta.scrollLeft + ta.clientWidth - 80) ta.scrollLeft = Math.max(0, x - ta.clientWidth / 2);
  if (ta === splitTa) { syncSplitScroll(); return; }
  syncScroll(); updateCaret();
}

// Replaces a range as one undoable step.
function replaceRange(ta: CodeSurface, start: number, end: number, text: string, selStart?: number, selEnd?: number): void {
  const b = ta === splitTa ? splitBuf() : textareaOwner.get(ta.input);
  if (b) remember(b, 'command', ta);
  ta.focus();
  ta.setRangeText(text, start, end, 'end');
  if (selStart != null) ta.setSelectionRange(selStart, selEnd ?? selStart);
  ta.dispatchEvent(new Event('input'));
}
function selectedLines(ta: CodeSurface): [number, number] {
  const v = ta.value, s = ta.selectionStart, e = ta.selectionEnd;
  return [lineStart(v, s), lineEnd(v, e > s && v[e - 1] === '\n' ? e - 1 : e)];
}
function indentKey(ta: CodeSurface, outdent: boolean): void {
  const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
  if (!outdent && !v.slice(s, en).includes('\n')) { replaceRange(ta, s, en, INDENT); return; }
  const [ls, le] = selectedLines(ta);
  const block = v.slice(ls, le);
  const lines = block.split('\n');
  const out = lines.map(l => (outdent ? l.replace(/^(?: {1,2}|\t)/, '') : INDENT + l)).join('\n');
  const firstDelta = out.split('\n')[0].length - lines[0].length;
  replaceRange(ta, ls, le, out, Math.max(ls, s + firstDelta), en + out.length - block.length);
}
// True when `before` ends with an opening tag such as <div class="x">.
function endsWithOpenTag(before: string): boolean {
  const lt = before.lastIndexOf('<');
  if (lt === -1 || !before.endsWith('>')) return false;
  const tag = before.slice(lt);
  return /^<[A-Za-z]/.test(tag) && !tag.endsWith('/>');
}
function enterKey(ta: CodeSurface): void {
  const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
  const before = v.slice(lineStart(v, s), s);
  const indent = /^[ \t]*/.exec(before)?.[0] ?? '';
  const isPy = langOf(active ?? '')[0] === 'py';
  const opens = /[{[(]\s*$/.test(before) || (isPy && /:\s*$/.test(before)) || (endsWithOpenTag(before) && v.slice(en).startsWith('</'));
  const extra = opens ? INDENT : '';
  // Between a pair like {|} the closing half moves to its own line.
  if (opens && /^\s*[}\])<]/.test(v.slice(en, lineEnd(v, en)))) replaceRange(ta, s, en, `\n${indent}${extra}\n${indent}`, s + 1 + indent.length + extra.length);
  else replaceRange(ta, s, en, `\n${indent}${extra}`);
}
const plainKey = (e: KeyboardEvent) => !e.ctrlKey && !e.altKey && !e.metaKey;
// Auto-closing pairs: typing an opener adds its closer, typing the closer steps over it,
// Backspace inside an empty pair removes both, and a selection gets wrapped.
const AUTO_PAIRS: Record<string, string> = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'", '`': '`' };
const AUTO_CLOSERS = new Set(Object.values(AUTO_PAIRS));
function pairKey(e: KeyboardEvent, ta: CodeSurface): boolean {
  if (!plainKey(e) || e.isComposing) return false;
  const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd, ch = e.key;
  if (ch === 'Backspace') {
    if (s !== en || s === 0 || AUTO_PAIRS[v[s - 1]] !== v[s]) return false;
    replaceRange(ta, s - 1, s + 1, '', s - 1);
    return true;
  }
  if (ch.length !== 1) return false;
  if (s === en && AUTO_CLOSERS.has(ch) && v[s] === ch) { ta.setSelectionRange(s + 1, s + 1); updateCaret(); return true; }
  const close = AUTO_PAIRS[ch];
  if (!close) return false;
  if (s !== en) { replaceRange(ta, s, en, ch + v.slice(s, en) + close, s + 1, en + 1); return true; }
  const prev = v[s - 1] ?? '', next = v[s] ?? '';
  // Quotes after a letter are apostrophes (don't), and a pair only opens before a space, a closer or punctuation.
  if (ch === close && (/[\w\\]/.test(prev) || prev === ch)) return false;
  if (next && !/[\s)\]};,:.>]/.test(next)) return false;
  replaceRange(ta, s, en, ch + close, s + 1);
  return true;
}
// Files with tags: HTML-like ones (names ignore case) and XML, SVG, JSX and TSX (they don't).
function tagMode(path: string): { xml: boolean; jsx: boolean } | null {
  const ext = extOf(path), jsx = ext === 'jsx' || ext === 'tsx';
  if (langOf(path)[0] !== 'html' && !jsx) return null;
  return { xml: jsx || ext === 'xml' || ext === 'svg', jsx };
}
// Typing '/' just after '<' finishes the closing tag of the innermost open element: <test>…</ becomes <test>…</test>.
// Typing '>' to finish an opening tag adds its closing tag after the caret: <a| + '>' becomes <a>|</a>.
function closeTagKey(e: KeyboardEvent, ta: CodeSurface, b: EditorBuffer): boolean {
  if ((e.key !== '/' && e.key !== '>') || !plainKey(e)) return false;
  const v = ta.value, s = ta.selectionStart, mode = tagMode(b.path);
  if (s !== ta.selectionEnd || v.length > 200000 || !mode) return false;
  if (e.key === '>') {
    const name = tagToAutoClose(v.slice(Math.max(0, s - 2000), s), mode.xml, mode.jsx);
    if (!name || v.startsWith(`</${name}>`, s)) return false;
    replaceRange(ta, s, s, `></${name}>`, s + 1);
    return true;
  }
  if (v[s - 1] !== '<') return false;
  const name = openTagAt(v, s - 1, mode.xml);
  if (!name) return false;
  const tail = `/${name}>`;
  replaceRange(ta, s, s, tail, s + tail.length);
  return true;
}
// Linked tag names: an edit inside <a>'s name renames its </a> too, and the other way round. beforeEdit notes the pair,
// the edit's 'input' then copies the new name across (no undo step of its own: undo takes both back).
let tagLink: { ta: CodeSurface; self: [number, number]; other: [number, number]; len: number } | null = null;
function linkTagBefore(b: EditorBuffer, ta: CodeSurface | null, e: InputEvent): void {
  tagLink = null;
  if (!ta || ta.multi || !/^(insert|delete)/.test(e.inputType)) return;
  const mode = tagMode(b.path), v = ta.value;
  if (!mode || v.length > 200000) return;
  const p = tagPairAt(v, ta.selectionStart, ta.selectionEnd, mode.xml);
  if (p) tagLink = { ta, ...p, len: v.length };
}
function linkTagAfter(ta: CodeSurface, e: Event): void {
  const l = tagLink;
  tagLink = null;
  if (!l || l.ta !== ta || !(e instanceof InputEvent) || ta.multi) return; // our own follow-up edit is a plain Event
  const v = ta.value, delta = v.length - l.len, s = l.self[0], end = l.self[1] + delta, c = ta.selectionStart;
  if (end < s || c < s || c > end) return; // the edit reached past the name
  const name = v.slice(s, end);
  if (!/^(?:[A-Za-z][\w:.-]*)?$/.test(name)) return; // a space or quote: the name stopped there, the partner stays
  const [os, oe] = l.other[0] > s ? [l.other[0] + delta, l.other[1] + delta] : l.other;
  if (v.slice(os, oe) === name) return;
  ta.setRangeText(name, os, oe, 'preserve');
  ta.dispatchEvent(new Event('input'));
}
function editorKeys(e: KeyboardEvent): void {
  // Mid-composition keys belong to the IME; no shortcut may act on them.
  if (e.isComposing || e.keyCode === 229) return;
  const ta = surfaceOf(e.target);
  if (!ta) return;
  const b = textareaOwner.get(ta.input);
  const k = e.key.toLowerCase();
  if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter')) {
    lastUserTypeAt = Date.now(); // the tick itself comes from sfx's typing listener
  }
  // With several cursors keys do the plain thing at each one: no autofill, pairs, closing tags, Emmet or smart indent.
  const multi = ta.multi;
  if (multi) { if (suggest?.owner === ta.input) hideSuggest(); } else if (suggestKeys(e, ta.input)) return;
  if (e.key === 'F2' && !e.ctrlKey && !e.shiftKey && !e.altKey && ta !== splitTa) { e.preventDefault(); renameSymbol(); return; }
  if (e.key === 'Escape') {
    wordRun = null; // ends a whole-word Ctrl+D run, even with one selection left
    hideSuggest(); // with no list showing yet, an Emmet preview still on its way must not open one
    dropAiHint(); // nor an AI code suggestion still on its way
  }
  if (b && !multi && e.altKey && !e.ctrlKey && !e.metaKey && e.key === '\\') { e.preventDefault(); aiCompleteNow(b); return; } // ask the AI now
  if (multi && e.key === 'Escape' && plainKey(e) && !e.shiftKey) { e.preventDefault(); ta.clearExtras(); return; }
  if (multi && e.key === 'Tab' && plainKey(e)) { e.preventDefault(); if (!e.shiftKey) ta.insertText(INDENT); return; }
  if (b && !multi && closeTagKey(e, ta, b)) { e.preventDefault(); return; }
  if (b && !multi && pairKey(e, ta)) { e.preventDefault(); return; }
  if (b && (e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && (e.code === 'BracketLeft' || e.code === 'BracketRight') && ta === b.ta) {
    e.preventDefault(); foldAtCaret(b, e.code === 'BracketLeft'); return;
  }
  if (b && e.ctrlKey && e.key === ' ') { e.preventDefault(); editorSuggest(b, true); return; } // none with several cursors
  if (b && (e.ctrlKey || e.metaKey) && !e.altKey && (k === 'z' || k === 'y')) {
    const isUndo = k === 'z' && !e.shiftKey;
    if (isUndo) {
      const topAction = actionUndoStack.at(-1);
      const isRecentTreeAction = topAction && topAction.type.startsWith('tree-') &&
        ((topAction as any).timestamp ?? 0) > (lastUserTypeAt || 0);
      if (isRecentTreeAction) {
        e.preventDefault();
        void undoAppAction();
        return;
      }
      if (b.undo.length > 0) {
        e.preventDefault();
        stepHistory(b, true);
        return;
      }
      if (actionUndoStack.length > 0) {
        e.preventDefault();
        void undoAppAction();
        return;
      }
      e.preventDefault();
      return;
    } else {
      const topRedo = actionRedoStack.at(-1);
      const isRecentTreeRedo = topRedo?.type.startsWith('tree-');
      if (isRecentTreeRedo) {
        e.preventDefault();
        void redoAppAction();
        return;
      }
      if (b.redo.length > 0) {
        e.preventDefault();
        stepHistory(b, false);
        return;
      }
      if (actionRedoStack.length > 0) {
        e.preventDefault();
        void redoAppAction();
        return;
      }
      e.preventDefault();
      return;
    }
  } else if (e.key === 'Tab' && plainKey(e)) {
    e.preventDefault();
    if (!e.shiftKey && acceptAiHint(ta)) return;
    if (!e.shiftKey && acceptLineHint(ta)) return;
    if (!e.shiftKey && b && emmetCandidate(b, ta)) {
      const value = ta.value, caret = ta.selectionStart;
      // No expansion means a plain Tab, unless the user has typed on since: then the key press is spent.
      void tryEmmet(b, ta).then(ok => { if (!ok && ta.value === value && ta.selectionStart === caret) indentKey(ta, false); });
    } else indentKey(ta, e.shiftKey);
  } else if (e.key === 'Enter' && plainKey(e) && !e.shiftKey && !multi) { // several cursors: the surface's plain newline
    e.preventDefault();
    enterKey(ta);
    if (b) nextLineHint(b, ta);
  }
}
// Removes one comment marker pair from a line, keeping its indentation.
function uncommentLine(l: string, open: string, close: string): string {
  const indent = l.length - l.trimStart().length;
  let body = l.slice(indent);
  if (body.startsWith(open)) body = body.slice(open.length).replace(/^ /, '');
  const trimmed = body.trimEnd();
  if (close && trimmed.endsWith(close)) body = trimmed.slice(0, -close.length).replace(/ $/, '');
  return l.slice(0, indent) + body;
}
function toggleComment(): void {
  const fe = focusedEditor();
  if (!fe) return;
  const { b, ta } = fe;
  const c = COMMENT[langOf(b.path)[0]];
  if (!c) { toast('No comment syntax for this file type'); return; }
  const [ls, le] = selectedLines(ta);
  const lines = ta.value.slice(ls, le).split('\n');
  const [open, close] = c;
  const [o, cl] = [open.trim(), close.trim()];
  const isCommented = (l: string) => !l.trim() || (l.trimStart().startsWith(o) && (!cl || l.trimEnd().endsWith(cl)));
  const uncomment = lines.every(isCommented) && lines.some(l => l.trim());
  const minIndent = Math.min(...lines.filter(l => l.trim()).map(l => l.length - l.trimStart().length));
  const out = lines.map(l => {
    if (!l.trim()) return l;
    return uncomment ? uncommentLine(l, o, cl) : l.slice(0, minIndent) + open + l.slice(minIndent) + close;
  }).join('\n');
  replaceRange(ta, ls, le, out, ls, ls + out.length);
}
function moveLines(dir: -1 | 1): void {
  const ta = focusedEditor()?.ta;
  if (!ta) return;
  const v = ta.value, s = ta.selectionStart, en = ta.selectionEnd;
  const [ls, le] = selectedLines(ta);
  const block = v.slice(ls, le);
  if (dir < 0) {
    if (ls === 0) return;
    const pls = lineStart(v, ls - 1);
    const prev = v.slice(pls, ls - 1);
    replaceRange(ta, pls, le, `${block}\n${prev}`, s - prev.length - 1, en - prev.length - 1);
  } else {
    if (le >= v.length) return;
    const nle = lineEnd(v, le + 1);
    const next = v.slice(le + 1, nle);
    replaceRange(ta, ls, nle, `${next}\n${block}`, s + next.length + 1, en + next.length + 1);
  }
}
function duplicateLines(): void {
  const ta = focusedEditor()?.ta;
  if (!ta) return;
  const s = ta.selectionStart, en = ta.selectionEnd;
  const [ls, le] = selectedLines(ta);
  const block = ta.value.slice(ls, le);
  replaceRange(ta, le, le, `\n${block}`, s + block.length + 1, en + block.length + 1);
}
function selectLine(): void {
  const ta = focusedEditor()?.ta;
  if (!ta) return;
  const [ls, le] = selectedLines(ta);
  ta.focus();
  ta.setSelectionRange(ls, Math.min(le + 1, ta.value.length));
  if (ta !== splitTa) updateCaret();
}

/* ----- Several cursors (Alt+Click and Shift+Alt+drag are the surface's own) ----- */
function revealPrimary(b: EditorBuffer, ta: CodeSurface): void {
  revealOffset(b, ta.selectionDirection === 'backward' ? ta.selectionStart : ta.selectionEnd, ta);
}
// The editor whose Ctrl+D run began on an empty caret: that run matches whole words only. Any selection change but
// the run's own presses (a click, typing, arrows), or Esc, ends it.
let wordRun: CodeSurface | null = null;
// Ctrl+D: an empty caret selects the word it touches; a selection gains the next copy of the newest one's text.
function addNextOccurrence(): void {
  const fe = focusedEditor();
  if (!fe) return;
  const { ta } = fe, sels = ta.selections, p = ta.primaryIndex, newest = sels[p], fromCaret = newest.anchor === newest.head;
  const whole = fromCaret || wordRun === ta;
  const next = nextOccurrence(ta.value, [...sels.filter((_, i) => i !== p), newest], whole);
  if (!next) return;
  if (fromCaret) ta.setSelections(sels.map((s, i) => (i === p ? next : s)), p);
  else ta.addSelection(next);
  wordRun = whole ? ta : null;
  // Registered after this press's own change, so the next change is someone else's.
  if (whole) ta.addEventListener('selectionchange', () => { if (wordRun === ta) wordRun = null; }, { once: true });
  revealPrimary(fe.b, ta);
}
// Ctrl+Shift+L: every copy of the primary's text, the primary staying where it was. From an empty caret (or during a
// Ctrl+D run that began on one) it is the word at the caret, matched as a whole word.
function selectAllOccurrences(): void {
  const ta = focusedEditor()?.ta;
  if (!ta) return;
  const v = ta.value, prim = ta.selections[ta.primaryIndex], fromCaret = prim.anchor === prim.head;
  const r = fromCaret ? nextOccurrence(v, [prim]) : prim;
  if (!r) return;
  const lo = Math.min(r.anchor, r.head), hi = Math.max(r.anchor, r.head);
  const all = allOccurrences(v, v.slice(lo, hi), fromCaret || wordRun === ta);
  ta.setSelections(all, selIndexOf(all, { anchor: lo, head: hi }));
}
// Ctrl+Alt+Up/Down: a caret on the line above the top-most selection (below the bottom-most) at its visual column.
// Pressed again straight after, it keeps the first column, so passing a short or blank line doesn't pull it left.
let cursorGoal: { ta: CodeSurface; sels: string; vcol: number } | null = null;
function addCursorVertical(dir: -1 | 1): void {
  const fe = focusedEditor();
  if (!fe) return;
  const { ta } = fe, v = ta.value, sels = ta.selections, key = () => ta.selections.map(s => `${s.anchor},${s.head}`).join(';');
  const edge = dir < 0 ? sels[0] : sels[sels.length - 1];
  const at = dir < 0 ? Math.min(edge.anchor, edge.head) : Math.max(edge.anchor, edge.head), ls = lineStart(v, at);
  if (dir < 0 ? ls === 0 : lineEnd(v, at) === v.length) return;
  const vcol = cursorGoal?.ta === ta && cursorGoal.sels === key() ? cursorGoal.vcol : visualCol(v.slice(ls, at), at - ls);
  const ts = dir < 0 ? lineStart(v, ls - 1) : lineEnd(v, at) + 1, off = ts + colAtVisual(v.slice(ts, lineEnd(v, ts)), vcol);
  ta.addSelection({ anchor: off, head: off });
  cursorGoal = { ta, sels: key(), vcol };
  revealPrimary(fe.b, ta);
}

/* ----- Find in file ----- */
// A file with an engine document is searched by the engine (Rust), which reads its own copy without lowercasing the
// whole text; a file without one is searched here. findHits are offsets into findText, the text they were found in: a
// hit is only drawn, stepped to or replaced while that is still the buffer's text.
let findOpen = false;
let findHits: number[] = [];
let findText: string | null = null;
let findQuery = '', findQueryCase = false; // what findHits are hits of
let findCapped = false;
// The hits came from the engine (checked against the text), so its replace all finds exactly these.
let findByEngine = false;
let findIdx = -1;
let findLen = 0;
let findCase = false;
let findSeq = 0;
const FIND_MAX = 20000;
const findInput = $<HTMLInputElement>('#findInput');
const replaceInput = $<HTMLInputElement>('#replaceInput');
// Whether the open find bar is a huge file's (counted, stepped and replaced by the engine).
let findBig = false;
function openFind(replace = false): void {
  const big = activeBig();
  if (big) {
    findOpen = true; findBig = true;
    $('#findbar').classList.remove('hidden');
    showReplace(replace);
    const field = replace && findInput.value ? replaceInput : findInput;
    field.focus(); field.select();
    void bigFindCount(big);
    return;
  }
  const b = activeText();
  if (!b) return;
  const sel = b.ta.value.slice(b.ta.selectionStart, b.ta.selectionEnd);
  if (sel && !sel.includes('\n')) findInput.value = sel;
  findOpen = true; findBig = false;
  $('#findbar').classList.remove('hidden');
  showReplace(replace);
  // Ctrl+H with a search already typed goes straight to the replacement.
  const field = replace && findInput.value ? replaceInput : findInput;
  field.focus(); field.select();
  void runFind(true);
}
function showReplace(on: boolean): void {
  $('#replaceRow').classList.toggle('hidden', !on);
  $('#findToggle').setAttribute('aria-expanded', String(on));
}
function closeFind(): void {
  if (!findOpen) return;
  findOpen = false; findHits = []; findText = null; findLen = 0; findSeq++;
  $('#findbar').classList.add('hidden');
  renderCode();
}
/** Finds the query in the active file. Resolves once the hits are in (an older search resolves without touching them
 *  when a newer one has started). Never rejects. */
function runFind(jump: boolean): Promise<void> {
  const big = activeBig();
  if (big) return bigFindCount(big);
  const b = activeText();
  const q = findInput.value, seq = ++findSeq;
  if (b && q && b.docQ) return engineFind(b, q, jump, seq);
  takeHits(b, q, findCase, b && q ? pageHits(b.text, q, findCase) : [], b?.text ?? null, false, jump);
  return Promise.resolve();
}
// The page's own search, for a file the engine doesn't hold.
function pageHits(text: string, q: string, matchCase: boolean): number[] {
  const hits: number[] = [];
  const hay = matchCase ? text : text.toLowerCase(), n = matchCase ? q : q.toLowerCase();
  for (let i = hay.indexOf(n); i !== -1 && hits.length < FIND_MAX; i = hay.indexOf(n, i + n.length)) hits.push(i);
  return hits;
}
// Asks the engine once every edit sent so far has reached it, so it holds exactly b.text. Hits are checked against
// b.text before they are taken; any that don't match (a writer that skipped docSync), or a failed request, and the page
// searches itself.
async function engineFind(b: EditorBuffer, q: string, jump: boolean, seq: number): Promise<void> {
  for (let dq = b.docQ; dq && b.doc != null; dq = b.docQ) {
    await dq.flush();
    if (seq !== findSeq) return;
    if (b.docQ !== dq || !dq.idle || b.doc == null) continue; // reopened, or edits pushed during the wait
    const text = b.text, matchCase = findCase;
    let r: DocState & { hits: number[]; len: number; capped: boolean };
    try { r = await api.doc.findAll(b.doc, q, matchCase, FIND_MAX); } catch { break; }
    if (seq !== findSeq) return;
    if (b.text !== text) continue; // changed by a writer that didn't search again
    const hits = hitOffsets(text, r.hits, q, matchCase);
    if (!hits) break;
    takeHits(b, q, matchCase, hits, text, r.capped, jump);
    findByEngine = true;
    return;
  }
  if (seq !== findSeq) return;
  takeHits(b, q, findCase, pageHits(b.text, q, findCase), b.text, false, jump);
}
// The engine's [line, col, ...] hits as offsets into `text`, or null when one isn't the query there.
function hitOffsets(text: string, flat: number[], q: string, matchCase: boolean): number[] | null {
  const starts = lineStartsOf(text), n = matchCase ? q : q.toLowerCase(), hits: number[] = [];
  for (let k = 0; k + 1 < flat.length; k += 2) {
    const off = flat[k] < starts.length ? starts[flat[k]] + flat[k + 1] : -1;
    const got = off < 0 ? '' : text.slice(off, off + q.length);
    if ((matchCase ? got : got.toLowerCase()) !== n) return null;
    hits.push(off);
  }
  return hits;
}
function takeHits(b: EditorBuffer | undefined, q: string, matchCase: boolean, hits: number[], text: string | null, capped: boolean, jump: boolean): void {
  findHits = hits; findText = text; findCapped = capped; findByEngine = false; findLen = q.length; findQuery = q; findQueryCase = matchCase;
  const from = b?.ta?.selectionStart ?? 0;
  findIdx = findHits.length ? Math.max(0, findHits.findIndex(h => h >= from)) : -1;
  if (findIdx === -1 && findHits.length) findIdx = 0;
  if (jump) selectHit(); else { renderFindCount(); queueRender(); }
}
// The hits belong to the buffer's text as it is now, and to the query and case in the bar.
const findFresh = (b: EditorBuffer) => findText === b.text && findQuery === findInput.value && findQueryCase === findCase;
function renderFindCount(): void {
  let text = '';
  if (findInput.value) text = findHits.length ? `${findIdx + 1} of ${findHits.length}${findCapped ? '+' : ''}` : 'No results';
  $('#findCount').textContent = text;
}
function stepFind(d: number): void {
  const big = activeBig();
  if (big) { void bigFindStep(big, d < 0 ? -1 : 1); return; }
  const b = activeText();
  if (b && !findFresh(b)) { void runFind(false).then(() => { if (activeText() === b && findFresh(b)) stepFind(d); }); return; }
  if (!findHits.length) return;
  findIdx = (findIdx + d + findHits.length) % findHits.length;
  selectHit();
}
function selectHit(): void {
  const b = activeText();
  renderFindCount();
  if (b && findIdx >= 0 && findFresh(b)) {
    const off = findHits[findIdx];
    b.ta.setSelectionRange(off, off + findLen);
    revealOffset(b, off);
  }
  renderCode();
}
findInput.addEventListener('input', () => { void runFind(true); });
findInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); sfx.play('tick'); stepFind(e.shiftKey ? -1 : 1); }
  if (e.key === 'Escape') { e.stopPropagation(); closeFind(); activeText()?.ta.focus(); activeBig()?.big?.surface.focus(); }
});
$('#findNext').onclick = () => { sfx.play('tick'); stepFind(1); };
$('#findPrev').onclick = () => { sfx.play('tick'); stepFind(-1); };
$('#findClose').onclick = () => { closeFind(); activeText()?.ta.focus(); activeBig()?.big?.surface.focus(); };
$('#findCase').onclick = () => { findCase = !findCase; $('#findCase').classList.toggle('on', findCase); void runFind(false); };
$('#findToggle').onclick = () => {
  const on = $('#replaceRow').classList.contains('hidden');
  showReplace(on);
  (on ? replaceInput : findInput).focus();
};
// The match under the selection is replaced; otherwise the first press only selects the next one, like VS Code.
// Hits still being found are waited for first: only hits of the text as it is now are replaced.
async function replaceOne(): Promise<void> {
  const big = activeBig();
  if (big) return bigReplace(big);
  const b = activeText();
  if (!b) return;
  if (!findFresh(b)) await runFind(false);
  if (activeText() !== b || !findFresh(b) || findIdx < 0) return;
  const off = findHits[findIdx];
  if (b.ta.selectionStart !== off || b.ta.selectionEnd !== off + findLen) { selectHit(); return; }
  const rep = replaceInput.value;
  replaceRange(b.ta, off, off + findLen, rep, off + rep.length);
  await runFind(false); // picks up the edit; the next match is the one after the replacement
  if (activeText() !== b || !findFresh(b)) return;
  findIdx = findHits.findIndex(h => h >= off + rep.length);
  if (findIdx === -1 && findHits.length) findIdx = 0;
  selectHit();
  replaceInput.focus();
}
async function replaceAll(): Promise<void> {
  const big = activeBig();
  if (big) return bigReplaceAll(big);
  const b = activeText();
  if (!b) return;
  if (!findFresh(b)) await runFind(false);
  if (activeText() !== b || !findFresh(b) || !findHits.length) return;
  const rep = replaceInput.value, n = findHits.length;
  let out = '', at = 0;
  for (const h of findHits) { out += b.text.slice(at, h) + rep; at = h + findLen; }
  out += b.text.slice(at);
  // An engine-backed file: the engine replaces the same hits itself, so the new text isn't sent to it. It must report
  // as many hits and the same line count; otherwise the page's text is sent whole (DocQueue.pushOp).
  const q = b.docQ, id = b.doc, query = findQuery, matchCase = findQueryCase;
  if (q && id != null && findByEngine && !findCapped && !rep.includes('\r')) {
    const lines = lineStartsOf(out).length;
    docVia.set(b, async () => {
      if (b.docQ !== q || b.doc !== id) throw new Error('The document was reopened');
      const r = await api.doc.replaceAll(id, query, matchCase, rep);
      if (r.count !== n || r.lines !== lines) throw new Error('The engine replaced other matches');
      return r;
    });
  }
  replaceRange(b.ta, 0, b.text.length, out, Math.min(b.ta.selectionStart, out.length)); // one undo step for all of them
  docVia.delete(b); // used by that edit's docSync; never by a later one
  replaceInput.focus();
  toast(`Replaced ${n} ${n === 1 ? 'match' : 'matches'}`);
}
replaceInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.altKey) { e.preventDefault(); void replaceAll(); return; }
  if (e.key === 'Enter') { e.preventDefault(); sfx.play('tick'); void replaceOne(); }
  if (e.key === 'Escape') { e.stopPropagation(); closeFind(); activeText()?.ta.focus(); }
});
$('#replaceOne').onclick = () => { sfx.play('tick'); void replaceOne(); };
$('#replaceAll').onclick = () => { void replaceAll(); };

/* ----- Go to line / file ----- */
function goToLine(): void {
  const big = activeBig();
  if (big) { bigGoToLine(big); return; }
  const b = activeText();
  if (!b) { toast('Open a file first'); return; }
  const total = b.text.split('\n').length;
  openModal(`<input class="input w-full" id="lineIn" aria-label="Line number" placeholder="Go to line (1 – ${total})" inputmode="numeric">`, m => {
    const input = $<HTMLInputElement>('#lineIn', m);
    input.focus();
    input.onkeydown = e => {
      if (e.key !== 'Enter') return;
      const n = clamp(Number.parseInt(input.value, 10) || 1, 1, total);
      closeModal();
      const off = offsetOf(b.text, n - 1, 0);
      b.ta.focus(); b.ta.setSelectionRange(off, off);
      revealOffset(b, off);
    };
  }, undefined, 'top');
}
// How well a path matches a quick-open query: name prefix > name > path > letters in order.
function fileScore(p: string, q: string): number {
  const name = baseName(p).toLowerCase(), full = p.toLowerCase();
  if (!q) return 1;
  if (name.startsWith(q)) return 4;
  if (name.includes(q)) return 3;
  if (full.includes(q)) return 2;
  let i = 0;
  for (const ch of full) if (ch === q[i]) i++;
  return i === q.length ? 1 : 0;
}
function quickOpenModal(): void {
  if (!rootInfo) { toast('Open a folder first'); return; }
  let all: string[] = [];
  let sel = 0;
  let shown: string[] = [];
  openModal(`<input class="input w-full" id="qoIn" aria-label="Search files by name" placeholder="Search files by name" spellcheck="false"><div class="qo-list" id="qoList"><div class="side-note shimmer-text">Loading</div></div>`, m => {
    const input = $<HTMLInputElement>('#qoIn', m);
    input.focus();
    const render = () => {
      const q = input.value.trim().toLowerCase();
      shown = all.map(p => [p, fileScore(p, q)] as [string, number]).filter(x => x[1] > 0)
        .sort((a, b) => b[1] - a[1] || a[0].length - b[0].length).slice(0, 60).map(x => x[0]);
      sel = clamp(sel, 0, Math.max(0, shown.length - 1));
      const rows = shown.map((p, i) => `<div class="qo-item ${i === sel ? 'on' : ''}" data-i="${i}"><span>${fileIcon(p)}&nbsp; ${esc(baseName(p))}</span><small>${esc(dirName(p))}</small></div>`);
      $('#qoList', m).innerHTML = rows.join('') || '<div class="side-note">No matching files.</div>';
      $$('[data-i]', m).forEach(el => el.onclick = () => { closeModal(); openFile(shown[Number(el.dataset.i)]); });
    };
    // A leading ">" turns Go to File into the Command Palette.
    input.oninput = () => {
      if (input.value.startsWith('>')) { closeModal(); openPaletteModal(input.value.slice(1)); return; }
      sel = 0; render();
    };
    input.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel += e.key === 'ArrowDown' ? 1 : -1; render(); $('.qo-item.on', m)?.scrollIntoView({ block: 'nearest' }); }
      if (e.key === 'Enter' && shown[sel]) { closeModal(); openFile(shown[sel]); }
    };
    api.fs.listFiles().then(list => { all = list; render(); }, (err: unknown) => { $('#qoList', m).innerHTML = `<div class="side-note">${esc(errMsg(err))}</div>`; });
  }, undefined, 'top');
}

/* ================= Search across files ================= */
interface Search { q: string; matchCase: boolean; regex: boolean; filter: string; root: string }
const searchOn = { matchCase: false, regex: false };
for (const [id, key] of [['#searchCase', 'matchCase'], ['#searchRegex', 'regex']] as const) {
  $(id).onclick = () => { searchOn[key] = !searchOn[key]; $(id).classList.toggle('on', searchOn[key]); $(id).setAttribute('aria-pressed', String(searchOn[key])); void runSearch(); };
}
// Searches as you type, a moment after the last key; Enter searches at once.
let searchTyping: TimeoutId | undefined;
for (const id of ['#searchInput', '#searchFilter']) {
  $(id).addEventListener('input', () => { clearTimeout(searchTyping); searchTyping = setTimeout(() => void runSearch(), 80); });
  $(id).addEventListener('keydown', e => { if (e.key === 'Enter') void runSearch(); });
}
// The first search opens every file of the project, a second or so. The engine keeps their texts for a while, so a search
// for nothing as the box is clicked into has that done by the first word.
$('#searchInput').addEventListener('focus', () => { if (rootInfo) api.fs.search('\0', true, false, '').catch(() => undefined); });
$('#searchMore').onclick = () => {
  const on = $('#searchReplaceRow').classList.toggle('hidden') === false;
  $('#searchMore').setAttribute('aria-expanded', String(on));
  if (on) $('#searchReplace').focus();
};
$('#searchReplace').addEventListener('keydown', e => { if (e.key === 'Enter') $('#searchReplaceAll').click(); });
$('#searchReplaceAll').onclick = () => background(replaceInFiles());
function hitLineHtml(h: SearchHit, i: number, qLen: number): string {
  const start = Math.max(0, h.col - 30);
  const pre = h.text.slice(start, h.col).trimStart(), hit = h.text.slice(h.col, h.col + qLen), post = h.text.slice(h.col + qLen, h.col + qLen + 80);
  return `<div class="result-line" data-p="${escAttr(h.path)}" data-i="${i}">${esc(pre)}<mark>${esc(hit)}</mark>${esc(post)}</div>`;
}
// The search the results show, so they can be run again when files change.
let searched: Search | null = null;
let searchFiles: string[] = []; // the files with results, for Replace All
let searchSeq = 0;
function canReplace(files: string[], why = ''): void {
  searchFiles = files;
  const b = $<HTMLButtonElement>('#searchReplaceAll');
  b.disabled = !files.length;
  b.title = why || 'Replace every match in the files listed';
}
// `again` re-runs the shown search after a file change: no "Searching" flash, and the list keeps its scroll.
async function runSearch(again = false): Promise<void> {
  clearTimeout(searchTyping);
  const s: Search = again && searched ? searched : { q: $<HTMLInputElement>('#searchInput').value, ...searchOn, filter: $<HTMLInputElement>('#searchFilter').value.trim(), root: rootInfo?.root ?? '' };
  const { q, matchCase, regex, filter } = s;
  const out = $('#searchResults');
  const seq = ++searchSeq, scroll = out.scrollTop;
  searched = null;
  canReplace([]);
  if (!rootInfo) { out.innerHTML = '<p class="side-note">Open a folder to search it.</p>'; return; }
  if (!q) { out.innerHTML = '<p class="side-note">Type to search across files.</p>'; return; }
  searched = s;
  // The last results stay until the new ones come, unless that takes a while.
  const slow = again ? undefined : setTimeout(() => { if (seq === searchSeq) out.innerHTML = '<p class="side-note">Searching</p>'; }, 400);
  let hits: SearchHit[];
  try { hits = await api.fs.search(q, matchCase, regex, filter); } catch (e) { if (seq === searchSeq) out.innerHTML = `<p class="side-note">${esc(errMsg(e))}</p>`; return; } finally { clearTimeout(slow); }
  if (seq !== searchSeq) return; // a newer search started meanwhile
  if (again) requestAnimationFrame(() => { out.scrollTop = scroll; }); else out.scrollTop = 0;
  if (!hits.length) { out.innerHTML = '<p class="side-note">No results.</p>'; return; }
  const byFile = new Map<string, SearchHit[]>();
  for (const h of hits) { const l = byFile.get(h.path); if (l) l.push(h); else byFile.set(h.path, [h]); }
  const more = hits.length >= 500 ? '+' : '';
  const find = searchRegex(q, matchCase, regex);
  const lenOf = (h: SearchHit): number => { find.lastIndex = h.col; const m = regex ? find.exec(h.text) : null; return m ? m[0].length : regex ? 0 : q.length; };
  if (more) canReplace([], 'Too many results to replace at once. Narrow the search first');
  else if (find.test('')) canReplace([], 'This pattern also matches empty text, so it can\'t be replaced');
  else canReplace([...byFile.keys()]);
  const groups = [...byFile].map(([p, hs]) => `<div class="result-file">${fileIcon(p)} ${esc(baseName(p))} <small>${esc(dirName(p))}</small></div>` + hs.map((h, i) => hitLineHtml(h, i, lenOf(h))).join(''));
  out.innerHTML = `<p class="side-note pt-0">${hits.length}${more} results in ${plural(byFile.size, 'file')}</p>` + groups.join('');
  $$('.result-line', out).forEach(el => el.onclick = () => {
    const h = (byFile.get(el.dataset.p as string) ?? [])[Number(el.dataset.i)];
    if (h) openFile(h.path, { line: h.line, col: h.col, len: lenOf(h) });
  });
}
// Every match in the files listed. An open file changes in its editor, so Ctrl+Z there takes it back; the others
// are written, and Ctrl+Z outside an editor puts them back (drop.ts, 'replace').
async function replaceInFiles(): Promise<void> {
  const s = searched, paths = searchFiles, rep = $<HTMLInputElement>('#searchReplace').value;
  if (!s || !paths.length) return;
  const sure = await new Promise<boolean>(done => {
    openModal(`<h3>Replace in ${plural(paths.length, 'file')}?</h3><p class="sub">Every match of <b>${esc(s.q)}</b> becomes ${rep ? `<b>${esc(rep)}</b>` : 'nothing'}. Files open in the editor change there; the rest are saved right away.</p>
      <div class="row end"><button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="replaceSure">Replace All</button></div>`, m => {
      $('#replaceSure', m).onclick = () => { done(true); closeModal(); };
    }, () => done(false));
  });
  if (!sure || rootInfo?.root !== s.root) return;
  const find = searchRegex(s.q, s.matchCase, s.regex);
  const written: { path: string; before: string; after: string }[] = [], skipped: string[] = [];
  let count = 0, files = 0;
  for (const path of paths) {
    const open = buffers.get(path);
    if (open?.kind === 'text' && open.ta) {
      const r = replaceInText(open.text, find, rep, s.regex);
      if (!r.count) continue;
      replaceRange(open.ta, 0, open.text.length, r.text, Math.min(open.ta.selectionStart, r.text.length));
      count += r.count; files++;
      continue;
    }
    try {
      const was = await api.fs.readFile(path);
      // A huge file, an Office file, or one that isn't UTF-8 (writing it back would damage it) is left as it is.
      if (open?.big || was.text == null || was.docFile || was.text.includes('\ufffd')) { skipped.push(baseName(path)); continue; }
      const r = replaceInText(was.text, find, rep, s.regex);
      if (!r.count) continue;
      await api.fs.writeFile(path, r.text);
      written.push({ path, before: was.text, after: r.text });
      count += r.count; files++;
    } catch { skipped.push(baseName(path)); }
  }
  if (written.length) pushAppAction({ type: 'replace', files: written });
  if (skipped.length) toastError(`Not replaced in ${skipped.join(', ')}`);
  toast(`Replaced ${count} ${count === 1 ? 'match' : 'matches'} in ${plural(files, 'file')}`);
  void runSearch(true);
}
// Files saved, created, deleted or changed by an agent: the shown results follow, a moment after the changes stop.
let searchAgain: TimeoutId | undefined;
api.fs.onChange(() => {
  if (!searched) return;
  clearTimeout(searchAgain);
  searchAgain = setTimeout(() => { if (searched && searched.root === rootInfo?.root) void runSearch(true); }, 400);
});

