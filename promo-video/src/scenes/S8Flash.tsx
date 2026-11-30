import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { hl } from "../code";
import { C, FONT, SCENE, lb } from "../theme";
import { Backdrop, clamp, CodeText, Flash, Icon, springAt, Win } from "../ui";

const START = SCENE.flash[0];
// Cuts land as the voice names each tool: all four, Terminal, Git, debugger, preview, F5, all four.
export const S8_CUTS = [96, 98, 99, 100, 101, 103, 105].map((k) => lb(k, START));
const VIEWS: (number | "f5" | "grid")[] = ["grid", 0, 1, 2, 3, "f5", "grid"];
export const S8_F5 = S8_CUTS[VIEWS.indexOf("f5")];

const Terminal: React.FC = () => (
  <div style={{ position: "absolute", inset: 0, background: C.bg, padding: "26px 30px", fontFamily: FONT.code, fontSize: 26, lineHeight: "44px" }}>
    <div>
      <span style={{ color: C.successText }}>~/my-shop</span> <span style={{ color: C.text3 }}>$</span> <span style={{ color: C.text }}>npm run dev</span>
    </div>
    <div style={{ color: C.text3 }}>&gt; my-shop@1.0.0 dev</div>
    <div>
      <span style={{ color: C.tkProp }}>VITE</span> <span style={{ color: C.text2 }}>v6 ready in</span> <span style={{ color: C.text }}>312 ms</span>
    </div>
    <div>
      <span style={{ color: C.successText }}>➜</span> <span style={{ color: C.text }}>Local:</span> <span style={{ color: C.tkProp }}>http://localhost:5173/</span>
    </div>
    <div>
      <span style={{ color: C.successText }}>✓</span> <span style={{ color: C.text2 }}>12 tests passed</span>
    </div>
    <div>
      <span style={{ color: C.successText }}>~/my-shop</span> <span style={{ color: C.text3 }}>$</span> <span style={{ display: "inline-block", width: 14, height: 30, background: C.text, verticalAlign: "middle" }} />
    </div>
  </div>
);

const GitView: React.FC = () => {
  const commits = [
    ["main", "Merge feature/pay", C.blueText, 0],
    ["", "Add Apple Pay wallet", C.planner, 1],
    ["", "Round tax to cents", C.blueText, 0],
    ["feature/pay", "Pay button states", C.planner, 1],
    ["", "Login with httpOnly cookie", C.blueText, 0],
  ] as const;
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, padding: "30px 36px", fontFamily: FONT.ui }}>
      <svg width="140" height="460" style={{ position: "absolute", left: 36, top: 30 }}>
        <line x1="30" y1="24" x2="30" y2="440" stroke={C.blueText} strokeWidth="4" />
        <path d="M30 24 C30 70 90 60 90 116 L90 300 C90 350 30 340 30 390" fill="none" stroke={C.planner} strokeWidth="4" />
        {commits.map(([, , col, lane], i) => (
          <circle key={i} cx={lane ? 90 : 30} cy={24 + i * 92} r="13" fill={C.bg} stroke={col} strokeWidth="5" />
        ))}
      </svg>
      {commits.map(([ref, msg], i) => (
        <div key={msg} style={{ position: "absolute", left: 200, top: 30 + i * 92, height: 48, display: "flex", alignItems: "center", gap: 16, fontSize: 28, color: C.text }}>
          {ref ? (
            <span style={{ fontFamily: FONT.code, fontSize: 20, padding: "4px 12px", borderRadius: 6, background: C.blueSoft, color: C.blueBright }}>{ref}</span>
          ) : null}
          {msg}
        </div>
      ))}
    </div>
  );
};

