// One shared file's text in a collaborative session: a Yjs document whose 't' text follows the editor.
// Edits are in the editor's own shape (editcore.ts TextEdit): sorted, not overlapping, in the text-before's offsets.
import * as Y from 'yjs';

export interface TextEdit { start: number; end: number; text: string }

// The origin of every edit made on this side, so the change listener tells them from other people's.
export const LOCAL = Symbol('collab-local');

export class SharedText {
  readonly doc: Y.Doc;
  private readonly ytext: Y.Text;

  constructor(doc: Y.Doc = new Y.Doc()) {
    this.doc = doc;
    this.ytext = doc.getText('t');
  }

  get text(): string { return this.ytext.toString(); }

  /** Fills an empty document with the file's text (the host does this once, when a file is first shared). */
  seed(text: string): void {
    if (this.ytext.length || !text) return;
    this.doc.transact(() => this.ytext.insert(0, text), LOCAL);
  }

  /** Applies this side's edits, last first so each earlier offset stays valid, as one change. */
  applyLocal(edits: readonly TextEdit[]): void {
    if (!edits.length) return;
    this.doc.transact(() => {
      for (let i = edits.length - 1; i >= 0; i--) {
        const e = edits[i];
        if (e.end > e.start) this.ytext.delete(e.start, e.end - e.start);
        if (e.text) this.ytext.insert(e.start, e.text);
      }
    }, LOCAL);
  }

  /** Calls `fn` with every change that came from someone else, as edits in the text-before's offsets. */
  onRemote(fn: (edits: TextEdit[]) => void): () => void {
    const listen = (ev: Y.YTextEvent, tr: Y.Transaction) => {
      if (tr.origin === LOCAL) return;
      const edits = deltaToEdits(ev.delta as DeltaOp[]);
      if (edits.length) fn(edits);
    };
    this.ytext.observe(listen);
    return () => this.ytext.unobserve(listen);
  }

  /** A position that follows its text through everyone's edits (for remote cursors). */
  encodeCursor(off: number): Uint8Array {
    const clamped = Math.max(0, Math.min(off, this.ytext.length));
    return Y.encodeRelativePosition(Y.createRelativePositionFromTypeIndex(this.ytext, clamped));
  }
  decodeCursor(rel: Uint8Array): number | null {
    try {
      const abs = Y.createAbsolutePositionFromRelativePosition(Y.decodeRelativePosition(rel), this.doc);
      return abs && abs.type === this.ytext ? abs.index : null;
    } catch { return null; }
  }
}

/** The one edit that turns `a` into `b` (what they share at both ends is left alone). Never cuts a surrogate pair. */
export function diffEdit(a: string, b: string): TextEdit {
  const n = Math.min(a.length, b.length);
  let p = 0, s = 0;
  while (p < n && a[p] === b[p]) p++;
  if (p && /[\uD800-\uDBFF]/.test(a[p - 1])) p--;
  while (s < n - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++;
  if (s && /[\uDC00-\uDFFF]/.test(a[a.length - s])) s--;
  return { start: p, end: a.length - s, text: b.slice(p, b.length - s) };
}

interface DeltaOp { retain?: number; insert?: string | object; delete?: number }

/** A Yjs text delta as editor edits. A delete followed by an insert at the same spot is one replacing edit. */
export function deltaToEdits(delta: readonly DeltaOp[]): TextEdit[] {
  const out: TextEdit[] = [];
  let pos = 0;
  for (const op of delta) {
    if (op.retain) { pos += op.retain; continue; }
    const last = out[out.length - 1];
    if (op.delete) {
      if (last && last.end === pos) last.end = pos + op.delete;
      else out.push({ start: pos, end: pos + op.delete, text: '' });
      pos += op.delete;
    } else if (typeof op.insert === 'string') {
      if (last && last.end === pos) last.text += op.insert;
      else out.push({ start: pos, end: pos, text: op.insert });
    }
  }
  return out;
}

/* ----- Keeping the page and main in step ----- */
// The page and main each apply their own edits at once and tell the other over IPC, so an edit can cross one coming
// the other way. Each side numbers what it sends and says how many of the other's it had applied; the receiver shifts
// an incoming edit over its own edits the sender hadn't seen yet (two-party transform, as in Jupiter). The page has
// the twin of this in src/renderer/breeze/collabcore.ts (global scripts can't import it); keep the two the same.

/** Where `off` lands after `edits`. Text inserted exactly at `off` stays after it unless `after` is set. An offset
 *  inside a replaced span moves to the end of its new text, or to its start when `asEnd` (the end of a range, which
 *  must not swallow the other side's text). With `after`, a replacement starting exactly at `off` is passed too. */
export function shiftOffset(off: number, edits: readonly TextEdit[], after = false, asEnd = false): number {
  let delta = 0;
  for (const e of edits) {
    const grow = e.text.length - (e.end - e.start);
    if (e.end < off || (e.end === off && (e.start < off || after))) { delta += grow; continue; }
    if (e.start < off) return e.start + delta + (asEnd ? 0 : e.text.length);
    if (e.start === off && after && e.end > e.start) return off + delta + e.text.length;
    break;
  }
  return off + delta;
}

/** `edits` made on the same text as `over`, moved to apply after `over`. `after`: at a tie, this side's text goes
 *  after the other's. A range's end never swallows text inserted right at it. */
export function shiftEdits(edits: readonly TextEdit[], over: readonly TextEdit[], after: boolean): TextEdit[] {
  const out: TextEdit[] = [];
  for (const e of edits) {
    if (e.start === e.end) { const p = shiftOffset(e.start, over, after); out.push({ start: p, end: p, text: e.text }); continue; }
    // A range that the other side wrote new text inside is cut around it, so that text survives on both sides.
    // At its own start too when this side goes first: its text goes before theirs, its deletion after it.
    const cuts = over.filter(o => o.text && (o.start > e.start || (o.start === e.start && !after)) && o.start < e.end).map(o => o.start);
    const bounds = [e.start, ...cuts, e.end];
    for (let i = 0; i + 1 < bounds.length; i++) {
      const start = shiftOffset(bounds[i], over, i === 0 ? after : true);
      const end = Math.max(start, shiftOffset(bounds[i + 1], over, false, true));
      if (i > 0 && end === start) continue;
      out.push({ start, end, text: i === 0 ? e.text : '' });
    }
  }
  return out;
}

/** One side of the page↔main stream for one file. `first`: this side's text goes first at a tie (main is first). */
export class EditChannel {
  private mine: { n: number; edits: TextEdit[] }[] = [];
  private sent = 0;
  private got = 0;
  private readonly first: boolean;

  constructor(first: boolean) { this.first = first; }

  /** Records edits this side just applied; returns how many of the other side's it had applied (send it along). */
  send(edits: TextEdit[]): number {
    this.mine.push({ n: ++this.sent, edits });
    return this.got;
  }

  /** The other side's edits, made after it had applied `ack` of this side's: returned shifted to apply here. */
  receive(edits: readonly TextEdit[], ack: number): TextEdit[] {
    this.mine = this.mine.filter(m => m.n > ack);
    let theirs = [...edits];
    for (const m of this.mine) {
      const shifted = shiftEdits(theirs, m.edits, this.first);
      m.edits = shiftEdits(m.edits, theirs, !this.first);
      theirs = shifted;
    }
    this.got++;
    return theirs;
  }
}
