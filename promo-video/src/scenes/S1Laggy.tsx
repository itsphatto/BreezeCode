import React from "react";
import { AbsoluteFill, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, SCENE, lb } from "../theme";
import { Backdrop, clamp, Flash, Icon, shake, springAt } from "../ui";

const START = SCENE.laggy[0];
export const L1_FREEZE = 30; // local frame the editor locks up (record scratch)
export const L1_SLAM = lb(7, START); // red X on beat 7

const CODE = [
  "import { useState } from 'react';",
  "",
  "export function Checkout({ cart }) {",
  "  const [busy, setBusy] = useState(false);",
  "",
  "  function handleClick() {",
  "    setBusy(true);",
  "    submitOrder(cart).then(() =>",
];

// Characters typed so far: smooth until the freeze, then nothing.
const typed = (f: number) => Math.min(Math.floor(Math.max(0, f - 6) * 5.5), 400);

const GenericEditor: React.FC<{ f: number }> = ({ f }) => {
  let budget = typed(Math.min(f, L1_FREEZE));
  const frozen = f >= L1_FREEZE;
  const white = interpolate(f, [L1_FREEZE + 20, L1_FREEZE + 70], [0, 0.42], clamp);
  return (
    <div
      style={{
        width: 1300,
        height: 760,
        background: "#262626",
        border: "1px solid #474747",
        borderRadius: 6,
        overflow: "hidden",
        fontFamily: "Segoe UI, Arial, sans-serif",
        position: "relative",
        boxShadow: "0 30px 80px rgba(0,0,0,.6)",
      }}
    >
      <div style={{ height: 44, background: "#3c3c3c", display: "flex", alignItems: "center", padding: "0 16px", color: "#cfcfcf", fontSize: 17, gap: 18 }}>
        <span style={{ width: 16, height: 16, background: "#6b6b6b", borderRadius: 3 }} />
        <span>File</span>
        <span>Edit</span>
        <span>Selection</span>
        <span>View</span>
        <span style={{ flex: 1, textAlign: "center" }}>checkout.jsx - Generic Editor{frozen && f > L1_FREEZE + 18 ? " (Not Responding)" : ""}</span>
        <span style={{ display: "flex", gap: 22 }}>
          <Icon name="minus" size={18} stroke={1.8} />
          <Icon name="square" size={18} stroke={1.8} />
          <Icon name="x" size={18} stroke={1.8} />
        </span>
      </div>
      <div style={{ display: "flex", height: "100%" }}>
        <div style={{ width: 230, background: "#2d2d2d", borderRight: "1px solid #3d3d3d", padding: 16, color: "#9d9d9d", fontSize: 16, lineHeight: "30px" }}>
          {["src", "  components", "  checkout.jsx", "  cart.js", "  api.js", "package.json", "node_modules"].map((t) => (
            <div key={t} style={{ whiteSpace: "pre" }}>
              {t}
            </div>
          ))}
        </div>
        <div style={{ flex: 1, padding: "20px 24px", fontFamily: "Consolas, monospace", fontSize: 24, lineHeight: "40px", color: "#d4d4d4" }}>
          {CODE.map((line, i) => {
            const shown = line.slice(0, Math.max(0, budget));
            budget -= line.length + 1;
            return (
              <div key={i} style={{ display: "flex", whiteSpace: "pre" }}>
                <span style={{ width: 50, color: "#6e6e6e" }}>{i + 1}</span>
                <span>{shown}</span>
                {budget < 0 && budget > -line.length - 2 ? <span style={{ width: 3, background: "#d4d4d4", marginLeft: 1 }} /> : null}
              </div>
            );
          })}
        </div>
      </div>
      {/* Windows "not responding" white wash */}
      <div style={{ position: "absolute", inset: 0, background: "#fff", opacity: white }} />
    </div>
  );
};

const Spinner: React.FC<{ f: number }> = ({ f }) => {
  // stutters: only advances every 5th frame
  const held = Math.floor(f / 5) * 5;
  return (
    <svg width={110} height={110} viewBox="0 0 50 50" style={{ rotate: `${held * 14}deg` }}>
      {Array.from({ length: 12 }).map((_, i) => (
        <rect key={i} x="23" y="3" width="4" height="12" rx="2" fill="#fff" opacity={0.15 + (i / 12) * 0.85} transform={`rotate(${i * 30} 25 25)`} />
      ))}
    </svg>
  );
};

