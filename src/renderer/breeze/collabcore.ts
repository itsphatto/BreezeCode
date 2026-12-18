// Pure helpers for collaborative sessions (collab.ts). No DOM, no globals from other files except the TextEdit type.
// Edits are editcore's shape: sorted, not overlapping, in the text-before's offsets.

/** Where `off` (an offset in the text before `edits`) lands after them. Twin of main collabdoc.ts. Text inserted exactly at `off` stays after it unless `after` is set. An offset
 *  inside a replaced span moves to the end of its new text, or to its start when `asEnd` (the end of a range, which
 *  must not swallow the other side's text). With `after`, a replacement starting exactly at `off` is passed too. */
function shiftOffset(off: number, edits: readonly TextEdit[], after = false, asEnd = false): number {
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

/** `edits` made on the same text as `over`, moved to apply after `over` (twin of main collabdoc.ts shiftEdits). */
function shiftEdits(edits: readonly TextEdit[], over: readonly TextEdit[], after: boolean): TextEdit[] {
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

/** The page's side of the page↔main stream for one shared file. Twin of main collabdoc.ts EditChannel: each side
 *  numbers what it sends and says how many of the other's it had applied, and shifts incoming edits over its own
 *  that the sender hadn't seen. Main's text goes first at a tie, so the page passes first = false. */
class EditChannel {
  private mine: { n: number; edits: TextEdit[] }[] = [];
  private sent = 0;
  private got = 0;
  private readonly first: boolean;
  constructor(first: boolean) { this.first = first; }
  send(edits: TextEdit[]): number {
    this.mine.push({ n: ++this.sent, edits });
    return this.got;
  }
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

/** The text after `edits` (applied last first, so each earlier offset stays valid). */
function applyTextEdits(text: string, edits: readonly TextEdit[]): string {
  let t = text;
  for (let i = edits.length - 1; i >= 0; i--) t = t.slice(0, edits[i].start) + edits[i].text + t.slice(edits[i].end);
  return t;
}

/** A session file's buffer path: guests' tabs live under collab: so they never collide with a real path. */
const COLLAB_PREFIX = 'collab:';
const collabBufferPath = (rel: string) => COLLAB_PREFIX + rel;
const collabRelOf = (path: string) => path.startsWith(COLLAB_PREFIX) ? path.slice(COLLAB_PREFIX.length) : null;

/** Folders and files for the guest's tree, from the host's flat list: each folder's children, folders first. */
// `dirs`: empty folders, which no file path names.
function collabTree(paths: readonly string[], dirs: readonly string[] = []): Map<string, { name: string; path: string; dir: boolean }[]> {
  const kids = new Map<string, { name: string; path: string; dir: boolean }[]>();
  const add = (parent: string, e: { name: string; path: string; dir: boolean }) => {
    const list = kids.get(parent) ?? [];
    if (!list.some(x => x.path === e.path)) list.push(e);
    kids.set(parent, list);
  };
  for (const p of paths) {
    const parts = p.split('/');
    for (let i = 0; i < parts.length; i++) {
      const path = parts.slice(0, i + 1).join('/');
      add(parts.slice(0, i).join('/'), { name: parts[i], path, dir: i < parts.length - 1 });
    }
  }
  for (const d of dirs) {
    const parts = d.split('/');
    for (let i = 0; i < parts.length; i++) add(parts.slice(0, i).join('/'), { name: parts[i], path: parts.slice(0, i + 1).join('/'), dir: true });
  }
  for (const list of kids.values()) list.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
  return kids;
}
