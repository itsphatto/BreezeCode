/* ================= ASCII waves: Home, and the board's new chats (with the pet) ================= */
// Clear water lies behind Home and behind each new chat on the board (nothing sent in it yet): a click sends a ring of
// ASCII characters (. : - = + * # % @) out from that spot. It is water, not a drawing: the ring bounces off the text
// and the prompt box and runs around them, and the page's edges soak it up. The board's lone new chat also has the pet
// (homepets.ts), which walks its bottom edge and can't be picked up. Nothing runs between clicks; under reduced motion
// or the power saver clicks make no waves.

type WavesHandle = { destroy(): void };
type WavesOptions = {
  // What the wave bounces off: text by its words (a heading's box runs on past them), anything else by its box.
  walls: string;
  // A header the field starts under, so its title stays clear of the waves.
  below?: HTMLElement | null;
};
function createAsciiWaves(host: HTMLElement, opts: WavesOptions): WavesHandle | null {
  const below = opts.below;
  const canvas = document.createElement('canvas');
  canvas.className = 'ascii-waves';
  canvas.setAttribute('aria-hidden', 'true');
  host.prepend(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return null; }
  const abort = new AbortController();

  const CW = 11, CH = 16; // a character cell, in CSS pixels
  const RAMP = ['.', ':', '-', '=', '+', '*', '#', '%', '@'];
  const SHADES = 16, TOP = .95; // every glyph is pre-drawn at SHADES opacities, up to TOP
  // The water: one height per cell, stepped 120 times a second whatever the screen's rate, and drawn every frame
  // between two steps, so it glides on a 144Hz screen. Across and down it moves at the same speed in pixels (a cell
  // is taller than wide).
  const KX = .25, KY = KX * (CW / CH) ** 2, STEP_MS = 1000 / 120;
  const DAMP = .985; // what's left of the wave after each step: gone in about two seconds
  const SPONGE = 6; // cells along the box's edges that soak the wave up rather than send it back
  const LIT = .03; // from this height a cell shows: a faint '.', then
  const CHAR_AT = .09; // from this height the wave's own character,
  const FULL = .75; // at its boldest from this height
  let w = 0, h = 0, cols = 0, rows = 0, raf = 0, last = 0, acc = 0, moving = false, dpr = 1;
  let u = new Float32Array(0), prev = new Float32Array(0), next = new Float32Array(0);
  let wall = new Uint8Array(0); // 1 where a cell lies under something the wave bounces off
  let keep = new Float32Array(0); // each cell's damping: less near the edges, which soak the wave up
  let lit = new Int32Array(0), litG = new Int16Array(0), litV = new Float32Array(0), litN = 0; // the cells the wave shows this frame: glyph, height
  let ink = '#e6edf3', dot = [0, 0, 1, 1]; // the '.' glyph's ink box in a cell (device px): x, y, w, h
  let drawnBox = [0, 0, -1, -1]; // the cells the wave showed last frame: c0, r0, c1, r1
  let atlas: HTMLCanvasElement | null = null, aw = 0, ah = 0; // every glyph at every shade; one cell in device px

  const shadeOf = (alpha: number) => Math.max(0, Math.min(SHADES - 1, Math.round(alpha / TOP * SHADES) - 1));
  // Stamps glyph `g` (ramp index * SHADES + shade) on cell (c, r), with the identity transform.
  const stamp = (g2: CanvasRenderingContext2D, g: number, c: number, r: number) =>
    g2.drawImage(atlas!, Math.floor(g / SHADES) * aw, (g % SHADES) * ah, aw, ah, Math.round(c * CW * dpr), Math.round(r * CH * dpr), aw, ah);
  function fit(): void {
    const top = below?.isConnected ? below.offsetHeight : 0;
    // Read back at once below (clientHeight lays it out). A canvas doesn't stretch between top and bottom: it is sized.
    canvas.style.top = `${top}px`;
    canvas.style.height = `calc(100% - ${top}px)`;
    dpr = devicePixelRatio || 1;
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    cols = Math.ceil(w / CW); rows = Math.ceil(h / CH);
    // A new size starts the water still.
    const n = cols * rows;
    u = new Float32Array(n); prev = new Float32Array(n); next = new Float32Array(n); wall = new Uint8Array(n);
    keep = new Float32Array(n); lit = new Int32Array(n); litG = new Int16Array(n); litV = new Float32Array(n);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const e = Math.min(c, r, cols - 1 - c, rows - 1 - r);
      keep[r * cols + c] = e < SPONGE ? DAMP * (.7 + .3 * e / SPONGE) : DAMP;
    }
    moving = false; drawnBox = [0, 0, -1, -1];
    if (!canvas.width || !canvas.height) { atlas = null; return; } // hidden: set up when it is shown (the observer)
    ink = getComputedStyle(host).color || ink;
    aw = Math.ceil(CW * dpr); ah = Math.ceil(CH * dpr);
    atlas = document.createElement('canvas');
    atlas.width = RAMP.length * aw; atlas.height = SHADES * ah;
    const a = atlas.getContext('2d');
    if (!a) { atlas = null; return; }
    a.font = `${12 * dpr}px ui-monospace, Consolas, monospace`;
    a.textAlign = 'center'; a.textBaseline = 'middle'; a.fillStyle = ink;
    // The wave's faint dots are drawn as the '.' glyph's own ink box: one path per shade, not a glyph each.
    const m = a.measureText('.');
    dot = [aw / 2 - m.actualBoundingBoxLeft, ah / 2 - m.actualBoundingBoxAscent, m.actualBoundingBoxLeft + m.actualBoundingBoxRight, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent];
    RAMP.forEach((ch, i) => { for (let s = 0; s < SHADES; s++) { a.globalAlpha = (s + 1) / SHADES * TOP; a.fillText(ch, i * aw + aw / 2, s * ah + ah / 2); } });
    draw(true);
  }
  // Marks the cells under the greeting and the prompt (a heading by its words, not its whole row), read fresh at each click.
  function mapWalls(): void {
    wall.fill(0);
    const R = canvas.getBoundingClientRect();
    for (const el of host.querySelectorAll<HTMLElement>(opts.walls)) {
      if (!el.checkVisibility()) continue;
      let rects: DOMRect[] = [el.getBoundingClientRect()];
      if (el.matches('h1, h2, h3, h4, h5, p')) { const range = document.createRange(); range.selectNodeContents(el); rects = [...range.getClientRects()]; }
      for (const q of rects) {
        const c0 = Math.max(0, Math.floor((q.left - R.left) / CW)), c1 = Math.min(cols - 1, Math.floor((q.right - R.left) / CW));
        const r0 = Math.max(0, Math.floor((q.top - R.top) / CH)), r1 = Math.min(rows - 1, Math.floor((q.bottom - R.top) / CH));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) wall[r * cols + c] = 1;
      }
    }
  }
  // One step of the wave. A wall cell holds still, so the wave comes back off it; past the grid's edge the water
  // matches the cell beside it, and the sponge there soaks it up. Gives the tallest height left.
  function step(): number {
    let peak = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (wall[i]) { next[i] = 0; continue; }
      const here = u[i];
      const l = c > 0 ? u[i - 1] : here, rt = c < cols - 1 ? u[i + 1] : here;
      const t = r > 0 ? u[i - cols] : here, b = r < rows - 1 ? u[i + cols] : here;
      const v = (2 * here - prev[i] + KX * (l + rt - 2 * here) + KY * (t + b - 2 * here)) * keep[i];
      next[i] = v;
      const a = v < 0 ? -v : v;
      if (a > peak) peak = a;
    }
    const old = prev; prev = u; u = next; next = old;
    return peak;
  }
  // A drop where you clicked: a small bump, still at first, that spreads out as rings.
  function splash(x: number, y: number): void {
    const c0 = Math.floor(x / CW), r0 = Math.floor(y / CH);
    for (let r = r0 - 4; r <= r0 + 4; r++) for (let c = c0 - 5; c <= c0 + 5; c++) {
      if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
      const i = r * cols + c;
      if (wall[i]) continue;
      const dx = (c - c0) * CW, dy = (r - r0) * CH;
      const bump = 6 * Math.exp(-(dx * dx + dy * dy) / (2 * 20 * 20));
      u[i] += bump; prev[i] += bump;
    }
  }
  // A cell's glyph for the wave's height there: a faint dot, then crests heavy and troughs light.
  function waveGlyph(v: number): number {
    const a = v < 0 ? -v : v;
    if (a < CHAR_AT) return shadeOf(.08 + .27 * a / CHAR_AT); // '.' is ramp 0
    const k = Math.min(1, a / FULL);
    return Math.min(RAMP.length - 1, Math.floor((v > 0 ? k : k * .5) * RAMP.length)) * SHADES + shadeOf(.38 + k * .57);
  }
  // Repaints only the cells the wave showed last frame or shows now.
  // `blend`: how far the water is from its last step to its newest, 0 to 1.
  function draw(full = false, blend = 1): void {
    if (!atlas) return;
    let c0 = cols, r0 = rows, c1 = -1, r1 = -1;
    litN = 0;
    if (moving) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c, v = prev[i] + (u[i] - prev[i]) * blend;
      if (wall[i] || (v < LIT && v > -LIT)) continue;
      litV[litN] = v; lit[litN++] = i;
      if (c < c0) c0 = c; if (c > c1) c1 = c; if (r < r0) r0 = r; if (r > r1) r1 = r;
    }
    const [p0, q0, p1, q1] = full ? [0, 0, cols - 1, rows - 1] : drawnBox;
    drawnBox = [c0, r0, c1, r1];
    if (p1 >= p0) { c0 = Math.min(c0, p0); r0 = Math.min(r0, q0); c1 = Math.max(c1, p1); r1 = Math.max(r1, q1); }
    if (c1 < c0) return; // nothing showed then or now
    const x0 = Math.round(c0 * CW * dpr), y0 = Math.round(r0 * CH * dpr);
    const x1 = Math.min(canvas.width, Math.round((c1 + 1) * CW * dpr) + 1), y1 = Math.min(canvas.height, Math.round((r1 + 1) * CH * dpr) + 1);
    ctx!.setTransform(1, 0, 0, 1, 0, 0);
    ctx!.clearRect(x0, y0, x1 - x0, y1 - y0);
    let dots = 0;
    for (let k = 0; k < litN; k++) {
      const i = lit[k], g = waveGlyph(litV[k]);
      const c = i % cols, r = (i - c) / cols;
      litG[k] = -1;
      if (g < SHADES) { litG[k] = g; dots++; } else stamp(ctx!, g, c, r);
    }
    if (!dots) return;
    ctx!.fillStyle = ink;
    for (let sh = 0; sh < SHADES; sh++) {
      let any = false;
      ctx!.beginPath();
      for (let k = 0; k < litN; k++) {
        if (litG[k] !== sh) continue;
        const i = lit[k], c = i % cols, r = (i - c) / cols;
        ctx!.rect(Math.round(c * CW * dpr) + dot[0], Math.round(r * CH * dpr) + dot[1], dot[2], dot[3]);
        any = true;
      }
      if (any) { ctx!.globalAlpha = (sh + 1) / SHADES * TOP; ctx!.fill(); }
    }
    ctx!.globalAlpha = 1;
  }
  function loop(now: number): void {
    raf = 0;
    if (!canvas.isConnected) return;
    // Steps at 120 a second (at most 6 to catch up), whatever the screen's rate, and draws each frame part way to
    // the next step.
    acc = Math.min(acc + now - last, 6 * STEP_MS);
    last = now;
    let peak = -1;
    for (; acc >= STEP_MS; acc -= STEP_MS) peak = step();
    if (peak >= 0 && peak < LIT) { moving = false; u.fill(0); prev.fill(0); } // nothing shows any more: the loop stops
    draw(false, acc / STEP_MS);
    if (moving) raf = requestAnimationFrame(loop);
  }
  // A drop at a spot in the window (a click, or the pet landing there): the water takes it up and rings out.
  function ripple(clientX: number, clientY: number): void {
    if (!cols || powerSaver() || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = canvas.getBoundingClientRect();
    if (clientY < r.top) return; // a click on the header
    mapWalls(); // the page may have moved since the last click
    splash(clientX - r.left, clientY - r.top);
    moving = true;
    if (!raf) { last = performance.now(); acc = STEP_MS; raf = requestAnimationFrame(loop); }
  }
  host.addEventListener('pointerdown', e => { if (e.button === 0) ripple(e.clientX, e.clientY); }, { passive: true, signal: abort.signal });
  // The pet landing sends the same ring out from its feet (homepets.ts puff).
  host.addEventListener('pet-land', e => { const d = (e as CustomEvent<{ x: number; y: number }>).detail; ripple(d.x, d.y); }, { signal: abort.signal });
  const ro = new ResizeObserver(() => fit());
  ro.observe(canvas);
  if (below) ro.observe(below);

  return {
    destroy() {
      abort.abort();
      ro.disconnect();
      cancelAnimationFrame(raf);
      canvas.remove();
    },
  };
}

