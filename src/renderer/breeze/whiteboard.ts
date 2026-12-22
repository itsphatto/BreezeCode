/* ================= The whiteboard ================= */
// A board beside the chat (the header's whiteboard button) where the user draws, pastes pictures and lays out designs,
// and where an agent can look at it (whiteboard_view) and draw on it too (whiteboard_add / whiteboard_update).
// One board per project: a WbDoc holds its objects; each box's Whiteboard view shows it, with its own pan and zoom.
// The board is drawn as SVG, so the same drawing code makes the picture the agent gets. Objects live in board units.

type WbKind = 'pen' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'diamond' | 'text' | 'note' | 'image';
interface WbObj {
  id: string;
  t: WbKind;
  x: number; y: number; w: number; h: number; // bounding box (pen, line and arrow use p instead, and the box is worked out)
  p?: [number, number][];                     // pen, line, arrow: the points
  c: string;                                  // line / text colour
  f: string;                                  // fill colour, or 'none'
  sw: number;                                 // line width
  op?: number;                                // opacity of the line (the highlighter's)
  s?: string;                                 // text: the text itself, or a shape's label
  fs?: number;                                // font size
  k?: string;                                 // image: its key in WbDoc.images
}
type WbTool = 'select' | 'hand' | 'pen' | 'highlighter' | 'eraser' | 'line' | 'arrow' | 'rect' | 'ellipse' | 'diamond' | 'text' | 'note';
type WbPt = [number, number];

