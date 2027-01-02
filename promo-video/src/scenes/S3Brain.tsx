import React from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { BEAT, C, FONT, SCENE, beatFrame, lb } from "../theme";
import { Backdrop, clamp, EASE_PANEL, Flash, Headline, springAt } from "../ui";

const START = SCENE.brain[0];
const LEN = SCENE.brain[1] - START;

type Kind = "file" | "symbol" | "memory" | "core";
type N = { x: number; y: number; z: number; kind: Kind; label?: string; r: number };

const KIND_COLOR: Record<Kind, string> = {
  core: C.sky2,
  file: C.tkProp,
  symbol: C.planner,
  memory: C.tkNum,
};

const LABELS: Record<Kind, string[]> = {
  file: ["auth.ts", "checkout.tsx", "db/schema.sql", "api/routes.ts", "UserCard.tsx", "styles.css"],
  symbol: ["useSession()", "login()", "CartItem", "formatPrice()", "OrderSchema"],
  memory: ["Uses Postgres", "JWT in httpOnly cookie", "Prefers Tailwind", "Deploys to Vercel"],
  core: [],
};

// Deterministic graph: three clusters around a core.
const NODES: N[] = (() => {
  const nodes: N[] = [{ x: 0, y: 0, z: 0, kind: "core", r: 34 }];
  const kinds: Kind[] = ["file", "symbol", "memory"];
  const centers = [
    [-330, -60, 120],
    [300, -150, -160],
    [60, 230, 260],
  ];
  kinds.forEach((kind, ci) => {
    const [cx, cy, cz] = centers[ci];
    nodes.push({ x: cx, y: cy, z: cz, kind, r: 20, label: kind === "file" ? "src/" : kind === "symbol" ? "Symbols" : "Memory" });
    const count = 15;
    for (let i = 0; i < count; i++) {
      const th = random(`th${ci}${i}`) * Math.PI * 2;
      const ph = Math.acos(random(`ph${ci}${i}`) * 2 - 1);
      const rad = 120 + random(`rd${ci}${i}`) * 220;
      nodes.push({
        x: cx + rad * Math.sin(ph) * Math.cos(th),
        y: cy + rad * Math.cos(ph) * 0.8,
        z: cz + rad * Math.sin(ph) * Math.sin(th),
        kind,
        r: 7 + random(`r${ci}${i}`) * 8,
        label: LABELS[kind][i],
      });
    }
  });
  // distant star field nodes for depth
  for (let i = 0; i < 40; i++) {
    nodes.push({
      x: (random(`fx${i}`) - 0.5) * 2400,
      y: (random(`fy${i}`) - 0.5) * 1400,
      z: (random(`fz${i}`) - 0.5) * 2400,
      kind: (["file", "symbol", "memory"] as Kind[])[i % 3],
      r: 4 + random(`fr${i}`) * 4,
    });
  }
  return nodes;
})();

const EDGES: [number, number][] = (() => {
  const e: [number, number][] = [];
  const hubs = [1, 17, 33];
  hubs.forEach((h) => e.push([0, h]));
  hubs.forEach((h) => {
    for (let i = h + 1; i < h + 16; i++) {
      e.push([h, i]);
      if (random(`e${i}`) > 0.55) e.push([i, h + 1 + Math.floor(random(`e2${i}`) * 15)]);
    }
  });
  // cross-cluster context links
  e.push([2, 18], [3, 19], [18, 34], [4, 35], [20, 36], [6, 21]);
  return e;
})();

const CALLOUTS = [
  { k: 30, node: 34, x: 1350, y: 300, title: "Remembers", body: "Auth uses a JWT in an httpOnly cookie" },
  { k: 33, node: 2, x: 150, y: 330, title: "Linked", body: "auth.ts → useSession() → checkout.tsx" },
  { k: 36, node: 19, x: 1340, y: 720, title: "Project memory", body: "128 notes, kept across chats" },
  { k: 39, node: 36, x: 170, y: 640, title: "Context", body: "Prefers Tailwind. Deploys to Vercel." },
];

