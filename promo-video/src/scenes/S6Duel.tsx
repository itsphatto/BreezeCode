import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { hl } from "../code";
import { C, FONT, SCENE, lb } from "../theme";
import { AgentTile, Backdrop, clamp, CodeText, Flash, Headline, Icon, Pill, shake, springAt, StatusDot, Win } from "../ui";

const START = SCENE.duel[0];
export const S6_SPLIT = lb(73, START);
export const S6_ARGS = [74, 76, 78].map((k) => lb(k, START));
export const S6_CLASH = lb(79, START);
export const S6_JUDGE = lb(81, START);
export const S6_RESOLVE = lb(83, START);

const HEAD = ["const tax = round(subtotal * TAX_RATE, 2);"];
const THEIRS = ["const tax = subtotal * TAX_RATE;", "const wallet = enableApplePay(cart);"];
// the merged block in its function, so the result reads as real code
const MERGED: { line: string; add?: boolean }[] = [
  { line: "export function totals(cart) {" },
  { line: "  const subtotal = sum(cart);" },
  { line: "  const tax = round(subtotal * TAX_RATE, 2);", add: true },
  { line: "  const wallet = enableApplePay(cart);", add: true },
  { line: "  return { subtotal, tax, wallet };" },
  { line: "}" },
];

const ARGS: { side: 0 | 1; text: string }[] = [
  { side: 0, text: "HEAD rounds the tax. Keep it." },
  { side: 1, text: "feature/pay adds Apple Pay." },
  { side: 0, text: "Yours drops the rounding." },
];

const CodeRow: React.FC<{ line: string; bg?: string; mark?: string; markColor?: string; size?: number }> = ({ line, bg, mark = "", markColor = C.text3, size = 23 }) => (
  <div style={{ display: "flex", alignItems: "center", height: Math.round(size * 1.75), background: bg, padding: "0 16px" }}>
    <span style={{ width: 26, fontFamily: FONT.code, color: markColor, fontSize: 22 }}>{mark}</span>
    <CodeText toks={hl(line)} size={size} />
  </div>
);

const Marker: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ height: 38, display: "flex", alignItems: "center", padding: "0 16px", fontFamily: FONT.code, fontSize: 21, color: C.errText, fontWeight: 600 }}>{text}</div>
);

