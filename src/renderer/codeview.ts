/* ================= Code surface: a virtualized, textarea-shaped editor ================= */
// Shared global scope with editcore.ts and the breeze/ files: no imports or exports here.
// A full-file <textarea> re-lays out every line per keystroke; this keeps a 1px input for focus and IME
// and paints only the caret and selection boxes near the viewport.
interface SurfaceOpts {
  lineHeight: number;
  charWidth: () => number;
  pad: { top: number; left: number; right: number; bottom: number };
  label: string;
  xAt?: (line: number, col: number) => number | null;
  colAt?: (line: number, x: number) => number | null;
}
type SelDir = 'forward' | 'backward' | 'none';
// A drag keeps the range it started on (a click's spot, a word, a line) and extends in the same unit.
// A Shift+Alt drag has `box`, the press point: it selects the box between that and the pointer, a cursor a line.
interface SurfaceDrag { unit: number; a: number; b: number; x: number; y: number; raf: number; box?: { line: number; vcol: number } }
const SURFACE_NAV_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);
const WHEEL_GLIDE_MS = 110; // a mouse notch eases over this long, about as the native wheel scroll does
// The screen's frame interval, learned from glide frames (rAF timestamps are vsync-aligned). A glide starts one frame
// back from its first frame's timestamp, so that frame already moves instead of spending a vsync standing still.
let vsyncMs = 1000 / 60;
// Snapped to device pixels, so the text (drawn outside the scroller and moved by a transform) lands on whole pixels at
// every step: at 125% or 150% scaling a fractional offset made each frame resample the glyphs, which read as shimmer.
const snapPx = (v: number): number => { const d = devicePixelRatio || 1; return Math.round(v * d) / d; };

/* The caret blinks from a timer that flips .caret-off on the focused editor twice a second (breeze.css hides the caret
   under it). An infinite CSS blink made Chromium draw a frame every vsync for as long as an editor had focus: about 8%
   of a core with nothing else going on. Shared with the big-file surface; reduced motion keeps the caret solid. */
const CARET_HALF_MS = 530;
let blinkRoot: Element | null = null;
let blinkTimer: number | undefined;
// Shows `root`'s caret solid and starts its blink over, so a caret that just moved is never caught hidden.
function restartBlink(root: Element): void {
  if (blinkRoot !== root) blinkRoot?.classList.remove('caret-off');
  blinkRoot = root;
  root.classList.remove('caret-off');
  clearInterval(blinkTimer);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  blinkTimer = window.setInterval(() => {
    if (!root.isConnected || !root.classList.contains('focused')) { stopBlink(root); return; }
    if (!document.hidden) root.classList.toggle('caret-off');
  }, CARET_HALF_MS);
}
function stopBlink(root: Element): void {
  if (blinkRoot !== root) return;
  clearInterval(blinkTimer);
  root.classList.remove('caret-off');
  blinkRoot = null;
}

// Someone else's cursor in a collaborative session (collab.ts): drawn in their color, with their name.
interface RemoteCaret { peer: string; name: string; color: string; anchor: number; head: number }

class CodeSurface extends EventTarget {
  readonly root: HTMLDivElement;
  readonly input: HTMLTextAreaElement;
  private readonly opts: SurfaceOpts;
  private readonly spacer: HTMLDivElement;
  private readonly selLayer: HTMLDivElement;
  private readonly caret: HTMLDivElement;
  private text = '';
  private starts: number[] | null = [0];
  private selStart = 0;
  private selEnd = 0;
  private selDir: SelDir = 'none';
  private extras: Sel[] = [];   // the other cursors, normalised with the primary, in document order
  private extraCarets: HTMLDivElement[] = []; // pooled carets for the extras in view
  private remote: RemoteCaret[] = [];        // other people's cursors in a collaborative session
  private readonly remoteMoved = new Map<string, number>(); // when each one last moved, for its name flag
  private remoteTimer = 0;
  private readonly remoteLayer: HTMLDivElement;
  private edits: TextEdit[] | null = null; // see lastEdits
  private folded = new FoldMap(); // see setFolds
  private widest = 0;           // longest line, in visual columns
  private widthTimer = 0;
  private caretAt = '';         // last painted caret spot, to restart the blink only on moves
  private goal: number | null = null; // visual column kept across vertical moves
  private drag: SurfaceDrag | null = null;
  private clicks = { n: 0, t: -1e9, x: 0, y: 0 }; // last pointerdown, for double and triple clicks
  private readonly resizer: ResizeObserver;
  private glide: { x: number; y: number; fromX: number; fromY: number; at: number; prev: number; raf: number } | null = null;
  private seenTop = 0;  // scroll position the last scroll listeners saw (see the scroll listener)
  private seenLeft = 0;

