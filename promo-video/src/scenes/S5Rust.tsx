import React from "react";
import { AbsoluteFill, Easing, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FONT, SCENE, lb } from "../theme";
import { Backdrop, clamp, Flash, Headline, Icon, Pill, springAt, Win } from "../ui";

const START = SCENE.rust[0];
const LEN = SCENE.rust[1] - START;
export const S5_LOAD = lb(58, START);
export const S5_SCROLL = lb(60, START);
const SCROLL_END = LEN - 22;
const TOTAL_LINES = 5_368_709; // a 500 MB log at ~100 bytes a line
const LINE = 40;
const ROWS = 19;

const fmt = (n: number) => n.toLocaleString("en-US");

const scrollPos = (f: number) =>
  TOTAL_LINES * 0.93 * interpolate(f, [S5_SCROLL, SCROLL_END], [0, 1], { ...clamp, easing: Easing.bezier(0.55, 0, 0.12, 1) });

const LEVELS = [
  ["INFO", C.blueText],
  ["INFO", C.blueText],
  ["INFO", C.blueText],
  ["DEBUG", C.text3],
  ["WARN", C.warn],
  ["ERROR", C.errText],
] as const;
const PATHS = ["/api/orders", "/api/cart", "/api/login", "/api/products", "/healthz", "/api/pay"];

const LogLine: React.FC<{ n: number }> = ({ n }) => {
  const r = (k: string) => random(`${k}${n}`);
  const [lvl, lc] = LEVELS[Math.floor(r("l") * LEVELS.length)];
  const s = Math.floor(n / 9) % 60;
  const ms = Math.floor(r("m") * 999);
  const status = lvl === "ERROR" ? 500 : lvl === "WARN" ? 429 : 200;
  return (
    <div style={{ height: LINE, display: "flex", alignItems: "center", fontFamily: FONT.code, fontSize: 22, whiteSpace: "pre" }}>
      <span style={{ width: 170, color: C.text3, textAlign: "right", paddingRight: 26 }}>{fmt(n)}</span>
      <span style={{ color: C.text3 }}>2024-03-14T09:{String(Math.floor(n / 540) % 60).padStart(2, "0")}:{String(s).padStart(2, "0")}.{String(ms).padStart(3, "0")}Z  </span>
      <span style={{ color: lc, width: 86 }}>{lvl}</span>
      <span style={{ color: C.code }}>GET {PATHS[Math.floor(r("p") * PATHS.length)]}/{Math.floor(r("i") * 99999)}  </span>
      <span style={{ color: status === 200 ? C.successText : C.errText }}>{status}</span>
      <span style={{ color: C.tkNum }}>  {Math.floor(r("t") * 240)}ms</span>
    </div>
  );
};

// The README benchmark (2026-11-23), scenario named on screen. No other speed claims.
export const S5_BENCH = Math.round(43.0 * 30) - START;
const BENCH = [
  { name: "Breeze Code", s: 5.7, color: C.blue },
  { name: "VS Code", s: 8.52, color: C.lineStrong },
];
const Bench: React.FC<{ f: number; fps: number }> = ({ f, fps }) => {
  if (f < S5_BENCH) return null;
  const s = springAt(f, fps, S5_BENCH, { damping: 16, stiffness: 200, mass: 0.8 });
  return (
    <div
      style={{
        position: "absolute",
        right: 150,
        top: 150,
        width: 640,
        padding: "26px 30px",
        borderRadius: 16,
        background: C.bg2,
        border: `1px solid ${C.lineHi}`,
        boxShadow: C.shadowXl,
        fontFamily: FONT.ui,
        opacity: s,
        translate: `0 ${interpolate(s, [0, 1], [24, 0])}px`,
      }}
    >
      <div style={{ color: C.text, fontSize: 28, fontWeight: 600 }}>Opening a 500 MB file</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 22 }}>
        {BENCH.map((b, i) => {
          const g = springAt(f, fps, S5_BENCH + 6 + i * 4, { damping: 18, stiffness: 140, mass: 0.9 });
          return (
            <div key={b.name} style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <span style={{ width: 150, color: i === 0 ? C.text : C.text2, fontSize: 22 }}>{b.name}</span>
              <span style={{ flex: 1, height: 26, borderRadius: 6, background: C.bg3, overflow: "hidden" }}>
                <span style={{ display: "block", height: "100%", width: `${(b.s / 8.52) * 100 * g}%`, background: b.color, borderRadius: 6 }} />
              </span>
              <span style={{ width: 92, textAlign: "right", fontFamily: FONT.code, fontSize: 24, color: i === 0 ? C.text : C.text2 }}>{(b.s * g).toFixed(2)} s</span>
            </div>
          );
        })}
      </div>
      <div style={{ color: C.text3, fontSize: 18, marginTop: 20 }}>Windows · i5-12500H · clean profiles · README benchmark</div>
    </div>
  );
};