export const S3Brain: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const W = 1920;
  const H = 1080;
  const cx = W / 2;
  const cy = H / 2 + 40;

  const p = interpolate(frame, [0, LEN], [0, 1], clamp);
  const yaw = 0.3 + frame * 0.011;
  const pitch = 0.32 + Math.sin(frame / 50) * 0.06;
  const dist = interpolate(p, [0, 1], [2300, 1050], { easing: EASE_PANEL });
  const focal = 1100;

  // beat pulse on the core
  const sinceBeat = (((frame + START - beatFrame(26)) % BEAT) + BEAT) % BEAT;
  const beatPulse = Math.exp(-sinceBeat / 5);

  const proj = NODES.map((n) => {
    const x1 = n.x * Math.cos(yaw) - n.z * Math.sin(yaw);
    const z1 = n.x * Math.sin(yaw) + n.z * Math.cos(yaw);
    const y1 = n.y * Math.cos(pitch) - z1 * Math.sin(pitch);
    const z2 = n.y * Math.sin(pitch) + z1 * Math.cos(pitch);
    const d = z2 + dist;
    const s = focal / Math.max(80, d);
    // depth of field: sharp near the core's depth, blurred away from it
    const blur = Math.min(4, Math.floor(Math.abs(d - dist) / 260));
    return { sx: cx + x1 * s, sy: cy + y1 * s, s, d, blur };
  });

  const intro = springAt(frame, fps, 0, { damping: 18, stiffness: 90, mass: 1 });

  // Labels never overprint: only sharp nodes get one, nearest first, skipping any that would collide.
  const shown = new Set<number>();
  // node discs count as obstacles too, so a label never sits on another node
  const discs = proj.map((q, i) => {
    const r = NODES[i].r * q.s;
    return [q.sx - r - 3, q.sy - r - 3, 2 * r + 6, 2 * r + 6] as [number, number, number, number];
  });
  const boxes: [number, number, number, number][] = [];
  const overlaps = (a: number[], b: number[]) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  proj
    .map((q, i) => ({ q, i }))
    .filter(({ q, i }) => NODES[i].label && q.blur === 0)
    .sort((a, b) => a.q.d - b.q.d)
    .forEach(({ q, i }) => {
      const size = Math.max(16, 20 * q.s);
      const r = NODES[i].r * q.s;
      const box: [number, number, number, number] = [q.sx + r + 4, q.sy - size, NODES[i].label!.length * size * 0.62 + 12, size * 1.5];
      const hit = boxes.some((b) => overlaps(box, b)) || discs.some((d, j) => j !== i && proj[j].blur < 3 && overlaps(box, d));
      if (!hit) {
        boxes.push(box);
        shown.add(i);
      }
    });

  return (
    <AbsoluteFill>
      <Backdrop glow={C.sky2} glow2={C.planner} intensity={0.8} drift={0.6} />
      <AbsoluteFill style={{ opacity: intro, scale: interpolate(intro, [0, 1], [0.7, 1]) }}>
        <svg width={W} height={H}>
          <defs>
            {[1, 2, 3, 4].map((b) => (
              <filter key={b} id={`dof${b}`} x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation={b * 1.8} />
              </filter>
            ))}
            <radialGradient id="coreGlow">
              <stop offset="0" stopColor={C.sky1} stopOpacity="0.9" />
              <stop offset="0.4" stopColor={C.sky2} stopOpacity="0.45" />
              <stop offset="1" stopColor={C.sky2} stopOpacity="0" />
            </radialGradient>
          </defs>
          {EDGES.map(([a, b], i) => {
            const A = proj[a];
            const B = proj[b];
            const depth = (A.d + B.d) / 2;
            const o = interpolate(depth, [dist - 600, dist + 900], [0.55, 0.06], clamp);
            const col = KIND_COLOR[NODES[b].kind];
            const t = ((frame * 0.025 + random(`pt${i}`)) % 1 + 1) % 1;
            const showPulse = random(`ps${i}`) > 0.45;
            return (
              <g key={i}>
                <line x1={A.sx} y1={A.sy} x2={B.sx} y2={B.sy} stroke={col} strokeOpacity={o} strokeWidth={Math.max(0.8, 1.6 * ((A.s + B.s) / 2))} />
                {showPulse ? <circle cx={A.sx + (B.sx - A.sx) * t} cy={A.sy + (B.sy - A.sy) * t} r={3.5 * ((A.s + B.s) / 2) + 1} fill="#fff" opacity={o * 1.6} /> : null}
              </g>
            );
          })}
          {proj
            .map((q, i) => ({ q, n: NODES[i], i }))
            .sort((a, b) => b.q.d - a.q.d)
            .map(({ q, n, i }) => {
              const col = KIND_COLOR[n.kind];
              const r = n.r * q.s * (n.kind === "core" ? 1 + beatPulse * 0.25 : 1);
              const o = interpolate(q.d, [dist - 700, dist + 1200], [1, 0.25], clamp);
              return (
                <g key={i} filter={q.blur ? `url(#dof${q.blur})` : undefined} opacity={o}>
                  <circle cx={q.sx} cy={q.sy} r={r} fill={n.kind === "core" ? "#fff" : col} />
                  {shown.has(i) ? (
                    <text
                      x={q.sx + r + 10}
                      y={q.sy + 7}
                      fill={n.kind === "core" ? C.text : C.textSoft}
                      fontFamily={n.kind === "core" ? FONT.display : FONT.code}
                      fontWeight={n.kind === "core" ? 700 : 500}
                      fontSize={Math.max(16, 20 * q.s)}
                    >
                      {n.label}
                    </text>
                  ) : null}
                </g>
              );
            })}
          {CALLOUTS.map((c) => {
            const at = lb(c.k, START);
            if (frame < at) return null;
            const q = proj[c.node];
            const s = springAt(frame, fps, at, { damping: 14, stiffness: 220, mass: 0.7 });
            const ex = c.x < cx ? c.x + 380 : c.x;
            return (
              <line key={c.k} x1={ex} y1={c.y + 40} x2={q.sx} y2={q.sy} stroke={KIND_COLOR[NODES[c.node].kind]} strokeOpacity={0.7 * s} strokeWidth={1.5} strokeDasharray="5 6" />
            );
          })}
        </svg>
      </AbsoluteFill>
      {CALLOUTS.map((c) => {
        const at = lb(c.k, START);
        if (frame < at) return null;
        const s = springAt(frame, fps, at, { damping: 13, stiffness: 240, mass: 0.7 });
        const col = KIND_COLOR[NODES[c.node].kind];
        return (
          <div
            key={c.k}
            style={{
              position: "absolute",
              left: c.x,
              top: c.y,
              width: 380,
              padding: "16px 20px",
              borderRadius: 12,
              background: C.glassStrong,
              border: `1px solid ${C.glassLine}`,
              boxShadow: C.shadowLg,
              fontFamily: FONT.ui,
              opacity: s,
              scale: interpolate(s, [0, 1], [0.85, 1]),
              translate: `0 ${interpolate(s, [0, 1], [18, 0])}px`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, color: col, fontSize: 17, fontWeight: 600 }}>
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: col }} />
              {c.title}
            </div>
            <div style={{ color: C.text, fontSize: 22, marginTop: 6, lineHeight: 1.35 }}>{c.body}</div>
          </div>
        );
      })}
      <Headline at={3} size={96}>
        Second <span style={{ color: C.sky1 }}>Brain</span>
      </Headline>
      <Flash at={0} color={C.sky2} peak={0.35} />
    </AbsoluteFill>
  );
};
