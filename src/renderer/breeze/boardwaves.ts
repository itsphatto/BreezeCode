/* ================= ASCII waves: Home, and the board's new chats (with the pet) ================= */
// A faint field of ASCII dots lies behind Home and behind each new chat on the board (nothing sent in it yet), seen
// only in the corners and fading out toward the middle. A click sends a ring of characters (. : - = + * # % @) out
// from that spot, lighting the dots around it as it passes. It is water, not a drawing: the ring bounces off the text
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
  const DOT = .2; // a dot's strongest opacity
  const LEVELS = 8; // dots are filled in this many opacity steps, one path each
  // The water: one height per cell, stepped once a frame. Across and down it moves at the same speed in pixels (a cell
  // is taller than wide), about a third of a pixel a millisecond.
  const KX = .25, KY = KX * (CW / CH) ** 2;
  const DAMP = .99; // what's left of the wave after each step
  const SPONGE = 6; // cells along the box's edges that soak the wave up rather than send it back
  const CHAR_AT = .12; // from this height a cell shows the wave's character; under it, a lit dot
  const FULL = .75; // and from this height the character is at its boldest
  let w = 0, h = 0, cols = 0, rows = 0, raf = 0, last = 0, moving = false;
  let u = new Float32Array(0), prev = new Float32Array(0), next = new Float32Array(0);
  let wall = new Uint8Array(0); // 1 where a cell lies under something the wave bounces off
  let keep = new Float32Array(0); // each cell's damping: less near the edges, which soak the wave up
  let base: HTMLCanvasElement | null = null; // the still corner dots, drawn once per size
  let corner = new Float32Array(0); // each cell's corner dot strength, 0 to 1
  let ink = '#e6edf3';

  // A dot is a 2px square (far cheaper than a '.' glyph), filled in opacity steps: `xs[level]` holds x, y pairs.
  function fillDots(g: CanvasRenderingContext2D, xs: number[][]): void {
    g.fillStyle = ink;
    xs.forEach((pts, lv) => {
      if (!pts.length) return;
      g.globalAlpha = (lv + 1) / LEVELS * DOT;
      g.beginPath();
      for (let i = 0; i < pts.length; i += 2) g.rect(pts[i] - 1, pts[i + 1] - 1, 2, 2);
      g.fill();
    });
    g.globalAlpha = 1;
  }
  const level = (v: number) => Math.min(LEVELS - 1, Math.floor(v * LEVELS));

  function fit(): void {
    const top = below?.isConnected ? below.offsetHeight : 0;
    // Read back at once below (clientHeight lays it out). A canvas doesn't stretch between top and bottom: it is sized.
    canvas.style.top = `${top}px`;
    canvas.style.height = `calc(100% - ${top}px)`;
    const dpr = devicePixelRatio || 1;
    w = canvas.clientWidth; h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(w / CW); rows = Math.ceil(h / CH);
    // A new size starts the water still.
    const n = cols * rows;
    u = new Float32Array(n); prev = new Float32Array(n); next = new Float32Array(n); wall = new Uint8Array(n);
    keep = new Float32Array(n);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const e = Math.min(c, r, cols - 1 - c, rows - 1 - r);
      keep[r * cols + c] = e < SPONGE ? DAMP * (.7 + .3 * e / SPONGE) : DAMP;
    }
    moving = false;
    if (!canvas.width || !canvas.height) { base = null; return; } // hidden: drawn when it is shown (the observer)
    ink = getComputedStyle(host).color || ink;
    // The corners: dots strongest in each corner, gone a short way in.
    const reach = Math.min(240, .4 * Math.min(w, h));
    corner = new Float32Array(n);
    const xs: number[][] = Array.from({ length: LEVELS }, () => []);
    for (let r = 0; r < rows; r++) {
      const cy = r * CH + CH / 2;
      for (let c = 0; c < cols; c++) {
        const cx = c * CW + CW / 2;
        const d = Math.min(Math.hypot(cx, cy), Math.hypot(w - cx, cy), Math.hypot(cx, h - cy), Math.hypot(w - cx, h - cy));
        const v = d < reach ? (1 - d / reach) ** 1.6 : 0;
        corner[r * cols + c] = v;
        if (v > .04) xs[level(v)].push(cx, cy);
      }
    }
    base = document.createElement('canvas');
    base.width = canvas.width; base.height = canvas.height;
    const b = base.getContext('2d');
    if (b) { b.setTransform(dpr, 0, 0, dpr, 0, 0); fillDots(b, xs); }
    draw();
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
  function draw(): void {
    ctx!.clearRect(0, 0, w, h);
    if (base) { ctx!.save(); ctx!.setTransform(1, 0, 0, 1, 0, 0); ctx!.drawImage(base, 0, 0); ctx!.restore(); }
    if (!moving) return;
    const lit: number[][] = Array.from({ length: LEVELS }, () => []); // dots the passing wave lights up
    const chars: { cx: number; cy: number; ch: string; a: number }[] = [];
    for (let r = 0; r < rows; r++) {
      const cy = r * CH + CH / 2;
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (wall[i]) continue;
        const v = u[i], a = v < 0 ? -v : v;
        if (a < .03) continue;
        const cx = c * CW + CW / 2;
        // A cell's dot gives way to the wave's character: crests heavy, troughs light.
        if (a >= CHAR_AT) {
          const k = Math.min(1, a / FULL);
          chars.push({ cx, cy, a: k, ch: RAMP[Math.min(RAMP.length - 1, Math.floor((v > 0 ? k : k * .5) * RAMP.length))] });
        } else {
          const g = a / CHAR_AT;
          if (g > corner[i] + .04) lit[level(g)].push(cx, cy);
        }
      }
    }
    fillDots(ctx!, lit);
    if (!chars.length) return;
    ctx!.font = '12px ui-monospace, Consolas, monospace';
    ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle';
    ctx!.fillStyle = ink;
    for (const k of chars) {
      ctx!.clearRect(k.cx - CW / 2, k.cy - CH / 2, CW, CH);
      ctx!.globalAlpha = .18 + k.a * .62;
      ctx!.fillText(k.ch, k.cx, k.cy);
    }
    ctx!.globalAlpha = 1;
  }
  function loop(now: number): void {
    raf = 0;
    if (!canvas.isConnected) return;
    // A step per 60fps frame, so a slow frame doesn't slow the water (at most 3 at once).
    const steps = Math.max(1, Math.min(3, Math.round((now - last) / 16.7)));
    last = now;
    let peak = 0;
    for (let s = 0; s < steps; s++) peak = step();    if (peak < .02) { moving = false; u.fill(0); prev.fill(0); } // calm again: the loop stops
    draw();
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
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); }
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
