import React from "react";
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, SCENE, lb } from "../theme";
import { Backdrop, clamp, Flash, Headline, Icon, Pill, Pointer, springAt, StatusDot } from "../ui";

const START = SCENE.approve[0];
export const S7_CLICK = lb(89, START); // on the drop

const FILES = [
  ["src/auth.ts", "+64 −8"],
  ["src/auth.test.ts", "+71"],
  ["src/checkout.tsx", "+42 −17"],
  ["src/api/pay.ts", "+38 −6"],
  ["src/components/Button.tsx", "+21"],
  ["README.md", "+12"],
];

const PANEL = { left: 410, top: 170, width: 1100 };
const ROW = 62;
const HEAD_H = 92;
const BTN = { w: 330, h: 72 };
const btnTop = PANEL.top + HEAD_H + FILES.length * ROW + 26;
const btnLeft = PANEL.left + PANEL.width - 28 - BTN.w;

export const S7Approve: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = springAt(frame, fps, 0, { damping: 15, stiffness: 220, mass: 0.8 });
  const clicked = frame >= S7_CLICK;

  // deliberate glide on a curve, landing a few frames before the click
  const g = interpolate(frame, [8, S7_CLICK - 5], [0, 1], { ...clamp, easing: Easing.bezier(0.45, 0, 0.2, 1) });
  const p0 = { x: 1640, y: 1060 };
  const p1 = { x: 1700, y: 760 };
  const p2 = { x: btnLeft + BTN.w * 0.9, y: btnTop + BTN.h * 0.55 }; // tip clear of the label
  const cx = (1 - g) * (1 - g) * p0.x + 2 * (1 - g) * g * p1.x + g * g * p2.x;
  const cy = (1 - g) * (1 - g) * p0.y + 2 * (1 - g) * g * p1.y + g * g * p2.y;
  const press = interpolate(frame, [S7_CLICK - 2, S7_CLICK, S7_CLICK + 5], [0, 1, 0], clamp);
  const hover = g > 0.92;
  const ripple = interpolate(frame, [S7_CLICK, S7_CLICK + 18], [0, 1], clamp);
  const okPill = springAt(frame, fps, S7_CLICK + 4, { damping: 11, stiffness: 300, mass: 0.6 });

  return (
    <AbsoluteFill>
      <Backdrop glow={clicked ? C.ok : C.sky2} glow2={clicked ? C.sky2 : C.planner} intensity={0.7} />
      <Headline at={2} size={96}>
        <span style={{ color: C.blueBright }}>YOU</span> approve
      </Headline>
      <div
        style={{
          position: "absolute",
          ...PANEL,
          borderRadius: 16,
          background: C.bg1,
          border: `1px solid ${clicked ? "rgba(34,197,94,.5)" : C.line}`,
          boxShadow: C.shadowXl,
          fontFamily: FONT.ui,
          overflow: "hidden",
          opacity: enter,
          scale: interpolate(enter, [0, 1], [0.92, 1]),
          height: HEAD_H + FILES.length * ROW + BTN.h + 52,
        }}
      >
        <div style={{ height: HEAD_H, display: "flex", alignItems: "center", gap: 18, padding: "0 28px", borderBottom: `1px solid ${C.line}` }}>
          <span style={{ fontFamily: FONT.ui, fontWeight: 600, fontSize: 30, color: C.text }}>Review changes</span>
          <span style={{ color: C.text3, fontSize: 21 }}>
            6 files · <span style={{ color: C.successText }}>+248</span> <span style={{ color: C.errText }}>−31</span>
          </span>
          <span style={{ marginLeft: "auto", scale: clicked ? interpolate(okPill, [0, 1], [0.6, 1]) : 1 }}>
            {clicked ? (
              <Pill color={C.successText} bg="rgba(34,197,94,.14)" style={{ fontSize: 20 }}>
                <Icon name="check" size={20} color={C.successText} /> Your code is ready
              </Pill>
            ) : (
              <Pill color={C.warn} bg="rgba(245,158,11,.12)" style={{ fontSize: 20 }}>
                <StatusDot color={C.warn} size={9} /> Waiting for you
              </Pill>
            )}
          </span>
        </div>
        {FILES.map(([name, delta], i) => {
          const at = S7_CLICK + 4 + i * 3;
          const s = springAt(frame, fps, at, { damping: 12, stiffness: 320, mass: 0.5 });
          const done = frame >= at;
          return (
            <div key={name} style={{ height: ROW, display: "flex", alignItems: "center", gap: 16, padding: "0 28px", borderBottom: `1px solid ${C.bg3}`, background: done ? `rgba(34,197,94,${0.07 * s})` : "transparent" }}>
              <span style={{ width: 28, display: "grid", placeItems: "center" }}>
                {done ? (
                  <span style={{ display: "grid", scale: interpolate(s, [0, 1], [0.3, 1]) }}>
                    <Icon name="check" size={26} color={C.ok} stroke={2.8} />
                  </span>
                ) : (
                  <StatusDot color={C.warn} pulse={false} size={11} />
                )}
              </span>
              <span style={{ fontFamily: FONT.code, fontSize: 23, color: done ? C.text : C.textSoft }}>{name}</span>
              <span style={{ marginLeft: "auto", fontFamily: FONT.code, fontSize: 21, color: C.text3 }}>{delta}</span>
            </div>
          );
        })}
      </div>
      {/* footer buttons, in scene coordinates so the cursor can hit them exactly */}
      <div style={{ position: "absolute", left: btnLeft - 230, top: btnTop, height: BTN.h, display: "flex", alignItems: "center", opacity: enter, fontFamily: FONT.ui, fontSize: 24, color: C.text2 }}>
        Change course
      </div>
      <div
        style={{
          position: "absolute",
          left: btnLeft,
          top: btnTop,
          width: BTN.w,
          height: BTN.h,
          borderRadius: 12,
          background: clicked ? C.ok : C.blue,
          color: clicked ? C.onTint : C.onBlue,
          display: "grid",
          placeItems: "center",
          fontFamily: FONT.ui,
          fontWeight: 600,
          fontSize: 27,
          opacity: enter,
          scale: 1 - press * 0.06 + (hover && !clicked ? 0.02 : 0),
          boxShadow: `0 ${hover && !clicked ? 10 : 6}px ${hover && !clicked ? 24 : 16}px rgba(0,0,0,.45)`,
          overflow: "hidden",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {clicked ? <Icon name="check" size={26} color={C.onTint} stroke={2.8} /> : null}
          {clicked ? "Approved" : "Approve & build"}
        </span>
        {clicked ? (
          <div
            style={{
              position: "absolute",
              left: p2.x - btnLeft - 200,
              top: p2.y - btnTop - 200,
              width: 400,
              height: 400,
              borderRadius: "50%",
              background: "rgba(255,255,255,.45)",
              scale: ripple * 1.6,
              opacity: 1 - ripple,
            }}
          />
        ) : null}
      </div>
      <Pointer x={cx} y={cy} press={press} />
      <Flash at={0} peak={0.3} />
      <Flash at={S7_CLICK} color={C.ok} peak={0.3} dur={8} />
    </AbsoluteFill>
  );
};
