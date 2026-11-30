---
name: Breeze Code Promo
description: A 75 s launch film for Breeze Code, shot entirely in the editor's own Dark theme and cut to the song's beat.
colors:
  ground: "#0e0e10"
  surface: "#1d1d1f"
  surface-raised: "#232325"
  surface-card: "#2a2a2c"
  surface-chip: "#323234"
  hairline: "#3a3a3c"
  hairline-strong: "#636366"
  text: "#f5f5f7"
  text-soft: "#cccccc"
  text-2: "#aaaaaa"
  text-3: "#9a9a9f"
  code: "#d4d4d8"
  action-blue: "#0a6cd8"
  blue-soft: "rgba(0, 122, 255, .14)"
  blue-bright: "#93c5fd"
  brand-blue: "#005eff"
  brand-blue-light: "#3d7bff"
  glass-strong: "rgba(35, 35, 37, .74)"
  glass-line: "rgba(255, 255, 255, .1)"
  approved: "#22c55e"
  approved-text: "#86efac"
  warn: "#f59e0b"
  conflict: "#ef4444"
  conflict-text: "#f87171"
  builder-cyan: "#38bdf8"
  planner-violet: "#a78bfa"
  agent-indigo: "#5b6dff"
  claude-clay: "#d97757"
  codex-zinc: "#e4e4e7"
  sky-caption: "#8fc3ff"
  syntax-keyword: "#f9a8d4"
  syntax-string: "#86efac"
  syntax-number: "#fdba74"
  syntax-call: "#7dd3fc"
  syntax-type: "#c4b5fd"
  syntax-comment: "#9a9a9f"
typography:
  display:
    fontFamily: "Unbounded, sans-serif"
    fontSize: "132px"
    fontWeight: 700
    lineHeight: 1
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Unbounded, sans-serif"
    fontSize: "88px"
    fontWeight: 700
    lineHeight: 1.04
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Instrument Sans, sans-serif"
    fontSize: "25px"
    fontWeight: 600
  body:
    fontFamily: "Instrument Sans, sans-serif"
    fontSize: "20px"
    fontWeight: 400
  label:
    fontFamily: "Instrument Sans, sans-serif"
    fontSize: "20px"
    fontWeight: 600
  code:
    fontFamily: "Google Sans Code, monospace"
    fontSize: "24px"
    fontWeight: 400
rounded:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "14px"
  window: "16px"
  pill: "999px"
spacing:
  caption-left: "96px"
  caption-bottom: "82px"
  titlebar: "54px"
  gap-sm: "8px"
  gap-md: "14px"
  gap-lg: "22px"
components:
  window:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text-soft}"
    rounded: "{rounded.window}"
  agent-badge:
    backgroundColor: "{colors.surface-card}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    padding: "12px 18px 12px 12px"
  pill:
    backgroundColor: "{colors.surface-chip}"
    textColor: "{colors.text-2}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  button-primary:
    backgroundColor: "{colors.action-blue}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
  button-primary-approved:
    backgroundColor: "{colors.approved}"
    textColor: "{colors.text}"
    rounded: "{rounded.md}"
  mention-chip:
    backgroundColor: "{colors.blue-soft}"
    textColor: "{colors.blue-bright}"
    rounded: "{rounded.sm}"
  caption:
    textColor: "{colors.text}"
    typography: "{typography.headline}"
  floating-note:
    backgroundColor: "{colors.glass-strong}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
---

# Design System: Breeze Code Promo

## Overview

**Creative North Star: "The Product Is the Set"**

Every frame is the Breeze Code editor itself, filmed. The only material is the app's Dark theme: near-black ground, four graphite surface steps, 1px hairlines, and colour that only appears when it means something (an agent working, a conflict, an approval). The camera does the drama: slow pushes into the region that matters, cuts locked to an 89.62 BPM beat grid, and a lower-left caption that lands on the hit. Nothing is decoration that the editor itself would not draw.

This is a 1920x1080, 30 fps film, so timing is part of the system, not an afterthought. Scene boundaries, caption entrances, sound hits and voice lines are all expressed as beats on one measured grid (beat 0 at 0.656 s, one beat every 0.6695 s, about 20.1 frames). Motion is springy on entrance and eased-out on camera, never linear.

The first cut fell into floating windows on neon glows; the shipped build removed every colour wash. Depth now comes from soft offset shadows under windows, a whisper of neutral vignette in the ground, film-style depth of field and motion blur, and a dark scrim under captions.

**Key Characteristics:**
- The editor UI fills most of the frame (windows 1780 to 1840 px wide on a 1920 canvas).
- One blue for action, cyan and indigo for working agents, crimson for conflict, emerald for approved.
- Unbounded captions bottom-left over a full-width bottom scrim; Instrument Sans inside the UI; Google Sans Code for code.
- Every cut, caption and sound hit sits on the beat grid.
- Flashes on cuts are white, brief, and capped at 0.22 opacity.