const WB_FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const WB_WIDTHS = [2, 4, 8];
const WB_NOTE = '#ffe58f';
const WB_MAX_UNDO = 60;
const WB_SHAPES: WbKind[] = ['rect', 'ellipse', 'diamond'];
const wbClamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wbColor = (v: unknown, fallback: string): string => typeof v === 'string' && /^(#[0-9a-f]{3,8}|none)$/i.test(v) ? v : fallback;
const wbNum = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const wbEsc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
let wbSeq = 0;
let wbViewSeq = 0;
const wbId = () => `o${Date.now().toString(36)}${(++wbSeq).toString(36)}`;

/* ----- Text and boxes ----- */
const wbLines = (s: string, maxChars: number): string[] => s.split('\n').flatMap(line => {
  if (line.length <= maxChars) return [line];
  const out: string[] = [];
  let cur = '';
  for (const word of line.split(' ')) {
    if (cur && (cur + ' ' + word).length > maxChars) { out.push(cur); cur = word; } else cur = cur ? cur + ' ' + word : word;
  }
  return [...out, cur];
});
// A text object is as big as its text.
function wbFit(o: WbObj): void {
  if (o.t !== 'text') return;
  const ls = (o.s ?? '').split('\n'), fs = o.fs ?? 20;
  o.w = Math.max(8, Math.max(...ls.map(l => l.length)) * fs * 0.58);
  o.h = ls.length * fs * 1.3;
}
function wbBox(o: WbObj): { x: number; y: number; w: number; h: number } {
  if (!o.p) return { x: o.x, y: o.y, w: o.w, h: o.h };
  const xs = o.p.map(q => q[0]), ys = o.p.map(q => q[1]);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
function wbShift(o: WbObj, dx: number, dy: number): void {
  if (o.p) o.p = o.p.map(([x, y]) => [x + dx, y + dy] as WbPt);
  else { o.x += dx; o.y += dy; }
}
const wbPath = (p: WbPt[]): string => {
  if (p.length === 1) return `M${p[0][0]} ${p[0][1]}l.01 0`;
  let d = `M${p[0][0]} ${p[0][1]}`;
  for (let i = 1; i < p.length - 1; i++) d += `Q${p[i][0]} ${p[i][1]} ${(p[i][0] + p[i + 1][0]) / 2} ${(p[i][1] + p[i + 1][1]) / 2}`;
  return d + `L${p[p.length - 1][0]} ${p[p.length - 1][1]}`;
};
// The text lines of a label or note, drawn inside (bx, by, bw, bh).
function wbLabel(o: WbObj, bx: number, by: number, bw: number, bh: number, middle: boolean): string {
  if (!o.s) return '';
  const fs = o.fs ?? 18, ls = wbLines(o.s, Math.max(3, Math.floor((bw - 16) / (fs * 0.58))));
  const total = ls.length * fs * 1.3;
  const top = middle ? by + (bh - total) / 2 : by + 8;
  const x = middle ? bx + bw / 2 : bx + 8;
  return `<text font-family="${WB_FONT}" font-size="${fs}" fill="${o.t === 'note' ? '#1d1d1f' : o.c}"${middle ? ' text-anchor="middle"' : ''}>${ls.map((l, i) => `<tspan x="${x}" y="${top + fs * (0.95 + i * 1.3)}">${wbEsc(l) || ' '}</tspan>`).join('')}</text>`;
}
// One object as SVG. `img` is the picture's data URL for an export; the live view passes null and sets it afterwards,
// so a large picture isn't parsed again on every redraw. `hit` adds the wide invisible line that makes a thin stroke easy to click.
function wbObjSvg(o: WbObj, img: string | null, hit: boolean): string {
  const line = `stroke="${o.c}" stroke-width="${o.sw}" stroke-linecap="round" stroke-linejoin="round"`;
  let body = '';
  switch (o.t) {
    case 'pen': {
      const d = wbPath(o.p ?? []);
      body = `<path d="${d}" fill="none" ${line}${o.op != null ? ` stroke-opacity="${o.op}"` : ''}/>${hit ? `<path d="${d}" fill="none" stroke="transparent" stroke-width="${Math.max(12, o.sw)}" pointer-events="stroke"/>` : ''}`;
      break;
    }
    case 'line': case 'arrow': {
      const [a, b] = [o.p![0], o.p![o.p!.length - 1]];
      let d = `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
      if (o.t === 'arrow') {
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]), n = 8 + o.sw * 2;
        d += `M${b[0] - n * Math.cos(ang - 0.45)} ${b[1] - n * Math.sin(ang - 0.45)}L${b[0]} ${b[1]}L${b[0] - n * Math.cos(ang + 0.45)} ${b[1] - n * Math.sin(ang + 0.45)}`;
      }
      body = `<path d="${d}" fill="none" ${line}/>${hit ? `<path d="M${a[0]} ${a[1]}L${b[0]} ${b[1]}" stroke="transparent" stroke-width="14" pointer-events="stroke"/>` : ''}`;
      break;
    }
    case 'rect': body = `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="6" fill="${o.f}" ${line}/>${wbLabel(o, o.x, o.y, o.w, o.h, true)}`; break;
    case 'ellipse': body = `<ellipse cx="${o.x + o.w / 2}" cy="${o.y + o.h / 2}" rx="${o.w / 2}" ry="${o.h / 2}" fill="${o.f}" ${line}/>${wbLabel(o, o.x, o.y, o.w, o.h, true)}`; break;
    case 'diamond': body = `<polygon points="${o.x + o.w / 2},${o.y} ${o.x + o.w},${o.y + o.h / 2} ${o.x + o.w / 2},${o.y + o.h} ${o.x},${o.y + o.h / 2}" fill="${o.f}" ${line}/>${wbLabel(o, o.x, o.y, o.w, o.h, true)}`; break;
    case 'note': body = `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" rx="4" fill="${o.f === 'none' ? WB_NOTE : o.f}" stroke="rgba(0,0,0,.12)"/>${wbLabel(o, o.x, o.y, o.w, o.h, false)}`; break;
    case 'text': {
      const fs = o.fs ?? 20, ls = (o.s ?? '').split('\n');
      body = `<text font-family="${WB_FONT}" font-size="${fs}" fill="${o.c}">${ls.map((l, i) => `<tspan x="${o.x}" y="${o.y + fs * (0.95 + i * 1.3)}">${wbEsc(l) || ' '}</tspan>`).join('')}</text>`;
      if (hit) body += `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" fill="transparent"/>`;
      break;
    }
    case 'image': body = `<image x="${o.x}" y="${o.y}" width="${o.w}" height="${o.h}" preserveAspectRatio="none"${img ? ` href="${img}"` : ''}/>`; break;
  }
  return `<g data-id="${o.id}">${body}</g>`;
}

/* ----- The document ----- */
class WbDoc {
  objs: WbObj[] = [];
  images: Record<string, string> = {}; // picture key -> data URL, kept out of the undo snapshots
  private undos: string[] = [];
  private redos: string[] = [];
  readonly views = new Set<() => void>();
  private timer = 0;
  constructor(readonly key: string) {
    const saved = store.get<{ o?: WbObj[]; i?: Record<string, string> } | null>(key, null);
    if (saved && Array.isArray(saved.o)) { this.objs = saved.o; this.images = saved.i ?? {}; }
  }
  // Called before a change: what undo goes back to.
  snap(): void {
    this.undos.push(JSON.stringify(this.objs));
    if (this.undos.length > WB_MAX_UNDO) this.undos.shift();
    this.redos = [];
  }
  // A change that came to nothing: its undo step goes, nothing is undone.
  drop(): void { this.undos.pop(); }
  get canUndo(): boolean { return this.undos.length > 0; }
  get canRedo(): boolean { return this.redos.length > 0; }
  undo(): void { this.step(this.undos, this.redos); }
  redo(): void { this.step(this.redos, this.undos); }
  private step(from: string[], to: string[]): void {
    const s = from.pop();
    if (s == null) return;
    to.push(JSON.stringify(this.objs));
    this.objs = JSON.parse(s) as WbObj[];
    this.changed();
  }
  get(id: string): WbObj | undefined { return this.objs.find(o => o.id === id); }
  // Something changed: the other views redraw (the one that changed it already did), and the board is kept.
  changed(from?: () => void): void {
    for (const v of this.views) if (v !== from) v();
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.save(), 400);
  }
  save(): void {
    const used = new Set(this.objs.map(o => o.k));
    for (const k of Object.keys(this.images)) if (!used.has(k)) delete this.images[k];
    store.set(this.key, { o: this.objs, i: this.images });
  }
  // A picture goes in at most 1400px, and as a jpeg unless it is a small png, so the board stays small enough to keep.
  async addImage(src: string, at: WbPt): Promise<WbObj> {
    const img = new Image();
    img.src = src;
    await img.decode();
    const s = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * s)); cv.height = Math.max(1, Math.round(img.naturalHeight * s));
    const c = cv.getContext('2d')!;
    const png = /^data:image\/(png|svg|gif|webp)/.test(src) && src.length < 400_000;
    if (!png) { c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); }
    c.drawImage(img, 0, 0, cv.width, cv.height);
    const k = wbId(), show = Math.min(1, 480 / cv.width);
    this.images[k] = cv.toDataURL(png ? 'image/png' : 'image/jpeg', 0.85);
    const o: WbObj = { id: wbId(), t: 'image', x: at[0] - cv.width * show / 2, y: at[1] - cv.height * show / 2, w: cv.width * show, h: cv.height * show, c: '#000', f: 'none', sw: 1, k };
    this.snap();
    this.objs.push(o);
    return o;
  }
}
const wbDocs = new Map<string, WbDoc>();
function wbDocNow(): WbDoc {
  const key = `breeze.whiteboard:${rootInfo?.root ?? ''}`;
  let d = wbDocs.get(key);
  if (!d) wbDocs.set(key, d = new WbDoc(key));
  return d;
}
// The whole board as one picture (for the agent and for Export), or null when it is empty: bounds and scale tell where things are.
async function wbRender(doc: WbDoc, maxEdge: number): Promise<{ png: string; x: number; y: number; w: number; h: number; scale: number }> {
  const boxes = doc.objs.map(wbBox);
  const pad = 24;
  const x = boxes.length ? Math.min(...boxes.map(b => b.x)) - pad : 0, y = boxes.length ? Math.min(...boxes.map(b => b.y)) - pad : 0;
  const w = boxes.length ? Math.max(...boxes.map(b => b.x + b.w)) + pad - x : 800, h = boxes.length ? Math.max(...boxes.map(b => b.y + b.h)) + pad - y : 500;
  const scale = Math.min(2, maxEdge / Math.max(w, h));
  const body = doc.objs.map(o => wbObjSvg(o, o.k ? doc.images[o.k] ?? null : null, false)).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(w * scale)}" height="${Math.round(h * scale)}" viewBox="${x} ${y} ${w} ${h}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#fff"/>${body}</svg>`;
  // A data: address, since the page's CSP allows no blob: pictures.
  const img = new Image();
  img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
  await img.decode();
  const cv = document.createElement('canvas');
  cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
  cv.getContext('2d')!.drawImage(img, 0, 0);
  return { png: cv.toDataURL('image/png'), x, y, w, h, scale };
}