const Debugger: React.FC = () => {
  const lines = ["function total(cart) {", "  let sum = 0;", "  for (const item of cart) {", "    sum += item.price * item.qty;", "  }", "  return round(sum, 2);", "}"];
  return (
    <div style={{ position: "absolute", inset: 0, background: C.bg, display: "flex" }}>
      <div style={{ flex: 1, paddingTop: 24 }}>
        {lines.map((l, i) => (
          <div key={i} style={{ height: 52, display: "flex", alignItems: "center", background: i === 3 ? "rgba(245,158,11,.16)" : undefined, borderLeft: i === 3 ? `4px solid ${C.warn}` : "4px solid transparent" }}>
            <span style={{ width: 50, display: "grid", placeItems: "center" }}>
              {i === 3 || i === 5 ? <span style={{ width: 18, height: 18, borderRadius: "50%", background: C.err }} /> : null}
            </span>
            <span style={{ width: 44, color: C.text3, fontFamily: FONT.code, fontSize: 20 }}>{i + 1}</span>
            <CodeText toks={hl(l)} size={26} />
          </div>
        ))}
      </div>
      <div style={{ width: 430, borderLeft: `1px solid ${C.line}`, background: C.bg1, padding: 24, fontFamily: FONT.code, fontSize: 22, lineHeight: "40px" }}>
        <div style={{ fontFamily: FONT.ui, color: C.text3, fontSize: 19, fontWeight: 600, marginBottom: 6 }}>Variables</div>
        <div>
          <span style={{ color: C.tkProp }}>sum</span> <span style={{ color: C.text3 }}>=</span> <span style={{ color: C.tkNum }}>48.5</span>
        </div>
        <div>
          <span style={{ color: C.tkProp }}>item.price</span> <span style={{ color: C.text3 }}>=</span> <span style={{ color: C.tkNum }}>12.99</span>
        </div>
        <div>
          <span style={{ color: C.tkProp }}>item.qty</span> <span style={{ color: C.text3 }}>=</span> <span style={{ color: C.tkNum }}>2</span>
        </div>
        <div style={{ marginTop: 18, fontFamily: FONT.ui, fontSize: 20, color: C.warn, display: "flex", alignItems: "center", gap: 8 }}>
          <Icon name="pause" size={20} color={C.warn} /> Paused on breakpoint
        </div>
      </div>
    </div>
  );
};

const Preview: React.FC = () => (
  <div style={{ position: "absolute", inset: 0, background: "#f6f3ee", fontFamily: FONT.ui, color: "#26231e" }}>
    <div style={{ height: 50, background: "#e8e3dd", display: "flex", alignItems: "center", gap: 14, padding: "0 20px", fontSize: 19, color: "#57514a" }}>
      <span style={{ flex: 1, background: "#f6f3ee", borderRadius: 8, padding: "6px 14px" }}>localhost:5173</span>
      <span style={{ color: "#126832", fontWeight: 600, display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#126832" }} /> Live
      </span>
    </div>
    <div style={{ padding: "50px 60px", display: "flex", gap: 50, alignItems: "center" }}>
      <div style={{ flex: 1 }}>
        <div style={{ fontFamily: FONT.display, fontWeight: 700, fontSize: 52, letterSpacing: "-0.02em", lineHeight: 1.1 }}>Fresh coffee, delivered.</div>
        <div style={{ fontSize: 24, color: "#57514a", marginTop: 16 }}>Order by 9 am, sip by 10.</div>
        <div style={{ marginTop: 28, display: "inline-block", background: C.blue, color: "#fff", borderRadius: 12, padding: "14px 30px", fontSize: 24, fontWeight: 600 }}>Pay $12.99</div>
      </div>
      {/* the page's hero art: a drawn coffee cup on a saucer */}
      <svg width="340" height="300" viewBox="0 0 340 300">
        <rect width="340" height="300" rx="24" fill="#e8ddd0" />
        <ellipse cx="170" cy="238" rx="120" ry="24" fill="#cdbba6" />
        <path d="M86 112 h168 l-14 104 a20 20 0 0 1 -20 18 h-100 a20 20 0 0 1 -20 -18 z" fill="#ffffff" stroke="#57514a" strokeWidth="4" strokeLinejoin="round" />
        <path d="M252 132 a28 28 0 0 1 0 56 h-8" fill="none" stroke="#57514a" strokeWidth="10" strokeLinecap="round" />
        <ellipse cx="170" cy="114" rx="80" ry="12" fill="#6b3f22" />
        <path d="M140 92 c-10 -16 10 -24 0 -42 M172 88 c-10 -16 10 -24 0 -42 M204 92 c-10 -16 10 -24 0 -42" fill="none" stroke="#a89f8a" strokeWidth="5" strokeLinecap="round" />
      </svg>
    </div>
  </div>
);

const F5: React.FC<{ f: number; fps: number }> = ({ f, fps }) => {
  const press = interpolate(f, [4, 7, 12], [0, 1, 0], clamp);
  const s = springAt(f, fps, 0, { damping: 10, stiffness: 300, mass: 0.6 });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", gap: 50, flexDirection: "row" }}>
      <div
        style={{
          width: 300,
          height: 300,
          borderRadius: 40,
          background: C.bg3,
          border: `2px solid ${C.lineStrong}`,
          boxShadow: `0 ${16 - press * 10}px ${36 - press * 16}px rgba(0,0,0,.55)`,
          borderColor: press > 0.2 ? C.ok : C.lineStrong,
          translate: `0 ${press * 14}px`,
          display: "grid",
          placeItems: "center",
          fontFamily: FONT.display,
          fontWeight: 800,
          fontSize: 130,
          color: C.text,
          scale: interpolate(s, [0, 1], [1.4, 1]),
        }}
      >
        F5
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 24, fontFamily: FONT.display, fontWeight: 700, fontSize: 96, color: C.ok, opacity: interpolate(f, [6, 9], [0, 1], clamp) }}>
        <svg width="90" height="90" viewBox="0 0 24 24">
          <path d="M6 4l14 8-14 8z" fill={C.ok} />
        </svg>
        Run
      </div>
    </AbsoluteFill>
  );
};

