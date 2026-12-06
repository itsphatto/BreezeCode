// Pure helpers for collaborative sessions (collab.ts). No DOM, no globals from other files except the TextEdit type.
// Edits are editcore's shape: sorted, not overlapping, in the text-before's offsets.

/** Where `off` (an offset in the text before `edits`) lands after them. Text inserted exactly at `off` goes after it
 *  (the caret stays put) unless `after` is set. An offset inside a replaced span moves to the end of its new text. */
function shiftOffset(off: number, edits: readonly TextEdit[], after = false): number {
  let delta = 0;
  for (const e of edits) {
    const grow = e.text.length - (e.end - e.start);
    if (e.end < off || (e.end === off && (e.start < off || after))) { delta += grow; continue; }
    if (e.start < off) return e.start + delta + e.text.length;
    break;
  }
  return off + delta;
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
function collabTree(paths: readonly string[]): Map<string, { name: string; path: string; dir: boolean }[]> {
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
  for (const list of kids.values()) list.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
  return kids;
}
