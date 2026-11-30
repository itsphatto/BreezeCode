import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  staticFile,
  interpolate,
  random,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { C, FONT } from "./theme";

// ---------- motion helpers ----------
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const EASE_OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const EASE_PANEL = Easing.bezier(0.32, 0.72, 0, 1);
export const EASE_IN = Easing.bezier(0.4, 0, 1, 1);

export const useSpring = (delay: number, config: Parameters<typeof spring>[0]["config"] = { damping: 14, stiffness: 180, mass: 0.8 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - delay, fps, config });
};

export const springAt = (frame: number, fps: number, delay: number, config = { damping: 14, stiffness: 180, mass: 0.8 }) =>
  spring({ frame: frame - delay, fps, config });

// Camera shake that decays after `at`.
export const shake = (frame: number, at: number, amp: number, decay = 12) => {
  const t = frame - at;
  if (t < 0 || t > decay * 4) return { x: 0, y: 0, r: 0 };
  const k = amp * Math.exp(-t / decay);
  return {
    x: (random(`sx${frame}`) * 2 - 1) * k,
    y: (random(`sy${frame}`) * 2 - 1) * k,
    r: (random(`sr${frame}`) * 2 - 1) * k * 0.04,
  };
};

// ---------- backdrop: the app's own ground, no glows or patterns ----------
// Props kept so scenes can call it unchanged; colour washes were removed in the redesign.
export const Backdrop: React.FC<{ glow?: string; glow2?: string; drift?: number; intensity?: number }> = () => (
  <AbsoluteFill style={{ backgroundColor: C.ground }}>
    <AbsoluteFill style={{ background: "radial-gradient(ellipse 70% 60% at 50% 45%, #18181b 0%, transparent 100%)" }} />
  </AbsoluteFill>
);

// ---------- slow camera push: the one move every product shot shares ----------
export const Camera: React.FC<{ children: React.ReactNode; from?: number; to?: number; len: number; origin?: string; style?: React.CSSProperties }> = ({
  children,
  from = 1,
  to = 1.06,
  len,
  origin = "50% 40%",
  style,
}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ scale: interpolate(frame, [0, len], [from, to], { ...clamp, easing: EASE_OUT }), transformOrigin: origin, ...style }}>
      {children}
    </AbsoluteFill>
  );
};

// ---------- caption: a lower third over a corner scrim, left-aligned ----------
export const Headline: React.FC<{
  at: number;
  children: React.ReactNode;
  top?: number;
  size?: number;
  color?: string;
  out?: number;
  style?: React.CSSProperties;
}> = ({ at, children, size = 88, color = C.text, out, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = springAt(frame, fps, at, { damping: 16, stiffness: 240, mass: 0.7 });
  const leave = out === undefined ? 0 : interpolate(frame, [out, out + 6], [0, 1], clamp);
  if (frame < at) return null;
  const o = interpolate(frame, [at, at + 4], [0, 1], clamp) * (1 - leave);
  return (
    <>
      <AbsoluteFill style={{ background: "linear-gradient(to top, rgba(14,14,16,.97) 0px, rgba(14,14,16,.9) 170px, rgba(14,14,16,0) 360px)", opacity: o, pointerEvents: "none" }} />
      <div
        style={{
          position: "absolute",
          left: 96,
          bottom: 82,
          maxWidth: 1720,
          fontFamily: FONT.display,
          fontWeight: 700,
          fontSize: size,
          letterSpacing: "-0.025em",
          lineHeight: 1.04,
          color,
          opacity: o,
          translate: `0 ${interpolate(s, [0, 1], [40, 0])}px`,
          clipPath: `inset(${interpolate(s, [0, 1], [100, -20])}% -10% -20% -10%)`,
          ...style,
        }}
      >
        {children}
      </div>
    </>
  );
};

// ---------- the Breeze mark and wordmark: the repo's own files (assets/brand), never redrawn ----------
export const SwirlMark: React.FC<{ size: number }> = ({ size }) => (
  <Img src={staticFile("brand/Icon.png")} style={{ width: size, height: size, display: "block", flexShrink: 0 }} />
);
// BreezeCode.png is 2900x500 white ink: the swirl plus the name, as in the app's title bar.
export const Wordmark: React.FC<{ height: number; style?: React.CSSProperties }> = ({ height, style }) => (
  <Img src={staticFile("brand/BreezeCode.png")} style={{ height, width: (height * 2900) / 500, display: "block", flexShrink: 0, ...style }} />
);

// ---------- icons: drawn on a 24px grid, 2px stroke in the text colour (the app's icon style) ----------
const ICONS = {
  check: <path d="M20 6 9 17l-5-5" />,
  x: <path d="M18 6 6 18M6 6l12 12" />,
  minus: <path d="M5 12h14" />,
  square: <rect x="5" y="5" width="14" height="14" rx="1.5" />,
  pause: (
    <>
      <rect x="6" y="4" width="4" height="16" rx="1" />
      <rect x="14" y="4" width="4" height="16" rx="1" />
    </>
  ),
};
export const Icon: React.FC<{ name: keyof typeof ICONS; size?: number; color?: string; stroke?: number; style?: React.CSSProperties }> = ({
  name,
  size = 20,
  color = "currentColor",
  stroke = 2.2,
  style,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, ...style }}>
    {ICONS[name]}
  </svg>
);

