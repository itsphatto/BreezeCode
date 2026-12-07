/* ================= The pet: Home's, and a new chat's on the board ================= */
// A little pet lives on its page: an ASCII crab, or (Settings → Miscellaneous → Home pet) a pixel frog, drawn in the
// contribution graph's rounded squares, that hops along the bottom edge. The crab is only ever on the bottom edge, on
// the top of something, or holding a side wall, never in the open: it walks the bottom, climbs the walls, and jumps
// between walls, things and the bottom. On the bottom it keeps off the page's text and controls. The crab also blows bubbles, waves, looks around, dances, naps and makes up moods of its own,
// and minds the pointer: its eyes follow it, it runs from it or snaps at it up close, comes over when it rests, is
// glad when hovered and jumps when poked. On Home the pet can be picked up and dropped onto anything: it then stands on
// that element's top edge and wanders along it, with a ripple in the page's ASCII water where it lands. The board's
// lone new chat has one too (boardwaves.ts), that can't be carried. It sits still under reduced motion, rests while its page is off screen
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
  // The crab is drawn in characters, coloured R (claws, shell), O (its back), Q (legs) and W (eyes).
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
  // The crab is text, 16 characters wide. Each claw open (\/) or snapped shut (||); eyes o, or - asleep, ^ happy,
  // O startled, > < cross; the legs swap their lean as it steps.
  const crab = (openL: boolean, openR: boolean, el: string, er: string, step: number): string[] => {
    const claw = (open: boolean) => open ? String.raw`(\/)` : '(||)';
    return [
      `${claw(openL)}        ${claw(openR)}`,
      String.raw` \\  (` + `${el},,${er}` + String.raw`)  // `,
      String.raw`  \\(######)//  `,
      step ? String.raw`   \\|    |//   ` : String.raw`   //|    |\\   `,
    ];
  };
  // Hiding: its claws over its eyes.
  const crabHiding = (step: number): string[] => [
    '                ',
    '    (||)(||)    ',
    String.raw`  \\(######)//  `,
    step ? String.raw`   \\|    |//   ` : String.raw`   //|    |\\   `,
  ];
  // How the crab's drawing is nudged: a claw raised (px), its eyes turned (px), the whole crab shuffled and bobbing.
  type Pose = { liftL: number; liftR: number; eyeX: number; eyeY: number; dx: number; bob: number };
  const CELL = 6; // the grid pitch: each cell is a 5px rounded square with a 1px gap (the crab's characters are CELL apart)
  const LINE = 11; // the crab's line height
  const PAD = 12; // room kept between the pet and any text or control, on the ground
  const W = 16 * CELL;

  type Box = { l: number; t: number; r: number; b: number };
  type Measure = { area: Box; blocks: Box[] };
  type Phase = 'sit' | 'crouch' | 'air' | 'land' | 'walk' | 'drag' | 'fly';

  let kind: 'crab' | 'frog' = appState.homePet === 'frog' ? 'frog' : 'crab';
  const height = () => kind === 'frog' ? 14 * CELL : 4 * LINE;
  // Where the pet is: its left edge (host pixels; -1 while it has no spot) and what it stands on (null: the ground).
  let x = -1, stand: HTMLElement | null = null;
  let phase: Phase = 'sit', phaseEnd = 0, from = 0, to = 0, start = 0, dur = 0, arc = 0;
  let fallFrom: number | null = null; // a drop's starting height; null for a hop along the same surface
  let next = 0, look = 0, flashUntil = 0, nextFlash = 0;
  let dragX = 0, dragFeet = 0, dragPy = 0, grabDX = 0, grabDY = 0; // dragPy: the pointer's height, in host pixels
  let drawn: Box | null = null; // where the pet was last drawn, for picking it up
  let dirty: Box | null = null; // what the last draw painted (the pet and its shadow), all the next one clears
  // Besides the bottom and the tops of things, the crab can hold on to a side wall: wall -1 left, 1 right (0: not on one),
  // its middle at height wallY. It never stays in the open: let go there, it falls.
  let wall = 0, wallY = 0;
  type Spot = { kind: 'floor'; x: number } | { kind: 'wall'; side: number; y: number } | { kind: 'el'; el: HTMLElement; side: number };
  // A jump's start and end (middles and turns) and where it lands.
  let J = { x0: 0, y0: 0, r0: 0, x1: 0, y1: 0, r1: 0 }, jumpTo: Spot | null = null;
  // A crab's walk: legs from middle (cx, cy) to middle, each with its turn (0 upright, ±π/2 clinging to the left or
  // right wall) and its span of the walk (ms from its start). Up or down the page it goes by a side wall: across to it,
  // round the corner onto it, a climb in pulls, round the corner back off. floor: a corner's floor line.
  type Leg = { kind: 'walk' | 'turn' | 'climb'; x0: number; y0: number; r0: number; x1: number; y1: number; r1: number; t0: number; t1: number; floor: number };
  let legs: Leg[] = [];
  let then: Spot | null = null; // where the crab jumps to once its walk is done
  let greet = false; // walking over to the pointer: it says hello when it gets there
  let leap = false; // the air phase is a jump (straight there, plus its arc) rather than a fall
  let nextSweat = 0;
  // What the crab is up to while it stays put, and the characters it gives off (bubbles, z's, a !).
  type Act = 'bubbles' | 'dance' | 'wave' | 'look' | 'stretch' | 'sleep' | 'startle' | 'snap' | 'happy' | 'pinch' | 'love'
    | 'hide' | 'dizzy' | 'mood';
  let act: Act | null = null, actStart = 0, actEnd = 0, nextMote = 0, reactAt = 0;
  // A made-up act: a pair of eyes, what the claws and the body do, what it says over its head, and how fast. From these
  // lists that is some 25 eyes × 9 claws × 9 bodies × 35 sayings × 3 speeds, about 200,000 different ones.
  type Feel = 'happy' | 'alarmed' | 'calm';
  type Mood = { eyes: string; claw: number; body: number; says: string; key: string; tempo: number };
  const MOOD_EYES: Record<Feel, string[]> = {
    happy: ['^^', 'uu', 'nn', 'ww', '**', '-o', 'o-', '^-', 'ee', '$$', 'vv'],
    alarmed: ['OO', '00', 'oO', 'Oo', '@@', 'xx', '??', 'TT', '..', '><'],
    calm: ['oo', '..', '--', '==', '~~', 'qp', 'pq', '69', 'vv', '??', 'oO', '-o', 'ee', 'uu'],
  };
  const MOOD_SAYS: Record<Feel, string[]> = {
    happy: ['', '<3', ':)', ':D', 'yay', 'hehe', 'hi', 'o/', String.raw`\o/`, '+1', 'wow', 'la', '~', '*', 'gg'],
    alarmed: ['', '!', '!?', '?!', 'eek', '#$%!', '...', 'hm?', 'oi', '!!'],
    calm: ['', '?', '...', 'hmm', '~', 'eh', 'ok', 'zz', 'yo', 'pew', 'lol', 'meh', 'ah', '.oO'],
  };
  const pick = <T>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
  let mood: Mood | null = null;
  type Mote = { ch: string; key: string; x: number; y: number; vx: number; vy: number; t0: number; life: number; wobble: number };
  let motes: Mote[] = [];
  // The pointer over the page (host pixels) and when it last moved; null once it leaves.
  let ptr: { x: number; y: number } | null = null, ptrAt = performance.now();
  // Thrown, it flies under gravity, spinning, and bounces off the page's edges: its left edge, feet, speed (px/s),
  // spin (rad/s) and turn so far, and how hard it first hit the floor.
  let flyX = 0, flyFeet = 0, vx = 0, vy = 0, spin = 0, turn = 0, flyAt = 0, impact = 0;
  const GRAVITY = 2400; // px/s²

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
  const painted = (el: Element) => {
    const cs = getComputedStyle(el);
    return el.matches('button, input, textarea, img, svg, canvas, video')
      || !/rgba\(0, 0, 0, 0\)|transparent/.test(cs.backgroundColor) || parseFloat(cs.borderTopWidth) > 0;
  };
  function standRect(el: HTMLElement): DOMRect | null {
    let r = el.getBoundingClientRect();
    if (!painted(el)) {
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
  // Off an element the pet is on the bottom edge (or, the crab, on a wall).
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
  function spotOk(px: number, m: Measure, feet = feetY(m)): boolean {
    const [lo, hi] = range(m);
    if (px < lo - .5 || px > hi + .5) return false;
    return !!stand || !m.blocks.some(k => hits(boxAt(px, feet), k));
  }
  const liftAt = (a: number, t: number) => 4 * a * t * (1 - t);
  const HUG = 6; // on a wall the crab goes this much closer to the page's edge than it walks, to hold on to it

  // A move along what it stands on: a hop for the frog (its arc clears the page too), a scuttle for the crab along the
  // bottom or an element, or a climb up or down its wall. `aim` sends it toward a point (the pointer, curious) or
  // running away from it. False when there was nowhere to go.
  function planMove(now: number, m: Measure, aim?: { x: number; y: number; away: boolean }): boolean {
    const A = m.area, hh = height();
    if (kind === 'crab' && wall) {
      const [lo, hi] = wallSpan(A);
      for (let i = 0; i < 20; i++) {
        let y = wallY + (Math.random() < .5 ? -1 : 1) * (40 + Math.random() * 180);
        if (aim) y = aim.away ? wallY + (aim.y < wallY ? 1 : -1) * (80 + Math.random() * 100) : aim.y + (Math.random() - .5) * 60;
        y = Math.round(Math.min(hi, Math.max(lo, y)));
        if (Math.abs(y - wallY) < 20) continue;
        const l = leg('climb', wallX(wall, A), wallY, wallRot(wall), wallX(wall, A), y, wallRot(wall), 0, climbMs(wallY, y, aim?.away));
        if (!clearLeg(l, m)) continue;
        startWalk(now, [l]);
        return true;
      }
      return false;
    }
    const [lo, hi] = range(m);
    if (hi - lo < 20) return false;
    const y0 = feetY(m), cx = x + W / 2;
    for (let i = 0; i < 40; i++) {
      let dist = Math.min(hi - lo, kind === 'frog' ? 60 + Math.random() * 200 : 40 + Math.random() * 230);
      let dest = Math.round(x + (Math.random() < .5 ? -1 : 1) * dist);
      if (aim) dest = Math.round(aim.away ? x + (aim.x < cx ? 1 : -1) * (90 + Math.random() * 120) : aim.x - W / 2 + (Math.random() - .5) * 120);
      dest = Math.round(Math.min(hi, Math.max(lo, dest)));
      dist = Math.abs(dest - x);
      if (dist < 12 || !spotOk(dest, m)) continue;
      if (kind === 'crab') {
        const l = leg('walk', cx, y0 - hh / 2, 0, dest + W / 2, y0 - hh / 2, 0, 0, dist / (aim?.away ? 150 : 45) * 1000);
        if (!stand && !clearLeg(l, m)) continue;
        startWalk(now, [l]);
        return true;
      }
      const a = 26 + dist * .22;
      let ok = true;
      for (let s = 1; s < 16 && ok; s++) {
        const t = s / 16, b = boxAt(x + (dest - x) * t, y0, liftAt(a, t));
        ok = b.t >= A.t && (!!stand || !m.blocks.some(k => hits(b, k)));
      }
      if (!ok) continue;
      from = x; to = dest; arc = a; look = dest < x ? -1 : 1; fallFrom = null;
      phase = 'crouch'; phaseEnd = now + 160; dur = 380 + dist * 1.1;
      return true;
    }
    return false;
  }
  const leg = (kind: Leg['kind'], x0: number, y0: number, r0: number, x1: number, y1: number, r1: number, t0: number, ms: number, floor = 0): Leg =>
    ({ kind, x0, y0, r0, x1, y1, r1, t0, t1: t0 + Math.max(1, ms), floor });
  // A climb's time: up slowly, down a little faster, fleeing faster still.
  const climbMs = (y0: number, y1: number, hurry = false) => Math.abs(y1 - y0) / (hurry ? 90 : y1 < y0 ? 44 : 60) * 1000;
  function startWalk(now: number, way: Leg[]): void {
    legs = way; then = null; greet = false; fallFrom = null;
    phase = 'walk'; start = now; dur = way[way.length - 1].t1; phaseEnd = now + dur;
  }
  // How far the turned crab reaches from its middle, across and up.
  function ext(rot: number): [number, number] {
    const c = Math.abs(Math.cos(rot)), s = Math.abs(Math.sin(rot)), hh = height();
    return [(c * W + s * hh) / 2, (s * W + c * hh) / 2];
  }
  // A side wall (-1 left, 1 right): the line its middle keeps to, its turn there (legs, not claws, to the wall) and how
  // high or low its middle goes on it.
  const wallX = (side: number, A: Box) => side < 0 ? A.l - HUG + height() / 2 : A.r + HUG - height() / 2;
  const wallRot = (side: number) => -side * Math.PI / 2;
  const wallSpan = (A: Box): [number, number] => [A.t + W / 2, A.b - W / 2];
  // Where a leg has the crab at t (0..1): its middle and turn. Round a corner it rears onto the wall (or back off it),
  // keeping inside the wall and above the floor the whole turn.
  function legAt(l: Leg, t: number, A: Box): { cx: number; cy: number; rot: number } {
    if (l.kind === 'turn') t = t * t * (3 - 2 * t);
    let cx = l.x0 + (l.x1 - l.x0) * t, cy = l.y0 + (l.y1 - l.y0) * t;
    const rot = l.r0 + (l.r1 - l.r0) * t;
    if (l.kind === 'turn') {
      const [ex, ey] = ext(rot);
      cx = Math.min(A.r + HUG - ex, Math.max(A.l - HUG + ex, cx)); cy = Math.max(A.t + ey, Math.min(Math.max(l.floor - ey, A.t + ey), cy));
    }
    return { cx, cy, rot };
  }
  // A leg that stays inside the page and off its content.
  function clearLeg(l: Leg, m: Measure): boolean {
    const A = m.area;
    for (let s = 0; s <= 12; s++) {
      const p = legAt(l, s / 12, A), [ex, ey] = ext(p.rot), b = { l: p.cx - ex, t: p.cy - ey, r: p.cx + ex, b: p.cy + ey };
      if (b.l < A.l - HUG - 1 || b.r > A.r + HUG + 1 || b.t < A.t - 1 || b.b > A.b + 1 || m.blocks.some(k => hits(b, k))) return false;
    }
    return true;
  }
  // From the bottom to a side wall: across to the corner, round it onto the wall, and up to height y. Null if blocked.
  function toWall(m: Measure, side: number, y: number): Leg[] | null {
    const A = m.area, hh = height(), f = A.b, wx = side < 0 ? A.l : A.r - W, wc = wallX(side, A), rot = wallRot(side);
    const [lo, hi] = wallSpan(A);
    y = Math.round(Math.min(hi, Math.max(lo, y)));
    const a = leg('walk', x + W / 2, f - hh / 2, 0, wx + W / 2, f - hh / 2, 0, 0, Math.min(8000, Math.abs(x - wx) / 45 * 1000));
    const b = leg('turn', wx + W / 2, f - hh / 2, 0, wc, hi, rot, a.t1, 480, f);
    const c = leg('climb', wc, hi, rot, wc, y, rot, b.t1, climbMs(hi, y));
    return [a, b, c].every(l => clearLeg(l, m)) ? [a, b, c] : null;
  }
  // From the wall it's on down to the bottom, round the corner and along to left edge x1. Null if blocked.
  function offWall(m: Measure, x1: number): Leg[] | null {
    const A = m.area, hh = height(), f = A.b, side = wall, wx = side < 0 ? A.l : A.r - W, wc = wallX(side, A), rot = wallRot(side);
    const hi = wallSpan(A)[1];
    const a = leg('climb', wc, wallY, rot, wc, hi, rot, 0, climbMs(wallY, hi));
    const b = leg('turn', wc, hi, rot, wx + W / 2, f - hh / 2, 0, a.t1, 480, f);
    const c = leg('walk', wx + W / 2, f - hh / 2, 0, x1 + W / 2, f - hh / 2, 0, b.t1, Math.min(8000, Math.abs(x1 - wx) / 45 * 1000));
    return [a, b, c].every(l => clearLeg(l, m)) ? [a, b, c] : null;
  }
  // Where the crab would land on an element: its left edge at the end on that side (-1 left), and the element's box.
  // Null when it isn't there or there's no room on top (the line above it in the way).
  function landing(el: HTMLElement, m: Measure, side: number): { tx: number; s: Box } | null {
    const r = el.isConnected && el.checkVisibility() ? standRect(el) : null, L = host.getBoundingClientRect(), A = m.area;
    if (!r) return null;
    const s = { l: r.left - L.left, t: r.top - L.top, r: r.right - L.left, b: r.bottom - L.top };
    const lo = Math.max(A.l, s.l - W / 2 + 4), hi = Math.min(A.r - W, s.r - W / 2 - 4);
    if (lo > hi || s.t - height() < A.t || s.r - s.l < 30) return null;
    const tx = Math.round(Math.min(hi, Math.max(lo, side < 0 ? s.l + 6 : s.r - W - 6)));
    const room = { l: tx, t: s.t - height() - 4, r: tx + W, b: s.t - 2 };
    for (const o of host.querySelectorAll(opts.blocks)) {
      if (o === el || o.contains(el) || el.contains(o) || !o.checkVisibility()) continue;
      const q = o.getBoundingClientRect();
      if (q.width && hits(room, { l: q.left - L.left, t: q.top - L.top, r: q.right - L.left, b: q.bottom - L.top })) return null;
    }
    return { tx, s };
  }
  // What the crab can jump up onto: the page's things, a box with nothing of its own to stand on (the prompt bar)
  // offering its painted inner box instead. Big things come first more often: the prompt box is its favourite.
  const perches = () => [...host.querySelectorAll<HTMLElement>(opts.blocks)].filter(el => el.checkVisibility())
    .map(el => standRect(el) ? el : [...el.children].find((c): c is HTMLElement => c instanceof HTMLElement && painted(c) && !!standRect(c)))
    .filter((el): el is HTMLElement => !!el && el !== stand)
    .map(el => ({ el, k: Math.random() * Math.sqrt(el.getBoundingClientRect().width) })).sort((a, b) => b.k - a.k).map(p => p.el);
  // The crab's middle and turn at a place: the bottom, a wall, or an element's end. Null when it's no longer there.
  function placeMid(p: Spot, m: Measure): { cx: number; cy: number; rot: number } | null {
    const A = m.area, hh = height();
    if (p.kind === 'floor') return { cx: p.x + W / 2, cy: A.b - hh / 2, rot: 0 };
    if (p.kind === 'wall') { const [lo, hi] = wallSpan(A); return { cx: wallX(p.side, A), cy: Math.min(hi, Math.max(lo, p.y)), rot: wallRot(p.side) }; }
    const land = landing(p.el, m, p.side);
    return land && { cx: land.tx + W / 2, cy: land.s.t - hh / 2, rot: 0 };
  }
  // Where it is now, sitting: its middle and turn.
  function here(m: Measure): { cx: number; cy: number; rot: number } {
    return wall ? { cx: wallX(wall, m.area), cy: wallY, rot: wallRot(wall) } : { cx: x + W / 2, cy: feetY(m) - height() / 2, rot: 0 };
  }
  const REACH = 420; // the farthest across it jumps
  const canLeap = (a: { cx: number; cy: number }, b: { cx: number; cy: number }) => Math.abs(b.cx - a.cx) <= REACH && a.cy - b.cy <= 200;
  // A jump from where it sits to a place: a crouch, then an arc there, turning upright (or side-on, for a wall) on the way.
  function leapTo(now: number, m: Measure, p: Spot): boolean {
    const b = placeMid(p, m);
    if (!b) return false;
    const a = here(m);
    J = { x0: a.cx, y0: a.cy, r0: a.rot, x1: b.cx, y1: b.cy, r1: b.rot };
    jumpTo = p; leap = true; fallFrom = null;
    arc = 14 + Math.max(0, a.cy - b.cy) * .5;
    dur = Math.min(1100, 380 + Math.hypot(b.cx - a.cx, b.cy - a.cy) * .9);
    phase = 'crouch'; phaseEnd = now + 220;
    return true;
  }
  // Lands where a jump went: holding the wall, on the element, or on the bottom.
  function arrive(now: number, m: Measure, p: Spot): void {
    if (p.kind === 'wall') { wall = p.side; wallY = J.y1; stand = null; }
    else { wall = 0; stand = p.kind === 'el' ? p.el : null; surfaceAt = -1; x = Math.round(J.x1 - W / 2); }
    puff(now, m, J.x1 - W / 2, J.y1 + height() / 2);
  }
  // A clear spot along the bottom near left edge px, or -1.
  function floorNear(m: Measure, px: number): number {
    const was = stand, w = wall;
    stand = null; wall = 0;
    const [lo, hi] = range(m);
    let best = -1;
    for (let d = 0; d < hi - lo && best < 0; d += 8) for (const s of [-1, 1]) {
      const p = Math.round(px + s * d);
      if (p >= lo && p <= hi && spotOk(p, m, m.area.b)) { best = p; break; }
    }
    stand = was; wall = w;
    return best;
  }
  // Somewhere else to be: from the bottom up a wall or onto a thing; from a wall along it, down it, or across onto a
  // thing; from a thing down to the bottom, over to a wall or onto another thing. Tries them in a random order.
  function planTravel(now: number, m: Measure): boolean {
    const A = m.area, a = here(m), [lo, hi] = wallSpan(A);
    const sides = Math.random() < .5 ? [-1, 1] : [1, -1];
    // Onto a thing within a jump, at its nearer end.
    const leapToPerch = () => {
      for (const el of perches()) {
        const r = standRect(el)!, L = host.getBoundingClientRect(), side = a.cx < (r.left + r.right) / 2 - L.left ? -1 : 1;
        const p: Spot = { kind: 'el', el, side }, b = placeMid(p, m);
        if (b && canLeap(a, b)) return leapTo(now, m, p);
      }
      return false;
    };
    const tries: (() => boolean)[] = [];
    if (wall) {
      tries.push(() => { // down to the bottom: climbing down, or a jump
        const fx = floorNear(m, wall < 0 ? A.l + 30 + Math.random() * 220 : A.r - W - 30 - Math.random() * 220);
        if (fx < 0) return false;
        const way = Math.random() < .5 ? offWall(m, fx) : null;
        if (way) { startWalk(now, way); return true; }
        return leapTo(now, m, { kind: 'floor', x: fx });
      });
      tries.push(leapToPerch);
    } else if (stand) {
      const s = surface();
      tries.push(() => { // down to the bottom beside it
        if (!s) return false;
        const fx = floorNear(m, a.cx < (s.l + s.r) / 2 ? s.l - W - PAD : s.r + PAD);
        return fx >= 0 && leapTo(now, m, { kind: 'floor', x: fx });
      });
      tries.push(() => { // over to the nearer wall, at about this height
        const side = a.cx < (A.l + A.r) / 2 ? -1 : 1, p: Spot = { kind: 'wall', side, y: Math.min(hi, Math.max(lo, a.cy)) };
        const b = placeMid(p, m)!;
        return Math.abs(b.cx - a.cx) <= REACH && leapTo(now, m, p);
      });
      tries.push(leapToPerch);
    } else {
      tries.push(() => { // up a wall to some height
        for (const side of sides) {
          const way = toWall(m, side, lo + Math.random() * (hi - lo));
          if (way) { startWalk(now, way); then = { kind: 'wall', side, y: way[2].y1 }; return true; }
        }
        return false;
      });
      tries.push(() => { // onto a thing: straight up from beside it when it's low enough, else up a wall and across
        for (const el of perches()) {
          for (const side of sides) {
            const land = landing(el, m, side);
            if (!land) continue;
            if (A.b - land.s.t <= 200) {
              const lx = floorNear(m, side < 0 ? land.s.l - PAD - W - 2 : land.s.r + PAD + 2);
              if (lx < 0) continue;
              const l = leg('walk', x + W / 2, A.b - height() / 2, 0, lx + W / 2, A.b - height() / 2, 0, 0, Math.min(8000, Math.abs(lx - x) / 45 * 1000));
              if (!clearLeg(l, m)) continue;
              startWalk(now, [l]); then = { kind: 'el', el, side }; return true;
            }
            const wc = wallX(side, A), b = { cx: land.tx + W / 2, cy: land.s.t - height() / 2 };
            if (Math.abs(b.cx - wc) > REACH) continue;
            const way = toWall(m, side, b.cy + 20);
            if (!way) continue;
            startWalk(now, way); then = { kind: 'el', el, side }; return true;
          }
        }
        return false;
      });
    }
    for (const t of tries.sort(() => Math.random() - .5)) if (t()) return true;
    return false;
  }
  // A clear spot along the bottom, for the first visit or when the page grew under the pet: the nearest one to nearX
  // when given, else any.
  function place(m: Measure, nearX = -1): void {
    stand = null; wall = 0;
    const [lo, hi] = range(m);
    let bx = -1, bd = Infinity;
    for (let i = 0; i < 300; i++) {
      const px = Math.round(lo + Math.random() * (hi - lo));
      if (!spotOk(px, m, m.area.b)) continue;
      const d = nearX < 0 ? 0 : Math.abs(px - nearX);
      if (d < bd) { bd = d; bx = px; }
      if (nearX < 0) break;
    }
    x = bx;
  }
  // Falls (or settles) from `fromFeet` onto what it now stands on, at left edge `px`.
  function fallTo(px: number, fromFeet: number, now: number, m: Measure): void {
    const [lo, hi] = range(m);
    from = Math.round(px);
    x = to = Math.round(Math.min(hi, Math.max(lo, px)));
    if (calm()) { phase = 'sit'; puff(now, m); return; }
    fallFrom = fromFeet; arc = 0; leap = false;
    phase = 'air'; start = now;
    dur = Math.max(120, Math.sqrt(Math.abs(feetY(m) - fromFeet)) * 32);
    phaseEnd = now + dur;
  }
  // A ripple where the pet's feet land: the same water a click sends across the page (boardwaves.ts listens for this
  // on the host). Pages without waves just see nothing.
  function puff(_now: number, m: Measure, px = x, feet = feetY(m)): void {
    if (still()) return;
    const L = host.getBoundingClientRect();
    host.dispatchEvent(new CustomEvent('pet-land', { detail: { x: L.left + px + W / 2, y: L.top + feet } }));
  }

  const CLIMB = 240; // ms per climbing reach
  // Where the crab is on its walk now: its middle, turn and leg. A climb goes in pulls: each reach hauls it up (or lets
  // it down) early in the step, then it holds on; going up it now and then slips a little and hauls itself back.
  function legPose(now: number, A: Box): { cx: number; cy: number; rot: number; leg: Leg } {
    const el = now - start, l = legs.find(k => el < k.t1) ?? legs[legs.length - 1];
    let t = Math.min(1, Math.max(0, (el - l.t0) / (l.t1 - l.t0))), slip = 0;
    if (l.kind === 'climb') {
      const e = Math.max(0, el - l.t0), k = Math.floor(e / CLIMB), f = Math.min(1, (e % CLIMB) / CLIMB / .55);
      t = Math.min(1, (k + 1 - (1 - f) ** 2) * CLIMB / (l.t1 - l.t0));
      if (l.y1 < l.y0 && t < 1 && k >= 2 && k % 9 === 4) slip = 6 * (1 - (e % CLIMB) / CLIMB) ** 2;
    }
    const p = legAt(l, t, A);
    return { cx: p.cx, cy: p.cy + slip, rot: p.rot, leg: l };
  }
  // Where the pet is now: its left edge, feet, height off them and turn (the box it is turned about the middle of).
  function pose(now: number, m: Measure): { px: number; feet: number; lift: number; rot: number; leg?: Leg } {
    if (phase === 'drag') return { px: dragX, feet: dragFeet, lift: 0, rot: 0 };
    if (phase === 'fly') return { px: flyX, feet: flyFeet, lift: 0, rot: turn };
    if (phase === 'walk' && legs.length && kind === 'crab') {
      const p = legPose(now, m.area);
      // Along an element it keeps to the element's top, wherever that has got to.
      return { px: p.cx - W / 2, feet: stand ? feetY(m) : p.cy + height() / 2, lift: 0, rot: p.rot, leg: p.leg };
    }
    const hh = height();
    if (phase === 'crouch' && kind === 'crab' && leap) return { px: J.x0 - W / 2, feet: J.y0 + hh / 2, lift: 0, rot: J.r0 };
    if (phase === 'air' && leap) {
      // A jump goes straight there with its arc on top, turning upright (or side-on) on the way; the top edge holds it.
      const t = Math.min(1, (now - start) / dur), rot = J.r0 + (J.r1 - J.r0) * t, ey = ext(rot)[1];
      const cy = Math.max(m.area.t + ey, J.y0 + (J.y1 - J.y0) * t - liftAt(arc, t));
      return { px: J.x0 + (J.x1 - J.x0) * t - W / 2, feet: cy + hh / 2, lift: 0, rot };
    }
    if (phase === 'air') {
      const t = Math.min(1, (now - start) / dur), y1 = feetY(m);
      // A fall drops, faster and faster.
      const feet = fallFrom === null ? y1 : fallFrom + (y1 - fallFrom) * t * t;
      // A hop near the top edge stops at it: the walls hold above as well.
      return { px: from + (to - from) * t, feet, lift: Math.max(0, Math.min(liftAt(arc, t), feet - height() - m.area.t)), rot: 0 };
    }
    if (wall && kind === 'crab') return { px: wallX(wall, m.area) - W / 2, feet: wallY + hh / 2, lift: 0, rot: wallRot(wall) };
    return { px: x, feet: feetY(m), lift: 0, rot: 0 };
  }
  function paint(rows: string[], left: number, bottom: number, fx?: Pose): void {
    const top = Math.round(bottom) - rows.length * CELL;
    // The crab (text) goes by device pixels, so it glides; the frog's squares stay on whole pixels.
    const dp = devicePixelRatio || 1, snap = (v: number) => Math.round(v * dp) / dp;
    left = kind === 'crab' ? snap(left) : Math.round(left);
    // On the light page the eye whites (#e6edf3) disappear, leaving the pupils floating: they go to a soft grey that
    // shows, and the pale shell cells deepen a step so the body doesn't wash out.
    const root = document.documentElement;
    const light = root.dataset.theme === 'light';
    // On the light page and over a glass or picture backdrop the 1px gaps between cells show the page through as white
    // lines, so the cells meet there and the pet reads as one solid shape.
    const solid = light || root.hasAttribute('data-backdrop');
    if (kind === 'crab') {
      const top = snap(bottom) - rows.length * LINE;
      rows.forEach((row, r) => {
        for (let c = 0; c < row.length; c++) {
          const ch = row[c];
          if (ch === ' ') continue;
          const eye = r === 1 && (c === 6 || c === 9) && !'|()'.includes(ch);
          const key = eye ? 'W' : ch === '#' ? 'O' : r === rows.length - 1 ? 'Q' : 'R';
          let px = left + c * CELL + CELL / 2, py = top + r * LINE + LINE / 2;
          if (fx && eye) { px += fx.eyeX; py += fx.eyeY; }
          if (fx && r === 0) py -= c < 8 ? fx.liftL : fx.liftR;
          ctx!.fillStyle = light ? LIGHT_COLORS[key] ?? COLORS[key] : COLORS[key];
          ctx!.fillText(ch, px, py);
        }
      });
      return;
    }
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
    // Only where the pet was: the canvas spans the page, and repainting all of it every step is what cost.
    if (dirty) ctx!.clearRect(dirty.l - 3, dirty.t - 3, dirty.r - dirty.l + 6, dirty.b - dirty.t + 6);
    drawn = dirty = null;
    if (x < 0 && phase !== 'drag') return;
    const { px, feet, lift, rot, leg: wl } = pose(now, m);
    if (phase === 'air' && arc > 0 && kind === 'frog') {
      // The shadow stays on the ground under the frog, smaller the higher it flies.
      ctx!.fillStyle = 'rgba(0, 0, 0, .28)';
      ctx!.beginPath(); ctx!.ellipse(px + W / 2, feet - 2, W * .38 * (1 - lift / (arc * 2 + 1)), 4, 0, 0, Math.PI * 2); ctx!.fill();
      dirty = { l: px, t: feet - 6, r: px + W, b: feet + 2 };
    }
    let rows: string[];
    let fx: Pose | undefined;
    if (kind === 'frog') {
      const body = phase === 'crouch' || phase === 'land' ? FROG.crouch : phase === 'air' || phase === 'drag' ? FROG.air : FROG.sit;
      rows = [...frogHead(look, now < flashUntil), ...body];
    } else {
      fx = { liftL: 0, liftR: 0, eyeX: 0, eyeY: 0, dx: 0, bob: 0 };
      const t = now - actStart, beat = (ms: number) => Math.floor(t / ms) % 2;
      // Picked up, it waves its legs and snaps its claws, wide-eyed.
      let step = phase === 'drag' ? Math.floor(now / 90) % 2 : phase === 'walk' ? Math.floor((now - start) / 110) % 2 : phase === 'air' ? 1 : 0;
      let openL = !(now < flashUntil || (phase === 'drag' && Math.floor(now / 180) % 2 === 0)), openR = openL;
      let el = phase === 'drag' || phase === 'air' || phase === 'fly' ? 'O' : 'o', er = el;
      if (phase === 'fly') { step = Math.floor(now / 70) % 2; openL = step === 0; openR = !openL; }
      // On the wall it is turned side-on, legs to the wall: up and down the page are along its own left and right.
      const climb = wl?.kind === 'climb' ? Math.sign(wl.y1 - wl.y0) : 0, ahead = climb * (rot > 0 ? 1 : -1) * 1.5;
      if (climb < 0) {
        // Climbing up: claws reach out in turn, the reaching one open, legs scrabbling, eyes on the way up, sweating it.
        const k = Math.floor((now - start) / CLIMB) % 2;
        step = k; fx.liftL = k ? 7 : 0; fx.liftR = k ? 0 : 7; openL = k === 1; openR = !openL; fx.dx = k ? 1 : -1; fx.eyeX = ahead;
      } else if (climb > 0) {
        // Climbing down: claws shut, braced in turn, legs feeling for the next hold, eyes on the way down.
        const k = Math.floor((now - start) / CLIMB) % 2;
        step = k; openL = openR = false; fx.liftL = k ? 2 : 0; fx.liftR = k ? 0 : 2; fx.bob = k ? 1 : 0; fx.eyeX = ahead;
      } else if (wl?.kind === 'turn') {
        // Rearing round the corner: claws up and reaching for the wall (or the floor).
        openL = openR = true; fx.liftL = fx.liftR = 4; step = Math.floor((now - start) / 80) % 2;
      } else if (phase === 'crouch') {
        // Crouched to jump: claws drawn in, eyes on where it's going.
        openL = openR = false; fx.liftL = fx.liftR = -3; fx.eyeY = 1; fx.eyeX = to < x ? -1.5 : to > x ? 1.5 : 0;
      } else if (phase === 'air' && leap) { fx.liftL = fx.liftR = 5; openL = openR = true; }
      if (act === 'sleep') { el = er = '-'; openL = openR = false; }
      else if (act === 'dizzy') { el = er = '@'; openL = openR = false; fx.dx = beat(180) ? 1 : -1; }
      else if (act === 'pinch') { el = '>'; er = '<'; openL = openR = beat(70) === 0; fx.liftL = fx.liftR = 2; }
      else if (act === 'love') { el = er = '^'; openL = openR = false; fx.bob = beat(300); }
      else if (act === 'stretch') { el = er = t < 1400 ? '-' : 'o'; openL = openR = true; fx.liftL = fx.liftR = Math.round(Math.min(5, t / 120, (actEnd - now) / 120)); }
      else if (act === 'hide') { el = er = '.'; }
      else if (act === 'startle') { el = er = 'O'; fx.bob = t < 120 ? 3 : 0; }
      else if (act === 'happy') { el = er = '^'; openL = openR = beat(160) === 0; }
      else if (act === 'snap') { el = '>'; er = '<'; openL = beat(90) === 0; openR = !openL; }
      else if (act === 'wave') { el = er = '^'; fx.liftR = beat(220) ? 4 : 1; openR = beat(220) === 0; }
      else if (act === 'dance') { el = er = '^'; step = beat(150); openL = step === 0; openR = !openL; fx.dx = step ? 2 : -2; fx.bob = beat(75); }
      else if (act === 'look') fx.eyeX = t < 800 ? -1.5 : t < 1600 ? 1.5 : 0;
      else if (act === 'mood' && mood) {
        const b = (ms: number) => beat(ms * mood!.tempo), w = t / (300 * mood.tempo);
        el = mood.eyes[0]; er = mood.eyes[1];
        switch (mood.claw) {
          case 0: openL = openR = true; break; // open, still
          case 1: openL = openR = false; break; // shut, still
          case 2: openL = b(120) === 0; openR = !openL; break; // snapping in turn
          case 3: openL = openR = b(110) === 0; break; // both at once
          case 4: fx.liftL = b(220) ? 5 : 1; openL = b(220) === 0; break; // waving the left
          case 5: fx.liftR = b(220) ? 5 : 1; openR = b(220) === 0; break; // waving the right
          case 6: fx.liftL = fx.liftR = 5; openL = openR = true; break; // both up
          case 7: fx.liftL = b(60) ? 2 : 0; fx.liftR = 2 - fx.liftL; break; // drumming
          default: fx.liftL = fx.liftR = Math.round(3 + 3 * Math.sin(w * 2)); openL = openR = Math.sin(w * 2) > 0; // up and down
        }
        switch (mood.body) {
          case 1: fx.bob = b(200); break; // bobbing
          case 2: fx.dx = Math.round(Math.sin(w) * 2); break; // swaying
          case 3: step = b(130); fx.dx = step ? 1 : -1; break; // shuffling
          case 4: fx.dx = b(50) ? 1 : -1; break; // wiggling
          case 5: fx.bob = Math.round(Math.abs(Math.sin(w * 1.5)) * 4); break; // bouncing
          case 6: fx.dx = ptr ? Math.sign(ptr.x - (px + W / 2)) * 2 : 2; break; // leaning in
          case 7: fx.dx = b(40) ? 1 : -1; fx.bob = b(70); break; // shivering
          case 8: fx.bob = 2; step = b(90); break; // on tiptoe
        }
      }
      // Its eyes follow the pointer while it is near and nothing else is turning them.
      const e = act === 'look' || act === 'sleep' || act === 'dizzy' || climb || rot || phase === 'crouch' ? null : eyesToward(px, feet - lift);
      if (e) { fx.eyeX = e[0]; fx.eyeY = e[1]; }
      // Hiding, its claws cover its eyes; near the end it peeks.
      rows = act === 'hide' && actEnd - now > 450 ? crabHiding(step) : crab(openL, openR, el, er, step);
    }
    const left = px + (fx?.dx ?? 0);
    const base = feet - lift - (fx?.bob ?? 0);
    if (rot) {
      // Spinning through the air, or side-on on a wall: turned about its middle, the box it's caught in turned with it.
      const cx = left + W / 2, cy = base - height() / 2, [ex, ey] = ext(rot);
      ctx!.save(); ctx!.translate(cx, cy); ctx!.rotate(rot); ctx!.translate(-cx, -cy);
      paint(rows, left, base, fx);
      ctx!.restore();
      drawn = { l: cx - ex - 8, t: cy - ey - 8, r: cx + ex + 8, b: cy + ey + 8 };
    } else {
      paint(rows, left, base, fx);
      drawn = { l: left, t: base - height() - (fx ? Math.max(fx.liftL, fx.liftR) : 0), r: left + W, b: base };
    }
    dirty = dirty ? { l: Math.min(dirty.l, drawn.l), t: Math.min(dirty.t, drawn.t), r: Math.max(dirty.r, drawn.r), b: Math.max(dirty.b, drawn.b) } : drawn;
    if (motes.length) paintMotes(now);
  }
  // Where the eyes turn (px) to look at the pointer, or null when it's away or gone.
  function eyesToward(px: number, feet: number): [number, number] | null {
    if (!ptr) return null;
    const dx = ptr.x - (px + W / 2), dy = ptr.y - (feet - height() / 2), d = Math.hypot(dx, dy);
    return d > 320 || d < 1 ? null : [Math.round(dx / d * 3) / 2, Math.round(dy / d * 2) / 2];
  }
  // The characters the crab gives off, rising and fading: bubbles, z's while it sleeps, a ! when startled.
  function mote(ch: string, key: string, mx: number, my: number, vx: number, vy: number, life: number, wobble = 0): void {
    motes.push({ ch, key, x: mx, y: my, vx, vy, t0: performance.now(), life, wobble });
  }
  function paintMotes(now: number): void {
    const light = document.documentElement.dataset.theme === 'light';
    motes = motes.filter(k => now - k.t0 < k.life);
    for (const k of motes) {
      const age = now - k.t0, s = age / 1000;
      const mx = k.x + k.vx * s + Math.sin(age / 180) * k.wobble, my = k.y + k.vy * s;
      ctx!.globalAlpha = Math.min(1, 3 * (1 - age / k.life));
      ctx!.fillStyle = light ? LIGHT_COLORS[k.key] ?? COLORS[k.key] : COLORS[k.key];
      ctx!.fillText(k.ch, mx, my);
      const b = { l: mx - 6, t: my - 8, r: mx + 6, b: my + 8 };
      dirty = dirty ? { l: Math.min(dirty.l, b.l), t: Math.min(dirty.t, b.t), r: Math.max(dirty.r, b.r), b: Math.max(dirty.b, b.b) } : b;
    }
    ctx!.globalAlpha = 1;
  }
  function startAct(a: Act, now: number, ms: number): void {
    act = a; actStart = now; actEnd = now + ms; nextMote = now;
  }
  // A made-up act for how it feels, optionally with what it says.
  function startMood(feel: Feel, now: number, ms = 1600 + Math.random() * 1600, says?: string): void {
    mood = { eyes: pick(MOOD_EYES[feel]), claw: Math.floor(Math.random() * 9), body: Math.floor(Math.random() * 9),
      says: says ?? pick(MOOD_SAYS[feel]), key: feel === 'happy' ? 'O' : feel === 'alarmed' ? 'R' : 'W', tempo: pick([.7, 1, 1.5]) };
    startAct('mood', now, ms);
  }
  // While an act runs, the characters it gives off, from the crab's mouth or over its head.
  function emit(now: number): void {
    if (!act || now < nextMote || x < 0 || !drawn) return;
    const mouthX = drawn.l + 7.5 * CELL, mouthY = drawn.b - 2.5 * LINE;
    if (act === 'bubbles') {
      mote('oO.o'[Math.floor(Math.random() * 4)], 'W', mouthX + (Math.random() - .5) * 6, mouthY - 6, (Math.random() - .5) * 8, -24 - Math.random() * 10, 1700, 2);
      nextMote = now + 220 + Math.random() * 200;
    } else if (act === 'sleep') {
      mote(Math.random() < .5 ? 'z' : 'Z', 'W', drawn.r - 2 * CELL, drawn.t - 2, 7, -11, 2400, 1.5);
      nextMote = now + 1300;
    } else if (act === 'dizzy') {
      // Stars round its head.
      const a = (now - actStart) / 160;
      mote(Math.random() < .5 ? '*' : '+', 'O', drawn.l + W / 2 + Math.cos(a) * 22, drawn.t - 8 + Math.sin(a) * 4, -Math.sin(a) * 30, Math.cos(a) * 6, 420);
      nextMote = now + 90;
    } else if (act === 'love') {
      mote('<3', 'R', drawn.l + W / 2 + (Math.random() - .5) * 30, drawn.t - 4, (Math.random() - .5) * 10, -26, 1300, 1.5);
      nextMote = now + 380;
    } else if (act === 'pinch') {
      mote('snip!', 'R', drawn.l + (Math.random() < .5 ? 2 : 14) * CELL, drawn.t - 6, 0, -20, 750);
      nextMote = now + 520;
    } else if (act === 'dance') {
      mote('*', 'O', drawn.l + Math.random() * W, drawn.t - 2 - Math.random() * 6, 0, -14, 700);
      nextMote = now + 300;
    } else if (act === 'mood' && mood?.says) {
      mote(mood.says, mood.key, drawn.l + W / 2 + (Math.random() - .5) * 20, drawn.t - 6, (Math.random() - .5) * 8, -20, 1100, 1);
      nextMote = now + 1000 * mood.tempo;
    } else nextMote = Infinity;
  }
  // What it does when it has been still a while: comes over to a resting pointer, wanders, blows bubbles, waves,
  // looks around, dances, or (nobody about for a while) falls asleep.
  function idle(now: number, m: Measure): void {
    if (kind !== 'crab') { planMove(now, m); return; }
    if (ptr && now - ptrAt > 1200 && Math.random() < .6 && planMove(now, m, { ...ptr, away: false })) { greet = true; return; }
    if (now - ptrAt > 25000 && Math.random() < .4) { startAct('sleep', now, 90000); return; }
    const r = Math.random();
    // Now and then it goes somewhere else: up a wall, onto something, or back down.
    if (r < .3 && planTravel(now, m)) return;
    if (r < .52 && planMove(now, m)) return;
    if (r < .75) { const f = Math.random(); startMood(f < .6 ? 'calm' : f < .9 ? 'happy' : 'alarmed', now); return; }
    startAct(r < .64 ? 'bubbles' : r < .74 ? 'wave' : r < .83 ? 'look' : r < .91 ? 'stretch' : 'dance', now, r < .64 ? 2600 : r < .83 || r >= .91 ? 2000 : 2600);
  }

  let timer: TimeoutId | undefined, raf = 0, running = false, cw = 0, ch = 0, dead = false, checkedAt = 0, seen = false;
  function fit(): void {
    const dpr = devicePixelRatio || 1;
    if (canvas.clientWidth === cw && canvas.clientHeight === ch && canvas.width === Math.round(cw * dpr)) return;
    cw = canvas.clientWidth; ch = canvas.clientHeight;
    dirty = null; // resizing cleared it
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    // Set once per size (a resize resets them): setting the font makes the page work out styles, and every frame added up.
    ctx!.font = 'bold 11px ui-monospace, Consolas, monospace';
    ctx!.textAlign = 'center'; ctx!.textBaseline = 'middle';
  }

  function run(): void {
    timer = undefined; raf = 0;
    const now = performance.now();
    // Whether it's seen and the canvas's size are read a few times a second, not every frame: each read can make the page
    // work out its styles and layout.
    if (now - checkedAt > 250) {
      checkedAt = now; seen = !dead && shown();
      if (seen) fit();
    }
    if (dead || !seen) { running = false; return; }
    const m = measure(now);
    const quiet = calm();
    if (phase === 'sit') {
      if (wall) { const [lo, hi] = wallSpan(m.area); wallY = Math.min(hi, Math.max(lo, wallY)); } // the page resized
      // What it stands on may have gone (the clone bar closed, a list redrawn): it drops to the ground.
      if (!wall && stand && !surface()) {
        const was = x < 0 ? m.area.b : drawn?.b ?? m.area.b;
        stand = null;
        fallTo(x, was, now, m);
      } else if (!wall && (x < 0 || !spotOk(x, m))) {
        // The page moved under it (a resize, a scroll): along an element it shifts over; on the ground it finds room.
        if (stand) { const [lo, hi] = range(m); x = Math.min(hi, Math.max(lo, x)); }
        else if (x < 0 || kind !== 'crab' || quiet) place(m, x < 0 ? -1 : x);
        else if (!act) walkClear(now, m); // landed on something (a throw, a drop): it walks off it once it's itself again
      } else if (!quiet && now >= next) {
        if (!act) idle(now, m); // asleep, it stays put until something wakes it
        next = now + 2500 + Math.random() * 5000;
      }
    }
    if (phase === 'fly') fly(now, m);
    if (phase !== 'sit' && phase !== 'drag' && phase !== 'fly' && now >= phaseEnd) {
      if (phase === 'crouch') { phase = 'air'; start = now; phaseEnd = now + dur; }
      else if (phase === 'air') {
        if (leap && jumpTo) { arrive(now, m, jumpTo); jumpTo = null; }
        else { x = to; if (fallFrom !== null) puff(now, m); }
        // Up on top after a jump, it's sometimes rather pleased with itself.
        if (leap && stand && !act && Math.random() < .5) startMood('happy', now, 1400);
        fallFrom = null; leap = false;
        phase = kind === 'frog' ? 'land' : 'sit'; phaseEnd = now + 120;
      } else {
        if (phase === 'walk' && legs.length) {
          // A walk ending in a climb leaves it holding the wall; else it's on the bottom or along its element.
          const e = legs[legs.length - 1];
          if (e.kind === 'climb') { wall = e.r1 > 0 ? -1 : 1; wallY = e.y1; }
          else { wall = 0; x = Math.round(e.x1 - W / 2); }
        }
        phase = 'sit';
        const p = then;
        then = null;
        if (p && p.kind !== 'wall') leapTo(now, m, p);
        else if (greet && ptr && !quiet) startMood('happy', now, 1800, pick(['hi', 'o/', 'yo', 'hey', 'hello', ':)']));
        greet = false;
      }
    }
    if (act && (now >= actEnd || phase === 'walk' || phase === 'drag')) {
      // Hovered a while, it either pinches the pointer or shows it some love.
      const held = act === 'happy' && now >= actEnd && phase === 'sit' && ptr && drawn
        && ptr.x >= drawn.l && ptr.x <= drawn.r && ptr.y >= drawn.t && ptr.y <= drawn.b;
      const r = Math.random();
      if (held && r < .66) startAct(r < .33 ? 'pinch' : 'love', now, 1600);
      else if (held) startMood('happy', now, 1800);
      else act = null;
    }
    if (!quiet) emit(now);
    // Climbing up, it sweats with the effort, out from the wall.
    if (!quiet && phase === 'walk' && drawn && legs.length && now >= nextSweat) {
      const p = legPose(now, m.area);
      if (p.leg.kind === 'climb' && p.leg.y1 < p.leg.y0) {
        const out = p.rot > 0 ? 1 : -1;
        mote("'", 'W', p.cx + out * (height() / 2 + 4), p.cy - 10 + Math.random() * 20, out * 14, 30, 650);
      }
      nextSweat = now + 420 + Math.random() * 300;
    }
    if (phase === 'sit' && !quiet && now >= nextFlash) {
      flashUntil = now + (kind === 'frog' ? 140 : 260);
      nextFlash = now + 2000 + Math.random() * 4500;
      if (kind === 'frog' && Math.random() < .4) look = Math.floor(Math.random() * 3) - 1;
    }
    draw(now, m);
    if (phase === 'drag') return; // the pointer drives it until it is let go
    if (quiet) { running = false; return; } // the watcher below checks the spot now and then
    // Jumping and flying it draws every frame. Walking, climbing and acting go at 30 a second, since each frame costs the
    // whole page a pass; asleep, its slow z's drift by at 15.
    if (phase === 'air' || phase === 'fly' || phase === 'crouch') { raf = requestAnimationFrame(run); return; }
    if (phase !== 'sit' && phase !== 'land' || (act && act !== 'sleep') || (motes.length && act !== 'sleep')) { timer = setTimeout(run, 33); return; }
    if (act || motes.length) { timer = setTimeout(run, 66); return; }
    const wake = Math.min(phase === 'sit' ? Math.min(next, nextFlash) : phaseEnd, now < flashUntil ? flashUntil : Infinity);
    timer = setTimeout(run, Math.max(16, Math.min(1000, wake - now)));
  }
  // One frame of a throw: gravity, the page's edges to bounce off, a bounce or two on the floor, then it lands.
  function fly(now: number, m: Measure): void {
    const dt = Math.min(.04, (now - flyAt) / 1000), A = m.area, hh = height();
    flyAt = now;
    vy += GRAVITY * dt; flyX += vx * dt; flyFeet += vy * dt; turn += spin * dt;
    // The walls take the spinning crab as it is turned: half its turned width and height out from its middle.
    const c = Math.abs(Math.cos(turn)), s = Math.abs(Math.sin(turn));
    const ex = c * W / 2 + s * hh / 2 - W / 2, ey = s * W / 2 + c * hh / 2 - hh / 2; // how far the turn reaches past its box
    if (flyX - ex < A.l) { flyX = A.l + ex; vx = Math.abs(vx) * .55; spin *= -.6; }
    else if (flyX + W + ex > A.r) { flyX = A.r - W - ex; vx = -Math.abs(vx) * .55; spin *= -.6; }
    if (flyFeet - hh - ey < A.t) { flyFeet = A.t + hh + ey; vy = Math.abs(vy) * .4; }
    if (flyFeet + ey < A.b) return;
    flyFeet = A.b - ey;
    impact = Math.max(impact, vy);
    puff(now, m, flyX, A.b);
    if (vy > 650) { vy = -vy * .38; vx *= .6; spin *= .5; return; } // bounces
    // Down: upright on the floor where it fell, dizzy if it hit hard.
    phase = 'sit'; stand = null; turn = 0;
    x = Math.round(Math.min(A.r - W, Math.max(A.l, flyX))); wall = 0; // upright again, still inside the walls
    if (impact > 1300) startAct('dizzy', now, 2200);
    next = now + 2500 + Math.random() * 3000;
  }
  // Off a clear spot (dropped or thrown onto the page's content): it walks to the nearest clear one.
  function walkClear(now: number, m: Measure): void {
    const x0 = x, y0 = feetY(m) - height() / 2;
    place(m, x0);
    const x1 = x;
    x = x0;
    if (x1 < 0) return;
    startWalk(now, [leg('walk', x0 + W / 2, y0, 0, x1 + W / 2, y0, 0, 0, Math.max(200, Math.abs(x1 - x0) / 80 * 1000))]);
  }
  // Runs the pet now, whatever it was waiting on.
  function kick(): void {
    clearTimeout(timer); cancelAnimationFrame(raf);
    running = true; checkedAt = 0; // looked at afresh
    run();
  }
  // Starts the pet whenever its page comes up; it stops itself when the page goes.
  const stopWatch = decorInterval(() => { if (!running && shown()) kick(); }, 500, 2000);
  // The page scrolling carries the canvas with it, and with the pet's last drawing: drawn again at once (measured
  // fresh), it stays on the bottom, its wall or its thing instead of hanging in the air until its next step.
  let scrollFrame = 0;
  addEventListener('scroll', e => {
    if (scrollFrame || phase === 'drag' || !(e.target instanceof Node) || !e.target.contains(host)) return;
    scrollFrame = requestAnimationFrame(() => { scrollFrame = 0; measuredAt = 0; if (running && phase !== 'drag') kick(); });
  }, { capture: true, passive: true, signal: abort.signal });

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
      if (phase !== 'drag') { if (phase === 'fly') x = Math.round(flyX); phase = 'sit'; fallFrom = null; turn = 0; }
      act = null; motes = []; leap = false; jumpTo = then = null;
      if (kind === 'frog') wall = 0;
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

  /* ----- The pointer: the crab watches it, runs from it or snaps at it, wakes for it, comes over when it rests ----- */
  function react(a: Act, now: number): void {
    startAct(a, now, a === 'startle' ? 700 : a === 'happy' ? 1400 : a === 'hide' ? 1600 : 1000);
    reactAt = now;
    if (a === 'startle' && drawn) mote('!', 'R', drawn.l + W / 2, drawn.t - 6, 0, -18, 800);
    kick();
  }
  let eyeFrame = 0, eyeKey = '';
  host.addEventListener('pointermove', e => {
    if (kind !== 'crab' || phase === 'drag' || calm() || !drawn) return;
    const L = host.getBoundingClientRect(), now = performance.now();
    const was = ptr, wasAt = ptrAt;
    ptr = { x: e.clientX - L.left, y: e.clientY - L.top }; ptrAt = now;
    const d = Math.hypot(ptr.x - (drawn.l + drawn.r) / 2, ptr.y - (drawn.t + drawn.b) / 2);
    const over = ptr.x >= drawn.l && ptr.x <= drawn.r && ptr.y >= drawn.t && ptr.y <= drawn.b;
    const speed = was && now > wasAt ? Math.hypot(ptr.x - was.x, ptr.y - was.y) / (now - wasAt) : 0; // px/ms
    if (phase === 'sit' && now - reactAt > 1500) {
      if (act === 'sleep') { if (d < 170) { react('startle', now); return; } }
      else if (over) {
        if (act !== 'happy' && act !== 'pinch' && act !== 'love' && act !== 'mood') {
          if (Math.random() < .5) react('happy', now); else { startMood('happy', now, 1400); reactAt = now; kick(); }
          return;
        }
      }
      // The pointer rushing right past: it hides behind its claws.
      else if (d < 150 && speed > 2.2) { react('hide', now); return; }
      else if (d < 80) {
        // Too close: mostly it scuttles off; cornered, or feeling brave, it snaps at the pointer.
        const r = Math.random();
        if (r < .5 && planMove(now, measure(now), { ...ptr, away: true })) {
          reactAt = now; act = null;
          mote(pick(['!', '!!', 'eek', '?!']), 'R', drawn.l + W / 2, drawn.t - 6, 0, -18, 700);
          kick();
        } else if (r < .75) { startMood('alarmed', now, 1200); reactAt = now; kick(); }
        else react('snap', now);
        return;
      }
    }
    // Its eyes follow: redrawn only when they would turn, at most once a frame, and walking redraws anyway.
    const k = String(eyesToward(drawn.l, drawn.b));
    if (k !== eyeKey && phase === 'sit' && act !== 'sleep' && !eyeFrame) {
      eyeKey = k;
      eyeFrame = requestAnimationFrame(() => { eyeFrame = 0; if (phase === 'sit') { const t = performance.now(); draw(t, measure(t)); } });
    }
  }, on);
  host.addEventListener('pointerleave', () => { ptr = null; }, on);
  // A click close by (the water's ripple running at it) makes it jump.
  host.addEventListener('pointerdown', e => {
    if (kind !== 'crab' || phase !== 'sit' || calm() || !drawn || act === 'sleep') return;
    const L = host.getBoundingClientRect(), lx = e.clientX - L.left, ly = e.clientY - L.top;
    const d = Math.hypot(lx - (drawn.l + drawn.r) / 2, ly - (drawn.t + drawn.b) / 2);
    if (d < 40 || d > 170) return; // on it is a grab or a poke
    const now = performance.now();
    if (!wall) { from = to = x; fallFrom = null; arc = 10; phase = 'air'; start = now; dur = 300; phaseEnd = now + dur; } // on a wall it just flinches
    react('startle', now);
  }, { passive: true, signal: abort.signal });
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
    downX = e.clientX; downY = e.clientY; moved = false; trail = []; shakes = []; lastDir = 0;
    phase = 'drag'; fallFrom = null; then = jumpTo = null; greet = false; leap = false;
    heldWall = wall; wall = 0; // carried, it's upright in the hand
    document.documentElement.classList.remove('pet-grab');
    document.documentElement.classList.add('pet-dragging');
    kick();
  }, { capture: true, signal: abort.signal });
  let dragFrame = 0, downX = 0, downY = 0, moved = false, heldWall = 0;
  // The last moments of a carry (to throw it at that speed), and when it was last shaken side to side.
  let trail: { t: number; x: number; y: number }[] = [], shakes: number[] = [], pokes: number[] = [], lastDir = 0;
  host.addEventListener('pointermove', e => {
    if (phase !== 'drag') return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) moved = true;
    const t = performance.now(), prevPt = trail[trail.length - 1];
    // The page's edges are walls: carried past one, the pet stays pressed against it rather than leaving the page.
    const { lx, ly } = local(e), A = measure(t).area;
    dragX = Math.min(A.r - W, Math.max(A.l, lx - grabDX));
    dragFeet = Math.min(A.b, Math.max(A.t + height(), ly + grabDY));
    dragPy = ly;
    // Speed and shaking go by where the pet is, so flinging it into a wall doesn't throw it.
    trail.push({ t, x: dragX, y: dragFeet });
    while (trail.length > 2 && t - trail[0].t > 90) trail.shift();
    if (prevPt && Math.abs(dragX - prevPt.x) > 6) {
      const dir = Math.sign(dragX - prevPt.x);
      if (lastDir && dir !== lastDir) shakes.push(t);
      lastDir = dir;
    }
    if (!dragFrame) dragFrame = requestAnimationFrame(() => { dragFrame = 0; const now = performance.now(); draw(now, measure(now)); });
  }, on);
  // Containers the pet can't stand on: dropped over one of these, it falls to the ground instead.
  const isBackdrop = (el: Element) => el === host || el.matches('canvas') || (!!opts.backdrop && el.matches(opts.backdrop));
  // Let go: onto the element under its feet, or (cancelled, or over empty space) down to the ground.
  function drop(cancel: boolean): void {
    if (phase !== 'drag') return;
    document.documentElement.classList.remove('pet-dragging');
    if (!moved && !cancel && kind === 'crab') {
      // A click, not a carry: poked, it jumps where it stands with a startled ! and a ripple.
      const now = performance.now(), m = measure(now);
      // On a wall it hangs on and only flinches.
      if (heldWall) { wall = heldWall; phase = 'sit'; }
      else { from = to = x; fallFrom = null; arc = 14; phase = 'air'; start = now; dur = 360; phaseEnd = now + dur; }
      // Poked again and again, it gets dizzy.
      pokes = pokes.filter(t => now - t < 2000); pokes.push(now);
      if (pokes.length >= 3) { pokes = []; startAct('dizzy', now, 2200); }
      else if (Math.random() < .4) startMood('alarmed', now, 1100);
      else { startAct('startle', now, 900); if (drawn) mote('!', 'R', drawn.l + W / 2, drawn.t - 6, 0, -18, 800); }
      reactAt = now;
      puff(now, m);
      kick();
      return;
    }
    const now0 = performance.now();
    const dizzy = shakes.filter(t => now0 - t < 1200).length >= 4; // shaken about while carried
    // Its speed over the carry's last moments; held still before letting go, it isn't thrown.
    const a = trail[0], b = trail[trail.length - 1], flung = !!a && !!b && b.t > a.t && now0 - b.t < 60;
    const sx = flung ? (b.x - a.x) / (b.t - a.t) * 1000 : 0, sy = flung ? (b.y - a.y) / (b.t - a.t) * 1000 : 0;
    if (!cancel && kind === 'crab' && !calm() && Math.hypot(sx, sy) > 700) {
      // Thrown: it flies off at the pointer's speed (within reason), spinning the way it was flung.
      const k = Math.min(1, 2600 / Math.hypot(sx, sy));
      vx = sx * k; vy = sy * k; spin = Math.max(-14, Math.min(14, vx / 120)); turn = 0;
      flyX = dragX; flyFeet = dragFeet; flyAt = now0; impact = 0; stand = null;
      phase = 'fly';
      if (dizzy) startAct('dizzy', now0, 2400);
      kick();
      return;
    }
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
    // Inside a painted box (the prompt box's text field) it stands on the box itself, not down inside it.
    for (let p = target?.parentElement; target && p && host.contains(p) && !isBackdrop(p) && painted(p); p = p.parentElement) target = p;
    stand = target;
    surfaceAt = -1;
    phase = 'sit';
    const now = performance.now(), m = measure(now, true); // measured fresh: the drag may have scrolled things
    const A = m.area, side = dragX <= A.l + 8 ? -1 : dragX >= A.r - W - 8 ? 1 : 0;
    if (!target && kind === 'crab' && side) {
      // Let go against a side wall, it takes hold of it there.
      const [lo, hi] = wallSpan(A);
      wall = side; wallY = Math.min(hi, Math.max(lo, dragFeet - height() / 2));
      puff(now, m, wallX(side, A) - W / 2, wallY + height() / 2);
    } else if (!target && kind === 'crab') {
      // Let go in the open, it falls all the way to the bottom: it can't stay in empty space.
      x = Math.round(dragX);
      if (!spotOk(x, m)) place(m, dragX);
      fallTo(x, dragFeet, now, m);
    } else fallTo(dragX, dragFeet, now, m);
    if (dizzy && kind === 'crab') startAct('dizzy', now, 2400);
    next = now + 3000 + Math.random() * 4000;
    kick();
  }
  host.addEventListener('pointerup', () => drop(false), on);
  // A release the page never heard (let go outside the window, capture lost): put down the moment that shows.
  host.addEventListener('lostpointercapture', () => drop(false), on);
  host.addEventListener('pointermove', e => { if (phase === 'drag' && e.buttons === 0) drop(false); }, { capture: true, signal: abort.signal });
  addEventListener('blur', () => drop(true), on);
  host.addEventListener('pointercancel', () => drop(true), on);
  addEventListener('keydown', e => { if (e.key === 'Escape') drop(true); }, on);
  return handle;
}

// Home's pet: on the start page's empty floor, and it can be carried onto anything there.
createPet($('#homeLayout'), {
  className: 'home-pets',
  draggable: true,
  blocks: 'h2, h3, p, .home-link, .recent-list > *, .contrib-box, .contrib-years > *, .home-ask, .home-clone:not(.hidden)',
  outside: () => [...document.querySelectorAll('.home-copyright')],
  clip: () => $('#homeLayout').closest('.home-main')?.getBoundingClientRect() ?? null,
  backdrop: '.home-view, .home-welcome, .home-cols, .home-main',
});