/* ----- What an agent says: loose objects in, real ones out ----- */
// {type, x, y, w, h} for boxes and text; {type, x, y, x2, y2} for line and arrow; {type: 'pen', points}. All optional but type.
function wbMake(raw: Record<string, unknown>): WbObj | null {
  const t = String(raw.type) as WbKind;
  if (!['pen', 'line', 'arrow', 'rect', 'ellipse', 'diamond', 'text', 'note', 'image'].includes(t)) return null;
  const x = wbNum(raw.x, 0), y = wbNum(raw.y, 0);
  const o: WbObj = { id: wbId(), t, x, y, w: Math.max(4, wbNum(raw.w, t === 'note' ? 180 : 140)), h: Math.max(4, wbNum(raw.h, t === 'note' ? 140 : 90)),
    c: wbColor(raw.stroke, '#1d1d1f'), f: wbColor(raw.fill, t === 'note' ? WB_NOTE : 'none'), sw: wbClamp(wbNum(raw.strokeWidth, 3), 1, 40) };
  if (typeof raw.text === 'string') o.s = raw.text.slice(0, 2000);
  if (raw.fontSize != null) o.fs = wbClamp(wbNum(raw.fontSize, 20), 6, 200);
  if (typeof raw.opacity === 'number') o.op = wbClamp(raw.opacity, 0.05, 1);
  if (t === 'pen') {
    const pts = (Array.isArray(raw.points) ? raw.points : []).slice(0, 2000).map(q => (Array.isArray(q) ? [Number(q[0]), Number(q[1])] : [Number((q as Record<string, unknown>)?.x), Number((q as Record<string, unknown>)?.y)]) as WbPt).filter(q => Number.isFinite(q[0]) && Number.isFinite(q[1]));
    if (!pts.length) return null;
    o.p = pts;
  } else if (t === 'line' || t === 'arrow') {
    o.p = [[x, y], [wbNum(raw.x2, x + o.w), wbNum(raw.y2, y)]];
  } else if (t === 'text') { o.fs ??= 20; if (!o.s) return null; wbFit(o); }
  else if (t === 'image') return null; // pictures arrive through addImage
  return o;
}
function wbPatch(o: WbObj, raw: Record<string, unknown>): void {
  const b = wbBox(o);
  if (typeof raw.dx === 'number' || typeof raw.dy === 'number') wbShift(o, wbNum(raw.dx, 0), wbNum(raw.dy, 0));
  if (o.p && (o.t === 'line' || o.t === 'arrow') && (raw.x2 != null || raw.y2 != null)) o.p = [o.p[0], [wbNum(raw.x2, o.p[1][0]), wbNum(raw.y2, o.p[1][1])]];
  if (typeof raw.x === 'number' || typeof raw.y === 'number') wbShift(o, wbNum(raw.x, b.x) - b.x, wbNum(raw.y, b.y) - b.y);
  if (!o.p) { if (typeof raw.w === 'number') o.w = Math.max(4, raw.w); if (typeof raw.h === 'number') o.h = Math.max(4, raw.h); }
  if (typeof raw.text === 'string') o.s = raw.text.slice(0, 2000);
  if (raw.stroke != null) o.c = wbColor(raw.stroke, o.c);
  if (raw.fill != null) o.f = wbColor(raw.fill, o.f);
  if (typeof raw.strokeWidth === 'number') o.sw = wbClamp(raw.strokeWidth, 1, 40);
  if (typeof raw.fontSize === 'number') o.fs = wbClamp(raw.fontSize, 6, 200);
  wbFit(o);
}
// For whiteboard_view: what is on the board, one short entry each.
function wbSummary(doc: WbDoc): Record<string, unknown>[] {
  return doc.objs.slice(0, 80).map(o => {
    const b = wbBox(o);
    const r = (n: number) => Math.round(n);
    const e: Record<string, unknown> = { id: o.id, type: o.t, x: r(b.x), y: r(b.y), w: r(b.w), h: r(b.h), stroke: o.c };
    if (o.f !== 'none') e.fill = o.f;
    if (o.s) e.text = o.s.slice(0, 200);
    if (o.p && (o.t === 'line' || o.t === 'arrow')) { e.x2 = r(o.p[1][0]); e.y2 = r(o.p[1][1]); e.x = r(o.p[0][0]); e.y = r(o.p[0][1]); }
    return e;
  });
}

/* ----- The view ----- */
class Whiteboard {
  readonly doc = wbDocNow();
  private pan: WbPt = [40, 40];
  private zoom = 1;
  private tool: WbTool = 'select';
  private sel = new Set<string>();
  private c = '#1d1d1f';
  private fill = '#ffd54a';
  private fillOn = false;
  private width = 1;
  private grid = true;
  private svg: SVGSVGElement;
  private objs: SVGGElement;
  private ui: SVGGElement;
  private stage: HTMLElement;
  private edit: HTMLTextAreaElement;
  private editing: WbObj | null = null;
  private els = new Map<string, SVGGElement>();
  private drag: ((e: PointerEvent) => void) | null = null;
  private dragEnd: (() => void) | null = null;
  private readonly redraw = () => this.render();
  private readonly dotsId = `wb-dots-${++wbViewSeq}`;

