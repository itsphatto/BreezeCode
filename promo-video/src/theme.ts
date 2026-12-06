import { loadFont as loadUi } from "@remotion/google-fonts/InstrumentSans";
import { loadFont as loadDisplay } from "@remotion/google-fonts/Unbounded";
import { loadFont as loadCode } from "@remotion/google-fonts/GoogleSansCode";

const ui = loadUi("normal", { weights: ["400", "500", "600", "700"], subsets: ["latin"] });
const display = loadDisplay("normal", { weights: ["500", "700", "800"], subsets: ["latin"] });
const code = loadCode("normal", { weights: ["400", "500", "600"], subsets: ["latin"] });

export const FONT = {
  ui: ui.fontFamily,
  display: display.fontFamily,
  code: code.fontFamily,
};

// Breeze Code design system, Dark theme (tokens.json).
export const C = {
  ground: "#0e0e10",
  bg: "#1d1d1f",
  bg1: "#232325",
  bg2: "#2a2a2c",
  bg3: "#323234",
  line: "#3a3a3c",
  lineHi: "#48484a",
  lineStrong: "#636366",
  lineFocus: "#aaaaaa",
  text: "#f5f5f7",
  textSoft: "#cccccc",
  text2: "#aaaaaa",
  text3: "#9a9a9f",
  code: "#d4d4d8",
  blue: "#0a6cd8",
  blueSoft: "rgba(0, 122, 255, .14)",
  blueText: "#7b9bd5",
  blueBright: "#93c5fd",
  onBlue: "#f5f5f7",
  onTint: "#1d1d1f",
  glass: "rgba(42, 42, 44, .6)",
  glassStrong: "rgba(35, 35, 37, .74)",
  glassLine: "rgba(255, 255, 255, .1)",
  ok: "#22c55e",
  warn: "#f59e0b",
  err: "#ef4444",
  errText: "#f87171",
  successText: "#86efac",
  gitModified: "#e2c08d",
  gitAdded: "#73c991",
  planner: "#a78bfa",
  builder: "#38bdf8",
  indigo: "#5b6dff",
  claude: "#d97757",
  codex: "#e4e4e7",
  brandBlue: "#005eff",
  tkTag: "#7b9bd5",
  tkAttr: "#c4b5fd",
  tkStr: "#86efac",
  tkCom: "#9a9a9f",
  tkKw: "#f9a8d4",
  tkProp: "#7dd3fc",
  tkNum: "#fdba74",
  sky1: "#8fc3ff",
  sky2: "#2f6bff",
  sky3: "#1f4dff",
  sky4: "#3d7bff",
  skyLow: "#7a5cff",
  shadowXl: "0 30px 80px rgba(0, 0, 0, .55)",
  shadowLg: "0 12px 32px rgba(0, 0, 0, .5)",
};

// The song's beat grid, measured from the track: 89.62 BPM, beat 0 at 0.656 s.
export const FPS = 30;
export const BEAT_SEC = 0.6695;
export const beatSec = (k: number) => 0.656 + BEAT_SEC * k;
export const beatFrame = (k: number) => Math.round(beatSec(k) * FPS);
export const BEAT = BEAT_SEC * FPS; // ≈ 20.1 frames

// Scene boundaries, all on beats. The song's big moments: hit at 7 (5.3 s), drop at 26 (18.1 s),
// hits after gaps at 42 (28.8 s), 57 (38.8 s), 65 (44.2 s), drop at 89 (60.2 s), hit at 106 (71.6 s).
export const SCENE = {
  laggy: [0, beatFrame(10)],
  squad: [beatFrame(10), beatFrame(26)],
  brain: [beatFrame(26), beatFrame(42)],
  vibe: [beatFrame(42), beatFrame(57)],
  rust: [beatFrame(57), beatFrame(71)],
  duel: [beatFrame(71), beatFrame(86)],
  approve: [beatFrame(86), beatFrame(96)],
  flash: [beatFrame(96), beatFrame(106)],
  lockup: [beatFrame(106), 75 * FPS],
} as const;

export const TOTAL = 75 * FPS;

// Local frame of beat k inside a scene that starts at `start`.
export const lb = (k: number, start: number) => beatFrame(k) - start;