  constructor(host: HTMLElement, opts: SurfaceOpts) {
    super();
    this.opts = opts;
    this.root = document.createElement('div');
    this.root.className = 'code-scroll';
    this.spacer = document.createElement('div');
    this.spacer.className = 'code-spacer';
    this.selLayer = document.createElement('div');
    this.selLayer.style.cssText = 'position:absolute;left:0;top:0';
    this.remoteLayer = document.createElement('div');
    this.remoteLayer.style.cssText = 'position:absolute;left:0;top:0';
    this.caret = document.createElement('div');
    this.caret.className = 'code-caret';
    this.input = document.createElement('textarea');
    this.input.className = 'ta code-input';
    this.input.setAttribute('aria-label', opts.label);
    this.input.spellcheck = false;
    this.input.autocomplete = 'off';
    this.input.setAttribute('autocapitalize', 'off');
    this.input.wrap = 'off';
    this.root.append(this.spacer, this.selLayer, this.remoteLayer, this.caret, this.input);
    host.append(this.root);
    this.input.addEventListener('focus', () => {
      this.root.classList.add('focused');
      restartBlink(this.root);
      this.dispatchEvent(new Event('selectionchange')); // so the app redraws its current line
    });
    this.input.addEventListener('blur', () => { this.root.classList.remove('focused'); stopBlink(this.root); });
    // Added before any app listener, so it runs first. A glide frame tells the app at once (a synthetic 'scroll'); the
    // browser's own scroll event for that same position follows a frame later and would run every listener (the
    // caret, the code window, sliders, minimap) a second time for nothing. Unchanged position: stop it here.
    this.root.addEventListener('scroll', e => {
      const r = this.root;
      if (r.scrollTop === this.seenTop && r.scrollLeft === this.seenLeft) { e.stopImmediatePropagation(); return; }
      this.seenTop = r.scrollTop; this.seenLeft = r.scrollLeft;
      this.paint();
    });
    // The wheel scrolls from here, not on the compositor: the app draws the code outside this scroller and follows it
    // from the scroll event, which comes a frame after a compositor scroll, so a wheel turn skipped frames (about
    // 115 fps on a 144 Hz screen). A scroll set from script lands in the same frame as the code that follows it.
    this.root.addEventListener('wheel', e => this.onWheel(e), { passive: false });
    // Bubble phase on the input itself, so app keydown listeners (capture, see addEventListener) run first.
    this.input.addEventListener('keydown', e => this.onKey(e));
    this.input.addEventListener('input', e => this.onInput(e as InputEvent));
    this.input.addEventListener('compositionstart', () => { this.input.classList.add('composing'); this.sizeComposing(); });
    this.input.addEventListener('compositionend', () => {
      const t = this.input.value;
      this.input.value = '';
      this.input.classList.remove('composing');
      this.input.style.width = '';
      // An IME writes in one place: the primary gets the text, the other cursors go.
      if (t) this.userEdit(this.selStart, this.selEnd, t, 'insertText', t);
      this.clearExtras();
    });
    // The app keeps the only history; the hidden input's own undo must not change anything.
    this.input.addEventListener('beforeinput', e => { if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') e.preventDefault(); });
    this.input.addEventListener('copy', e => this.onCopy(e, false));
    this.input.addEventListener('cut', e => this.onCopy(e, true));
    this.input.addEventListener('paste', e => {
      e.preventDefault();
      const t = e.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n');
      if (!t) return;
      if (this.multi) this.replaceEach(splitPaste(t, this.extras.length + 1), 'insertFromPaste');
      else this.userEdit(this.selStart, this.selEnd, t, 'insertFromPaste');
    });
    this.root.addEventListener('pointerdown', e => this.onPointerDown(e));
    // Block native selection and focus loss on mousedown, not pointerdown: a canceled pointerdown would
    // suppress mousedown, and app mousedown listeners (menu closing, hiding suggestions) must still run.
    // Every button: the root can't take focus, so an uncanceled right or middle press would move it to <body>.
    this.root.addEventListener('mousedown', e => e.preventDefault());
    // Panel resizes change which lines are visible; repaint so no strip is left without selection or caret.
    this.resizer = new ResizeObserver(() => this.paint());
    this.resizer.observe(this.root);
    this.sizeSpacer();
    this.paint();
  }

  get value() { return this.text; }
  set value(v: string) {
    this.text = v;
    this.starts = null;
    this.goal = null;
    this.extras = []; // a whole new text: where the other cursors were means nothing in it
    this.edits = null;
    clearTimeout(this.widthTimer);
    this.widest = this.measureWidest();
    this.clampSel();
    this.sizeSpacer();
    this.paint();
  }

  get selectionStart() { return this.selStart; }
  get selectionEnd() { return this.selEnd; }
  get selectionDirection() { return this.selDir; }
  // The user edit behind the latest text change, as sorted, non-overlapping edits in the old text's offsets, so
  // line-based state (marks) can follow each cursor's change; null after a change made by `value` or setRangeText.
  get lastEdits(): readonly TextEdit[] | null { return this.edits; }

  // Which lines are folded away. The app decides (editor.ts); the surface only places everything by screen row.
  get folds(): FoldMap { return this.folded; }
  setFolds(folds: FoldMap) { this.folded = folds; this.sizeSpacer(); this.paint(); }

  /** Other people's cursors (collab.ts). A name flag shows over each one until it has been still for 2 s. */
  setRemoteCarets(list: RemoteCaret[]) {
    const now = performance.now();
    for (const c of list) {
      const old = this.remote.find(r => r.peer === c.peer);
      if (!old || old.anchor !== c.anchor || old.head !== c.head) this.remoteMoved.set(c.peer, now);
    }
    this.remote = list;
    clearTimeout(this.remoteTimer);
    if (list.length) this.remoteTimer = window.setTimeout(() => this.paintRemote(), 2050);
    this.paintRemote();
  }

  // Every cursor, the primary among them, in document order.
  get selections(): Sel[] {
    const all = this.extras.slice();
    all.splice(this.primaryIndex, 0, { anchor: this.anchor(), head: this.head() });
    return all;
  }
  // The primary owns selectionStart/End, the hidden input and scrolling.
  get primaryIndex(): number {
    let n = 0;
    for (const s of this.extras) {
      const a = Math.min(s.anchor, s.head);
      if (a < this.selStart || (a === this.selStart && Math.max(s.anchor, s.head) < this.selEnd)) n++;
    }
    return n;
  }
  get multi() { return this.extras.length > 0; }

  // Normalised (see normalizeSels); sels[primary] becomes the primary, or what it merged into.
  setSelections(sels: Sel[], primary: number) {
    if (!sels.length) return;
    const len = this.text.length, clamp = (n: number) => Math.max(0, Math.min(n, len));
    const want = sels[Math.max(0, Math.min(primary, sels.length - 1))];
    const all = normalizeSels(sels, len), p = selIndexOf(all, { anchor: clamp(want.anchor), head: clamp(want.head) });
    const before = this.selKey(), { anchor, head } = all[p];
    this.extras = all.filter((_, i) => i !== p);
    this.selStart = Math.min(anchor, head); this.selEnd = Math.max(anchor, head);
    this.selDir = head < anchor ? 'backward' : head > anchor ? 'forward' : 'none';
    this.goal = null;
    this.paint();
    if (this.selKey() !== before) this.dispatchEvent(new Event('selectionchange'));
  }
  // The new cursor becomes the primary.
  addSelection(sel: Sel) { this.setSelections([...this.selections, sel], this.extras.length + 1); }
  clearExtras() {
    if (!this.extras.length) return;
    this.extras = [];
    this.paint();
    this.dispatchEvent(new Event('selectionchange'));
  }
  private selKey() { return `${this.selStart},${this.selEnd},${this.selDir};` + this.extras.map(s => s.anchor + ',' + s.head).join(';'); }

  // Textarea semantics: clamped to the text, and an end before the start collapses onto the end.
  // One cursor afterwards, so every app caller keeps working as before.
  setSelectionRange(start: number, end: number, dir: SelDir = 'none') {
    const len = this.text.length;
    end = Math.max(0, Math.min(end, len));
    start = Math.max(0, Math.min(start, end));
    const changed = start !== this.selStart || end !== this.selEnd || dir !== this.selDir || this.extras.length > 0;
    this.selStart = start; this.selEnd = end; this.selDir = dir;
    this.extras = [];
    this.goal = null; // only vertical moves keep it, and they set it again after this
    this.paint();
    if (changed) this.dispatchEvent(new Event('selectionchange'));
  }

  // Textarea semantics for the selection afterwards (see HTMLTextAreaElement.setRangeText); fires no 'input'.
  setRangeText(text: string, start: number, end: number, mode: 'select' | 'start' | 'end' | 'preserve' = 'preserve') {
    if (start > end) throw new DOMException('start is after end', 'IndexSizeError');
    const len = this.text.length;
    start = Math.min(start, len); end = Math.min(end, len);
    this.text = this.text.slice(0, start) + text + this.text.slice(end);
    this.edits = null;
    this.starts = this.starts && shiftLineStarts(this.starts, start, end, text);
    if (this.starts) rememberLineStarts(this.text, this.starts);
    const newEnd = start + text.length, delta = text.length - (end - start);
    const mapLo = (p: number) => p > end ? p + delta : p > start ? start : p;
    const mapHi = (p: number) => p > end ? p + delta : p > start ? newEnd : p;
    let a = this.selStart, b = this.selEnd;
    if (mode === 'select') { a = start; b = newEnd; }
    else if (mode === 'start') a = b = start;
    else if (mode === 'end') a = b = newEnd;
    else { a = mapLo(a); b = mapHi(b); }
    this.growWidth(start, newEnd);
    this.sizeSpacer();
    if (!this.extras.length) { this.setSelectionRange(a, b, this.selDir); return; }
    // The other cursors move with the text as 'preserve' moves the primary.
    const sels = this.extras.map(s => s.head < s.anchor ? { anchor: mapHi(s.anchor), head: mapLo(s.head) } : { anchor: mapLo(s.anchor), head: mapHi(s.head) });
    sels.push(this.selDir === 'backward' ? { anchor: b, head: a } : { anchor: a, head: b });
    this.setSelections(sels, sels.length - 1);
  }

  get scrollTop() { return this.root.scrollTop; }
  set scrollTop(v: number) { this.stopGlide(); this.root.scrollTop = v; this.paint(); }
  get scrollLeft() { return this.root.scrollLeft; }
  set scrollLeft(v: number) { this.stopGlide(); this.root.scrollLeft = v; this.paint(); }
  get clientHeight() { return this.root.clientHeight; }
  get clientWidth() { return this.root.clientWidth; }
  get scrollHeight() { return this.root.scrollHeight; }
  get scrollWidth() { return this.root.scrollWidth; }
  // Unlike scrollWidth, this doesn't stop at the viewport's width when the text is narrower.
  get contentWidth() { return this.widest * this.opts.charWidth() + this.opts.pad.left + this.opts.pad.right; }
  get widestCols() { return this.widest; }
  get pad() { return this.opts.pad; }
  get classList() { return this.root.classList; }

  focus(opts?: FocusOptions) { this.input.focus(opts); }
  blur() { this.input.blur(); }
  getBoundingClientRect() { return this.root.getBoundingClientRect(); }
  remove() { clearTimeout(this.widthTimer); this.endDrag(); this.stopGlide(); this.resizer.disconnect(); this.root.remove(); }

  // After a font or metric change: re-size the spacer for the new char width and repaint.
  refresh() { this.sizeSpacer(); this.paint(); }

  // Replace the selection as if the user typed `text`.
  insertText(text: string) {
    if (this.multi) this.replaceEach(this.extras.map(() => text).concat(text), 'insertText', text);
    else this.userEdit(this.selStart, this.selEnd, text, 'insertText', text);
  }

  // Every user edit: a cancelable 'beforeinput' (the app records history there), the change, then 'input'.
  private userEdit(start: number, end: number, text: string, inputType: string, data: string | null = null) {
    if (!this.dispatchEvent(new InputEvent('beforeinput', { inputType, data, cancelable: true }))) return;
    this.setRangeText(text, start, end, 'end');
    this.edits = [{ start, end, text }];
    this.revealCaret();
    this.dispatchEvent(new InputEvent('input', { inputType, data }));
  }
  // userEdit for several cursors: `edits` are one per selection, in order. Still one 'beforeinput' and one
  // 'input', so the app records one undo step. Each cursor lands after its edit's text.
  private multiEdit(edits: TextEdit[], inputType: string, data: string | null = null) {
    if (edits.every(e => e.start === e.end && !e.text)) return; // e.g. Backspace with every caret at the start
    const pe = edits[this.primaryIndex], merged = mergeEdits(edits); // overlapping deletes become one
    if (!this.dispatchEvent(new InputEvent('beforeinput', { inputType, data, cancelable: true }))) return;
    const r = applyEdits(this.text, merged);
    this.text = r.text;
    this.edits = merged;
    this.starts = lineStartsOf(this.text);
    this.growWidth(r.carets[0] - merged[0].text.length, r.carets[r.carets.length - 1]);
    this.sizeSpacer();
    const spans = merged.map(m => ({ anchor: m.start, head: m.end }));
    this.setSelections(r.carets.map(c => ({ anchor: c, head: c })), selIndexOf(spans, { anchor: pe.start, head: pe.end }));
    this.revealCaret();
    this.dispatchEvent(new InputEvent('input', { inputType, data }));
  }
  // Replace selection i with texts[i].
  private replaceEach(texts: string[], inputType: string, data: string | null = null) {
    this.multiEdit(this.selections.map((s, i) => ({ start: Math.min(s.anchor, s.head), end: Math.max(s.anchor, s.head), text: texts[i] })), inputType, data);
  }

  private onInput(e: InputEvent) {
    if (e.isComposing || this.input.classList.contains('composing')) { this.sizeComposing(); return; }
    const t = this.input.value;
    this.input.value = '';
    if (t) this.insertText(t);
  }
  // A textarea's auto width comes from cols, so the visible IME box is sized to its text, measured
  // rather than counted, since full-width (CJK) characters are wider than charWidth.
  private sizeComposing() {
    this.input.style.width = '0';
    this.input.style.width = this.input.scrollWidth + 2 + 'px';
  }

  private onCopy(e: ClipboardEvent, cut: boolean) {
    const t = this.selectedText();
    if (!t || !e.clipboardData) return; // nothing selected: copy nothing
    e.clipboardData.setData('text/plain', t);
    e.preventDefault();
    if (cut) this.cut();
  }
  // Every non-empty selection's text, one per line.
  private selectedText(): string {
    return this.selections.filter(s => s.anchor !== s.head)
      .map(s => this.text.slice(Math.min(s.anchor, s.head), Math.max(s.anchor, s.head))).join('\n');
  }
  private cut() {
    if (this.multi) this.replaceEach(this.selections.map(() => ''), 'deleteByCut');
    else this.userEdit(this.selStart, this.selEnd, '', 'deleteByCut');
  }

  private anchor() { return this.selDir === 'backward' ? this.selEnd : this.selStart; }
  private head() { return this.selDir === 'backward' ? this.selStart : this.selEnd; }
  private select(anchor: number, head: number) {
    if (head < anchor) this.setSelectionRange(head, anchor, 'backward');
    else this.setSelectionRange(anchor, head, head > anchor ? 'forward' : 'none');
  }

  // Enter and Tab are the app's (editorKeys, capture phase); they only reach here when it left them alone.
  private onKey(e: KeyboardEvent) {
    if (e.defaultPrevented || e.isComposing || this.input.classList.contains('composing') || e.altKey) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (SURFACE_NAV_KEYS.has(e.key)) {
      e.preventDefault();
      const page = Math.max(1, Math.floor(this.root.clientHeight / this.opts.lineHeight) - 1);
      const vertical = /Up|Down/.test(e.key), key = e.key as NavKey, mods = { shift: e.shiftKey, ctrl };
      if (this.multi) {
        // The primary stays the cursor that came from it, even when others merge into it.
        const sels = this.selections, next = moveSels(this.text, this.lines(), sels, key, mods, page, this.folded);
        this.setSelections(next, selIndexOf(next, moveCaret(this.text, this.lines(), sels[this.primaryIndex], key, mods, page, null, this.folded).sel));
      } else {
        const r = moveCaret(this.text, this.lines(), { anchor: this.anchor(), head: this.head() }, key, mods, page, vertical ? this.goal : null, this.folded);
        this.select(r.sel.anchor, r.sel.head);
        this.goal = r.goal;
      }
      this.revealCaret();
    } else if (e.key === 'Delete' && e.shiftKey && !ctrl && this.selectedText()) {
      // Shift+Delete cuts, as in a Windows textarea. The cut command fires 'cut' (onCopy writes the clipboard and
      // deletes); when the page may not run it (no user activation), cut by hand.
      e.preventDefault();
      if (!document.execCommand('cut')) {
        void navigator.clipboard?.writeText(this.selectedText()).catch(() => {});
        this.cut();
      }
    } else if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      const key = e.key, back = key === 'Backspace';
      const type = ctrl ? (back ? 'deleteWordBackward' : 'deleteWordForward') : (back ? 'deleteContentBackward' : 'deleteContentForward');
      if (this.multi) {
        this.multiEdit(this.selections.map(s => { const [start, end] = deleteSpan(this.text, s, key, ctrl); return { start, end, text: '' }; }), type);
      } else {
        const [a, b] = deleteSpan(this.text, { anchor: this.anchor(), head: this.head() }, key, ctrl);
        if (a !== b) this.userEdit(a, b, '', type);
      }
    } else if ((e.key === 'Enter' && !ctrl) || (e.key === 'Tab' && !ctrl && !e.shiftKey)) {
      e.preventDefault();
      this.insertText(e.key === 'Enter' ? '\n' : '\t');
    } else if (ctrl && !e.shiftKey && (e.key === 'a' || e.key === 'A')) {
      e.preventDefault();
      this.setSelectionRange(0, this.text.length);
    }
  }

  // A mouse notch (a step of 50px or more) glides; a touchpad's small steps land at once, and so does every step under
  // reduced motion. The power saver keeps the glide: a jump per notch saved about 6 cheap frames (only transforms move
  // while the code window holds) but on a laptop on battery it read as the editor freezing and then leaping 30 lines.
  // Ctrl+wheel (zoom) and a turn past the edge are left alone for the app and outer scrollers.
  private onWheel(e: WheelEvent) {
    if (e.ctrlKey || e.defaultPrevented) return;
    const r = this.root, unit = e.deltaMode === 1 ? this.opts.lineHeight : e.deltaMode === 2 ? r.clientHeight : 1;
    let dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (e.shiftKey && !dx) { dx = dy; dy = 0; } // Shift+wheel goes sideways, as the native scroll does
    const g = this.glide, fromX = g ? g.x : r.scrollLeft, fromY = g ? g.y : r.scrollTop;
    const x = Math.max(0, Math.min(r.scrollWidth - r.clientWidth, fromX + dx));
    const y = Math.max(0, Math.min(r.scrollHeight - r.clientHeight, fromY + dy));
    if (Math.abs(x - fromX) < 0.5 && Math.abs(y - fromY) < 0.5) return;
    e.preventDefault();
    this.stopGlide();
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 50 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      r.scrollLeft = x;
      r.scrollTop = y;
      return;
    }
    const gl = { x, y, fromX: r.scrollLeft, fromY: r.scrollTop, at: -1, prev: -1, raf: 0 };
    this.glide = gl;
    const step = (now: number) => {
      // Timed from vsync timestamps only: the wheel event's own time sits after the frame's start, which held the
      // first frame still and spaced the rest unevenly.
      if (gl.prev >= 0) vsyncMs = Math.max(4, Math.min(50, vsyncMs * .8 + (now - gl.prev) * .2));
      if (gl.at < 0) gl.at = now - vsyncMs;
      gl.prev = now;
      const t = Math.max(0, Math.min(1, (now - gl.at) / WHEEL_GLIDE_MS)), k = 1 - (1 - t) ** 3; // ease-out
      r.scrollLeft = t < 1 ? snapPx(gl.fromX + (gl.x - gl.fromX) * k) : gl.x;
      r.scrollTop = t < 1 ? snapPx(gl.fromY + (gl.y - gl.fromY) * k) : gl.y;
      // Set from a frame callback, the browser's scroll event would come a frame late: tell the app now.
      r.dispatchEvent(new Event('scroll'));
      if (t < 1) gl.raf = requestAnimationFrame(step);
      else if (this.glide === gl) this.glide = null;
    };
    gl.raf = requestAnimationFrame(step);
  }

