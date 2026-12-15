# Breeze Code 1.2.8

## New
- **Claude can see your screen and use the mouse and keyboard** in Claude chats.
- **Every agent's steps show as a checklist** in the chat.
- **Fast mode and ultracode toggles** for Claude, and GPT Astra 6.3, with their own effects on the effort bar.
- **Live waveform while you dictate**: the prompt says "Listening…" and the bars follow your voice.
- **New Breeze Space triggers**: "after each commit" and "when someone comments on a PR" now start a task. Pull request comments use your signed-in GitHub account, and your own comments don't count.
- **Replace and Replace all in huge files**, through the Rust engine.

## Improved
- **Syntax colours come from the Rust engine** for files it holds, re-lexed only around each edit.
- **Replace all in normal files** runs in the engine instead of sending the whole file to it.
- Agent session logs are scanned in the engine, so reading them no longer blocks the app.
- A streaming reply redraws at most once per frame.
- The send button stays plain until you type, then turns blue.
- Example prompts in agent board boxes change every 5 minutes instead of every 2 seconds.
- Tooltips show after 0.8 s of hover. The usage meter has a label, and the title pill reads as search.

## Fixed
- The model card opens above its chip again.
- The Done line under a reply is quieter, and the note icon is centred.

## Platforms
- **Windows**: installer built locally.
- **Linux**: .deb and AppImage, attached by CI. Untested on real machines.
- **macOS** (Apple Silicon): .dmg and .zip, attached by CI. Signed ad hoc and not notarized, so macOS asks you to allow the app the first time.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.7...v1.2.8