## Colors

A graphite UI palette where hue is a signal, never an atmosphere.

### Primary
- **Action Blue** (action-blue): the one interactive accent: the Approve button at rest, the Breeze bar in the benchmark, the preview's primary button.
- **Breeze Brand Blue** (brand-blue, brand-blue-light): only inside the brand icon's own artwork (`public/brand/Icon.png`). Never used as a UI fill.
- **Blue Bright** (blue-bright): the URL in the lockup and @-mention text on the soft blue chip (blue-soft).

### Secondary
- **Builder Cyan** (builder-cyan) and **Agent Indigo** (agent-indigo): a working agent's accent, status dots and duel sides.
- **Planner Violet** (planner-violet): planner agent and Vibe Mode.
- **Claude Clay** (claude-clay) and **Codex Zinc** (codex-zinc): agent identity tiles only; ink on them is the dark surface.

### Tertiary
- **Approved Emerald** (approved, approved-text): done states, the approved button, the FREE · SOURCE AVAILABLE badge (10% fill, 40% border).
- **Conflict Crimson** (conflict, conflict-text): the X stamp, SUCKS, merge conflict, deletions.
- **Warn Amber** (warn): paused and pending states, low-alpha backgrounds only.

### Neutral
- **Ground** (ground): behind everything; the film's black.
- **Surface / Raised / Card / Chip** (surface to surface-chip): window body and title bar, panes, agent badges and cards, pills.
- **Hairline** (hairline): every 1px border and title-bar rule; **Hairline Strong** for separators like the lockup's middle dot.
- **Text ramp** (text, text-soft, text-2, text-3): headline, title-bar chrome, window title, menu and secondary meta.
- **Glass** (glass-strong with glass-line): floating notes over the brain graph and duel only.
- **Syntax set** (syntax-*): the design system's token colours, applied by the shared highlighter; code default is `code`.

### Named Rules
**The Hue Means Something Rule.** Colour appears only as a state or identity the editor itself would show. No hue is ever used as a background wash, glow, or mood light.

**The One Blue Rule.** Action Blue is the only interactive fill. Brand Blue lives inside the mark and nowhere else.

## Typography

**Display Font:** Unbounded (500, 700, 800)
**Body Font:** Instrument Sans (400 to 700)
**Label/Mono Font:** Google Sans Code (400 to 600)

**Character:** Unbounded is wide and loud, built for a caption read in under a second on a phone; Instrument Sans is the editor's own quiet UI voice; Google Sans Code keeps code honest.

### Hierarchy
- **Display** (700, 132px, -0.03em): the cold-open slam's scale, set at 800. The lockup wordmark is the brand file (`public/brand/BreezeCode.png`), not type.
- **Headline** (700, 88px default, 96px for most scenes, 1.04, -0.025em): the lower-third caption. One phrase, an accent word may take blue-bright or a state colour.
- **Title** (600, 25px): agent names and card titles inside the UI.
- **Body** (400 to 500, 19 to 24px): UI copy, steps, notes. The lockup tagline runs 46px / 500 in text-soft.
- **Label** (600, 20px): pills and status. Title-bar chrome 17 to 19px.
- **Code** (400, 20 to 26px, `white-space: pre`): editor panes, diffs, terminals.

### Named Rules
**The Caption Voice Rule.** Unbounded is for captions only. Anything inside a window is Instrument Sans or code.

## Layout

Canvas is 1920x1080. Product windows fill the frame (1780 to 1840 wide, 956 to 1008 tall), centred, so the UI reads at feed size. Captions sit at a fixed lower-left anchor (left 96px, bottom 82px, max width 1720px) over a full-width bottom scrim (ground at 97% to 170px, 90% to 0 at 360px), so a window can run behind them without losing legibility. The cold-open slam is the one centred title.

Time is laid out on the beat grid. Scenes: laggy 0 to beat 10, squad to 26, brain to 42, vibe to 57, rust to 71, duel to 86, approve to 96, flash to 106, lockup to 75 s. Sub-scene moments are addressed by local beat (`lb(k, start)`), and rapid sequences (keystrokes, flash cuts) subdivide by half-beats. Voice lines are scheduled per scene with a follow-up line so the voice is nearly continuous; music ducks to 0.3 under voice and fades out over the last 45 frames.

## Elevation & Depth

