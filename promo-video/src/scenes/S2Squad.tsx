import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { hl } from "../code";
import { BEAT, C, FONT, SCENE, lb } from "../theme";
import { AgentBadge, Backdrop, clamp, CodeText, EASE_OUT, Flash, Headline, Icon, springAt, Win } from "../ui";

const START = SCENE.squad[0];
export const S2_SEND = lb(15, START);
export const S2_DROP = lb(22, START);
export const S2_TYPE_START = 6;
export const S2_BURSTS = 8; // typing bursts, one per half beat

const PROMPT: { t: string; tag?: boolean }[] = [
  { t: "@Claude", tag: true },
  { t: " build the auth API   " },
  { t: "@Codex", tag: true },
  { t: " write the tests" },
];
const PROMPT_LEN = PROMPT.reduce((n, p) => n + p.t.length, 0);

const CLAUDE_CODE = [
  "export async function login(req, res) {",
  "  const { email, password } = req.body;",
  "  const user = await db.user.find({ email });",
  "  if (!user) return res.status(401).end();",
  "  const ok = await verify(password, user.hash);",
  "  if (!ok) return res.status(401).end();",
  "  const token = sign({ id: user.id }, SECRET);",
  "  res.cookie('session', token, { httpOnly: true });",
  "  return res.json({ id: user.id });",
  "}",
  "",
  "export function logout(req, res) {",
  "  res.clearCookie('session');",
  "  return res.status(204).end();",
  "}",
];
const CODEX_CODE = [
  "import { login, logout } from './auth';",
  "",
  "describe('login', () => {",
  "  it('rejects a wrong password', async () => {",
  "    const res = await call(login, bad);",
  "    expect(res.status).toBe(401);",
  "  });",
  "  it('sets an httpOnly cookie', async () => {",
  "    const res = await call(login, good);",
  "    expect(res.cookie.httpOnly).toBe(true);",
  "  });",
  "  it('logs out cleanly', async () => {",
  "    expect((await call(logout)).status).toBe(204);",
  "  });",
  "});",
];

// Lines streamed by local frame f: steady before the drop, double speed after it.
const linesAt = (f: number, offset: number) => {
  const t0 = S2_SEND + 14 + offset;
  if (f < t0) return 0;
  const pre = Math.min(f, S2_DROP) - t0;
  const post = Math.max(0, f - S2_DROP);
  return Math.floor(pre / 13 + post / 6);
};

const Pane: React.FC<{
  f: number;
  code: string[];
  offset: number;
  name: string;
  letter: string;
  tint: string;
  accent: string;
  file: string;
  steps: string[];
}> = ({ f, code, offset, name, letter, tint, accent, file, steps }) => {
  const n = Math.min(code.length, linesAt(f, offset));
  const done = n >= code.length;
  const progress = n / code.length;
  const LINE = 42;
  const visible = 11;
  const scrollY = Math.max(0, n - visible) * LINE;
  const stepCount = Math.min(steps.length, Math.floor((n / code.length) * steps.length + 0.4));
  return (
    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <AgentBadge
          name={name}
          letter={letter}
          tint={tint}
          status={done ? "Done" : "Working"}
          statusColor={done ? C.ok : accent}
          pulse={!done}
          style={{ borderColor: done ? `${C.ok}88` : C.line }}
        />
        <span style={{ fontFamily: FONT.code, fontSize: 21, color: C.text3, marginLeft: "auto" }}>{file}</span>
      </div>
      <div
        style={{
          flex: 1,
          background: C.bg1,
          border: `1px solid ${C.line}`,
          borderRadius: 12,
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div style={{ position: "absolute", left: 0, right: 0, top: 14, translate: `0 ${-scrollY}px` }}>
          {code.slice(0, n).map((line, i) => {
            const age = n - i;
            return (
              <div
                key={i}
                style={{
                  height: LINE,
                  display: "flex",
                  alignItems: "center",
                  background: age < 3 ? `rgba(34,197,94,${0.18 - age * 0.05})` : "transparent",
                  paddingLeft: 10,
                }}
              >
                <span style={{ width: 22, color: C.ok, fontFamily: FONT.code, fontSize: 20 }}>+</span>
                <span style={{ width: 38, color: C.text3, fontFamily: FONT.code, fontSize: 18 }}>{i + 1}</span>
                <CodeText toks={hl(line)} size={24} />
              </div>
            );
          })}
        </div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {steps.slice(0, stepCount).map((s) => (
          <div key={s} style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 22, color: C.text2, fontFamily: FONT.ui }}>
            <Icon name="check" size={22} color={C.successText} />
            {s}
          </div>
        ))}
      </div>
      <div style={{ height: 6, background: C.bg3, borderRadius: 3, overflow: "hidden" }}>
        <div
          style={{
            width: `${progress * 100}%`,
            height: "100%",
            background: done ? C.ok : `linear-gradient(90deg, ${accent}, ${C.blueBright})`,

          }}
        />
      </div>
    </div>
  );
};

