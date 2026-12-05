# Breeze Code 1.0.0

Breeze Code reaches 1.0. This release stops the chat prompt from quietly redrawing itself in the background, which wasted battery and could add lag on laptops.

## Improved
- **Live Preview on save.** The Preview reloads whenever a file it uses is saved, also from another editor, an agent or git, and comes back to where you were scrolled.

## Fixed
- **Prompt box redrawing every frame.** The chat prompt in the Agents panel and on the Agent board could flip between two heights on every frame, nonstop, even with the board hidden. It now only re-fits when you type or when its width changes.
- **Prompt stuck tall after deleting lines.** Clearing several lines quickly could leave the prompt partway open. It now shrinks back to one line.

## Platforms
- This release ships Windows and Linux. Linux builds are untested.

**Full changelog**: https://github.com/itsphatto/BreezeCode/compare/v0.8.8...v1.0.0
