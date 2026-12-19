/* ----- any icon turns into any other: change data-i on an .ico and its lines travel to the new shape -----
   The icons are open strokes, and no two need the same number of them. So this is not flubber, which refuses lists of
   different lengths and closes every open line: each stroke becomes DOTS points, finds its nearest partner, and the points move. */
const DOTS = 64, MORPH_MS = 350;
const SHAPE = { // every kind of element as a path
  path: a => a.d,
  circle: ({ cx, cy, r }) => `M${cx - r} ${cy}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`,
  rect: ({ x, y, width: w, height: h, rx: r = 0 }) => `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - w}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - h}a${r} ${r} 0 0 1 ${r} ${-r}Z`,
};
const tracer = document.createElementNS('http://www.w3.org/2000/svg', 'path');
const trace = d => {
  tracer.setAttribute('d', d);
  const len = tracer.getTotalLength();
  return Array.from({ length: DOTS }, (_, i) => { const p = tracer.getPointAtLength(len * i / (DOTS - 1)); return [p.x, p.y]; });
};
const NUM = String.raw`[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?`, REL_MOVE = new RegExp(`^m\\s*(${NUM})[\\s,]*(${NUM})[\\s,]*`, 'i');
const strokesOf = {}; // by icon name
const strokes = name => strokesOf[name] ??= ICONS[name].flatMap(([tag, a]) => {
  let end = [0, 0];
  return SHAPE[tag](a).split(/(?=m)/i).filter(s => s.trim()).map(part => {
    // a small m starts from where the line before it ended
    if (part[0] === 'm') part = part.replace(REL_MOVE, (_, x, y) => `M${end[0] + +x} ${end[1] + +y}l`).replace(/l\s*(?=[a-z]|$)/i, '');
    const dots = trace(part);
    end = dots[DOTS - 1];
    return dots;
  });
});
const gap = (p, q) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
const apart = (a, b) => a.reduce((sum, p, i) => sum + gap(p, b[i]), 0);
const middle = s => [0, 1].map(k => s.reduce((sum, p) => sum + p[k], 0) / DOTS);
const isRing = s => gap(s[0], s[DOTS - 1]) < .01 && s.some(p => gap(p, s[0]) > .01);
// The same stroke, drawn from whichever end (or, for a ring, whichever point) makes the shortest trip.
function turned(s, like) {
  const ways = [s, s.toReversed()];
  if (isRing(s)) for (const way of ways.splice(0)) for (let k = 0; k < DOTS - 1; k++) ways.push([...way.slice(k, -1), ...way.slice(0, k + 1)]);
  let best, least = Infinity;
  for (const way of ways) { const d = apart(way, like); if (d < least) { least = d; best = way; } }
  return best;
}
// Nearest strokes pair up first. Those left over split off from, or melt into, the nearest stroke on the other side.
function pairUp(from, to) {
  const a = from.map(middle), b = to.map(middle), all = [], pairs = [], usedA = new Set(), usedB = new Set();
  a.forEach((p, i) => b.forEach((q, j) => all.push([gap(p, q) + (isRing(from[i]) === isRing(to[j]) ? 0 : 8), i, j])));
  all.sort((x, y) => x[0] - y[0]);
  const take = free => { for (const [, i, j] of all) if (free(i, j)) { usedA.add(i); usedB.add(j); pairs.push([i, j]); } };
  take((i, j) => !usedA.has(i) && !usedB.has(j));
  take((i, j) => !usedA.has(i) || !usedB.has(j));
  return pairs.map(([i, j]) => isRing(from[i]) && !isRing(to[j]) ? [turned(from[i], to[j]), to[j]] : [from[i], turned(to[j], from[i])]);
}
const morphing = new WeakMap(); // svg → { frame, now }: where its lines are this moment
function morph(el, name, ms = MORPH_MS) {
  if (!ICONS[name]) throw new Error(`no icon "${name}"`);
  const was = morphing.get(el);
  if (was) cancelAnimationFrame(was.frame);
  const land = () => { morphing.delete(el); el.innerHTML = draw(name); el.dataset.icon = name; };
  if (calm.matches || el.closest('.winbtns') || (!was && !el.dataset.icon)) return land();
  el.getAnimations({ subtree: true }).forEach(a => a.cancel()); // a hover motion still running
  const pairs = pairUp(was?.now ?? strokes(el.dataset.icon), strokes(name));
  delete el.dataset.icon; // no hover motion until it has landed
  el.innerHTML = '<path/>'.repeat(pairs.length);
  const state = { now: pairs.map(p => p[0]) };
  let start;
  const step = time => {
    start ??= time;
    const t = Math.min((time - start) / ms, 1), e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
    if (t === 1) return land();
    state.now = pairs.map(([from, to]) => from.map((p, i) => [p[0] + (to[i][0] - p[0]) * e, p[1] + (to[i][1] - p[1]) * e]));
    state.now.forEach((s, i) => el.children[i].setAttribute('d', 'M' + s.map(p => p[0].toFixed(2) + ' ' + p[1].toFixed(2)).join('L')));
    state.frame = requestAnimationFrame(step);
  };
  morphing.set(el, state);
  state.now.forEach((s, i) => el.children[i].setAttribute('d', 'M' + s.map(p => p.join(' ')).join('L')));
  state.frame = requestAnimationFrame(step);
}
new MutationObserver(list => { for (const { target: e } of list) if (e.matches('.ico') && e.firstChild) morph(e.firstChild, e.dataset.i); })
  .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-i'] });
