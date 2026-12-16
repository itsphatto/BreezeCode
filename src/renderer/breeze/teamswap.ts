/* ================= The crew cursor: an agent typing somewhere ================= */
// A mouse cursor with a name tag in the agent's colours, shown where it is typing (explorer.ts, live.ts).
// Each agent's colours; breeze.css .tint-ink-* repeats the first for the file tree's tag and the tab's dot.
const AGENT_INK: Record<string, [string, string]> = {
  claude: ['#fb923c', '#ea580c'], codex: ['#22d3ee', '#0284c7'], gemini: ['#c084fc', '#7c3aed'],
  antigravity: ['#f472b6', '#db2777'], opencode: ['#34d399', '#059669'], copilot: ['#f87171', '#dc2626'],
  openrouter: ['#a3e635', '#4d7c0f'], deepseek: ['#818cf8', '#4338ca'], dsh: ['#818cf8', '#4338ca'], local: ['#94a3b8', '#475569'],
};
// The cursor's corners as x, y and how round. The hot spot, (0, 0), is just inside the rounded tip.
const TEAM_ARROW = [[-2, -2.5, 2.5], [-2, 18.5, 2.5], [5, 12.5, 2], [15, 11, 2]];
function teamArrow(): Path2D {
  const path = new Path2D(), last = TEAM_ARROW[TEAM_ARROW.length - 1];
  path.moveTo((last[0] + TEAM_ARROW[0][0]) / 2, (last[1] + TEAM_ARROW[0][1]) / 2);
  TEAM_ARROW.forEach(([x, y, r], i) => {
    const next = TEAM_ARROW[(i + 1) % TEAM_ARROW.length];
    path.arcTo(x, y, next[0], next[1], r);
  });
  path.closePath();
  return path;
}

// The same cursor as an element, for an agent typing somewhere: its arrow and name tag in that agent's colours.
// `who` is the agent it is dressed as; the arrow is only repainted when that changes.
interface CrewHand { el: HTMLElement; arrow: HTMLCanvasElement; tag: HTMLElement; who: string; }
function crewHand(): CrewHand {
  const el = document.createElement('div'), arrow = document.createElement('canvas'), tag = document.createElement('span');
  el.className = 'type-hand';
  el.setAttribute('aria-hidden', 'true');
  tag.className = 'type-hand-tag';
  el.append(arrow, tag);
  return { el, arrow, tag, who: '' };
}
function dressCrewHand(hand: CrewHand, agent: string): void {
  const who = agent || 'agent';
  if (hand.who === who) return;
  hand.who = who;
  const [colour, to] = AGENT_INK[who] ?? AGENT_INK.local;
  hand.tag.textContent = agent ? agentNameOf(agent) : 'Agent';
  hand.tag.style.background = `linear-gradient(90deg, ${colour}, ${to})`;
  const dpr = devicePixelRatio || 1, g = hand.arrow.getContext('2d') as CanvasRenderingContext2D;
  hand.arrow.width = 20 * dpr; // also clears it
  hand.arrow.height = 24 * dpr;
  g.scale(dpr, dpr);
  g.translate(3, 3); // the hot spot: the arrow reaches up and left of it
  const paint = g.createLinearGradient(-2, -2.5, 15, 18.5);
  paint.addColorStop(0, colour);
  paint.addColorStop(1, to);
  g.fillStyle = paint;
  g.fill(teamArrow());
}