const DuelCard: React.FC<{ side: 0 | 1; f: number; fps: number; x: number; dim: number }> = ({ side, f, fps, x, dim }) => {
  const isL = side === 0;
  const name = isL ? "Claude" : "Codex";
  const accent = isL ? C.builder : C.indigo;
  const lines = isL ? HEAD : THEIRS;
  const branch = isL ? "Keeps HEAD" : "Keeps feature/pay";
  const myArgs = ARGS.map((a, i) => ({ ...a, at: S6_ARGS[i] })).filter((a) => a.side === side && f >= a.at);
  return (
    <div style={{ position: "absolute", left: 960 + x - 320, top: 230, width: 640, opacity: dim, fontFamily: FONT.ui, scale: 1.24, transformOrigin: "50% 0" }}>
      <div
        style={{
          background: C.bg2,
          border: `1px solid ${C.line}`,
          borderRadius: 16,
          overflow: "hidden",
          boxShadow: C.shadowXl,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "16px 18px", borderBottom: `1px solid ${C.line}` }}>
          <AgentTile letter={isL ? "C" : "X"} color={isL ? C.claude : C.codex} size={48} />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ color: C.text, fontSize: 24, fontWeight: 600 }}>{name}</span>
            <span style={{ color: accent, fontSize: 18, display: "flex", alignItems: "center", gap: 8 }}>
              <StatusDot color={accent} size={9} /> {branch}
            </span>
          </div>
          <Pill color={C.errText} bg="rgba(239,68,68,.12)" style={{ marginLeft: "auto" }}>
            Conflict
          </Pill>
        </div>
        <div style={{ padding: "10px 0" }}>
          {lines.map((l) => (
            <CodeRow key={l} line={l} bg={isL ? "rgba(56,189,248,.08)" : "rgba(91,109,255,.1)"} mark="+" markColor={accent} size={22} />
          ))}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 18, alignItems: isL ? "flex-start" : "flex-end" }}>
        {myArgs.map((a) => {
          const s = springAt(f, fps, a.at, { damping: 12, stiffness: 280, mass: 0.6 });
          return (
            <div
              key={a.text}
              style={{
                padding: "14px 20px",
                borderRadius: isL ? "4px 14px 14px 14px" : "14px 4px 14px 14px",
                background: C.bg3,
                border: `1px solid ${C.lineHi}`,
                color: C.text,
                fontSize: 24,
                scale: interpolate(s, [0, 1], [0.6, 1]),
                opacity: s,
                transformOrigin: isL ? "0 0" : "100% 0",
              }}
            >
              {a.text}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const S6Duel: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const panelIn = springAt(frame, fps, 0, { damping: 15, stiffness: 220, mass: 0.8 });
  const split = springAt(frame, fps, S6_SPLIT, { damping: 14, stiffness: 150, mass: 0.9 });
  const tension = interpolate(frame, [S6_SPLIT, S6_CLASH], [0, 40], clamp);
  const nudge = S6_ARGS.reduce((acc, at) => {
    const t = frame - at;
    return acc + (t >= 0 ? 34 * Math.exp(-t / 5) * Math.sin(Math.min(Math.PI, t / 2.2)) : 0);
  }, 0);
  // the clash: rush in to touch, then bounce apart
  const rush = interpolate(frame, [S6_CLASH - 4, S6_CLASH], [0, 1], clamp);
  const bounce = springAt(frame, fps, S6_CLASH + 1, { damping: 10, stiffness: 160, mass: 0.8 });
  const clashIn = rush * (1 - bounce) * 120 - bounce * 50;
  const off = interpolate(split, [0, 1], [0, 520]) - tension - nudge - clashIn;
  const dim = interpolate(frame, [S6_JUDGE, S6_JUDGE + 10], [1, 0.45], clamp) * interpolate(frame, [S6_RESOLVE, S6_RESOLVE + 6], [1, 0], clamp);

  const judge = springAt(frame, fps, S6_JUDGE, { damping: 13, stiffness: 200, mass: 0.8 });
  const resolve = springAt(frame, fps, S6_RESOLVE, { damping: 11, stiffness: 260, mass: 0.7 });
  const sk = shake(frame, S6_CLASH, 30, 7);
  const sk2 = S6_ARGS.reduce((a, at) => {
    const s = shake(frame, at, 8, 4);
    return { x: a.x + s.x, y: a.y + s.y };
  }, { x: 0, y: 0 });

  return (
    <AbsoluteFill>
      <Backdrop glow={C.err} glow2={C.indigo} intensity={frame >= S6_RESOLVE ? 0.4 : 0.75} />
      <AbsoluteFill style={{ translate: `${sk.x + sk2.x}px ${sk.y + sk2.y}px`, rotate: `${sk.r}deg` }}>
        {/* the merge window is the stage the duel happens in */}
        <AbsoluteFill style={{ alignItems: "center", paddingTop: 36, opacity: panelIn }}>
          <Win brand width={1840} height={1008} title="checkout.ts — Conflict Duel" />
        </AbsoluteFill>
        {/* the original conflict panel */}
        {frame < S6_SPLIT + 8 ? (
          <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
            <div
              style={{
                width: 1200,
                background: C.bg1,
                border: `1px solid ${C.line}`,
                borderRadius: 16,
                overflow: "hidden",
                fontFamily: FONT.ui,
                boxShadow: C.shadowXl,
                opacity: panelIn * interpolate(frame, [S6_SPLIT, S6_SPLIT + 8], [1, 0], clamp),
                scale: interpolate(panelIn, [0, 1], [0.9, 1]) * interpolate(frame, [S6_SPLIT, S6_SPLIT + 8], [1, 1.06], clamp),
                clipPath: `inset(0 ${interpolate(split, [0, 0.5], [0, 50], clamp)}% 0 ${interpolate(split, [0, 0.5], [0, 50], clamp)}%)`,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "18px 22px", borderBottom: `1px solid ${C.line}` }}>
                <span style={{ fontFamily: FONT.code, fontSize: 24, color: C.text }}>checkout.ts</span>
                <span style={{ color: C.text3, fontSize: 20 }}>feature/pay → main</span>
                <Pill color={C.errText} bg="rgba(239,68,68,.14)" style={{ marginLeft: "auto" }}>
                  <StatusDot color={C.err} size={9} /> Merge conflict
                </Pill>
              </div>
              <div style={{ padding: "12px 0" }}>
                <Marker text="<<<<<<< HEAD" />
                {HEAD.map((l) => (
                  <CodeRow key={l} line={l} bg="rgba(56,189,248,.08)" />
                ))}
                <Marker text="=======" />
                {THEIRS.map((l) => (
                  <CodeRow key={l} line={l} bg="rgba(91,109,255,.1)" />
                ))}
                <Marker text=">>>>>>> feature/pay" />
              </div>
            </div>
          </AbsoluteFill>
        ) : null}

        {frame >= S6_SPLIT ? (
          <>
            <DuelCard side={0} f={frame} fps={fps} x={-off} dim={dim} />
            <DuelCard side={1} f={frame} fps={fps} x={off} dim={dim} />
            {frame < S6_RESOLVE ? (
              <div
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 262,
                  textAlign: "center",
                  fontFamily: FONT.display,
                  fontWeight: 800,
                  fontSize: 54,
                  color: C.err,
                  opacity: split * dim,
                  scale: 1 + nudge / 200 + (frame >= S6_CLASH ? 0.5 * Math.exp(-(frame - S6_CLASH) / 6) : 0),

                }}
              >
                VS
              </div>
            ) : null}
          </>
        ) : null}

        {/* the judge */}
        {frame >= S6_JUDGE ? (
          <div
            style={{
              position: "absolute",
              left: 960 - 480,
              top: interpolate(judge, [0, 1], [-260, 700]) + interpolate(resolve, [0, 1], [0, -40]),
              width: 960,
              padding: "20px 24px",
              borderRadius: 16,
              background: C.glassStrong,
              border: `1px solid ${C.glassLine}`,
              backdropFilter: "blur(22px) saturate(160%)",
              boxShadow: C.shadowXl,
              fontFamily: FONT.ui,
              display: "flex",
              gap: 18,
              alignItems: "center",
            }}
          >
            <div style={{ width: 60, height: 60, borderRadius: 16, background: C.planner, display: "grid", placeItems: "center", flexShrink: 0 }}>
              <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke={C.onTint} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 3v18M7 21h10M4 7h16M6 7l-3 7a3.5 3.5 0 0 0 6 0L6 7M18 7l-3 7a3.5 3.5 0 0 0 6 0l-3-7" />
              </svg>
            </div>
            <div>
              <div style={{ color: C.planner, fontSize: 22, fontWeight: 600, display: "flex", alignItems: "center", gap: 10 }}>Judge <StatusDot color={C.planner} size={10} /> <span style={{ color: C.text2, fontWeight: 400 }}>read both sides</span></div>
              <div style={{ color: C.text, fontSize: 32, fontWeight: 500 }}>Keep both: the rounding fix and Apple Pay.</div>
            </div>
          </div>
        ) : null}

        {/* the merged result */}
        {frame >= S6_RESOLVE ? (
          <AbsoluteFill style={{ alignItems: "center", paddingTop: 130 }}>
            <div
              style={{
                width: 1640,
                background: C.bg1,
                border: `1px solid rgba(34,197,94,.5)`,
                borderRadius: 16,
                overflow: "hidden",
                fontFamily: FONT.ui,
                boxShadow: C.shadowXl,
                scale: interpolate(resolve, [0, 1], [0.7, 1]),
                opacity: interpolate(frame, [S6_RESOLVE, S6_RESOLVE + 3], [0, 1], clamp),
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "18px 22px", borderBottom: `1px solid ${C.line}` }}>
                <span style={{ fontFamily: FONT.code, fontSize: 24, color: C.text }}>checkout.ts</span>
                <span style={{ display: "flex", alignItems: "center", gap: 10, color: C.text2, fontSize: 22 }}><AgentTile letter="J" color={C.planner} size={36} />Judge merged both sides</span>
                <Pill color={C.successText} bg="rgba(34,197,94,.14)" style={{ marginLeft: "auto" }}>
                  <Icon name="check" size={18} color={C.successText} /> Resolved
                </Pill>
              </div>
              <div style={{ padding: "12px 0" }}>
                {MERGED.map((m, i) => {
                  const s = springAt(frame, fps, S6_RESOLVE + 3 + i * 2, { damping: 14, stiffness: 240, mass: 0.6 });
                  return (
                    <div key={m.line} style={{ opacity: s, translate: `${interpolate(s, [0, 1], [-30, 0])}px 0` }}>
                      <CodeRow line={m.line} bg={m.add ? "rgba(34,197,94,.12)" : undefined} mark={m.add ? "+" : ""} markColor={C.ok} size={34} />
                    </div>
                  );
                })}
              </div>
            </div>
          </AbsoluteFill>
        ) : null}
      </AbsoluteFill>
      <Headline at={S6_SPLIT} size={96} out={S6_RESOLVE - 6}>
        Conflict <span style={{ color: C.err }}>Duel</span>
      </Headline>
      <Headline at={S6_RESOLVE} size={96}>
        Merged. <span style={{ color: C.ok }}>Both kept.</span>
      </Headline>
      <Flash at={0} peak={0.3} />
      <Flash at={S6_CLASH} peak={0.75} dur={8} />
      <Flash at={S6_RESOLVE} color={C.ok} peak={0.35} />
    </AbsoluteFill>
  );
};
