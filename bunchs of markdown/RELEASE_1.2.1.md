# Breeze Code 1.2.1

Breeze Code comes to the Mac, and your messages now show your avatar and name.

## New
- **macOS build** for Apple Silicon (M1 or later), as a `.dmg` or `.zip`. It is new and has not been tried on a real Mac yet.

## Improved
- **Your chat messages** show your avatar and name above a gray bubble.

## Installing on a Mac
1. Download `Breeze-Code-1.2.1-mac-arm64.dmg` and drag Breeze Code into Applications.
2. The app isn't notarized by Apple, so macOS blocks it the first time. Run this once in Terminal, then open it:
   ```
   xattr -dr com.apple.quarantine "/Applications/Breeze Code.app"
   ```

On a Mac, the **Update** button opens this page: download and install new versions yourself. Device Control needs Accessibility and Screen Recording permission in System Settings. Voice typing is not available on Mac.

## Platforms
- This release ships Windows, macOS (Apple Silicon only) and Linux. The macOS and Linux builds are untested. There is no Intel Mac build.

**Full changelog**: https://github.com/itsphatto/BreezeCode/compare/v1.2.0...v1.2.1