export const S2Squad: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = springAt(frame, fps, 0, { damping: 13, stiffness: 240, mass: 0.8 });
  const half = BEAT / 2;
  // characters typed: each half-beat burst types its share in 5 frames
  const per = PROMPT_LEN / S2_BURSTS;
  const burst = Math.floor((frame - S2_TYPE_START) / half);
  const within = (frame - S2_TYPE_START - burst * half) / 5;
  const chars = frame < S2_TYPE_START ? 0 : Math.min(PROMPT_LEN, Math.round(per * (Math.min(burst, S2_BURSTS) + (burst < S2_BURSTS ? Math.min(1, within) : 0))));

  const sent = springAt(frame, fps, S2_SEND, { damping: 16, stiffness: 170, mass: 0.9 });
  const panesIn = springAt(frame, fps, S2_SEND + 4, { damping: 14, stiffness: 160, mass: 0.9 });
  const pulse = interpolate(frame, [S2_DROP, S2_DROP + 10], [1.025, 1], clamp);

  let left = chars;
  return (
    <AbsoluteFill>
      <Backdrop glow={C.builder} glow2={C.indigo} intensity={0.9} />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 62 }}>
        <div
          style={{
            scale: interpolate(enter, [0, 1], [1.18, 1]) * pulse * interpolate(frame, [S2_SEND, S2_DROP + 60], [1, 1.07], { ...clamp, easing: EASE_OUT }),
            transformOrigin: "50% 25%",
            opacity: interpolate(frame, [0, 3], [0, 1], clamp),
            filter: `blur(${interpolate(enter, [0, 0.5], [14, 0], clamp)}px)`,
          }}
        >
          <Win brand width={1800} height={956} title="my-shop — Agent Board">
            <div style={{ position: "absolute", inset: 0, padding: 28, display: "flex", gap: 28 }}>
              <div
                style={{
                  flex: 1,
                  display: "flex",
                  gap: 28,
                  paddingBottom: 110,
                  opacity: panesIn,
                }}
              >
                <div style={{ flex: 1, display: "flex", translate: `${interpolate(panesIn, [0, 1], [-160, 0])}px 0` }}>
                  <Pane f={frame} code={CLAUDE_CODE} offset={0} name="Claude" letter="C" tint={C.claude} accent={C.builder} file="src/auth.ts" steps={["Read routes.ts", "Edited auth.ts", "Added logout()"]} />
                </div>
                <div style={{ flex: 1, display: "flex", translate: `${interpolate(panesIn, [0, 1], [160, 0])}px 0` }}>
                  <Pane f={frame} code={CODEX_CODE} offset={5} name="Codex" letter="X" tint={C.codex} accent={C.indigo} file="src/auth.test.ts" steps={["Read auth.ts", "Wrote auth.test.ts", "Ran npm test — 3 passed"]} />
                </div>
              </div>
            </div>
            {/* the composer: big and centered while typing, then docks to the bottom */}
            <div
              style={{
                position: "absolute",
                left: interpolate(sent, [0, 1], [220, 28]),
                right: interpolate(sent, [0, 1], [220, 28]),
                opacity: interpolate(frame, [S2_DROP - 8, S2_DROP - 2], [1, 0], clamp),
                top: interpolate(sent, [0, 1], [340, 780]),
                height: interpolate(sent, [0, 1], [150, 92]),
                background: C.bg2,
                border: `1px solid ${frame < S2_SEND ? C.lineFocus : C.line}`,
                borderRadius: 14,
                display: "flex",
                alignItems: "center",
                padding: "0 28px",
                gap: 4,
                fontSize: interpolate(sent, [0, 1], [38, 24]),
                fontFamily: FONT.ui,
                color: C.text,
                boxShadow: frame < S2_SEND ? C.shadowLg : "none",
              }}
            >
              {PROMPT.map((p, i) => {
                const show = p.t.slice(0, Math.max(0, left));
                left -= p.t.length;
                if (!show) return null;
                return p.tag ? (
                  <span key={i} style={{ background: C.blueSoft, color: C.blueBright, borderRadius: 8, padding: "2px 8px", fontWeight: 600 }}>
                    {show}
                  </span>
                ) : (
                  <span key={i} style={{ whiteSpace: "pre" }}>
                    {show}
                  </span>
                );
              })}
              {frame < S2_SEND && Math.floor(frame / 8) % 2 === 0 ? <span style={{ width: 3, height: "1.1em", background: C.text }} /> : null}
              <span style={{ marginLeft: "auto", width: interpolate(sent, [0, 1], [64, 48]), height: interpolate(sent, [0, 1], [64, 48]), borderRadius: 12, background: C.blue, display: "grid", placeItems: "center", scale: frame >= S2_SEND && frame < S2_SEND + 4 ? 0.9 : 1 }}>
                <svg width="50%" height="50%" viewBox="0 0 24 24" fill="none" stroke={C.onBlue} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 19V5M5 12l7-7 7 7" />
                </svg>
              </span>
            </div>
          </Win>
        </div>
      </AbsoluteFill>
      <Headline at={S2_DROP}>
        Multiple agents. <span style={{ color: C.builder }}>Same time.</span>
      </Headline>
      <Flash at={0} peak={0.35} />
      <Flash at={S2_DROP} color={C.builder} peak={0.3} />
    </AbsoluteFill>
  );
};
