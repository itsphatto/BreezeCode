# Breeze Code 1.2.7

## New
- **AI code suggestions in the editor**: grey ghost text appears after the caret. Tab accepts it, typing or Esc drops it. GitHub Copilot answers through its language server when it is installed, otherwise your default agent does. Settings → Agents picks the agent and model.
- **Back and Forward buttons** for tab navigation.
- **Product tour** for new users.
- **Error dot** by the project name in the search pill, and by files with errors in the search results.
- The default agent's logo shows on the board button and by the search.

## Improved
- Tabs that share a file name show their parent folder.
- **Updates**: Breeze restarts into a downloaded update once nothing would be lost, and waits while terminals are open. Download progress shows on the taskbar button, and a failed download is retried at the next launch. On macOS the update button opens the releases page.
- UI polish across the composer, layout and home screen. The home dock is gone.

## Fixed
- **SSH to a Windows server**: output now sits on its own lines instead of running into the next prompt.
- SSH tabs hide this PC's PowerShell prompt, show "Connecting…" while ssh tries, and explain an unreachable host with an Edit host button.

## Platforms
- **Windows**: installer built locally.
- **Linux**: .deb and AppImage, attached by CI. Untested on real machines.
- **macOS** (Apple Silicon): .dmg and .zip, attached by CI. Signed ad hoc and not notarized, so macOS asks you to allow the app the first time.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.6...v1.2.7
