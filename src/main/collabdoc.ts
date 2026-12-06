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
