# Freeze audit — `npm start` build, 2026-12-04

Run on the dev PC (i5-12400F, plugged in). **Absolute times are ~3–5× too low for a weak laptop on battery.** Use them to rank problems, not to judge them.

## 1. Test results

| Suite | Result |
|---|---|
| `npm test` (tsc + 1138 node tests) | **1128 pass, 1 fail, 9 skipped** (73 s) |
| `npm run test:engine` (Rust) | **161 pass, 0 fail** |

**The one failure:** `test/power.wiring.test.js:115` "every power-saver rule is scoped to the attribute".
Cause: commit `2861a17` appended the "One edge for everything" block (`:root { --edge-shadow … }`, `:is(.composer-box …)`) *after* the power-saver section at the end of `src/renderer/breeze.css` (~line 23520). The test treats everything after the first `:root[data-power="saver"]` as the saver section.
Fix: move that block above the `/* power saver */` section. No behaviour change.

## 2. Live freeze probe

Driven over CDP on a copy of `src/` plus a generated 60k-line / 5 MB JS file. Recorded: renderer long tasks (>50 ms), frame gaps (>100 ms), main-process IPC round trips (>50 ms).

| Step | Long tasks (n / max) | Main IPC stalls (n / max) |
|---|---|---|
| Startup | 4 / **262 ms** | 0 |
| Open 11.6k-line file | 1 / 52 ms | 2 / 120 ms |
| Type 150 chars (11.6k-line file) | 2 / 62 ms | 2 / 113 ms |
| Type 150 chars (60k-line file) | 1 / 73 ms | 1 / 133 ms |
| Open 8 files | 1 / 59 ms | 3 / 125 ms |
| Switch tabs ×30 | 1 / 54 ms | 2 / 120 ms |
| Scroll, project search, quick open | none | ≤142 ms |

- No hard freeze (no frame gap >111 ms). Scrolling a 60k-line file is clean.
- Renderer JS heap: **391–468 MB** with ~13 files open. High.
- Main-process stalls of 110–180 ms show up in almost every step. On a battery laptop that is 0.4–0.7 s of IPC delay: clicks, saves, and agent streams wait.

## 3. Hot spots (CPU profiles, ~60 s each)

### Renderer
| Self time | Function | What it is |
|---|---|---|
| 1084 ms | `paint` codeview.ts | Expected: drawing. |
| **~1050 ms** | `placeTabInk` + `markCutTabNames` + `fitTabRunBtn` + `getBoundingClientRect` (tabs.ts) | **Layout thrash.** `markCutTabNames` reads `scrollWidth` then toggles a class, per tab: one forced layout per tab. `fitTabRunBtn` clones the Run button and forces another. Runs on every `renderTabs` and every frame of `followTabRunFold`. |
| **~910 ms** | `add` + `editorCandidates` + `matchWord` (autofill.ts) | Per keystroke, walks the word map of **every other open file of the same language** and re-ranks. Grows with open tabs. |
| 437 ms | `linesIn` editor.ts:419 | `blocksOf` counts every `\n` of the whole text on each edit: O(file size) per keystroke. |
| 246 ms | `lineStart` editcore.ts | O(n) backward scan; called from `editorSuggest` per keystroke. |
| 268 ms | `localStorage.setItem` | Sync writes of `breeze.pairs` (6000 entries) and `breeze.words` (2000), sorted + stringified 1 s after typing stops. |
| 177 ms | `textEdit` editcore.ts | Diffs the old vs new full text for the LSP edit. |