  constructor(readonly root: HTMLElement) {
    const tool = (t: WbTool, icon: string, title: string, key: string) => `<button class="icon-btn toggle" type="button" data-tool="${t}" title="${title} (${key})" aria-label="${title}" aria-pressed="false">${svgIcon(icon, 15)}</button>`;
    const act = (a: string, icon: string, title: string) => `<button class="icon-btn" type="button" data-act="${a}" title="${title}" aria-label="${title}">${svgIcon(icon, 15)}</button>`;
    root.innerHTML = `
      <div class="wb-bar" role="toolbar" aria-label="Whiteboard tools">
        ${tool('select', 'pointer', 'Select and move', 'V')}${tool('hand', 'move', 'Pan', 'H')}
        <span class="wb-sep"></span>
        ${tool('pen', 'pencil', 'Pen', 'P')}${tool('highlighter', 'highlighter', 'Highlighter', 'M')}${tool('eraser', 'eraser', 'Eraser', 'E')}
        <span class="wb-sep"></span>
        ${tool('line', 'minus', 'Line', 'L')}${tool('arrow', 'arrowUpRight', 'Arrow', 'A')}${tool('rect', 'square', 'Rectangle', 'R')}${tool('ellipse', 'circle', 'Ellipse', 'O')}${tool('diamond', 'diamond', 'Diamond', 'D')}
        <span class="wb-sep"></span>
        ${tool('text', 'type', 'Text', 'T')}${tool('note', 'stickyNote', 'Sticky note', 'N')}
        ${act('image', 'image', 'Add a picture (or paste or drop one)')}
        <span class="wb-sep"></span>
        <button class="icon-btn" type="button" data-act="color" title="Line and text colour" aria-label="Line and text colour"><span class="wb-dot wb-dot-c"></span></button>
        <button class="icon-btn" type="button" data-act="fillcolor" title="Fill colour" aria-label="Fill colour"><span class="wb-dot wb-dot-f"></span></button>
        <button class="icon-btn toggle" type="button" data-act="fill" title="Fill shapes" aria-label="Fill shapes" aria-pressed="false">${svgIcon('droplet', 15)}</button>
        <button class="icon-btn" type="button" data-act="width" title="Line width" aria-label="Line width"><span class="wb-size"></span></button>
        <span class="wb-sep"></span>
        ${act('undo', 'undo', 'Undo (Ctrl+Z)')}${act('redo', 'redo', 'Redo (Ctrl+Y)')}${act('dup', 'copy', 'Duplicate (Ctrl+D)')}${act('front', 'arrowUp', 'Bring to front')}${act('back', 'down', 'Send to back')}${act('delete', 'trash', 'Delete (Del)')}
        <span class="wb-sep"></span>
        ${act('zoomout', 'minus', 'Zoom out')}<button class="wb-zoom" type="button" data-act="fit" title="Fit everything" aria-label="Fit everything">100%</button>${act('zoomin', 'plus', 'Zoom in')}
        <button class="icon-btn toggle" type="button" data-act="grid" title="Grid" aria-label="Grid" aria-pressed="true">${svgIcon('layoutGrid', 15)}</button>
        ${act('export', 'download', 'Save as a picture')}${act('clear', 'x', 'Clear the board')}
        <input type="file" accept="image/*" multiple hidden class="wb-file">
      </div>
      <div class="wb-stage" tabindex="0">
        <svg class="wb-svg" xmlns="http://www.w3.org/2000/svg"><defs><pattern id="${this.dotsId}" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#c9ccd2"/></pattern></defs>
          <rect class="wb-bg" width="100%" height="100%" fill="#fff"/><rect class="wb-grid" width="100%" height="100%" fill="url(#${this.dotsId})"/>
          <g class="wb-world"><g class="wb-objs"></g><g class="wb-ui" pointer-events="none"></g></g></svg>
        <textarea class="wb-edit hidden" spellcheck="false" aria-label="Text"></textarea>
      </div>`;
    this.stage = $('.wb-stage', root);
    this.svg = root.querySelector('.wb-svg') as unknown as SVGSVGElement;
    this.objs = root.querySelector('.wb-objs') as unknown as SVGGElement;
    this.ui = root.querySelector('.wb-ui') as unknown as SVGGElement;
    this.edit = $<HTMLTextAreaElement>('.wb-edit', root);
    this.doc.views.add(this.redraw);

    root.querySelector('.wb-bar')!.addEventListener('click', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('button');
      if (!b) return;
      if (b.dataset.tool) this.setTool(b.dataset.tool as WbTool);
      else if (b.dataset.act) this.act(b.dataset.act, b);
    });
    const file = $<HTMLInputElement>('.wb-file', root);
    file.onchange = () => { void this.addFiles([...(file.files ?? [])]); file.value = ''; };
    this.svg.addEventListener('pointerdown', e => this.down(e));
    this.svg.addEventListener('pointermove', e => this.drag?.(e));
    this.svg.addEventListener('pointerup', () => this.up());
    this.svg.addEventListener('pointercancel', () => this.up());
    this.svg.addEventListener('dblclick', e => {
      const o = this.hit(e);
      if (o && o.t !== 'image' && o.t !== 'pen' && o.t !== 'line' && o.t !== 'arrow') this.openEdit(o);
    });
    this.svg.addEventListener('wheel', e => this.wheel(e), { passive: false });
    this.stage.addEventListener('keydown', e => this.key(e));
    this.stage.addEventListener('dragover', e => e.preventDefault());
    this.stage.addEventListener('drop', e => {
      const files = [...(e.dataTransfer?.files ?? [])].filter(f => f.type.startsWith('image/'));
      if (!files.length) return;
      e.preventDefault();
      void this.addFiles(files, this.toWorld(e));
    });
    this.edit.onblur = () => this.closeEdit();
    this.edit.onkeydown = e => {
      e.stopPropagation();
      if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); this.stage.focus(); }
    };
    this.edit.oninput = () => { if (this.editing) { this.editing.s = this.edit.value; wbFit(this.editing); this.patch(this.editing); this.paintUi(); this.placeEdit(); } };
    document.addEventListener('paste', this.onPaste);
    this.paintBar();
    this.render();
  }
  dispose(): void { this.doc.views.delete(this.redraw); document.removeEventListener('paste', this.onPaste); }

  /* ----- Space ----- */
  private toWorld(e: { clientX: number; clientY: number }): WbPt {
    const r = this.svg.getBoundingClientRect();
    return [(e.clientX - r.left - this.pan[0]) / this.zoom, (e.clientY - r.top - this.pan[1]) / this.zoom];
  }
  private center(): WbPt {
    const r = this.svg.getBoundingClientRect();
    return [(r.width / 2 - this.pan[0]) / this.zoom, (r.height / 2 - this.pan[1]) / this.zoom];
  }
  private hit(e: { target: EventTarget | null }): WbObj | null {
    const id = (e.target as Element | null)?.closest?.('[data-id]')?.getAttribute('data-id');
    return id ? this.doc.get(id) ?? null : null;
  }
  private zoomAt(factor: number, at: WbPt): void {
    const z = wbClamp(this.zoom * factor, 0.1, 8);
    this.pan = [this.pan[0] + at[0] * (this.zoom - z), this.pan[1] + at[1] * (this.zoom - z)];
    this.zoom = z;
    this.paintView();
  }
  private wheel(e: WheelEvent): void {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      this.zoomAt(Math.exp(-e.deltaY * 0.01), this.toWorld(e));
    } else { this.pan = [this.pan[0] - e.deltaX, this.pan[1] - e.deltaY]; this.paintView(); }
  }
  private fit(): void {
    const r = this.svg.getBoundingClientRect();
    const boxes = this.doc.objs.map(wbBox);
    if (!boxes.length || !r.width) { this.pan = [40, 40]; this.zoom = 1; this.paintView(); return; }
    const x = Math.min(...boxes.map(b => b.x)), y = Math.min(...boxes.map(b => b.y));
    const w = Math.max(...boxes.map(b => b.x + b.w)) - x, h = Math.max(...boxes.map(b => b.y + b.h)) - y;
    this.zoom = wbClamp(Math.min((r.width - 80) / Math.max(w, 1), (r.height - 80) / Math.max(h, 1), 2), 0.1, 2);
    this.pan = [(r.width - w * this.zoom) / 2 - x * this.zoom, (r.height - h * this.zoom) / 2 - y * this.zoom];
    this.paintView();
  }

  /* ----- Drawing the board ----- */
  private paintView(): void {
    this.root.querySelector('.wb-world')!.setAttribute('transform', `translate(${this.pan[0]} ${this.pan[1]}) scale(${this.zoom})`);
    const g = this.root.querySelector('.wb-grid') as SVGElement;
    g.style.display = this.grid ? '' : 'none';
    const dots = this.svg.querySelector(`#${this.dotsId}`)!;
    dots.setAttribute('patternTransform', `translate(${this.pan[0]} ${this.pan[1]}) scale(${this.zoom})`);
    $('.wb-zoom', this.root).textContent = `${Math.round(this.zoom * 100)}%`;
    this.placeEdit();
  }
  private el(o: WbObj): SVGGElement {
    const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    tmp.innerHTML = wbObjSvg(o, null, true);
    const g = tmp.firstElementChild as SVGGElement;
    if (o.k) g.querySelector('image')?.setAttribute('href', this.doc.images[o.k] ?? '');
    return g;
  }
  // One object redrawn in place (the others stay as they are).
  private patch(o: WbObj): void {
    const old = this.els.get(o.id), g = this.el(o);
    if (old) old.replaceWith(g); else this.objs.append(g);
    this.els.set(o.id, g);
  }
  private render(): void {
    this.objs.replaceChildren();
    this.els.clear();
    for (const o of this.doc.objs) { const g = this.el(o); this.objs.append(g); this.els.set(o.id, g); }
    for (const id of [...this.sel]) if (!this.doc.get(id)) this.sel.delete(id);
    this.paintView();
    this.paintUi();
    this.paintBar();
  }
  private paintUi(marquee?: { x: number; y: number; w: number; h: number }): void {
    const z = this.zoom, s = (n: number) => n / z;
    let out = '';
    const picked = this.doc.objs.filter(o => this.sel.has(o.id));
    for (const o of picked) {
      const b = wbBox(o);
      out += `<rect x="${b.x - s(4)}" y="${b.y - s(4)}" width="${b.w + s(8)}" height="${b.h + s(8)}" fill="none" stroke="#0a6cd8" stroke-width="${s(1.5)}" stroke-dasharray="${s(5)} ${s(4)}"/>`;
    }
    if (picked.length === 1) {
      const b = wbBox(picked[0]);
      out += `<rect data-handle="1" x="${b.x + b.w - s(6)}" y="${b.y + b.h - s(6)}" width="${s(12)}" height="${s(12)}" rx="${s(3)}" fill="#fff" stroke="#0a6cd8" stroke-width="${s(1.5)}" pointer-events="all"/>`;
    }
    if (marquee) out += `<rect x="${marquee.x}" y="${marquee.y}" width="${marquee.w}" height="${marquee.h}" fill="rgba(10,108,216,.08)" stroke="#0a6cd8" stroke-width="${s(1)}"/>`;
    this.ui.innerHTML = out;
  }
  private paintBar(): void {
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-tool]')) {
      const on = b.dataset.tool === this.tool;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
    }
    const set = (a: string, on: boolean) => { const b = this.root.querySelector<HTMLElement>(`[data-act="${a}"]`)!; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };
    set('fill', this.fillOn); set('grid', this.grid);
    const dis = (a: string, off: boolean) => { (this.root.querySelector(`[data-act="${a}"]`) as HTMLButtonElement).disabled = off; };
    dis('undo', !this.doc.canUndo); dis('redo', !this.doc.canRedo);
    for (const a of ['dup', 'front', 'back', 'delete']) dis(a, !this.sel.size);
    this.root.style.setProperty('--wb-c', this.c);
    this.root.style.setProperty('--wb-f', this.fill);
    this.root.style.setProperty('--wb-w', `${WB_WIDTHS[this.width]}px`);
    this.stage.dataset.tool = this.tool;
  }

  /* ----- Tools ----- */
  private setTool(t: WbTool): void { this.closeEdit(); this.tool = t; if (t !== 'select') { this.sel.clear(); this.paintUi(); } this.paintBar(); }
  private selected(): WbObj[] { return this.doc.objs.filter(o => this.sel.has(o.id)); }
  private changed(): void { this.doc.changed(this.redraw); this.paintBar(); }
  private act(a: string, btn: HTMLElement): void {
    const sel = this.selected();
    const restyle = (f: (o: WbObj) => void) => { if (!sel.length) return; this.doc.snap(); for (const o of sel) { f(o); this.patch(o); } this.paintUi(); this.changed(); };
    switch (a) {
      case 'image': $<HTMLInputElement>('.wb-file', this.root).click(); break;
      case 'color': case 'fillcolor': {
        if (pickerWasOpen(btn)) break;
        const stroke = a === 'color';
        showColorPicker(stroke ? this.c : this.fill, btn.getBoundingClientRect(), {
          alpha: false, from: btn,
          live: next => {
            if (stroke) this.c = next; else { this.fill = next; this.fillOn = true; }
            for (const o of sel) { if (stroke) o.c = next; else o.f = next; this.patch(o); }
            this.paintBar();
            return true;
          },
          commit: () => { if (sel.length) this.changed(); },
        });
        break;
      }
      case 'fill': this.fillOn = !this.fillOn; restyle(o => { if (WB_SHAPES.includes(o.t) || o.t === 'note') o.f = this.fillOn ? this.fill : 'none'; }); this.paintBar(); break;
      case 'width': this.width = (this.width + 1) % WB_WIDTHS.length; restyle(o => { o.sw = WB_WIDTHS[this.width]; }); this.paintBar(); break;
      case 'undo': this.doc.undo(); this.render(); break;
      case 'redo': this.doc.redo(); this.render(); break;
      case 'dup': {
        if (!sel.length) break;
        this.doc.snap();
        this.sel = new Set();
        for (const o of sel) { const n = JSON.parse(JSON.stringify(o)) as WbObj; n.id = wbId(); wbShift(n, 24, 24); this.doc.objs.push(n); this.sel.add(n.id); }
        this.render(); this.changed(); break;
      }
      case 'front': case 'back': {
        if (!sel.length) break;
        this.doc.snap();
        const rest = this.doc.objs.filter(o => !this.sel.has(o.id));
        this.doc.objs = a === 'front' ? [...rest, ...sel] : [...sel, ...rest];
        this.render(); this.changed(); break;
      }
      case 'delete': this.deleteSel(); break;
      case 'zoomin': this.zoomAt(1.25, this.center()); break;
      case 'zoomout': this.zoomAt(0.8, this.center()); break;
      case 'fit': this.fit(); break;
      case 'grid': this.grid = !this.grid; this.paintView(); this.paintBar(); break;
      case 'export': void this.exportPng(); break;
      case 'clear':
        if (!this.doc.objs.length) break;
        this.doc.snap(); this.doc.objs = []; this.sel.clear(); this.render(); this.changed();
        toast('Board cleared. Undo brings it back.');
        break;
    }
  }
  private deleteSel(): void {
    if (!this.sel.size) return;
    this.doc.snap();
    this.doc.objs = this.doc.objs.filter(o => !this.sel.has(o.id));
    this.sel.clear();
    this.render(); this.changed();
  }
  private async exportPng(): Promise<void> {
    const r = await wbRender(this.doc, 2400);
    const a = document.createElement('a');
    a.href = r.png; a.download = 'whiteboard.png';
    a.click();
  }

  /* ----- Pictures ----- */
  private async addFiles(files: File[], at: WbPt = this.center()): Promise<void> {
    let i = 0;
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      const src = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
      await this.addPicture(src, [at[0] + i * 30, at[1] + i * 30]);
      i++;
    }
  }
  async addPicture(src: string, at: WbPt): Promise<WbObj | null> {
    try {
      const o = await this.doc.addImage(src, at);
      this.sel = new Set([o.id]);
      this.tool = 'select';
      this.render(); this.changed();
      return o;
    } catch { toastError("That picture couldn't be opened"); return null; }
  }
  private readonly onPaste = (e: ClipboardEvent): void => {
    if (!this.root.isConnected || !this.root.offsetParent || !this.root.contains(document.activeElement) || document.activeElement === this.edit) return;
    const items = [...(e.clipboardData?.items ?? [])];
    const pic = items.find(i => i.type.startsWith('image/'))?.getAsFile();
    if (pic) { e.preventDefault(); void this.addFiles([pic]); return; }
    const text = e.clipboardData?.getData('text/plain').trim();
    if (text) {
      e.preventDefault();
      this.doc.snap();
      const [x, y] = this.center();
      const o: WbObj = { id: wbId(), t: 'text', x: x - 60, y: y - 12, w: 0, h: 0, c: this.c, f: 'none', sw: 1, s: text.slice(0, 2000), fs: 20 };
      wbFit(o);
      this.doc.objs.push(o); this.sel = new Set([o.id]);
      this.render(); this.changed();
    }
  };

  /* ----- Text ----- */
  private openEdit(o: WbObj): void {
    this.editing = o;
    this.sel = new Set([o.id]);
    this.paintUi();
    this.edit.value = o.s ?? '';
    this.edit.classList.remove('hidden');
    this.placeEdit();
    this.edit.focus();
    this.edit.select();
  }
  private placeEdit(): void {
    const o = this.editing;
    if (!o) return;
    const b = wbBox(o), z = this.zoom, e = this.edit.style;
    const inside = o.t !== 'text';
    e.left = `${b.x * z + this.pan[0]}px`; e.top = `${b.y * z + this.pan[1]}px`;
    e.width = `${Math.max(inside ? b.w : b.w + 60, 60) * z}px`; e.height = `${Math.max(b.h, (o.fs ?? 18) * 1.5) * z}px`;
    e.fontSize = `${(o.fs ?? (o.t === 'text' ? 20 : 18)) * z}px`;
    e.textAlign = inside && o.t !== 'note' ? 'center' : 'left';
    e.color = o.t === 'note' ? '#1d1d1f' : o.c;
  }
  private closeEdit(): void {
    const o = this.editing;
    if (!o) return;
    this.editing = null;
    this.edit.classList.add('hidden');
    if (o.t === 'text' && !(o.s ?? '').trim()) { this.doc.objs = this.doc.objs.filter(x => x !== o); this.sel.delete(o.id); this.render(); }
    this.changed();
  }

  /* ----- The mouse ----- */
  private down(e: PointerEvent): void {
    if (e.button === 2) return;
    this.stage.focus({ preventScroll: true });
    this.closeEdit();
    this.svg.setPointerCapture(e.pointerId);
    const start = this.toWorld(e), screen: WbPt = [e.clientX, e.clientY];
    const tool: WbTool = e.button === 1 ? 'hand' : this.tool;
    const z = this.zoom;
    if (tool === 'hand') {
      const p0: WbPt = [...this.pan];
      this.drag = ev => { this.pan = [p0[0] + ev.clientX - screen[0], p0[1] + ev.clientY - screen[1]]; this.paintView(); };
    } else if (tool === 'select') this.downSelect(e, start);
    else if (tool === 'pen' || tool === 'highlighter') {
      this.doc.snap();
      const hl = tool === 'highlighter';
      const o: WbObj = { id: wbId(), t: 'pen', x: 0, y: 0, w: 0, h: 0, p: [start], c: this.c, f: 'none', sw: WB_WIDTHS[this.width] * (hl ? 4 : 1), ...(hl ? { op: 0.35 } : {}) };
      this.doc.objs.push(o); this.patch(o);
      this.drag = ev => {
        const q = this.toWorld(ev), last = o.p![o.p!.length - 1];
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) * z < 1.5) return;
        o.p!.push(q); this.patch(o);
      };
    } else if (tool === 'eraser') {
      this.doc.snap();
      const wipe = (ev: { clientX: number; clientY: number }) => {
        const t = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-id]')?.getAttribute('data-id');
        if (t && this.doc.get(t)) { this.doc.objs = this.doc.objs.filter(o => o.id !== t); this.els.get(t)?.remove(); this.els.delete(t); }
      };
      wipe(e);
      this.drag = wipe;
    } else if (tool === 'text' || tool === 'note') {
      this.doc.snap();
      const o: WbObj = tool === 'text'
        ? { id: wbId(), t: 'text', x: start[0], y: start[1], w: 8, h: 26, c: this.c, f: 'none', sw: 1, s: '', fs: 20 }
        : { id: wbId(), t: 'note', x: start[0] - 90, y: start[1] - 70, w: 180, h: 140, c: '#1d1d1f', f: this.fillOn ? this.fill : WB_NOTE, sw: 1, s: '', fs: 18 };
      this.doc.objs.push(o); this.patch(o);
      this.tool = 'select'; this.paintBar();
      this.openEdit(o);
      e.preventDefault(); // keep the pointer from taking the focus back from the box that just opened
    } else {
      this.doc.snap();
      const kind = tool as WbKind;
      const o: WbObj = { id: wbId(), t: kind, x: start[0], y: start[1], w: 0, h: 0, c: this.c, f: this.fillOn && kind !== 'line' && kind !== 'arrow' ? this.fill : 'none', sw: WB_WIDTHS[this.width] };
      if (kind === 'line' || kind === 'arrow') o.p = [start, start];
      this.doc.objs.push(o);
      this.drag = ev => {
        const q = this.toWorld(ev);
        if (o.p) o.p = [start, q];
        else { o.x = Math.min(start[0], q[0]); o.y = Math.min(start[1], q[1]); o.w = Math.abs(q[0] - start[0]); o.h = Math.abs(q[1] - start[1]); }
        this.patch(o);
      };
      this.dragEnd = () => {
        const b = wbBox(o);
        if (b.w * z < 4 && b.h * z < 4) { this.doc.objs = this.doc.objs.filter(x => x !== o); this.els.get(o.id)?.remove(); this.els.delete(o.id); this.doc.drop(); this.render(); return; }
        this.sel = new Set([o.id]); this.tool = 'select'; this.paintUi(); this.changed();
      };
    }
  }
  private downSelect(e: PointerEvent, start: WbPt): void {
    const z = this.zoom;
    const handle = (e.target as Element).closest('[data-handle]');
    const o = handle ? this.selected()[0] : this.hit(e);
    if (handle && o) {
      // Resizing: the object is scaled from its top left, from how it was when the drag began.
      this.doc.snap();
      const orig = JSON.parse(JSON.stringify(o)) as WbObj, ob = wbBox(orig);
      this.drag = ev => {
        const q = this.toWorld(ev);
        const fx = ob.w < 4 ? 1 : Math.max(8, q[0] - ob.x) / ob.w, fy = ob.h < 4 ? 1 : Math.max(8, q[1] - ob.y) / ob.h;
        if (o.p) o.p = orig.p!.map(([x, y]) => [ob.x + (x - ob.x) * fx, ob.y + (y - ob.y) * fy] as WbPt);
        else if (o.t === 'text') { o.fs = wbClamp((orig.fs ?? 20) * Math.max(fx, fy), 6, 300); wbFit(o); }
        else { o.w = Math.max(8, q[0] - ob.x); o.h = Math.max(8, q[1] - ob.y); }
        this.patch(o); this.paintUi();
      };
      this.dragEnd = () => this.changed();
      return;
    }
    if (o) {
      if (e.shiftKey) { if (this.sel.has(o.id)) this.sel.delete(o.id); else this.sel.add(o.id); }
      else if (!this.sel.has(o.id)) this.sel = new Set([o.id]);
      this.paintUi(); this.paintBar();
      if (!this.sel.has(o.id)) return;
      const moving = this.selected(), from = moving.map(m => JSON.parse(JSON.stringify(m)) as WbObj);
      let moved = false;
      this.drag = ev => {
        const q = this.toWorld(ev), dx = q[0] - start[0], dy = q[1] - start[1];
        if (!moved && Math.hypot(dx, dy) * z < 3) return;
        if (!moved) this.doc.snap();
        moved = true;
        moving.forEach((m, i) => { const f = from[i]; m.x = f.x; m.y = f.y; if (f.p) m.p = f.p.map(r => [...r] as WbPt); wbShift(m, dx, dy); this.patch(m); });
        this.paintUi();
      };
      this.dragEnd = () => { if (moved) this.changed(); };
      return;
    }
    // Empty space: a rubber band picks what it touches.
    if (!e.shiftKey) this.sel.clear();
    const base = new Set(this.sel);
    this.drag = ev => {
      const q = this.toWorld(ev), r = { x: Math.min(start[0], q[0]), y: Math.min(start[1], q[1]), w: Math.abs(q[0] - start[0]), h: Math.abs(q[1] - start[1]) };
      this.sel = new Set(base);
      for (const x of this.doc.objs) { const b = wbBox(x); if (b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y) this.sel.add(x.id); }
      this.paintUi(r);
    };
    this.dragEnd = () => { this.paintUi(); this.paintBar(); };
    this.paintUi(); this.paintBar();
  }
  private up(): void {
    const end = this.dragEnd;
    this.drag = null; this.dragEnd = null;
    if (end) end(); else if (this.doc.objs.length) this.changed();
  }
  private key(e: KeyboardEvent): void {
    if (this.editing) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (ctrl && k === 'z') { e.preventDefault(); this.act(e.shiftKey ? 'redo' : 'undo', this.stage); return; }
    if (ctrl && k === 'y') { e.preventDefault(); this.act('redo', this.stage); return; }
    if (ctrl && k === 'd') { e.preventDefault(); this.act('dup', this.stage); return; }
    if (ctrl && k === 'a') { e.preventDefault(); this.sel = new Set(this.doc.objs.map(o => o.id)); this.paintUi(); this.paintBar(); return; }
    if (ctrl) return;
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); this.deleteSel(); return; }
    if (k === 'escape') { this.sel.clear(); this.tool = 'select'; this.paintUi(); this.paintBar(); return; }
    if (k.startsWith('arrow') && this.sel.size) {
      e.preventDefault();
      const n = e.shiftKey ? 10 : 1, dx = k === 'arrowleft' ? -n : k === 'arrowright' ? n : 0, dy = k === 'arrowup' ? -n : k === 'arrowdown' ? n : 0;
      this.doc.snap();
      for (const o of this.selected()) { wbShift(o, dx, dy); this.patch(o); }
      this.paintUi(); this.changed();
      return;
    }
    const keys: Record<string, WbTool> = { v: 'select', h: 'hand', p: 'pen', m: 'highlighter', e: 'eraser', l: 'line', a: 'arrow', r: 'rect', o: 'ellipse', d: 'diamond', t: 'text', n: 'note' };
    if (keys[k]) this.setTool(keys[k]);
  }
}

