import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { hl } from "../code";
import { C, FONT, SCENE, lb } from "../theme";
import { AgentTile, Backdrop, clamp, CodeText, EASE_OUT, Flash, Headline, Icon, Pill, springAt, StatusDot, SwirlMark, Win } from "../ui";

const START = SCENE.vibe[0];
export const S4_CUT = lb(48, START);
export const S4_EDITS = [43, 44, 45, 46].map((k) => lb(k, START));
export const S4_CARDS = [49, 50, 51, 52, 53, 54, 55, 56].map((k) => lb(k, START));

const ORIGINAL = [
  "export function Checkout({ cart }) {",
  "  const total = cart.reduce((s, i) => s + i.price, 0);",
  "  const [busy, setBusy] = useState(false);",
  "",
  "  async function pay() {",
  "    setBusy(true);",
  "    await fetch('/api/pay', { method: 'POST' });",
  "    alert('Paid!');",
  "  }",
  "",
  "  return (",
  "    <button onClick={pay}>Pay {total}</button>",
  "  );",
  "}",
];

const EDITS: { who: 0 | 1; del: number; ins: string[] }[] = [
  { who: 0, del: 1, ins: ["  const total = useMemo(() => sumCart(cart), [cart]);"] },
  { who: 1, del: 6, ins: ["    const res = await api.pay(cart);", "    if (!res.ok) throw new PayError(res);"] },
  { who: 0, del: 7, ins: ["    toast.success('Your order is in');"] },
  { who: 1, del: 11, ins: ["    <Button loading={busy} onClick={pay}>", "      Pay {formatPrice(total)}", "    </Button>"] },
];

const AGENTS = [
  { name: "Claude", color: C.builder },
  { name: "Codex", color: C.indigo },
];

const LINE = 44;