// ---------- window chrome ----------
export const Win: React.FC<{
  title?: string;
  brand?: boolean;
  width: number;
  height: number;
  children?: React.ReactNode;
  style?: React.CSSProperties;
  titleRight?: React.ReactNode;
  generic?: boolean;
}> = ({ title, brand, width, height, children, style, titleRight, generic }) => (
  <div
    style={{
      width,
      height,
      borderRadius: 16,
      border: `1px solid ${generic ? "#4a4a4a" : C.line}`,
      background: generic ? "#2b2b2b" : C.bg,
      boxShadow: C.shadowXl,
      overflow: "hidden",
      display: "flex",
      flexDirection: "column",
      fontFamily: FONT.ui,
      ...style,
    }}
  >
    <div
      style={{
        height: 54,
        flexShrink: 0,
        display: "flex",
        alignItems: "center",
        gap: 14,
        padding: "0 0 0 20px",
        background: generic ? "#3a3a3a" : C.bg,
        borderBottom: `1px solid ${generic ? "#4a4a4a" : C.line}`,
        color: generic ? "#c8c8c8" : C.textSoft,
        fontSize: 19,
      }}
    >
      {brand ? (
        <>
          <Wordmark height={24} />
          <span style={{ display: "flex", gap: 22, marginLeft: 18, color: C.text3, fontSize: 17 }}>
            <span>File</span>
            <span>Edit</span>
            <span>View</span>
            <span>Run</span>
          </span>
        </>
      ) : null}
      <span style={{ flex: 1, textAlign: "center", color: generic ? "#d0d0d0" : C.text2, fontSize: 18 }}>{title}</span>
      {titleRight}
      <span style={{ display: "flex", color: generic ? "#bbb" : C.text3 }}>
        {(["minus", "square", "x"] as const).map((g) => (
          <span key={g} style={{ width: 62, display: "grid", placeItems: "center" }}>
            <Icon name={g} size={18} stroke={1.8} />
          </span>
        ))}
      </span>
    </div>
    <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>{children}</div>
  </div>
);

// ---------- agents ----------
// Agent logos are the app's own files (assets/icons), set up the way the app does: Claude's white mark
// on its orange tile at .68 scale, Codex and Gemini as full-tile artwork. Roles without a logo keep a letter.
const AGENT_LOGO: Record<string, { file: string; scale: number; tile: boolean }> = {
  C: { file: "agents/claude_white.png", scale: 0.68, tile: true },
  X: { file: "agents/codex.png", scale: 1, tile: false },
  G: { file: "agents/gemini.svg", scale: 1, tile: false },
};
export const AgentTile: React.FC<{ letter: string; color: string; size?: number; ink?: string }> = ({ letter, color, size = 40, ink = C.onTint }) => {
  const logo = AGENT_LOGO[letter];
  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.26,
        background: logo && !logo.tile ? "transparent" : color,
        color: ink,
        display: "grid",
        placeItems: "center",
        overflow: "hidden",
        fontFamily: FONT.display,
        fontWeight: 700,
        fontSize: size * 0.48,
        flexShrink: 0,
      }}
    >
      {logo ? <Img src={staticFile(logo.file)} style={{ width: size * logo.scale, height: size * logo.scale, objectFit: "contain" }} /> : letter}
    </div>
  );
};

