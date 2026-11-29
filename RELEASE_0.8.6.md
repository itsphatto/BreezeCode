# Breeze Code 0.8.6

Work on remote machines over SSH with no terminal setup, keep Antigravity going when a model is busy, and scroll more smoothly.

## New
- **SSH.** Save hosts, paste an `ssh ...` line to fill the form, open terminal tabs on them and forward ports. A forwarded port opens in the preview. Password and host-key questions are answered inside Breeze and never stored.
- **One-click SSH setup.** "Set up key sign-in" creates Breeze's own key and adds it to the server. On Windows, "Set up this PC" installs the SSH server after one administrator approval.
- **Remote button.** It sits at the far left of the status bar and opens the remote menu in the search field.
- **Skills for more agents.** Agents other than Claude Code are told which skills they can use at the start of a chat, so they pick one up on their own.
- **Drag files out of search.** Drag a file result onto a chat to attach it, or onto the editor to open it.
- **Subagent model.** The subagent view shows the model it runs on.

## Improved
- When an Antigravity model is busy or out of quota, the turn carries on with the next free model.
- Mouse-wheel scrolling in the editor is smoother, and power saver keeps the smooth scroll.
- Side lists fade at their edges on Glass and picture backdrops.
- The search field in the title bar stays centred on every page.
- Settings scrolls without a blur at its edges.
- Onboarding and empty-state animations are reworked.

## Fixed
- Commands sent to a remote SSH terminal now run, including on Windows servers.

**Full changelog**: https://github.com/itsphatto/BreezeCode/compare/v0.8.5...v0.8.6
