# Breeze Code 1.3.0

## New
- **A new Home.** Ask an agent from the prompt box, pick up your latest chats from any folder, and see how much of each agent's plan is left.
- **Voice typing, rebuilt.** It understands 14 languages and gets developer words and your project's own names right. It runs offline on Windows, after one 1.4 GB model download.
- **Redesigned Settings** and a reworked setup. The light theme is now the default for new installs.
- **Opus 5.6** in Claude Code. With fast mode on, Breeze uses Opus 5.5, because 5.6 has no fast mode.
- **Full access switch** in Settings → Agents. It is on by default, as before; turn it off to limit what agents can reach.
- **Review a reply's changes in one place**, with its test results.
- **Search every chat.** Older chats are now kept instead of dropped.
- **Better project search**: results as you type, regex, a file filter, and a Replace All you can undo.
- **More editor help**: Format Document (Shift+Alt+F), format on save, an outline, Go to Symbol (Ctrl+Shift+O), parameter hints and inline types.
- **Reopen a closed tab** with Ctrl+Shift+T.
- **Shared sessions**: follow someone's cursor, switch a guest between read-only and edit, and let editing guests rename and delete files. Files up to 5 MB and 30,000 files are shared.
- **Log file** you can send when something breaks (Help → Show Log File).

## Improved
- Breeze's own agent answers questions without editing your files, and agent task plans have fewer steps.
- Long diffs, big file trees, streaming replies and opening panels are lighter to draw.
- The file tree works with the arrow keys.
- Errors stay until you close them, can be copied, and are read aloud by screen readers.
- Reduced motion now covers every scripted animation.

## Fixed
- Settings and agent tasks survive a crash halfway through a save.
- A locked or broken sign-ins file no longer wipes your saved sign-ins.
- Agents running together no longer cancel each other's chat saves.
- Scrolling up stays put while a reply streams, and selected text stays selected.
- Shared sessions never share keys and logins, and guests can't reach `.git`.
- Nobody in a shared session can see a Google user's email.
- Shared files follow changes made on disk, and old text no longer comes back.

## Removed
- Vibe Code Mode and the guided app tour.
- Signing in with more than one account.

## Platforms
- **Windows**: installer built locally.
- **Linux**: .deb and AppImage, attached by CI. Untested on real machines.
- **macOS** (Apple Silicon): .dmg and .zip, attached by CI. Signed ad hoc and not notarized, so macOS asks you to allow the app the first time.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.9...v1.3.0