// Every new chat on the board (nothing sent yet) gets the waves, each its own; the first message takes them away. The
// pet only comes while that chat is the board's only box: a second box sends it off.
(() => {
  const live = new Map<HTMLElement, { waves: WavesHandle | null; pet: PetHandle | null }>();
  const sync = () => {
    const boxes = Array.from(boardGrid.children) as HTMLElement[];
    const fresh = new Set(boxes.filter(b => b.classList.contains('filled') && b.classList.contains('fresh')));
    const alone = boxes.length === 1;
    for (const [box, v] of live) {
      if (fresh.has(box)) continue;
      v.waves?.destroy(); v.pet?.destroy();
      box.classList.remove('waves-on');
      live.delete(box);
    }
    for (const box of fresh) {
      let v = live.get(box);
      if (!v) {
        box.classList.add('waves-on');
        v = {
          waves: createAsciiWaves(box, {
            below: box.querySelector<HTMLElement>('.board-box-head'),
            // The greeting's logo and words, the prompt and the line under it, the code panel.
            walls: '.board-hello-row > *, .board-composer .composer-box, .board-composer .cmp-meta, .board-live:not(:empty)',
          }),
          pet: null,
        };
        live.set(box, v);
      }
      if (alone && !v.pet) v.pet = createPet(box, { className: 'board-pet', draggable: false, blocks: '.board-box-head, .board-hello-row, .board-composer, .board-live:not(:empty)' });
      else if (!alone && v.pet) { v.pet.destroy(); v.pet = null; }
    }
  };
  // A box changing (fresh → a chat, another box added) shows in its class or the grid's children.
  new MutationObserver(sync).observe(boardGrid, { childList: true });
  const watch = new MutationObserver(sync);
  const rewatch = () => { watch.disconnect(); for (const el of boardGrid.children) watch.observe(el, { attributes: true, attributeFilter: ['class'] }); };
  new MutationObserver(rewatch).observe(boardGrid, { childList: true });
  rewatch();
  sync();
})();

// Home: the same water behind the start page, bouncing off its headings, links, recent folders, the graph and the
// prompt box. (The pet there is Home's own, homepets.ts.)
createAsciiWaves($('#homeLayout'), {
  walls: '.home-head h2, .home-head p, .home-cols h3, .home-link, .recent-list > *, .contrib-box, .contrib-years > *, .home-ask-box, .home-ask .cmp-meta, .home-clone:not(.hidden)',
});