Depth is soft and photographic. Windows float on one long, dark, offset shadow; nothing glows. A neutral radial lift (#18181b at centre fading to ground) keeps the ground from feeling flat without adding hue. Distance is sold with camera language: depth-of-field blur on graph nodes away from the focal plane, vertical motion blur on fast scroll, and a short blur-in on scene entrance.

### Shadow Vocabulary
- **Window** (`0 30px 80px rgba(0, 0, 0, .55)`): every product window and dialog.
- **Floating** (`0 12px 32px rgba(0, 0, 0, .5)`): glass notes and the prompt box before send.
- **Pointer** (`drop-shadow(0 6px 10px rgba(0,0,0,.55))`): the drawn cursor.
- **Status ring** (`0 0 0 2-5px <state colour at 20%>`): a pulsing ring on status dots; a ring, not a glow.

### Named Rules
**The No Glow Rule.** Shadows are black and offset downward. No coloured drop-shadows, halos, dot grids or colour washes, in any scene.

## Shapes

Gently rounded, app-true geometry: windows 16px, cards and badges 14px, buttons 12px, chips 8px, inline code 6px, pills fully round. Agent tiles scale their radius with size (26% of the side). Logos are never drawn: the swirl icon is `Icon.png`, the title bar and lockup use the `BreezeCode.png` wordmark (white ink, 2900x500), both copied from `assets/brand/`. Every container carries a 1px hairline border.

## Components

### Window (signature)
- **Chrome:** 54px title bar on surface with a hairline rule, mark plus Unbounded "Breeze Code" at 18px, menu in text-3 at 17px, centred title in text-2 at 18px.
- **Body:** surface, 16px radius, hairline border, Window shadow, clipped.
- **Generic variant:** off-system greys (#2b2b2b body, #3a3a3a bar, #4a4a4a border) reserved for the rival editor in the cold open.

### Caption (lower third)
- **Entrance:** opacity over 4 frames, rises 40px and wipes up through a clip-path on spring {damping 16, stiffness 240, mass 0.7}. Exit fades over 6 frames.
- **Placement:** see Layout; the scrim fades in with the text.

### Agent Badge, Tile, Status Dot
- **Badge:** card surface, hairline, 14px radius, 44px tile, name in Title, status in the state colour at 20px with a 10px dot.
- **Tile:** an agent's logo file from `assets/icons/`, set as the app does: Claude's white mark on its orange tile at .68 scale, Codex and Gemini as full-tile artwork. A role with no logo (the Judge) keeps a solid colour tile with an Unbounded 700 letter at 48% of size.
- **Status dot:** pulses its ring on a sine of frame/4.

### Pills and Chips
- **Pill:** chip surface, text-2, 600 at 20px, full round, 6px 14px.
- **Mention chip:** blue-soft fill, blue-bright text, 8px radius.
- **Lockup badge:** emerald text, 10% emerald fill, 40% emerald border, full round.

### Buttons
- **Primary:** Action Blue, 12px radius, 27px Instrument Sans; shadow deepens on hover (6/16 to 10/24 px), the pointer presses at 12% scale; on click it turns Approved Emerald.

### Motion vocabulary
- **Camera push:** scale 1 to 1.06 over the scene, ease-out, origin 50% 40%. The lockup reverses it (1.06 to 1 settle).
- **Default spring:** {damping 14, stiffness 180, mass 0.8}. Snappier stamps use damping 9 to 12 with stiffness 260 to 320; gentle settles damping 16 to 18.
- **Easings:** out `cubic-bezier(0.16, 1, 0.3, 1)`, panel `cubic-bezier(0.32, 0.72, 0, 1)`, in `cubic-bezier(0.4, 0, 1, 1)`.
- **Flash:** white, screen blend, peaks one frame after the cut, at most 0.22 opacity, gone in 6 to 12 frames.
- **Shake:** random offset decaying exponentially (default 12-frame decay), for impacts only.
- **End:** fade to black over the last 8 frames.

## Do's and Don'ts

### Do:
- **Do** put every scene boundary, caption entrance and sound hit on the beat grid (89.62 BPM, beat 0 at 0.656 s).
- **Do** let the editor fill the frame and push the camera slowly (1 to 1.06, ease-out) into the region that matters.
- **Do** place captions bottom-left (96px / 82px) over the full-width bottom scrim, in Unbounded 700.
- **Do** keep cut flashes white and under 0.22 opacity.
- **Do** use the repo's own files for every logo (brand icon, wordmark, agent logos) and draw everything else in code, icons included. No emoji.
- **Do** use offset black shadows (Window, Floating) for depth.

### Don't:
- **Don't** add glows, coloured drop-shadows, dot grids or colour washes behind the UI.
- **Don't** use Brand Blue outside the brand artwork, or any second interactive accent.
- **Don't** set UI text in Unbounded; it is for captions.
- **Don't** time motion off the grid or use linear easing for camera moves.
- **Don't** say "open source"; the outro says "Free · source available".
