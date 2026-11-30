import React from "react";
import { Audio } from "@remotion/media";
import { interpolate, Sequence, staticFile, useVideoConfig } from "remotion";
import { BEAT, SCENE, TOTAL } from "./theme";
import { L1_FREEZE, L1_SLAM } from "./scenes/S1Laggy";
import { S2_BURSTS, S2_DROP, S2_SEND, S2_TYPE_START } from "./scenes/S2Squad";
import { S4_CARDS, S4_CUT, S4_EDITS } from "./scenes/S4Vibe";
import { S5_LOAD, S5_SCROLL } from "./scenes/S5Rust";
import { S6_ARGS, S6_CLASH, S6_JUDGE, S6_RESOLVE, S6_SPLIT } from "./scenes/S6Duel";
import { S7_CLICK } from "./scenes/S7Approve";
import { S8_CUTS, S8_F5 } from "./scenes/S8Flash";
import { TIMING, VO_LINES, voStart } from "./vo";

type Hit = { sfx: string; at: number; vol: number; name: string };

// Keeps song + effects + voice under full scale (the first render clipped on hits).
const SFX_GAIN = 0.6;

const s = SCENE;
const HITS: Hit[] = [
  { name: "Freeze scratch", sfx: "scratch", at: L1_FREEZE, vol: 0.85 },
  { name: "Frame drop", sfx: "glitch", at: 72, vol: 0.3 },
  { name: "Frame drop", sfx: "glitch", at: 118, vol: 0.3 },
  { name: "Frame drop", sfx: "glitch", at: 150, vol: 0.25 },
  { name: "X stamp", sfx: "thud", at: L1_SLAM, vol: 0.9 },
  { name: "X impact", sfx: "impact", at: L1_SLAM, vol: 0.8 },
  { name: "Breeze slam", sfx: "whoosh", at: s.squad[0] - 6, vol: 0.5 },
  { name: "Breeze slam", sfx: "thud", at: s.squad[0], vol: 0.55 },
  ...Array.from({ length: S2_BURSTS }).flatMap((_, i) => {
    const at = s.squad[0] + S2_TYPE_START + Math.round(i * (BEAT / 2));
    return [
      { name: "Key clack", sfx: "clack", at, vol: 0.55 },
      { name: "Key clack", sfx: "clack", at: at + 3, vol: 0.35 },
    ];
  }),
  { name: "Send", sfx: "click", at: s.squad[0] + S2_SEND, vol: 0.7 },
  { name: "Panes in", sfx: "whoosh", at: s.squad[0] + S2_SEND, vol: 0.45 },
  { name: "Drop sweep", sfx: "whoosh", at: s.squad[0] + S2_DROP - 8, vol: 0.5 },
  { name: "Brain sweep", sfx: "riser", at: s.brain[0], vol: 0.42 },
  ...S4_EDITS.map((e) => ({ name: "Diff sweep", sfx: "whoosh", at: s.vibe[0] + e - 3, vol: 0.4 })),
  { name: "Vibe cut", sfx: "impact", at: s.vibe[0] + S4_CUT, vol: 0.45 },
  ...S4_CARDS.map((c) => ({ name: "Card slide", sfx: "slide", at: s.vibe[0] + c, vol: 0.45 })),
  { name: "500 MB load", sfx: "thud", at: s.rust[0] + S5_LOAD, vol: 0.8 },
  { name: "500 MB load", sfx: "tick", at: s.rust[0] + S5_LOAD, vol: 0.6 },
  { name: "Scroll rush", sfx: "zip", at: s.rust[0] + S5_SCROLL - 2, vol: 0.55 },
  { name: "Split", sfx: "slide", at: s.duel[0] + S6_SPLIT, vol: 0.5 },
  ...S6_ARGS.map((a) => ({ name: "Argument hit", sfx: "thud", at: s.duel[0] + a, vol: 0.55 })),
  { name: "Clash", sfx: "impact", at: s.duel[0] + S6_CLASH, vol: 0.95 },
  { name: "Judge enters", sfx: "whoosh", at: s.duel[0] + S6_JUDGE - 4, vol: 0.45 },
  { name: "Resolved chime", sfx: "chime", at: s.duel[0] + S6_RESOLVE, vol: 0.55 },
  { name: "Resolved thud", sfx: "thud", at: s.duel[0] + S6_RESOLVE, vol: 0.6 },
  { name: "Approve click", sfx: "click", at: s.approve[0] + S7_CLICK, vol: 0.9 },
  { name: "Approve tick", sfx: "tick", at: s.approve[0] + S7_CLICK + 1, vol: 0.5 },
  ...S8_CUTS.map((c) => ({ name: "Flash tick", sfx: "tick", at: s.flash[0] + c, vol: 0.75 })),
  { name: "F5 press", sfx: "clack", at: s.flash[0] + S8_F5 + 6, vol: 0.8 },
  { name: "Logo sub", sfx: "sub", at: s.lockup[0], vol: 1 },
  { name: "Logo stamp", sfx: "thud", at: s.lockup[0], vol: 0.5 },
];

export const SoundTrack: React.FC = () => {
  const { fps } = useVideoConfig();

  const vo = VO_LINES.filter((l) => TIMING[l.id]).map((l) => {
    const t = TIMING[l.id];
    const from = Math.round(voStart(l.id) * fps);
    return { ...l, t, from, to: from + Math.ceil(t.duration * fps) };
  });

  // duck the song under the voice
  const musicVolume = (f: number) => {
    const ducked = vo.some((v) => f >= v.from - 3 && f <= v.to + 4);
    const fadeOut = interpolate(f, [TOTAL - 45, TOTAL], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return (ducked ? 0.3 : 0.6) * fadeOut;
  };

  return (
    <>
      <Audio name="Music: MINTAKA (mega slowed)" src={staticFile("music.mp3")} durationInFrames={TOTAL} volume={musicVolume} />
      {HITS.map((h, i) => (
        <Sequence key={i} name={`SFX: ${h.name}`} from={h.at} layout="none">
          <Audio src={staticFile(`sfx/${h.sfx}.wav`)} volume={h.vol * SFX_GAIN} />
        </Sequence>
      ))}
      {vo.map((v) => {
        const b = v.t.bleep;
        return (
          <React.Fragment key={v.id}>
            <Sequence name={`VO: ${v.id}`} from={v.from} layout="none">
              <Audio
                src={staticFile(`vo/${v.id}.mp3`)}
                volume={(f) => (b && f / fps >= b.start - 0.02 && f / fps <= b.end + 0.02 ? 0 : 1)}
              />
            </Sequence>
            {b ? (
              <Sequence name="SFX: Censor bleep" from={v.from + Math.round((b.start - 0.02) * fps)} durationInFrames={Math.max(4, Math.ceil((b.end - b.start + 0.04) * fps))} layout="none">
                <Audio src={staticFile("sfx/bleep.wav")} volume={0.55} />
              </Sequence>
            ) : null}
          </React.Fragment>
        );
      })}
    </>
  );
};