const PANELS: { title: string; el: React.ReactNode }[] = [
  { title: "Terminal", el: <Terminal /> },
  { title: "Source Control", el: <GitView /> },
  { title: "Debugger", el: <Debugger /> },
  { title: "Preview", el: <Preview /> },
];
const LABELS = ["Terminal", "Git", "Debugger", "Preview"];

export const S8Flash: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const idx = S8_CUTS.filter((c) => frame >= c).length - 1;
  const at = S8_CUTS[idx];
  const s = springAt(frame, fps, at, { damping: 13, stiffness: 320, mass: 0.6 });
  const dir = idx % 2 === 0 ? 1 : -1;
  const view = VIEWS[idx];

  return (
    <AbsoluteFill>
      <Backdrop glow={[C.ok, C.planner, C.err, C.sky2, C.ok, C.sky2][idx]} glow2={C.indigo} intensity={0.7} drift={0.8} />
      {/* headline that lights up the current tool */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 66, textAlign: "center", fontFamily: FONT.display, fontWeight: 700, fontSize: 64, letterSpacing: "-0.02em" }}>
        {LABELS.map((l, i) => (
          <React.Fragment key={l}>
            {i > 0 ? <span style={{ color: C.lineStrong }}> · </span> : null}
            <span style={{ color: view === i || typeof view !== "number" ? C.text : C.lineStrong }}>{l}</span>
          </React.Fragment>
        ))}
      </div>
      {typeof view === "number" ? (
        <AbsoluteFill style={{ alignItems: "center", paddingTop: 200 }}>
          <div
            style={{
              scale: interpolate(s, [0, 1], [0.86, 1]),
              translate: `${interpolate(s, [0, 1], [120 * dir, 0])}px 0`,
              opacity: interpolate(frame - at, [0, 2], [0.2, 1], clamp),
            }}
          >
            <Win brand width={1500} height={800} title={PANELS[view].title}>
              {PANELS[view].el}
            </Win>
          </div>
        </AbsoluteFill>
      ) : view === "f5" ? (
        <F5 f={frame - at} fps={fps} />
      ) : (
        // all four at once: the opening beat and the closing beat
        <AbsoluteFill style={{ padding: "180px 150px 40px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 30 }}>
          {PANELS.map((p, i) => {
            const ss = springAt(frame, fps, at + i, { damping: 13, stiffness: 300, mass: 0.6 });
            return (
              <div key={p.title} style={{ position: "relative", borderRadius: 14, overflow: "hidden", border: `1px solid ${C.line}`, scale: interpolate(ss, [0, 1], [0.8, 1]), opacity: ss }}>
                <div style={{ position: "absolute", width: 1500, height: 800, scale: 0.52, transformOrigin: "0 0" }}>
                  <Win brand width={1500} height={800} title={p.title}>
                    {p.el}
                  </Win>
                </div>
              </div>
            );
          })}
        </AbsoluteFill>
      )}
      {S8_CUTS.map((c) => (
        <Flash key={c} at={c} peak={0.28} dur={5} />
      ))}
    </AbsoluteFill>
  );
};
