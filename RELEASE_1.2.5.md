# Breeze Code 1.2.5

## Improved
- **Terminal formatting**: every letter sits on one grid, like Windows Terminal and VS Code's terminal. Ligatures, kerning and contextual letter swaps are off in the terminal (Fira Code's `->` and `!=` no longer merge two letters into one), tabs line up every 8 columns, and the line height is tighter.
- **Terminal prompt**: `PS C:\dir> command` is one size and sits on one baseline, with a single space between the `>` and the command, as in PowerShell.
- **Command colours**: typed commands are coloured the way PowerShell's PSReadLine reads them. The program after `|`, `&&`, `||`, `;` or `&` is coloured as a program too. `$variables`, operators and redirections (`2>&1`, `>`), `# comments`, and strings you are still typing each get their own colour. The same colours apply in the pop-out terminal window.
- **Log levels**: `error`, `warning` and `info` are coloured only where a log level sits: at the start of a line, in a `[TAG]`, or as a `word:` label. The same word inside a sentence ("…to show where the warning was created") stays plain.

## Fixed
- The "process completed" and "process failed" badges no longer run into the next `PS` prompt: the next prompt always starts on its own line.
- A new prompt starts on a fresh line when the last program's output didn't end with a newline.
- Bold coloured output (for example bold red from a test runner) keeps its colour instead of turning white.
- Typed commands no longer use bold for the program name, so the caret stays under the right letter.

## Also in 1.2.4
- **Collaborative sessions**: share your project with a link and edit the same files together, with remote carets. Works with GitHub and Google accounts. The host approves each guest. (Google users signed in before 1.2.4 need to sign in once more.)
- Guests always edit the shared file, and new files show up live. The `.claude` folder is never shared.
- Packaged builds keep the relay URL.
- Second brain memory links build faster.
- Python: Pyright uses the project's virtual environment and no longer shows strict type errors by default.

## Platforms
Windows installer built locally. Linux files (.deb and AppImage) are attached by CI and are untested on real machines.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.3...v1.2.5