const DiffEditor: React.FC<{ f: number; fps: number }> = ({ f, fps }) => {
  type Row = { text: string; kind: "n" | "del" | "ins"; t: number; h: number };
  const rows: Row[] = [];
  ORIGINAL.forEach((text, i) => {
    const ei = EDITS.findIndex((e) => e.del === i);
    const at = ei >= 0 ? S4_EDITS[ei] : Infinity;
    rows.push({ text, kind: f >= at ? "del" : "n", t: f - at, h: LINE });
    if (ei >= 0) {
      EDITS[ei].ins.forEach((ins, j) => {
        const ia = at + 5 + j * 3;
        const g = springAt(f, fps, ia, { damping: 15, stiffness: 260, mass: 0.6 });
        rows.push({ text: ins, kind: "ins", t: f - ia, h: LINE * g });
      });
    }
  });
  // caret targets
  const ys: number[] = [];
  let y = 0;
  rows.forEach((r) => {
    ys.push(y);
    y += r.h;
  });
  const caretFor = (who: 0 | 1) => {
    const mine = EDITS.map((e, i) => ({ e, i })).filter((x) => x.e.who === who);
    let target = rows.findIndex((r) => r.text === (who === 0 ? "  const [busy, setBusy] = useState(false);" : "    setBusy(true);"));
    let since = 0;
    mine.forEach(({ e, i }) => {
      if (f >= S4_EDITS[i] + 12) { // once the inserted lines have grown in
        target = rows.findIndex((r) => r.text === e.ins[e.ins.length - 1]);
        since = f - S4_EDITS[i];
      }
    });
    return { y: ys[Math.max(0, target)] ?? 0, since, text: rows[Math.max(0, target)]?.text ?? "" };
  };

  return (
    <div style={{ position: "absolute", inset: 0, padding: "24px 0", background: C.bg }}>
      {rows.map((r, i) => {
        if (r.h < 0.5) return null;
        const num = rows.slice(0, i).filter((x) => x.h >= 0.5 && x.kind !== "del").length + 1;
        const sweep = r.kind === "del" ? interpolate(r.t, [0, 6], [0, 100], clamp) : 100;
        const strike = r.kind === "del" ? interpolate(r.t, [3, 10], [0, 100], clamp) : 0;
        return (
          <div key={i} style={{ height: r.h, overflow: "hidden", position: "relative", display: "flex", alignItems: "center" }}>
            {r.kind !== "n" ? (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${sweep}%`,
                  background: r.kind === "del" ? "rgba(239,68,68,.16)" : `rgba(34,197,94,${interpolate(r.t, [0, 30], [0.32, 0.14], clamp)})`,
                  borderLeft: `4px solid ${r.kind === "del" ? C.err : C.ok}`,
                }}
              />
            ) : null}
            <span style={{ width: 40, textAlign: "center", fontFamily: FONT.code, fontSize: 22, color: r.kind === "del" ? C.errText : C.ok, zIndex: 1 }}>
              {r.kind === "del" ? "−" : r.kind === "ins" ? "+" : ""}
            </span>
            <span style={{ width: 46, fontFamily: FONT.code, fontSize: 19, color: C.text3, zIndex: 1 }}>{r.kind === "del" ? "" : num}</span>
            <span style={{ position: "relative", zIndex: 1, opacity: r.kind === "del" ? 0.75 : 1 }}>
              <CodeText toks={r.kind === "del" ? [[r.text, C.errText]] : hl(r.text)} size={25} />
              {r.kind === "del" ? (
                <span style={{ position: "absolute", left: 0, top: "52%", height: 3, width: `${strike}%`, background: C.errText, borderRadius: 2 }} />
              ) : null}
            </span>
          </div>
        );
      })}
      {AGENTS.map((a, who) => {
        const c = caretFor(who as 0 | 1);
        const yy = 24 + c.y;
        const x = 86 + c.text.length * 15 + 4; // end of the line the agent just wrote
        const blink = Math.floor(f / 7) % 2 === 0 || c.since < 20;
        return (
          <div key={a.name} style={{ position: "absolute", left: x, top: yy, transition: "none" }}>
            <div style={{ width: 4, height: LINE, background: a.color, opacity: blink ? 1 : 0.35 }} />
            <div
              style={{
                position: "absolute",
                left: 12,
                top: (LINE - 30) / 2, // beside the caret, in the empty space after the line
                background: a.color,
                color: C.onTint,
                fontFamily: FONT.ui,
                fontWeight: 700,
                fontSize: 17,
                padding: "3px 10px",
                borderRadius: 6,
                whiteSpace: "nowrap",
              }}
            >
              {a.name}
            </div>
          </div>
        );
      })}
    </div>
  );
};

// ----- Vibe Mode -----
const CARDS = [
  { who: "Claude", letter: "C", tint: C.claude, task: "Building the checkout page", state: "work" },
  { who: "Codex", letter: "X", tint: C.codex, task: "Writing payment tests", state: "work" },
  { who: "Claude", letter: "C", tint: C.claude, task: "Your code is ready", state: "done" },
  { who: "Gemini", letter: "G", tint: C.planner, task: "Refactoring cart.ts", state: "work" },
  { who: "Codex", letter: "X", tint: C.codex, task: "12 tests passed", state: "done" },
  { who: "Claude", letter: "C", tint: C.claude, task: "Adding dark mode", state: "work" },
  { who: "Gemini", letter: "G", tint: C.planner, task: "Your code is ready", state: "done" },
  { who: "Codex", letter: "X", tint: C.codex, task: "Fixing a flaky test", state: "work" },
  { who: "Claude", letter: "C", tint: C.claude, task: "Wrote the README", state: "done" },
];
const CARD_H = 124;
const CARD_GAP = 18;

const ProgressCard: React.FC<{ c: (typeof CARDS)[number]; f: number; seed: number }> = ({ c, f, seed }) => {
  const done = c.state === "done";
  const prog = done ? 1 : ((f * 0.012 + seed * 0.23) % 0.85) + 0.1;
  const accent = c.who === "Codex" ? C.indigo : C.builder;
  return (
    <div
      style={{
        height: CARD_H,
        borderRadius: 14,
        background: done ? "rgba(34,197,94,.08)" : C.bg2,
        border: `1px solid ${done ? "rgba(34,197,94,.45)" : C.line}`,
        padding: "18px 22px",
        display: "flex",
        flexDirection: "column",
        gap: 14,
        fontFamily: FONT.ui,
        boxShadow: "none",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <AgentTile letter={c.letter} color={c.tint} size={46} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <span style={{ color: C.text3, fontSize: 17 }}>{c.who}</span>
          <span style={{ color: done ? C.successText : C.text, fontSize: 24, fontWeight: 600 }}>
            {done ? <Icon name="check" size={24} color={C.successText} style={{ marginRight: 8, verticalAlign: "-4px" }} /> : null}
            {c.task}
          </span>
        </div>
        <span style={{ marginLeft: "auto" }}>
          <StatusDot color={done ? C.ok : accent} pulse={!done} />
        </span>
      </div>
      <div style={{ height: 6, borderRadius: 3, background: C.bg3, overflow: "hidden" }}>
        <div style={{ width: `${prog * 100}%`, height: "100%", background: done ? C.ok : `linear-gradient(90deg, ${accent}, ${C.blueBright})` }} />
      </div>
    </div>
  );
};

const VibeMode: React.FC<{ f: number; fps: number }> = ({ f, fps }) => {
  const enter = springAt(f, fps, 0, { damping: 14, stiffness: 220, mass: 0.8 });
  // how many cards have scrolled: one per beat, with a spring on each step
  let scroll = 0;
  S4_CARDS.forEach((at) => {
    scroll += springAt(f + S4_CUT, fps, at, { damping: 16, stiffness: 190, mass: 0.7 });
  });
  return (
    <AbsoluteFill style={{ scale: interpolate(enter, [0, 1], [1.1, 1]), opacity: interpolate(f, [0, 2], [0, 1], clamp) }}>
      <div style={{ position: "absolute", left: 120, top: 64, display: "flex", alignItems: "center", gap: 14 }}>
        <SwirlMark size={40} />
        <span style={{ fontFamily: FONT.ui, fontWeight: 600, fontSize: 32, color: C.text }}>Vibe Code Mode</span>
        <Pill color={C.builder} bg="rgba(56,189,248,.12)" style={{ marginLeft: 8 }}>
          <StatusDot color={C.builder} size={9} /> 3 agents working
        </Pill>
      </div>
      {/* the feed you watch while agents work */}
      <div
        style={{
          position: "absolute",
          left: 120,
          top: 132,
          width: 1000,
          height: 690,
          borderRadius: 16,
          overflow: "hidden",
          border: `1px solid ${C.line}`,
          background: "#1d5c7a",
          boxShadow: C.shadowXl,
        }}
      >
        {/* a drawn feed post: dawn surf, waves rolling */}
        <svg width="1000" height="690" viewBox="0 0 1000 690" style={{ position: "absolute", inset: 0 }}>
          <rect width="1000" height="400" fill="#ffb48f" />
          <rect y="250" width="1000" height="150" fill="#ff9a76" />
          <circle cx="640" cy={330 - f * 0.15} r="92" fill="#fff1d6" />
          <rect y="390" width="1000" height="300" fill="#1d5c7a" />
          {[0, 1, 2, 3, 4].map((i) => (
            <path
              key={i}
              d={`M ${-200 + ((f * (1.2 + i * 0.4)) % 200)} ${420 + i * 52}` + " q 50 -18 100 0" + " t 100 0".repeat(12)}
              fill="none"
              stroke={i % 2 ? "#7fc4d8" : "#f6fbfc"}
              strokeWidth={6 - i * 0.6}
              strokeLinecap="round"
              opacity={0.9 - i * 0.12}
            />
          ))}
        </svg>
        <div style={{ position: "absolute", left: 32, top: 28, display: "flex", alignItems: "center", gap: 14, fontFamily: FONT.ui }}>
          <span style={{ width: 52, height: 52, borderRadius: "50%", background: "#1d5c7a", border: "3px solid #fff" }} />
          <span style={{ color: "#fff", fontSize: 26, fontWeight: 600 }}>surf.daily</span>
        </div>
        <div style={{ position: "absolute", right: 30, bottom: 120, display: "flex", flexDirection: "column", gap: 26, alignItems: "center" }}>
          {["M12 21s-7-4.5-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6c-2.5 4.5-9.5 9-9.5 9z", "M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z", "M4 12l16-8-6 16-2.5-6.5z"].map((d) => (
            <svg key={d} width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinejoin="round">
              <path d={d} />
            </svg>
          ))}
        </div>
        <div style={{ position: "absolute", left: 36, bottom: 82, fontFamily: FONT.ui, fontWeight: 600, fontSize: 34, color: "#fff" }}>
          dawn patrol, 6 a.m.
        </div>
        <div style={{ position: "absolute", left: 36, right: 36, bottom: 50, height: 6, borderRadius: 3, background: "rgba(255,255,255,.2)" }}>
          <div style={{ width: `${30 + f * 0.08}%`, height: "100%", borderRadius: 3, background: "#fff" }} />
        </div>
        <div style={{ position: "absolute", left: 36, bottom: 16, color: "rgba(255,255,255,.75)", fontFamily: FONT.ui, fontSize: 18 }}>Feed · while your agents build</div>
      </div>
      {/* rolling agent progress cards */}
      <div style={{ position: "absolute", left: 1170, top: 64, width: 630, height: 860, overflow: "hidden", maskImage: "linear-gradient(transparent 0, black 60px, black 85%, transparent)" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: CARD_GAP, translate: `0 ${60 - scroll * (CARD_H + CARD_GAP) + f * -0.4}px` }}>
          {CARDS.concat(CARDS).map((c, i) => (
            <ProgressCard key={i} c={c} f={f} seed={i} />
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const S4Vibe: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = springAt(frame, fps, 0, { damping: 15, stiffness: 220, mass: 0.8 });
  const vibe = frame >= S4_CUT;
  return (
    <AbsoluteFill>
      <Backdrop glow={vibe ? C.planner : C.builder} glow2={vibe ? C.sky2 : C.err} intensity={0.8} />
      {!vibe ? (
        <>
          <AbsoluteFill style={{ alignItems: "center", paddingTop: 56 }}>
            <div style={{ scale: interpolate(enter, [0, 1], [0.9, 1]) * interpolate(frame, [0, S4_CUT], [1, 1.16], { ...clamp, easing: EASE_OUT }), transformOrigin: "0% 0%", opacity: enter }}>
              <Win brand width={1780} height={968} title="checkout.tsx — 2 agents editing">
                <DiffEditor f={frame} fps={fps} />
              </Win>
            </div>
          </AbsoluteFill>
        </>
      ) : (
        <>
          <VibeMode f={frame - S4_CUT} fps={fps} />
          <Headline at={S4_CUT + 2} size={96}>
            …or don’t
          </Headline>
        </>
      )}
      <Flash at={0} peak={0.3} />
      <Flash at={S4_CUT} color={C.planner} peak={0.6} dur={9} />
    </AbsoluteFill>
  );
};
