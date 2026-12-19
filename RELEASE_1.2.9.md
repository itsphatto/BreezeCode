# Breeze Code 1.2.9

## New
- **Whiteboard beside the chat** that you and your agents both draw on: shapes, pen, text, sticky notes and pictures, one board per project.
- **Agents can see and use the side browser**, with a pointer you can follow. They ask first in each reply.
- **Draw on a web page** with the marker. Drawings stay in place as the page scrolls and show in the agent's screenshots.
- **People panel** for shared sessions: who is in, the invite link, and buttons to remove someone or end the session.
- **Guests who can edit can create files and folders** in a shared session.
- **Pick and install agents during setup**, beside the build tools.
- **Agent Board tutorial**, and an app tour that points at the less obvious buttons.
- **The typing cursor shows the agent's name** in its own colour.

## Improved
- Source Control opens faster when the commit log hasn't changed.
- Less work while typing, moving the mouse, resizing the window and waiting for a reply.
- Home no longer freezes when a recent folder is on a sleeping network drive or an unplugged disk.

## Fixed
- **Ollama shows "Turned off" with a Reconnect button** in Settings → Agents after you remove it. Before, it looked like it wasn't installed.
- The model shown is the one the agent actually uses, and Codex only offers models from its own list.
- The "when someone comments on a PR" trigger only starts for people with access to the repository.
- The command palette's selection covers the full row.

## Platforms
- **Windows**: installer built locally.
- **Linux**: .deb and AppImage, attached by CI. Untested on real machines.
- **macOS** (Apple Silicon): .dmg and .zip, attached by CI. Signed ad hoc and not notarized, so macOS asks you to allow the app the first time.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.8...v1.2.9