/* ----- What main.ts's whiteboard tools call (window.breezeWhiteboard) ----- */
(window as unknown as { breezeWhiteboard: unknown }).breezeWhiteboard = {
  // The board as a picture, with where things are.
  async view(maxEdge: number) {
    const doc = wbDocNow(), r = await wbRender(doc, wbClamp(maxEdge, 200, 2000));
    return { png: r.png, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h), scale: r.scale, objects: wbSummary(doc), count: doc.objs.length };
  },
  async add(list: Record<string, unknown>[]) {
    const doc = wbDocNow(), ids: string[] = [];
    doc.snap();
    for (const raw of list.slice(0, 100)) {
      if (raw?.type === 'image' && typeof raw.image === 'string') {
        const o = await doc.addImage(raw.image, [wbNum(raw.x, 0) + wbNum(raw.w, 240) / 2, wbNum(raw.y, 0) + wbNum(raw.h, 160) / 2]);
        if (typeof raw.w === 'number' && raw.w > 0) { const k = o.h / o.w; o.w = wbClamp(raw.w, 8, 4000); o.h = typeof raw.h === 'number' && raw.h > 0 ? wbClamp(raw.h, 8, 4000) : o.w * k; o.x = wbNum(raw.x, o.x); o.y = wbNum(raw.y, o.y); }
        ids.push(o.id);
        continue;
      }
      const o = wbMake(raw ?? {});
      if (o) { doc.objs.push(o); ids.push(o.id); }
    }
    doc.changed();
    return ids;
  },
  update(list: Record<string, unknown>[]) {
    const doc = wbDocNow();
    doc.snap();
    let n = 0;
    for (const raw of list.slice(0, 100)) {
      const o = doc.get(String(raw?.id));
      if (!o) continue;
      if (raw.delete === true) doc.objs = doc.objs.filter(x => x !== o); else wbPatch(o, raw);
      n++;
    }
    doc.changed();
    return n;
  },
  clear() { const doc = wbDocNow(); doc.snap(); doc.objs = []; doc.changed(); },
};
