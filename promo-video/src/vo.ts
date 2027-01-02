import timingJson from "../public/vo/timing.json";
import { beatSec } from "./theme";

export type VoTiming = {
  duration: number;
  words: { w: string; start: number; end: number }[];
  bleep?: { start: number; end: number };
};
export const TIMING = timingJson as Record<string, VoTiming>;

// Where each line sits on the song (seconds). `anchor` means `at` is when that word starts.
// Each scene carries the owner's line plus a follow-up, so the voice never drops out for long.
export const VO_LINES: { id: string; at: number; anchor?: string }[] = [
  { id: "01a-frozen", at: 1.5 },
  { id: "01-sucks", at: beatSec(7), anchor: "SUCKS" },
  { id: "02-squad", at: beatSec(10) + 0.4 },
  { id: "02b-split", at: 11.6 },
  { id: "03-brain", at: beatSec(26) + 0.5 },
  { id: "03b-memory", at: 21.6 },
  { id: "04a-watch", at: beatSec(42) + 0.3 },
  { id: "04b-dont", at: beatSec(48) + 0.1 },
  { id: "04c-vibe", at: 34.7 },
  { id: "05-rust", at: beatSec(57) + 0.5 },
  { id: "05b-bench", at: 43.0 },
  { id: "06-duel", at: beatSec(71) + 0.3 },
  { id: "06b-judge", at: beatSec(81) + 0.05 },
  { id: "07-review", at: beatSec(86) + 0.35 },
  { id: "07b-approve", at: beatSec(89) + 0.4 },
  { id: "08-basics", at: beatSec(96) + 0.05 },
  { id: "08b-tools", at: beatSec(98) + 0.12 },
  { id: "09-brand", at: beatSec(106) + 0.2 },
];

// Resolved start time (s) of each available line.
export const voStart = (id: string) => {
  const line = VO_LINES.find((l) => l.id === id)!;
  const t = TIMING[id];
  if (!t) return line.at;
  if (!line.anchor) return line.at;
  const w = t.words.find((x) => x.w === line.anchor);
  return w ? line.at - w.start : line.at;
};
