# Breeze Code 1.2.3

## New
- **macOS build** (Apple Silicon, M1 or later): a `.dmg` and a `.zip`, attached by CI.
- **Agent Board `move_to_folder` tool**: a board chat can move itself to a new folder.

## Improved
- The IDE layout fits narrow windows.
- Light theme surfaces are flatter, and translucent layers no longer stack over backdrops.

## Platforms
Windows installer built locally. macOS (Apple Silicon) and Linux files are attached by CI (both untested on real machines). The Mac app isn't notarized: if macOS blocks it, drag it to Applications and run `xattr -dr com.apple.quarantine "/Applications/Breeze Code.app"` once.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.2...v1.2.3