export const S5Rust: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardIn = springAt(frame, fps, 0, { damping: 15, stiffness: 220, mass: 0.8 });
  const loaded = interpolate(frame, [S5_LOAD, S5_LOAD + 2], [0, 1], clamp);
  const big = springAt(frame, fps, S5_LOAD, { damping: 10, stiffness: 300, mass: 0.7 });
  const toEditor = springAt(frame, fps, S5_SCROLL - 6, { damping: 18, stiffness: 160, mass: 0.9 });

  const pos = scrollPos(frame);
  const vel = scrollPos(frame + 1) - pos; // lines per frame
  const blur = Math.min(6, Math.log10(1 + vel) * 1.3);
  const first = Math.floor(pos);
  const frac = (pos - first) * LINE;

  return (
    <AbsoluteFill>
      <Backdrop glow={C.tkNum} glow2={C.err} intensity={0.55} drift={0.25 + Math.min(4, vel / 4000)} />
      <svg width="0" height="0" style={{ position: "absolute" }}>
        <filter id="vblur" x="0" y="-10%" width="100%" height="120%">
          <feGaussianBlur stdDeviation={`0 ${blur.toFixed(2)}`} />
        </filter>
      </svg>


      {/* the file card and the giant size that loads in a blink */}
      <AbsoluteFill
        style={{
          justifyContent: "center",
          alignItems: "center",
          opacity: 1 - toEditor,
          scale: interpolate(toEditor, [0, 1], [1, 0.6]),
          translate: `0 ${interpolate(toEditor, [0, 1], [0, -260])}px`,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 26, opacity: cardIn, translate: `0 ${interpolate(cardIn, [0, 1], [40, 0])}px` }}>
          <div
            style={{
              fontFamily: FONT.display,
              fontWeight: 800,
              fontSize: 250,
              letterSpacing: "-0.05em",
              lineHeight: 1,
              color: frame >= S5_LOAD ? C.text : C.bg3,
              scale: frame >= S5_LOAD ? interpolate(big, [0, 1], [1.5, 1]) : 1,
            }}
          >
            500 MB
          </div>
          <div style={{ width: 860, padding: "20px 26px", background: C.bg2, border: `1px solid ${C.line}`, borderRadius: 14, fontFamily: FONT.ui, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 24, color: C.text }}>
              <span style={{ fontFamily: FONT.code }}>access-logs-2024.log</span>
              <span style={{ color: C.text3, fontSize: 20 }}>500 MB · {fmt(TOTAL_LINES)} lines</span>
              <span style={{ marginLeft: "auto" }}>
                {loaded >= 1 ? (
                  <Pill color={C.successText} bg="rgba(34,197,94,.12)">
                    <Icon name="check" size={18} color={C.successText} /> Opened
                  </Pill>
                ) : (
                  <Pill>Opening…</Pill>
                )}
              </span>
            </div>
            <div style={{ height: 8, borderRadius: 4, background: C.bg3, overflow: "hidden" }}>
              <div style={{ width: `${loaded * 100}%`, height: "100%", background: `linear-gradient(90deg, ${C.tkNum}, ${C.ok})` }} />
            </div>
          </div>
        </div>
      </AbsoluteFill>

      {/* the editor scrolling through millions of lines */}
      {frame >= S5_SCROLL - 6 ? (
        <AbsoluteFill style={{ alignItems: "center", paddingTop: 58, opacity: toEditor, scale: interpolate(toEditor, [0, 1], [1.08, 1]) }}>
          <Win
            brand
            width={1800}
            height={964}
            title="access-logs-2024.log"
            titleRight={
              <Pill color={C.tkNum} bg="rgba(253,186,116,.12)" style={{ marginRight: 12 }}>
                Rust file engine
              </Pill>
            }
          >
            <div style={{ position: "absolute", inset: 0, background: C.bg, overflow: "hidden" }}>
              <div style={{ position: "absolute", left: 0, right: 90, top: 12, translate: `0 ${-frac}px`, filter: blur > 0.3 ? "url(#vblur)" : undefined }}>
                {Array.from({ length: ROWS + 1 }).map((_, i) => (
                  <LogLine key={first + i} n={first + i + 1} />
                ))}
              </div>
              {/* speed streaks */}
              {vel > 50
                ? Array.from({ length: 10 }).map((_, i) => (
                    <div
                      key={i}
                      style={{
                        position: "absolute",
                        left: 200 + random(`stx${i}`) * 1200,
                        top: ((random(`sty${i}`) * 900 + frame * 140) % 1000) - 160,
                        width: 2,
                        height: 140 + random(`sth${i}`) * 120,
                        background: `linear-gradient(transparent, ${C.tkNum}aa, transparent)`,
                        opacity: Math.min(0.7, vel / 30000),
                      }}
                    />
                  ))
                : null}
              {/* minimap + scrollbar */}
              <div style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: 90, background: C.bg1, borderLeft: `1px solid ${C.line}` }}>
                {Array.from({ length: 70 }).map((_, i) => (
                  <div key={i} style={{ height: 3, margin: "6px 10px", width: `${30 + random(`mm${i}${Math.floor(pos / 50000)}`) * 60}%`, background: C.lineHi, borderRadius: 2 }} />
                ))}
                <div style={{ position: "absolute", left: 4, right: 4, top: `${(pos / TOTAL_LINES) * 92}%`, height: 46, background: "rgba(255,255,255,.14)", border: `1px solid ${C.lineStrong}`, borderRadius: 4 }} />
              </div>
            </div>
          </Win>
        </AbsoluteFill>
      ) : null}
      <Bench f={frame} fps={fps} />
      <Headline at={S5_LOAD}>
        <span style={{ color: C.tkNum }}>RUST</span>
        <span style={{ display: "inline-block", width: 40 }} />500 MB in 5.70 s
      </Headline>
      <Flash at={0} peak={0.3} />
      <Flash at={S5_LOAD} color={C.tkNum} peak={0.45} />
    </AbsoluteFill>
  );
};