### Main process
| Self time | Function | What it is |
|---|---|---|
| 795 ms | `existsSync` | `fs:recent` checks every recent folder with `existsSync` (partly my probe's polling, but real on the Home screen). Plus ~30 other sync `existsSync` in IPC handlers. |
| **140 ms + readFileUtf8** | `loadState` main.ts:302 | Reads + parses the **34 KB `breeze-state.json` from disk on every call** (48 call sites, incl. every agent start). |
| 113 ms + `readLog` | `claudeTokens` | Parses this month's Claude Code logs on the main thread. Your `~/.claude/projects` is **1.3 GB**. First pass per launch is the cost. |
| 117 ms | `lsp.change` | String splice of the 5 MB doc per edit. |

### Found by reading code (not hit by the probe)
- **`brainFromCodex`** (main.ts ~4597): on *every* Codex `turn.completed`, `readFileSync` of the whole rollout log + `split('\n')`. The comment on `lastLogLine` says these logs are tens of MB. Sync on the main thread = full-app freeze per Codex turn on long chats.
- **`brainFromClaude`** (main.ts ~4576): same pattern on each Claude compaction: whole `.jsonl` read sync, looped across all project dirs.
- `codexLimits` (main.ts ~3030): sorts with `statSync` inside the comparator (O(n log n) syscalls).
- `AntigravityAgentService.getAvailableModels` uses `execFileSync` (4 s timeout). Nothing calls it any more (only the async twin is used): dead code, safe to delete.
- Quick Open (`editor.ts:1780`): re-scores and re-sorts all files on every keystroke **and every arrow key**. Arrow keys only need to move the highlight.

## 4. Fix order (cheapest win first)

| # | Fix | Effort | Gain |
|---|---|---|---|
| 1 | Move "One edge" CSS block above power-saver section | 2 min | Green test suite |
| 2 | `markCutTabNames`: read all `scrollWidth`s first, then toggle classes | 10 min | Kills N forced layouts per tab render |
| 3 | Cache `loadState()` in memory; `saveState` writes through | 20 min | Removes 48 sync disk reads |
| 4 | `brainFromCodex` / `brainFromClaude`: `fs.promises.readFile`, or read from the end like `lastLogLine` | 30 min | Removes the biggest freeze risk on long agent chats |
| 5 | `blocksOf`: take the line count from the code surface (`lines()` starts array) instead of `linesIn(b.text)` | 20 min | O(1) instead of O(file) per keystroke |
| 6 | Autofill: cache the merged cross-file word map per language; rebuild only when a buffer's `fileWords` changes | 1 h | ~3 ms/key → <0.5 ms/key on this PC |
| 7 | Quick Open: arrow keys move the highlight without re-scoring | 10 min | Smooth arrowing in big repos |
| 8 | `claudeTokens` / `codexTokens` log parsing off the main thread (worker or Rust) | 2–3 h | Removes startup main-thread cost scaling with 1.3 GB of logs |

## 5. What to port to Rust

The engine already owns docs, undo/journal, find/grep, lint, watch, file walk and brain links. Ranked by payoff:

1. **Agent log scanning** (`claudeTokens`, `codexTokens`, `readLog`, `brainFromClaude`, `brainFromCodex`, `codexLimits`, `lastLogLine`).
   Why: biggest data (GBs), pure line-by-line JSON scan, currently on the Electron main thread. Rust + `serde_json` streaming reads it 10–20× faster and off-thread. New engine ops: `usage { since }`, `compactions { file }`, `tailMatch { file, needle }`.
2. **Autofill word index** (`fileWords`, `editorCandidates`, `rankWords`, `nearWords`).
   Why: the engine already holds every open doc's text. Keeping a per-language word-count index there, updated incrementally on `edit`, turns a per-keystroke walk into one `complete { doc, prefix, pos }` round trip. Removes ~900 ms/min of renderer CPU under typing.
3. **Line/structure queries the renderer recomputes from the full string** (`linesIn`, `bracketPairs`, `blocksOf`, `lineStart`, `lineAt`).
   Why: the Rust `Doc` already knows line starts. A `blocks { doc }` op (fold ranges + bracket pairs) avoids rescanning 5 MB in JS on edits. Do #5 in the fix list first; port only if big-file typing still lags on the laptop.
4. **Quick Open fuzzy ranking** (`fileScore` / `fuzzyScore` over `listFiles`). The engine already produces the file list (`walk`). A `rankFiles { query, limit }` op returns the top 60 instead of shipping the whole list to JS. Worth it only for repos near `MAX_LISTED_FILES`.

**Don't port:** tab strip, codeview paint, settings, LSP plumbing. Those costs are DOM/layout or I/O, which Rust can't speed up from the engine process.

## Probe files
Scripts used are in the session scratchpad (`probe.js`, `summarize.js`) and are not part of the repo.
