# Breeze Code 1.2.4

## New
- **Collaborative sessions**: share your project with a link and edit the same files together, with remote carets. Works with GitHub and Google accounts. The host approves each guest. (Google users signed in before this release need to sign in once more.)

## Improved
- Second brain memory links build faster.

## Fixed
- Python: Pyright uses the project's virtual environment and no longer shows strict type errors by default.

## Platforms
Windows installer built locally. macOS (Apple Silicon) and Linux files are attached by CI (both untested on real machines). The Mac app isn't notarized: if macOS blocks it, drag it to Applications and run `xattr -dr com.apple.quarantine "/Applications/Breeze Code.app"` once.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.3...v1.2.4
