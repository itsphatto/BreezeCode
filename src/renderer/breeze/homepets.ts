/* ================= The pet: Home's, and a new chat's on the board ================= */
// A little pixel pet, drawn in the contribution graph's rounded squares, lives along the bottom edge of its page: a
// crab that scuttles sideways, or (Settings → Miscellaneous → Home pet) a frog that hops. On the ground it keeps off
// the page's text and controls. On Home it can be picked up with the mouse and dropped onto anything: it then stands
// on that element's top edge and wanders along it, with a ripple in the page's ASCII water where it lands. The board's lone new chat
// has one too (boardwaves.ts), that only walks. It sits still under reduced motion, rests while its page is off screen
// or the window isn't seen, and under the power saver only moves (without animating) when the page changes under it.

type PetHandle = { swap(): void; destroy(): void };
type PetOptions = {
  className: string;
  // Picked up and dropped onto things (Home); a pet that isn't only walks.
  draggable: boolean;
  // Text and controls inside the host the pet keeps off on the ground.
  blocks: string;
  // Elements outside the host it also keeps off (Home's copyright, pinned over its corner).
  outside?: () => Element[];
  // The part of the host on screen, when the host scrolls inside something (Home).
  clip?: () => DOMRect | null;
  // Containers it can't stand on when dropped: it falls past them.
  backdrop?: string;
};
const livePets = new Set<PetHandle>();
// Called when the setting changes (settings.ts): every pet swaps itself in place.
function homePetChanged(): void {
  for (const p of livePets) p.swap();
}

