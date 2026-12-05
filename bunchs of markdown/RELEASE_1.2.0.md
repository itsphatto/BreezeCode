# Breeze Code 1.2.0

A break timer, a pet on Home, automatic updates, lower memory use and a fix for a window freeze.

## New
- **Break timer.** Set it in Settings → Wellbeing. A ring drains in the search bar, then the bar opens into a break panel with Snooze and Stop.
- **Home pet.** A pixel crab or frog walks along the bottom of Home; pick it up and drag it. Choose it in Settings → Miscellaneous.
- **Ripple field.** A lone new chat on the Agents Board gets an ASCII dot field that ripples where you click.
- **Summary tab** in the agent dashboard: tokens processed, a daily chart and a per-provider breakdown.
- **Memory Usage report.** Help → Memory Usage shows RAM per process.
- **Automatic updates.** Updates download on launch and install when Breeze closes.

## Improved
- **Lower memory use.** Idle browser tabs and language servers are stopped, and terminal output is capped.
- **Faster search, folder watching and second-brain links**, now run by the Rust engine, including regex search.
- **Faster state saves, tab names and chat dragging.**
- **Claude Remote Control** shows a clickable link.
- **Live Preview address** is now `http://127.0.0.1:2026/`, without a random token in the path.
- **Linux and macOS** debugger, terminal and system info support.
- **Cleaner chat.** The separator line between the prompt box and the chat is gone.
- **Windows uninstaller** removes Breeze's own app data. Your projects are not touched.

## Fixed
- **Window freeze** while an agent was typing out a template string.
- **Hung window.** Breeze now logs the hang and offers Wait or Reload window.

## Platforms
- This release ships Windows and Linux. Linux builds are untested.

**Full changelog**: https://github.com/itsphatto/BreezeCode/compare/v1.0.1...v1.2.0