  // Any other scroll (the caret coming into view, the app jumping somewhere) wins over a glide still under way.
  private stopGlide() {
    if (this.glide) cancelAnimationFrame(this.glide.raf);
    this.glide = null;
  }

  // Scroll just enough to show the caret (and the line it sits on).
  private revealCaret() {
    this.stopGlide();
    const { lineHeight: lh, pad } = this.opts, starts = this.lines(), head = this.head();
    const line = lineOfOffset(starts, head), y = pad.top + this.folded.row(line) * lh, x = this.xOf(line, head - starts[line]);
    const r = this.root;
    if (y < r.scrollTop) r.scrollTop = Math.max(0, y - pad.top);
    else if (y + lh > r.scrollTop + r.clientHeight) r.scrollTop = y + lh + pad.bottom - r.clientHeight;
    if (x < r.scrollLeft + pad.left) r.scrollLeft = Math.max(0, x - pad.left);
    else if (x + 2 > r.scrollLeft + r.clientWidth) r.scrollLeft = x + 2 + pad.right - r.clientWidth;
    this.paint(); // the scroll event comes later; paint the new spot now
  }

  // The text offset under a client point: above the first line is 0, below the last is the end.
  offsetAt(cx: number, cy: number): number {
    const { lineHeight: lh, pad } = this.opts, starts = this.lines(), rect = this.root.getBoundingClientRect();
    const x = cx - rect.left + this.root.scrollLeft, y = cy - rect.top + this.root.scrollTop;
    const row = Math.floor((y - pad.top) / lh), rows = this.folded.count(starts.length);
    if (row < 0) return 0;
    // Below the last row: the end, or the end of that row's line when the end itself is folded away.
    if (row >= rows) return this.folded.hides(starts.length - 1) ? lineEnd(this.text, starts[this.folded.line(rows - 1)]) : this.text.length;
    const line = this.folded.line(row);
    const col = this.opts.colAt?.(line, x) ?? colAtVisual(this.lineText(line), Math.round((x - pad.left) / this.opts.charWidth()));
    return starts[line] + col;
  }
  // The range a click of the given unit picks: 0 a spot, 1 a word, 2 a whole line with its newline.
  private unitAt(off: number, unit: number): [number, number] {
    if (unit === 1) { // past a line's end: its last word (an empty line keeps its own newline)
      const t = this.text;
      return wordAt(t, t[off] === '\n' && off > 0 && t[off - 1] !== '\n' ? off - 1 : off);
    }
    if (unit === 2) {
      const starts = this.lines(), l = lineOfOffset(starts, off);
      return [starts[l], l + 1 < starts.length ? starts[l + 1] : this.text.length];
    }
    return [off, off];
  }
  private extendTo(off: number) {
    const d = this.drag!, [x, y] = this.unitAt(off, d.unit);
    if (x < d.a) this.select(d.b, x);
    else this.select(d.a, Math.max(y, d.b));
  }
  private dragTo(cx: number, cy: number) {
    const d = this.drag!;
    if (!d.box) { this.extendTo(this.offsetAt(cx, cy)); return; }
    const to = this.cellAt(cx, cy), sels = columnSels(this.text, this.lines(), d.box.line, d.box.vcol, to.line, to.vcol)
      .filter(s => !this.folded.hides(lineOfOffset(this.lines(), s.head)));
    this.setSelections(sels, sels.length - 1);
  }
  // The line and visual column under a client point; the column goes on past the line's end, as a box's edge may.
  private cellAt(cx: number, cy: number): { line: number; vcol: number } {
    const { lineHeight: lh, pad } = this.opts, rect = this.root.getBoundingClientRect();
    const x = cx - rect.left + this.root.scrollLeft, y = cy - rect.top + this.root.scrollTop;
    const line = this.folded.line(Math.max(0, Math.min(Math.floor((y - pad.top) / lh), this.folded.count(this.lines().length) - 1)));
    return { line, vcol: Math.max(0, Math.round((x - pad.left) / this.opts.charWidth())) };
  }

  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0) { this.focus({ preventScroll: true }); return; } // keeps the caret and selection
    const rect = this.root.getBoundingClientRect();
    if (e.clientX - rect.left >= this.root.clientWidth || e.clientY - rect.top >= this.root.clientHeight) return; // on a scrollbar
    this.focus({ preventScroll: true });
    this.endDrag();
    const off = this.offsetAt(e.clientX, e.clientY);
    if (e.altKey) this.clicks.t = -1e9; // a cursor gesture never makes the next click a double one
    if (e.altKey && !e.shiftKey) { this.addSelection({ anchor: off, head: off }); return; } // Alt+Click adds a cursor
    const box = e.altKey ? this.cellAt(e.clientX, e.clientY) : undefined;
    const unit = box ? 0 : Math.min(this.clickCount(e), 3) - 1;
    const [a, b] = e.shiftKey && !box ? [this.anchor(), this.anchor()] : this.unitAt(off, unit);
    this.drag = { unit, a, b, x: e.clientX, y: e.clientY, raf: 0, box };
    this.dragTo(e.clientX, e.clientY);
    try { this.root.setPointerCapture(e.pointerId); } catch { /* synthetic or already-gone pointer */ }
    window.addEventListener('pointermove', this.onDragMove);
    window.addEventListener('pointerup', this.endDrag);
    window.addEventListener('pointercancel', this.endDrag);
  }
  // Chromium leaves pointerdown's detail at 0 (and the canceled pointerdown suppresses mousedown), so count clicks here when it does.
  private clickCount(e: PointerEvent): number {
    const c = this.clicks, near = Math.abs(e.clientX - c.x) < 5 && Math.abs(e.clientY - c.y) < 5;
    c.n = e.detail || (near && e.timeStamp - c.t < 500 ? c.n + 1 : 1);
    c.t = e.timeStamp; c.x = e.clientX; c.y = e.clientY;
    return c.n;
  }
  private onDragMove = (e: PointerEvent) => {
    const d = this.drag;
    if (!d) return;
    if (!(e.buttons & 1)) { this.endDrag(); return; }
    d.x = e.clientX; d.y = e.clientY;
    if (!d.raf) this.dragStep(); // while auto-scrolling, the next frame picks up the new spot
  };
  // Extend to the pointer, clamped to the viewport; outside it vertically, scroll by distance / 4 lines a frame, and
  // at its sides by dragScrollX.
  private dragStep = () => {
    const d = this.drag;
    if (!d) return;
    d.raf = 0;
    const r = this.root, rect = r.getBoundingClientRect();
    const dist = d.y < rect.top ? d.y - rect.top : d.y > rect.bottom ? d.y - rect.bottom : 0;
    const y = Math.max(rect.top, Math.min(d.y, rect.bottom - 1));
    if (dist) r.scrollTop += (dist / 4) * this.opts.lineHeight;
    let side = dragScrollX(d.x, rect.left, rect.right);
    if (side > 0 && !d.box) { // only to the end of the pointer's line: a shorter line than the file's widest would scroll away
      const line = this.cellAt(d.x, y).line, end = this.xOf(line, this.lineText(line).length) + this.opts.pad.right;
      side = Math.min(side, Math.max(0, Math.ceil(end - r.clientWidth - r.scrollLeft)));
    }
    if (side) r.scrollLeft += side;
    this.dragTo(Math.max(rect.left, Math.min(d.x, rect.right - 1)), y);
    if (dist || side) d.raf = requestAnimationFrame(this.dragStep);
  };
  private endDrag = () => {
    if (!this.drag) return;
    cancelAnimationFrame(this.drag.raf);
    this.drag = null;
    window.removeEventListener('pointermove', this.onDragMove);
    window.removeEventListener('pointerup', this.endDrag);
    window.removeEventListener('pointercancel', this.endDrag);
  };

  // DOM events go to the element that really fires them; keydown in capture so app handlers beat the surface's own.
  addEventListener(type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | AddEventListenerOptions) {
    const to = this.routeOf(type);
    if (!to) super.addEventListener(type, fn, opts);
    else to.addEventListener(type, fn, type === 'keydown' ? withCapture(opts) : opts);
  }
  removeEventListener(type: string, fn: EventListenerOrEventListenerObject | null, opts?: boolean | EventListenerOptions) {
    const to = this.routeOf(type);
    if (!to) super.removeEventListener(type, fn, opts);
    else to.removeEventListener(type, fn, type === 'keydown' ? withCapture(opts) : opts);
  }
  private routeOf(type: string): EventTarget | null {
    if (type === 'keydown' || type === 'focus' || type === 'blur') return this.input;
    if (type === 'mousedown' || type === 'scroll') return this.root;
    return null;
  }

  private lines(): number[] {
    return this.starts ??= lineStartsOf(this.text);
  }
  private lineText(line: number): string {
    const s = this.lines()[line];
    return this.text.slice(s, lineEnd(this.text, s));
  }
  private xOf(line: number, col: number): number {
    return this.opts.xAt?.(line, col) ?? this.opts.pad.left + visualCol(this.lineText(line), col) * this.opts.charWidth();
  }

  private clampSel() {
    const len = this.text.length;
    this.selEnd = Math.min(this.selEnd, len);
    this.selStart = Math.min(this.selStart, this.selEnd);
  }

  private measureWidest(): number {
    let w = 0;
    for (const s of this.lines()) {
      const t = this.text.slice(s, lineEnd(this.text, s));
      w = Math.max(w, visualCol(t, t.length));
    }
    return w;
  }
  // An edit can only widen the lines it touched; shrinking waits for a full pass once typing pauses.
  private growWidth(from: number, to: number) {
    for (let s = lineStart(this.text, from); s <= to; ) {
      const e = lineEnd(this.text, s), t = this.text.slice(s, e);
      this.widest = Math.max(this.widest, visualCol(t, t.length));
      s = e + 1;
    }
    clearTimeout(this.widthTimer);
    this.widthTimer = window.setTimeout(() => { this.widest = this.measureWidest(); this.sizeSpacer(); }, 150);
  }
  private sizeSpacer() {
    const { lineHeight, pad } = this.opts;
    this.spacer.style.height = this.folded.count(this.lines().length) * lineHeight + pad.top + pad.bottom + 'px';
    this.spacer.style.width = this.contentWidth + 'px';
  }

  // Paint selection boxes and carets for the visible lines plus a 5-line margin; the input follows the primary always.
  private paint() {
    const { lineHeight: lh, pad } = this.opts, starts = this.lines(), cw = this.opts.charWidth();
    const top = this.root.scrollTop, f = this.folded, rows = f.count(starts.length);
    const lo = Math.max(0, Math.min(rows - 1, Math.floor((top - pad.top) / lh) - 5)); // the window, in screen rows
    const hi = Math.min(rows - 1, Math.floor((top + this.root.clientHeight - pad.top) / lh) + 5);
    const last = f.line(hi);
    const from = starts[f.line(lo)], to = last + 1 < starts.length ? starts[last + 1] : this.text.length; // and as offsets
    const boxes: HTMLDivElement[] = [];
    for (const s of this.extras.length ? this.selections : [{ anchor: this.selStart, head: this.selEnd }]) {
      const a = Math.min(s.anchor, s.head), b = Math.max(s.anchor, s.head);
      if (a === b || b < from || a > to) continue;
      const la = lineOfOffset(starts, a), lb = lineOfOffset(starts, b);
      for (let row = Math.max(f.row(la), lo); row <= Math.min(f.row(lb), hi); row++) {
        const l = f.line(row);
        const x1 = this.xOf(l, l === la ? a - starts[l] : 0);
        const x2 = l === lb ? this.xOf(l, b - starts[l]) : this.xOf(l, this.lineText(l).length) + cw;
        if (x2 <= x1) continue;
        const box = document.createElement('div');
        box.className = 'code-sel';
        box.style.cssText = `top:${pad.top + row * lh}px;left:${x1}px;width:${x2 - x1}px`;
        boxes.push(box);
      }
    }
    this.selLayer.replaceChildren(...boxes);
    const head = this.selDir === 'backward' ? this.selStart : this.selEnd;
    const line = lineOfOffset(starts, head), x = this.xOf(line, head - starts[line]), y = pad.top + f.row(line) * lh;
    this.input.style.left = x + 'px';
    this.input.style.top = y + 'px';
    this.caret.style.display = f.row(line) >= lo && f.row(line) <= hi ? '' : 'none';
    this.caret.style.left = x + 'px';
    this.caret.style.top = y + 'px';
    let at = x + ',' + y, n = 0;
    for (const s of this.extras) {
      if (s.head < from || s.head > to) continue;
      const l = lineOfOffset(starts, s.head);
      if (f.row(l) < lo || f.row(l) > hi) continue;
      let c = this.extraCarets[n++];
      if (!c) {
        c = document.createElement('div');
        c.className = 'code-caret extra';
        this.root.insertBefore(c, this.input);
        this.extraCarets.push(c);
      }
      const cx = this.xOf(l, s.head - starts[l]), cy = pad.top + f.row(l) * lh;
      c.style.cssText = `left:${cx}px;top:${cy}px`;
      at += `;${cx},${cy}`;
    }
    for (let i = n; i < this.extraCarets.length; i++) this.extraCarets[i].style.display = 'none';
    this.paintRemote();
    // Any caret moving restarts the blink (all carets share it, so they stay in step).
    if (at !== this.caretAt) {
      this.caretAt = at;
      if (this.root.classList.contains('focused')) restartBlink(this.root);
    }
  }
  private paintRemote() {
    if (!this.remote.length) { if (this.remoteLayer.firstChild) this.remoteLayer.replaceChildren(); return; }
    const { lineHeight: lh, pad } = this.opts, starts = this.lines(), cw = this.opts.charWidth();
    const top = this.root.scrollTop, len = this.text.length;
    const f = this.folded;
    const lo = Math.max(0, Math.floor((top - pad.top) / lh) - 5);
    const hi = Math.min(f.count(starts.length) - 1, Math.floor((top + this.root.clientHeight - pad.top) / lh) + 5);
    const now = performance.now(), out: HTMLElement[] = [];
    for (const c of this.remote) {
      const anchor = Math.min(c.anchor, len), head = Math.min(c.head, len);
      const a = Math.min(anchor, head), b = Math.max(anchor, head);
      if (a !== b) {
        const la = lineOfOffset(starts, a), lb = lineOfOffset(starts, b);
        for (let row = Math.max(f.row(la), lo); row <= Math.min(f.row(lb), hi); row++) {
          const l = f.line(row);
          const x1 = this.xOf(l, l === la ? a - starts[l] : 0);
          const x2 = l === lb ? this.xOf(l, b - starts[l]) : this.xOf(l, this.lineText(l).length) + cw;
          if (x2 <= x1) continue;
          const box = document.createElement('div');
          box.className = 'code-sel remote';
          box.style.cssText = 'top:' + (pad.top + row * lh) + 'px;left:' + x1 + 'px;width:' + (x2 - x1) + 'px';
          box.style.setProperty('--who', c.color);
          out.push(box);
        }
      }
      const line = lineOfOffset(starts, head);
      if (f.hides(line) || f.row(line) < lo || f.row(line) > hi) continue;
      const x = this.xOf(line, head - starts[line]), y = pad.top + f.row(line) * lh;
      const caret = document.createElement('div');
      caret.className = 'remote-caret';
      caret.style.cssText = 'left:' + x + 'px;top:' + y + 'px';
      caret.style.setProperty('--who', c.color);
      const flag = document.createElement('span');
      flag.className = 'remote-flag' + (now - (this.remoteMoved.get(c.peer) ?? 0) > 2000 ? ' idle' : '') + (line === 0 ? ' below' : '');
      flag.textContent = c.name;
      caret.append(flag);
      out.push(caret);
    }
    this.remoteLayer.replaceChildren(...out);
  }
}

function withCapture(opts?: boolean | AddEventListenerOptions | EventListenerOptions): boolean | AddEventListenerOptions {
  return typeof opts === 'object' ? { ...opts, capture: true } : true;
}