export const S1Laggy: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const open = springAt(frame, fps, 0, { damping: 16, stiffness: 200, mass: 0.8 });
  // Frame-drop feel after the freeze: the picture holds for random runs of frames.
  const frozen = frame >= L1_FREEZE;
  const hold = frozen ? Math.floor(frame / 4) * 4 : frame;
  const glitchOn = frozen && frame < L1_SLAM && random(`g${Math.floor(frame / 3)}`) > 0.72;
  const jx = glitchOn ? (random(`jx${hold}`) - 0.5) * 30 : 0;
  const jy = glitchOn ? (random(`jy${hold}`) - 0.5) * 14 : 0;

  const slam = springAt(frame, fps, L1_SLAM, { damping: 9, stiffness: 320, mass: 0.7 });
  const sk = shake(frame, L1_SLAM, 26, 8);
  const dim = interpolate(frame, [L1_SLAM, L1_SLAM + 8], [1, 0.45], clamp);

  return (
    <AbsoluteFill>
      <Backdrop glow="#3a3a3a" glow2="#2a2a2a" intensity={0.6} />
      <AbsoluteFill style={{ translate: `${sk.x}px ${sk.y}px`, rotate: `${sk.r}deg` }}>
        <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", opacity: dim }}>
          <div
            style={{
              scale: interpolate(open, [0, 1], [0.86, 1]) * 1.3,
              opacity: interpolate(frame, [0, 5], [0, 1], clamp),
              translate: `${jx}px ${jy + 30}px`,
              filter: glitchOn ? "saturate(0) contrast(1.4)" : undefined,
              position: "relative",
            }}
          >
            <GenericEditor f={frozen ? hold : frame} />
            {/* torn horizontal slices on dropped frames */}
            {glitchOn
              ? [0, 1, 2].map((i) => {
                  const y = random(`sy${hold}${i}`) * 700;
                  return (
                    <div
                      key={i}
                      style={{
                        position: "absolute",
                        left: (random(`sl${hold}${i}`) - 0.5) * 80,
                        top: y,
                        width: 1300,
                        height: 12 + random(`sh${hold}${i}`) * 40,
                        background: i === 1 ? "rgba(255,40,60,.35)" : "rgba(80,200,255,.25)",
                        mixBlendMode: "screen",
                      }}
                    />
                  );
                })
              : null}
            {frozen && frame > L1_FREEZE + 10 ? (
              <div style={{ position: "absolute", left: "50%", top: "52%", translate: "-50% -50%", opacity: 0.9 }}>
                <Spinner f={frame} />
              </div>
            ) : null}
          </div>
        </AbsoluteFill>

        {frame >= L1_SLAM ? (
          <AbsoluteFill style={{ justifyContent: "center", alignItems: "center" }}>
            <svg
              width={620}
              height={620}
              viewBox="0 0 100 100"
              style={{
                scale: interpolate(slam, [0, 1], [2.6, 1]),
                opacity: interpolate(frame, [L1_SLAM, L1_SLAM + 2], [0, 1], clamp),
                filter: "drop-shadow(0 14px 30px rgba(0,0,0,.6))",
                translate: "0 -60px",
              }}
            >
              <path d="M14 14 L86 86 M86 14 L14 86" stroke={C.err} strokeWidth="15" strokeLinecap="round" />
            </svg>
          </AbsoluteFill>
        ) : null}

        {frame >= L1_SLAM ? (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 120,
              textAlign: "center",
              fontFamily: FONT.display,
              fontWeight: 800,
              fontSize: 132,
              letterSpacing: "-0.03em",
              color: C.text,
              scale: interpolate(springAt(frame, fps, L1_SLAM + 2, { damping: 10, stiffness: 300, mass: 0.6 }), [0, 1], [1.8, 1]),
              opacity: interpolate(frame, [L1_SLAM + 2, L1_SLAM + 4], [0, 1], clamp),
              textShadow: "0 10px 60px rgba(0,0,0,.8)",
            }}
          >
            YOUR EDITOR <span style={{ color: C.err }}>SUCKS</span>
          </div>
        ) : null}
      </AbsoluteFill>
      <Flash at={L1_SLAM} color={C.err} peak={0.5} dur={10} />
    </AbsoluteFill>
  );
};
