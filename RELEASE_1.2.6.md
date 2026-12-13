# Breeze Code 1.2.6

## New
- **Auto-continue after a Claude usage limit**: when a Claude run stops on a usage limit, a "Usage limit reached" card offers to send "continue" for you once the limit lifts. It waits until the reset time Claude reports, or 5 hours if Claude doesn't give one. A toggle turns it off for that run.
- **Terminal on Windows runs through PowerShell**: commands use PowerShell unless cmd fits better. If a command needs a program you don't have, Breeze installs it first and then runs the command. Store stubs for `python` in WindowsApps are skipped.
- **Discord**: the presence card has a "Get Breeze Code" button.

## Improved
- **Collaborative sessions**: invite links work in any form (`breeze://join/…`, web `/j/…` links or the bare id). Guests who ask to join while the host is away are let in when the host comes back. The "Open in Breeze" join page uses Breeze's colours and icon, and has a download link for people who don't have Breeze yet.
- **Agent dashboard**: the lit agent tab glides to the one you pick, and the facts block hides when it is empty (Codex).
- **Source control**: during a commit only the rows dim, so the scroll-edge blur stays.
- **Settings**: Wellbeing is its own tab again, with the break timer.
- The `cd` command leaves chained commands (`&&`, `;`, `|`) to the shell.

## Fixed
- Opening a saved chat no longer moves it to the top of the side bar.
- Opening a chat or adding a tab no longer darkens the window with Glass or picture backgrounds.
- The Home bar logo holds still during the Home and editor morph.

## Removed
- Home pets.

## Platforms
- **Windows**: installer built locally.
- **Linux**: .deb and AppImage, attached by CI. Untested on real machines.
- **macOS** (Apple Silicon): .dmg and .zip, attached by CI. Signed ad hoc and not notarized, so macOS asks you to allow the app the first time.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.5...v1.2.6