function createPet(host: HTMLElement, opts: PetOptions): PetHandle | null {
  const canvas = document.createElement('canvas');
  canvas.className = opts.className;
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.remove(); return null; }
  const abort = new AbortController();
  const on = { signal: abort.signal };

  // Sprites, 16 cells wide, feet on the last row. Frog: K pupil, W eye, G body, L light, D dark, M mouth.
  // Crab: R shell, O light shell, Q dark legs, with the frog's W and K for its eyes.
  const COLORS: Record<string, string> = {
    K: '#0d1117', W: '#e6edf3', G: '#26a641', L: '#39d353', D: '#006d32', M: '#0e4429',
    R: '#e5534b', O: '#ff7b72', Q: '#a12b26',
  };
  const LIGHT_COLORS: Record<string, string> = { W: '#aeb6c0', O: '#f2685f', R: '#d9453d', Q: '#8f2420' };
  const frogHead = (look: number, blink: boolean): string[] => {
    const eye = look < 0 ? 'KWW' : look > 0 ? 'WWK' : 'WKW';
    return [
      '..LLL......LLL..',
      blink ? '.LLLLL....LLLLL.' : '.LWWWL....LWWWL.',
      blink ? '.LDDDLGGGGLDDDL.' : `.L${eye}LGGGGL${eye}L.`,
      '.GLLLGGGGGGLLLG.',
      'GGGGGGGGGGGGGGGG',
      'GGMGGGGGGGGGGMGG',
      'GGGMMMMMMMMMMGGG',
    ];
  };
  const FROG = {
    sit: ['.GGLLLLLLLLLLGG.', 'DGGLLLLLLLLLLGGD', 'DDGGLLLLLLLLGGDD', 'DDDGGGGGGGGGGDDD', '.DDDD......DDDD.'],
    crouch: ['DGGLLLLLLLLLLGGD', 'DDDGGGGGGGGGGDDD', 'DDDDD......DDDDD'],
    air: ['.GGLLLLLLLLLLGG.', '..GLLLLLLLLLLG..', '..GGLLLLLLLLGG..', '.DD.GGGGGGGG.DD.', 'DD..D......D..DD', 'D...DD....DD...D', '.....D....D.....'],
  };
  const crab = (snap: boolean, step: number): string[] => [
    snap ? '.RRR........RRR.' : 'RR.R........R.RR',
    'RRRR........RRRR',
    '.RR..W....W..RR.',
    '..R..K....K..R..',
    '..RROOOOOOOORR..',
    '...RRRRRRRRRR...',
    '...QRRRRRRRRQ...',
    '..Q.Q.Q..Q.Q.Q..',
    step ? '..Q.Q.Q..Q.Q.Q..' : '.Q.Q.Q....Q.Q.Q.',
  ];
  const CELL = 6; // the grid pitch: each cell is a 5px rounded square with a 1px gap
  const PAD = 12; // room kept between the pet and any text or control, on the ground
  const W = 16 * CELL;

  type Box = { l: number; t: number; r: number; b: number };
  type Measure = { area: Box; blocks: Box[] };
  type Phase = 'sit' | 'crouch' | 'air' | 'land' | 'walk' | 'drag';

  let kind: 'crab' | 'frog' = appState.homePet === 'frog' ? 'frog' : 'crab';
  const height = () => (kind === 'frog' ? 14 : 9) * CELL;
  // Where the pet is: its left edge (host pixels; -1 while it has no spot) and what it stands on (null: the ground).
  let x = -1, stand: HTMLElement | null = null;
  let phase: Phase = 'sit', phaseEnd = 0, from = 0, to = 0, start = 0, dur = 0, arc = 0;
  let fallFrom: number | null = null; // a drop's starting height; null for a hop along the same surface
  let next = 0, look = 0, flashUntil = 0, nextFlash = 0;
  let dragX = 0, dragFeet = 0, dragPy = 0, grabDX = 0, grabDY = 0; // dragPy: the pointer's height, in host pixels
  let drawn: Box | null = null; // where the pet was last drawn, for picking it up

  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const calm = () => still() || powerSaver();
  // Its page on screen, and the window seen.
  const shown = () => appState.homePetOn && !decorUnseen() && decorVisible(host);

  // The part of the host on screen, and the boxes the pet keeps off on the ground.
  let measured: Measure | null = null, measuredAt = 0;
  function measure(now: number, fresh = false): Measure {
    if (measured && !fresh && now - measuredAt < 250) return measured;
    const L = host.getBoundingClientRect();
    const clip = opts.clip?.() ?? L;
    const blocks: Box[] = [];
    for (const el of [...host.querySelectorAll(opts.blocks), ...(opts.outside?.() ?? [])]) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && el.checkVisibility()) blocks.push({ l: r.left - L.left - PAD, t: r.top - L.top - PAD, r: r.right - L.left + PAD, b: r.bottom - L.top + PAD });
    }
    const area = { l: Math.max(L.left, clip.left) - L.left + 8, t: Math.max(L.top, clip.top) - L.top + 6, r: Math.min(L.right, clip.right) - L.left - 8, b: Math.min(L.bottom, clip.bottom) - L.top - 8 };
    measuredAt = now;
    return measured = { area, blocks };
  }
  const hits = (a: Box, b: Box) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  // What of an element the pet can stand on: a box you can see (a button, the prompt box) all of it; plain text only
  // as wide as the words, since a heading's box runs on past them across the page. Null when there's nothing there.
  function standRect(el: HTMLElement): DOMRect | null {
    const cs = getComputedStyle(el);
    const painted = el.matches('button, input, textarea, img, svg, canvas, video')
      || !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderTopWidth) > 0;
    let r = el.getBoundingClientRect();
    if (!painted) {
      // An unstyled wrapper of other blocks (a header, a section) is no floor: it stands on what's inside instead.
      if ([...el.children].some(c => !/^(inline|none|contents)/.test(getComputedStyle(c).display))) return null;
      const range = document.createRange();
      range.selectNodeContents(el);
      r = range.getBoundingClientRect();
    }
    return r.width && r.height ? r : null;
  }
  // The element the pet stands on, in host pixels, or null once it is gone, hidden or empty.
  let surfaceAt = -1, surfaceBox: Box | null = null;
  function surface(): Box | null {
    if (!stand) return null;
    const now = performance.now();
    if (now - surfaceAt < 100) return surfaceBox;
    surfaceAt = now;
    const r = stand.isConnected && host.contains(stand) && stand.checkVisibility() ? standRect(stand) : null;
    const L = host.getBoundingClientRect();
    return surfaceBox = r ? { l: r.left - L.left, t: r.top - L.top, r: r.right - L.left, b: r.bottom - L.top } : null;
  }
  const feetY = (m: Measure) => surface()?.t ?? m.area.b;
  // Where the pet's left edge may go: the ground's width, or along the element with its middle over it.
  function range(m: Measure): [number, number] {
    const s = surface();
    if (!s) return [m.area.l, m.area.r - W];
    const lo = Math.max(m.area.l, s.l - W / 2 + 4), hi = Math.min(m.area.r - W, s.r - W / 2 - 4);
    return lo <= hi ? [lo, hi] : [(s.l + s.r - W) / 2, (s.l + s.r - W) / 2];
  }
  const boxAt = (px: number, feet: number, lift = 0): Box => ({ l: px, t: feet - height() - lift, r: px + W, b: feet - lift });
  // A spot is fine anywhere along an element; on the ground it must also keep off the page's content.
  function spotOk(px: number, m: Measure): boolean {
    const [lo, hi] = range(m);
    if (px < lo - .5 || px > hi + .5) return false;
    return !!stand || !m.blocks.some(k => hits(boxAt(px, m.area.b), k));
  }
  const liftAt = (a: number, t: number) => 4 * a * t * (1 - t);

  // A move along what it stands on: a hop for the frog (its arc clears the page too), a scuttle for the crab.
  function planMove(now: number, m: Measure): void {
    const [lo, hi] = range(m);
    if (hi - lo < 20) return;
    for (let i = 0; i < 40; i++) {
      const dir = Math.random() < .5 ? -1 : 1;
      const dist = Math.min(hi - lo, kind === 'frog' ? 60 + Math.random() * 200 : 40 + Math.random() * 230);
      const dest = Math.round(x + dir * dist);
      if (!spotOk(dest, m)) continue;
      const a = kind === 'frog' ? 26 + dist * .22 : 0;
      let ok = true;
      for (let s = 1; s < 16 && ok; s++) {
        const t = s / 16, b = boxAt(x + (dest - x) * t, feetY(m), liftAt(a, t));
        ok = b.t >= m.area.t && (!!stand || !m.blocks.some(k => hits(b, k)));
      }
      if (!ok) continue;
      from = x; to = dest; arc = a; look = dir; fallFrom = null;
      if (kind === 'frog') { phase = 'crouch'; phaseEnd = now + 160; dur = 380 + dist * 1.1; }
      else { phase = 'walk'; start = now; dur = dist / 45 * 1000; phaseEnd = now + dur; }
      return;
    }
  }
  // A clear spot anywhere along the ground, for the first visit or when the page grew under the pet.
  function place(m: Measure): void {
    stand = null;
    x = -1;
    const [lo, hi] = range(m);
    for (let i = 0; i < 200; i++) {
      const px = Math.round(lo + Math.random() * (hi - lo));
      if (spotOk(px, m)) { x = px; return; }
    }
  }
  // Falls (or settles) from `fromFeet` onto what it now stands on, at left edge `px`.
  function fallTo(px: number, fromFeet: number, now: number, m: Measure): void {
    const [lo, hi] = range(m);
    from = Math.round(px);
    x = to = Math.round(Math.min(hi, Math.max(lo, px)));
    if (calm()) { phase = 'sit'; puff(now, m); return; }
    fallFrom = fromFeet; arc = 0;
    phase = 'air'; start = now;
    dur = Math.max(120, Math.sqrt(Math.abs(feetY(m) - fromFeet)) * 32);
    phaseEnd = now + dur;
  }
  // A ripple where the pet's feet land: the same water a click sends across the page (boardwaves.ts listens for this
  // on the host). Pages without waves just see nothing.
  function puff(_now: number, m: Measure): void {
    if (still()) return;
    const L = host.getBoundingClientRect();
    host.dispatchEvent(new CustomEvent('pet-land', { detail: { x: L.left + x + W / 2, y: L.top + feetY(m) } }));
  }

  // Where the pet is now: its left edge, feet and height off them.
  function pose(now: number, m: Measure): { px: number; feet: number; lift: number } {
    if (phase === 'drag') return { px: dragX, feet: dragFeet, lift: 0 };
    if (phase === 'walk') return { px: from + (to - from) * Math.min(1, (now - start) / dur), feet: feetY(m), lift: 0 };
    if (phase === 'air') {
      const t = Math.min(1, (now - start) / dur), y1 = feetY(m);
      const feet = fallFrom === null ? y1 : fallFrom + (y1 - fallFrom) * t * t;
      return { px: from + (to - from) * t, feet, lift: liftAt(arc, t) };
    }
    return { px: x, feet: feetY(m), lift: 0 };
  }
  function paint(rows: string[], left: number, bottom: number): void {
    const top = Math.round(bottom) - rows.length * CELL;
    left = Math.round(left);
    // On the light page the eye whites (#e6edf3) disappear, leaving the pupils floating: they go to a soft grey that
    // shows, and the pale shell cells deepen a step so the body doesn't wash out.
    const root = document.documentElement;
    const light = root.dataset.theme === 'light';
    // On the light page and over a glass or picture backdrop the 1px gaps between cells show the page through as white
    // lines, so the cells meet there and the pet reads as one solid shape.
    const solid = light || root.hasAttribute('data-backdrop');
    for (const [key, base] of Object.entries(COLORS)) {
      const color = light ? LIGHT_COLORS[key] ?? base : base;
      let any = false;
      ctx!.beginPath();
      rows.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) if (row[c] === key) { any = true; if (solid) ctx!.rect(left + c * CELL, top + r * CELL, CELL, CELL); else ctx!.roundRect(left + c * CELL, top + r * CELL, CELL - 1, CELL - 1, 1.2); }
      });
      if (any) { ctx!.fillStyle = color; ctx!.fill(); }
    }
  }
  function draw(now: number, m: Measure): void {
    ctx!.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
    drawn = null;
    if (x < 0 && phase !== 'drag') return;
    const { px, feet, lift } = pose(now, m);
    if (phase === 'air' && arc > 0) {
      // The shadow stays on the ground under the frog, smaller the higher it flies.
      ctx!.fillStyle = 'rgba(0, 0, 0, .28)';
      ctx!.beginPath(); ctx!.ellipse(px + W / 2, feet - 2, W * .38 * (1 - lift / (arc * 2 + 1)), 4, 0, 0, Math.PI * 2); ctx!.fill();
    }
    let rows: string[];
    if (kind === 'frog') {
      const body = phase === 'crouch' || phase === 'land' ? FROG.crouch : phase === 'air' || phase === 'drag' ? FROG.air : FROG.sit;
      rows = [...frogHead(look, now < flashUntil), ...body];
    } else {
      // Picked up, it waves its legs and snaps its claws.
      const step = phase === 'drag' ? Math.floor(now / 90) % 2 : phase === 'walk' ? Math.floor((now - start) / 110) % 2 : phase === 'air' ? 1 : 0;
      rows = crab(now < flashUntil || (phase === 'drag' && Math.floor(now / 180) % 2 === 0), step);
    }
    const left = kind === 'crab' && phase === 'walk' ? Math.round(px / 2) * 2 : px;
    paint(rows, left, feet - lift);
    drawn = { l: left, t: feet - lift - rows.length * CELL, r: left + W, b: feet - lift };
  }

  let timer: TimeoutId | undefined, raf = 0, running = false, cw = 0, ch = 0, dead = false;
  function fit(): void {
    const dpr = devicePixelRatio || 1;
    if (canvas.clientWidth === cw && canvas.clientHeight === ch && canvas.width === Math.round(cw * dpr)) return;
    cw = canvas.clientWidth; ch = canvas.clientHeight;
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function run(): void {
    timer = undefined; raf = 0;
    if (dead || !shown()) { running = false; return; }
    fit();
    const now = performance.now();
    const m = measure(now);
    const quiet = calm();
    if (phase === 'sit') {
      // What it stands on may have gone (the clone bar closed, a list redrawn): it drops to the ground.
      if (stand && !surface()) {
        const was = x < 0 ? m.area.b : drawn?.b ?? m.area.b;
        stand = null;
        fallTo(x, was, now, m);
      } else if (x < 0 || !spotOk(x, m)) {
        // The page moved under it (a resize, a scroll): along an element it shifts over; on the ground it finds room.
        if (stand) { const [lo, hi] = range(m); x = Math.min(hi, Math.max(lo, x)); } else place(m);
      } else if (!quiet && now >= next) {
        planMove(now, m);
        next = now + 2500 + Math.random() * 5000;
      }
    }
    if (phase !== 'sit' && phase !== 'drag' && now >= phaseEnd) {
      if (phase === 'crouch') { phase = 'air'; start = now; phaseEnd = now + dur; }
      else if (phase === 'air') {
        x = to;
        if (fallFrom !== null) puff(now, m);
        fallFrom = null;
        phase = kind === 'frog' ? 'land' : 'sit'; phaseEnd = now + 120;
      } else { if (phase === 'walk') x = to; phase = 'sit'; }
    }
    if (phase === 'sit' && !quiet && now >= nextFlash) {
      flashUntil = now + (kind === 'frog' ? 140 : 260);
      nextFlash = now + 2000 + Math.random() * 4500;
      if (kind === 'frog' && Math.random() < .4) look = Math.floor(Math.random() * 3) - 1;
    }
    draw(now, m);
    if (phase === 'drag') return; // the pointer drives it until it is let go
    if (quiet) { running = false; return; } // the watcher below checks the spot now and then
    if (phase === 'air') { raf = requestAnimationFrame(run); return; }
    if (phase === 'walk') { timer = setTimeout(run, 55); return; } // the crab steps in pixel-art time
    const wake = Math.min(phase === 'sit' ? Math.min(next, nextFlash) : phaseEnd, now < flashUntil ? flashUntil : Infinity);
    timer = setTimeout(run, Math.max(16, Math.min(1000, wake - now)));
  }
  // Runs the pet now, whatever it was waiting on.
  function kick(): void {
    clearTimeout(timer); cancelAnimationFrame(raf);
    running = true;
    run();
  }
  // Starts the pet whenever its page comes up; it stops itself when the page goes.
  const stopWatch = decorInterval(() => { if (!running && shown()) kick(); }, 500, 2000);

  const handle: PetHandle = {
    swap() {
      kind = appState.homePet === 'frog' ? 'frog' : 'crab';
      // Switched off in Settings: gone from the page, and nothing runs until it is switched back on.
      canvas.style.display = appState.homePetOn ? '' : 'none';
      if (!appState.homePetOn) {
        clearTimeout(timer); cancelAnimationFrame(raf);
        running = false; drawn = null;
        ctx!.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
        return;
      }
      if (phase !== 'drag') { phase = 'sit'; fallFrom = null; }
      if (shown()) kick();
    },
    destroy() {
      dead = true;
      stopWatch();
      clearTimeout(timer); cancelAnimationFrame(raf);
      abort.abort();
      canvas.remove();
      livePets.delete(handle);
    },
  };
  livePets.add(handle);
  if (!appState.homePetOn) canvas.style.display = 'none';
  if (shown()) kick();
  if (!opts.draggable) return handle;

  /* ----- Picking it up and dropping it onto something ----- */
  const local = (e: PointerEvent) => { const L = host.getBoundingClientRect(); return { lx: e.clientX - L.left, ly: e.clientY - L.top }; };
  const overPet = (e: PointerEvent) => { const { lx, ly } = local(e); return !!drawn && lx >= drawn.l && lx <= drawn.r && ly >= drawn.t && ly <= drawn.b; };
  // The grab cursor shows over the pet (the canvas itself lets every click through).
  host.addEventListener('pointermove', e => {
    if (phase === 'drag') return;
    document.documentElement.classList.toggle('pet-grab', overPet(e));
  }, on);
  host.addEventListener('pointerleave', () => { if (phase !== 'drag') document.documentElement.classList.remove('pet-grab'); }, on);
  host.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !overPet(e) || !drawn) return;
    e.preventDefault(); e.stopPropagation();
    try { host.setPointerCapture(e.pointerId); } catch { /* a pointer already gone: the drag ends on its own */ }
    const { lx, ly } = local(e);
    grabDX = lx - drawn.l; grabDY = drawn.b - ly;
    dragX = drawn.l; dragFeet = drawn.b; dragPy = ly;
    phase = 'drag'; fallFrom = null;
    document.documentElement.classList.remove('pet-grab');
    document.documentElement.classList.add('pet-dragging');
    kick();
  }, { capture: true, signal: abort.signal });
  let dragFrame = 0;
  host.addEventListener('pointermove', e => {
    if (phase !== 'drag') return;
    const { lx, ly } = local(e);
    dragX = lx - grabDX; dragFeet = ly + grabDY; dragPy = ly;
    if (!dragFrame) dragFrame = requestAnimationFrame(() => { dragFrame = 0; const now = performance.now(); draw(now, measure(now)); });
  }, on);
  // Containers the pet can't stand on: dropped over one of these, it falls to the ground instead.
  const isBackdrop = (el: Element) => el === host || el.matches('canvas') || (!!opts.backdrop && el.matches(opts.backdrop));
  // Let go: onto the element under its feet, or (cancelled, or over empty space) down to the ground.
  function drop(cancel: boolean): void {
    if (phase !== 'drag') return;
    document.documentElement.classList.remove('pet-dragging');
    // Like gravity: the first element at or under the pointer, straight down from the pet's middle.
    const L = host.getBoundingClientRect();
    const fx = L.left + dragX + W / 2, bottom = Math.min(L.bottom, innerHeight);
    let target: HTMLElement | null = null;
    for (let fy = L.top + Math.min(dragPy, dragFeet); !cancel && !target && fy < bottom; fy += 6) {
      for (const el of document.elementsFromPoint(fx, fy)) {
        if (!host.contains(el) || isBackdrop(el)) continue;
        // An icon's inner path stands for the icon's own box.
        const box = el instanceof HTMLElement ? el : el.closest<HTMLElement>('svg')?.parentElement ?? null;
        if (!box || !host.contains(box) || isBackdrop(box)) continue;
        const r = standRect(box); // beside a heading's words is still empty space: it falls on past
        if (r && fx >= r.left && fx <= r.right && fy >= r.top && fy <= r.bottom) { target = box; break; }
      }
    }
    stand = target;
    surfaceAt = -1;
    phase = 'sit';
    const now = performance.now();
    fallTo(dragX, dragFeet, now, measure(now, true)); // measured fresh: the drag may have scrolled things
    next = now + 3000 + Math.random() * 4000;
    kick();
  }
  host.addEventListener('pointerup', () => drop(false), on);
  host.addEventListener('pointercancel', () => drop(true), on);
  addEventListener('keydown', e => { if (e.key === 'Escape') drop(true); }, on);
  return handle;
}

// Home's pet: along the bottom of the start page, and it can be carried onto anything there.
createPet($('#homeLayout'), {
  className: 'home-pets',
  draggable: true,
  blocks: 'h2, h3, p, .home-link, .recent-list > *, .contrib-box, .contrib-years > *, .home-ask, .home-clone:not(.hidden)',
  outside: () => [...document.querySelectorAll('.home-copyright')],
  clip: () => $('#homeLayout').closest('.home-main')?.getBoundingClientRect() ?? null,
  backdrop: '.home-view, .home-welcome, .home-cols, .home-main',
});
