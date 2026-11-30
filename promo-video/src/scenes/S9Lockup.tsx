import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, SCENE } from "../theme";

const LEN = SCENE.lockup[1] - SCENE.lockup[0];
import { clamp, EASE_OUT, Flash, springAt, Wordmark } from "../ui";

export const S9Lockup: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const mark = springAt(frame, fps, 0, { damping: 9, stiffness: 260, mass: 0.8 });
  const word = interpolate(frame, [0, 14], [0.18, 1], { ...clamp, easing: EASE_OUT });
  const tag = springAt(frame, fps, 18, { damping: 16, stiffness: 180, mass: 0.8 });
  const cta = springAt(frame, fps, 28, { damping: 16, stiffness: 180, mass: 0.8 });
  const settle = interpolate(frame, [0, LEN], [1.06, 1], { ...clamp, easing: EASE_OUT });

  return (
    <AbsoluteFill style={{ background: C.ground, overflow: "hidden" }}>
      {/* flat app ground, no washes */}
      <AbsoluteFill
        style={{
          background: C.bg,
        }}
      />
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", scale: settle }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 34, translate: "0 -20px" }}>
          <div
            style={{
              scale: interpolate(mark, [0, 1], [0.6, 1]),
              clipPath: `inset(-10% ${100 - word * 100}% -10% 0)`,
            }}
          >
            <Wordmark height={210} />
          </div>
          <div style={{ fontFamily: FONT.ui, fontSize: 46, fontWeight: 500, color: C.textSoft, opacity: tag, translate: `0 ${interpolate(tag, [0, 1], [24, 0])}px` }}>
            Turn ideas into reality.
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 24, marginTop: 18, opacity: cta, translate: `0 ${interpolate(cta, [0, 1], [24, 0])}px` }}>
            <span
              style={{
                fontFamily: FONT.ui,
                fontWeight: 700,
                fontSize: 28,
                letterSpacing: "0.08em",
                color: C.ok,
                padding: "12px 26px",
                borderRadius: 999,
                background: "rgba(34,197,94,.1)",
                border: "1px solid rgba(34,197,94,.4)",
              }}
            >
              FREE · SOURCE AVAILABLE
            </span>
            <span style={{ color: C.lineStrong, fontSize: 30 }}>·</span>
            <span style={{ fontFamily: FONT.code, fontSize: 38, color: C.blueBright }}>breezecode.site</span>
          </div>
        </div>
      </AbsoluteFill>
      <Flash at={0} color={C.sky1} peak={0.7} dur={12} />
      {/* fade to black on the last frames */}
      <AbsoluteFill style={{ background: "#000", opacity: interpolate(frame, [LEN - 8, LEN], [0, 1], clamp) }} />
    </AbsoluteFill>
  );
};
