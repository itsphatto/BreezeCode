import React from "react";
import { AbsoluteFill, Sequence, Track } from "remotion";
import { SoundTrack } from "./SoundTrack";
import { C, SCENE } from "./theme";
import { S1Laggy } from "./scenes/S1Laggy";
import { S2Squad } from "./scenes/S2Squad";
import { S3Brain } from "./scenes/S3Brain";
import { S4Vibe } from "./scenes/S4Vibe";
import { S5Rust } from "./scenes/S5Rust";
import { S6Duel } from "./scenes/S6Duel";
import { S7Approve } from "./scenes/S7Approve";
import { S8Flash } from "./scenes/S8Flash";
import { S9Lockup } from "./scenes/S9Lockup";

const len = (s: readonly [number, number]) => s[1] - s[0];

export const Promo: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: C.ground }}>
    <Track name="Scenes">
      <Sequence name="Laggy baseline" from={SCENE.laggy[0]} durationInFrames={len(SCENE.laggy)}>
        <S1Laggy />
      </Sequence>
      <Sequence name="Parallel AI squad" from={SCENE.squad[0]} durationInFrames={len(SCENE.squad)}>
        <S2Squad />
      </Sequence>
      <Sequence name="Second brain" from={SCENE.brain[0]} durationInFrames={len(SCENE.brain)}>
        <S3Brain />
      </Sequence>
      <Sequence name="Agents working / Vibe Mode" from={SCENE.vibe[0]} durationInFrames={len(SCENE.vibe)}>
        <S4Vibe />
      </Sequence>
      <Sequence name="Rust file engine" from={SCENE.rust[0]} durationInFrames={len(SCENE.rust)}>
        <S5Rust />
      </Sequence>
      <Sequence name="Conflict Duel" from={SCENE.duel[0]} durationInFrames={len(SCENE.duel)}>
        <S6Duel />
      </Sequence>
      <Sequence name="You approve" from={SCENE.approve[0]} durationInFrames={len(SCENE.approve)}>
        <S7Approve />
      </Sequence>
      <Sequence name="Core essentials flash" from={SCENE.flash[0]} durationInFrames={len(SCENE.flash)}>
        <S8Flash />
      </Sequence>
      <Sequence name="Brand lockup" from={SCENE.lockup[0]} durationInFrames={len(SCENE.lockup)}>
        <S9Lockup />
      </Sequence>
    </Track>
    <SoundTrack />
  </AbsoluteFill>
);