export const StatusDot: React.FC<{ color: string; pulse?: boolean; size?: number }> = ({ color, pulse = true, size = 12 }) => {
  const frame = useCurrentFrame();
  const p = pulse ? (Math.sin(frame / 4) + 1) / 2 : 0;
  return (
    <span
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: color,
        boxShadow: `0 0 0 ${2 + p * 3}px ${color}33`,
        display: "inline-block",
        flexShrink: 0,
      }}
    />
  );
};

export const AgentBadge: React.FC<{
  name: string;
  letter: string;
  tint: string;
  status: string;
  statusColor: string;
  style?: React.CSSProperties;
  pulse?: boolean;
}> = ({ name, letter, tint, status, statusColor, style, pulse = true }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 14,
      padding: "12px 18px 12px 12px",
      background: C.bg2,
      border: `1px solid ${C.line}`,
      borderRadius: 14,
      fontFamily: FONT.ui,
      ...style,
    }}
  >
    <AgentTile letter={letter} color={tint} size={44} />
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span style={{ color: C.text, fontSize: 25, fontWeight: 600 }}>{name}</span>
      <span style={{ display: "flex", alignItems: "center", gap: 8, color: statusColor, fontSize: 20 }}>
        <StatusDot color={statusColor} pulse={pulse} size={10} />
        {status}
      </span>
    </div>
  </div>
);

export const Pill: React.FC<{ children: React.ReactNode; color?: string; bg?: string; style?: React.CSSProperties }> = ({
  children,
  color = C.text2,
  bg = C.bg3,
  style,
}) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      gap: 8,
      padding: "6px 14px",
      borderRadius: 999,
      background: bg,
      color,
      fontFamily: FONT.ui,
      fontWeight: 600,
      fontSize: 20,
      ...style,
    }}
  >
    {children}
  </span>
);

// ---------- code ----------
export type Tok = [string, string?];
export const CodeText: React.FC<{ toks: Tok[]; size?: number }> = ({ toks, size = 24 }) => (
  <span style={{ fontFamily: FONT.code, fontSize: size, whiteSpace: "pre", color: C.code }}>
    {toks.map(([t, c], i) => (
      <span key={i} style={{ color: c ?? C.code }}>
        {t}
      </span>
    ))}
  </span>
);

// ---------- pointer cursor ----------
export const Pointer: React.FC<{ x: number; y: number; press?: number }> = ({ x, y, press = 0 }) => (
  <svg
    width={46}
    height={56}
    viewBox="0 0 23 28"
    style={{ position: "absolute", left: x, top: y, scale: 1 - press * 0.12, transformOrigin: "0 0", filter: "drop-shadow(0 6px 10px rgba(0,0,0,.55))" }}
  >
    <path d="M1 1 L1 22 L6.5 16.8 L10.2 25.5 L14 23.9 L10.4 15.4 L18 15.4 Z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);

// ---------- full-screen flash on cuts ----------
// A brief white lift on a cut. Kept small: big colour washes made frames unreadable and tiring.
export const Flash: React.FC<{ at: number; color?: string; dur?: number; peak?: number }> = ({ at, dur = 6, peak = 0.3 }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [at, at + 1, at + dur], [0, Math.min(0.22, peak * 0.4), 0], clamp);
  if (o <= 0) return null;
  return <AbsoluteFill style={{ background: "#fff", opacity: o, mixBlendMode: "screen", pointerEvents: "none" }} />;
};

