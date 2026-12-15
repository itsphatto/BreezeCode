# Syntax Tokens From the Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** For an engine-backed file, the Rust engine lexes the text and returns colour tokens for the lines on screen, so the page stops re-lexing the whole file in `highlighted()` on every edit.

**Architecture:** The lexers stay defined once, as the JavaScript regexes in `languages.ts`. The page sends their sources to the engine (`hlDefine`), and the engine runs them with the `regress` crate, a JavaScript-compatible regex engine that matches over UTF-16 text, so offsets are the page's offsets. The engine keeps each document's token stream, re-lexes only around an edit (a port of `relex`), and answers `tokens(doc, lexer, first, count)` with the tokens covering those lines. While an answer is on its way, the page draws its previous tokens moved along by the edit.

**Tech Stack:** Rust (`engine/`, `ropey`, new dependency `regress = { version = "0.12", features = ["utf16"] }`), TypeScript renderer, Electron IPC (`main.ts`, `preload.ts`, `docargs.ts`), `node:test`.

**Spec:** `docs/renderer-rust-and-typescript.md`, "Still in TypeScript" (High row) and "Next changes" item 1.

## Global Constraints

- Token offsets are UTF-16 code units of the page's text: `\r\n` counts as one unit, as `lint::page_units` builds it.
- Lexers run in JavaScript's non-unicode mode: match with `Regex::find_from_ucs2`, never `find_from_utf16`, because none of the patterns carry the `u` flag.
- Flags passed to `regress` drop `g`. Only `i` occurs in `languages.ts` today; reject a flag string outside `[gimsy]`.
- `HL_MAX = 5 * 1024 * 1024` units: past it the engine answers `skipped: true` and the page shows plain text, as it does today.
- The page keeps today's TypeScript path (`fullToks` / `relex` / `shiftToks`) for any buffer without `b.doc`, when the engine is off, and for any lexer the engine reported as failed. `conflicts.ts`, `live.ts`, `notebook.ts` and `colorpick.ts` stay on the TypeScript path.
- Every value from the renderer is validated in `src/main/docargs.ts` before it reaches the engine.
- Do not run performance measurements on the dev PC. The user checks speed on the unplugged laptop.
- Write comments in the house style: one-line "why" comments, plain words.

## Review Focus

1. **Emoji and CRLF files.** A line holding `😀` or a file with `\r\n` endings must colour the same characters as today. Pinned by the `astral_and_crlf_offsets` test (Task 1) and the CRLF sample in Task 4.
2. **Typing faster than the engine answers.** An answer for an older `rev` must not paint wrong colours. The page drops it, or uses it only after moving it by the edits since. Pinned by `stale answer is shifted, not drawn raw` (Task 5).
3. **The engine restarts (crash or update) and forgets the lexers.** `tokens` answers `Unknown lexer`, and the page re-sends `hlDefine` once and retries. Pinned by `unknown_lexer_error` (Task 3) and `redefines after an engine restart` (Task 5).
4. **A pattern `regress` rejects, or matches differently.** That lexer stays on the page path, and no file loses colour. Pinned by `define_reports_failed_lexers` (Task 1) and the parity test (Task 4), which fails loudly on any difference.
5. **A big HTML/CSS file blocks typing.** Lexing runs in the same engine process that applies edits. Non-incremental lexers over `HL_EXACT_MAX` (400 000 units) keep shifted tokens, and lex in full only for a `tokens` request with `exact: true`, which the page sends after a 400 ms typing pause (today's `exactLater`). Pinned by `big_html_shifts_until_exact` (Task 2).

---

## File Structure

- Create `engine/src/hl.rs`: the lexer set, full lexing (plain, HTML, PHP and CSS selectors), incremental re-lexing, and per-document token caches.
- Modify `engine/src/lib.rs`: `pub mod hl;`.
- Modify `engine/Cargo.toml`: add `regress`.
- Modify `engine/src/proto.rs`: `hlDefine` and `tokens` ops, plus their tests.
- Modify `src/main/main.ts`, `src/main/preload.ts`, `src/main/docargs.ts`: IPC `doc:hlDefine`, `doc:tokens`, with argument checks.
- Modify `src/renderer/breeze/core.ts`: types for `api.doc.hlDefine` and `api.doc.tokens`.
- Modify `src/renderer/breeze/languages.ts`: `HL_SOURCES()`, `HlDoc.cover`, and `lineHtmlOf` respecting the cover.
- Create `src/renderer/breeze/hlsync.ts`: the page side of engine tokens (define, fetch, shift while waiting).
- Modify `src/renderer/breeze/editor.ts`: `highlighted()` and `minimapStrip` use `hlsync.ts` for engine-backed buffers.
- Create `test/hlengine.test.js`: parity of engine tokens against `fullToks` and `relex`.
- Modify `docs/renderer-rust-and-typescript.md`: move the High row to "Done so far".

---

### Task 1: The engine's lexer set and full lexing

**Files:**
- Create: `engine/src/hl.rs`
- Modify: `engine/src/lib.rs`, `engine/Cargo.toml`
- Test: unit tests at the bottom of `engine/src/hl.rs`

**Interfaces:**
- Produces:
  - `pub const HL_MAX: usize = 5 * 1024 * 1024;` and `pub const HL_EXACT_MAX: usize = 400_000;`
  - `pub struct LexerDef { pub source: String, pub flags: String, pub incremental: bool }`
  - `pub struct Lexers` with `pub fn new() -> Lexers`, `pub fn define(&mut self, defs: HashMap<String, LexerDef>) -> Vec<String>` (returns the names that failed to compile, sorted), `pub fn has(&self, name: &str) -> bool`, `pub fn incremental(&self, name: &str) -> bool`
  - `pub struct Toks { pub starts: Vec<u32>, pub kinds: Vec<Option<Arc<str>>> }`. Token k runs from `starts[k]` to `starts[k+1]` or the end. It is never empty, and holds at least `[0] / [None]`, as `fullToks` does.
  - `pub fn full(lx: &Lexers, units: &[u16], lexer: &str) -> Toks`, the Rust twin of `fullToks`: `html` goes through the `htmlToks` port, `php` through the `phpToks` port, `css` through `markSelectors`, and a `tagblock` match is re-lexed with the lexer named `html_tag`.

- [ ] **Step 1: Write the failing tests** in `hl.rs`'s `#[cfg(test)] mod tests`. Use a helper `u(s: &str) -> Vec<u16>` (`s.encode_utf16().collect()`) and one that defines the two-rule JS-style lexer `(?<kw>\b(?:let|if)\b)|(?<str>"[^"\n]*"?)` as `t` (incremental).
  - `plain_tokens`: `full(&lx, &u("let a = \"x\""), "t")` gives starts `[0, 3, 8]` and kinds `[Some("kw"), None, Some("str")]`.
  - `empty_text`: gives `[0]` / `[None]`.
  - `astral_and_crlf_offsets`: for the text `"😀 let"`, the `kw` token starts at unit 3 (the emoji is 2 units, then a space).
  - `lookbehind_and_backref`: a lexer `(?<re>(?<=[=(]\s*)\/[^/\n]+\/)` tokenises `x = /a/` with `re` at 4, and the `EMBEDDED`-style source `(<(style|script)\b[^>]*>)([\s\S]*?)(?=<\/\2\s*>|$)` compiles.
  - `define_reports_failed_lexers`: defining `{ok: "a", bad: "(?<x>"}` returns `["bad"]`, and `has("ok") && !has("bad")`.
  - `unknown_lexer_is_plain`: `full(&lx, &u("abc"), "nope")` gives `[0]` / `[None]`.
  - `over_hl_max_is_plain`: a text of `HL_MAX + 1` units gives `[0]` / `[None]`.
- [ ] **Step 2: Run, expect failure.** `cargo test --manifest-path engine/Cargo.toml hl::` fails because `hl` doesn't exist. (Git Bash: put `C:\msys64\ucrt64\bin` on `PATH` first.)
- [ ] **Step 3: Implement** `hl.rs`. Compile with `regress::Regex::with_flags(&source, flags_without_g)`. Match with `find_from_ucs2(units, at)`. A match's kind is the first `named_groups()` entry with `Some` range, as `tokKind` does. Skip zero-length matches the way `lex` does (`lastIndex++`). Port `htmlToks`, `phpToks` and `markSelectors` line for line. Their small inner regexes (`EMBEDDED`, the `type|lang` attribute, `PHP_BLOCK`, `javascript|ecmascript|…`) come from the page as lexers named `html_embedded`, `html_type`, `html_scripttype` and `php_block`, so there is no second copy. Drop empty tokens when flattening, as `fullToks` does.
- [ ] **Step 4: Run, expect pass.** Same command, all `hl::` tests pass.
- [ ] **Step 5: Commit.** `git add engine/Cargo.toml engine/Cargo.lock engine/src/lib.rs engine/src/hl.rs` then `git commit -m "feat(engine): lex syntax tokens with the page's own regexes"`

### Task 2: Incremental re-lexing and the per-document cache

**Files:**
- Modify: `engine/src/hl.rs`

**Interfaces:**
- Consumes: Task 1's `Lexers`, `Toks`, `full`, `HL_MAX`, `HL_EXACT_MAX`.
- Produces:
  - `pub struct DocHl { units: Vec<u16>, lexer: String, toks: Toks, exact: bool }` (private fields).
  - `pub fn tokens(cache: &mut Option<DocHl>, lx: &Lexers, units: Vec<u16>, lexer: &str, exact: bool) -> &Toks`. It brings the cache up to `units` and returns the whole stream. With no cache, a different lexer, or `exact` while the cache isn't exact, it lexes in full (`full`). With an incremental lexer, it uses a port of `relex`. For a non-incremental lexer with `units.len() > HL_EXACT_MAX` and no `exact`, it uses a port of `shiftToks` and sets `exact = false`. Otherwise it lexes in full.
  - `pub fn window(toks: &Toks, units: &[u16], first: usize, count: usize) -> (Vec<u32>, Vec<Option<Arc<str>>>)`: the tokens that overlap lines `first .. first+count`. The first one may start before the window's first line, as `lineHtmlOf` expects.
  - `fn edit_span(old: &[u16], new: &[u16]) -> (usize, usize)`: the `editSpan` port (a plain head/tail scan; slices compare natively).

- [ ] **Step 1: Write the failing tests.**
  - `relex_matches_full`: with lexer `t` from Task 1, for each pair of (before, after) texts from `["let a", "let ab", "\"let\nif\"", "if\nlet\n\"x"]`, run `tokens` on before, then on after. The result equals `full` on after.
  - `relex_settles_early`: for a 2 000-line text with one edited character on line 1 000, the re-lexed stream equals `full`. Assert this through a debug counter `relexed_tokens` (`#[cfg(test)]` field) being below 50.
  - `big_html_shifts_until_exact`: define a non-incremental lexer `h`. On a text over `HL_EXACT_MAX`, one inserted character leaves `exact == false`, and the starts after the edit move by 1. A second call with `exact: true` gives `full`'s result.
  - `window_covers_lines`: for `"a\nlet\nb"`, `window(.., 1, 1)` returns exactly the tokens starting at 2 (`kw`) and 5 (`None`), plus the `None` token at 1 if it overlaps line 1.
- [ ] **Step 2: Run, expect failure.** `cargo test --manifest-path engine/Cargo.toml hl::` fails because `tokens` and `window` don't exist.
- [ ] **Step 3: Implement** `tokens`, `window` and `edit_span` as ported from `relex`, `shiftToks` and `editSpan` in `languages.ts:362-423`. Find line starts over `units` (scan for `\n`). `lineOfOffset` is a `partition_point`.
- [ ] **Step 4: Run, expect pass.**
- [ ] **Step 5: Commit.** `git commit -am "feat(engine): re-lex syntax tokens around an edit"`

### Task 3: `hlDefine` and `tokens` requests, end to end through IPC

**Files:**
- Modify: `engine/src/proto.rs`, `src/main/main.ts`, `src/main/preload.ts`, `src/main/docargs.ts`, `src/renderer/breeze/core.ts`
- Test: `engine/src/proto.rs` tests, `test/docargs.test.js`

**Interfaces:**
- Consumes: Task 2's `tokens` and `window`. `lint::page_units` builds `units` (with the `HL_MAX` check in place of `LINT_MAX`: add `pub fn units_within(rope: &Rope, max: usize) -> Option<Vec<u16>>` to `lint/mod.rs`, and make `page_units` call it with `LINT_MAX`).
- Produces:
  - Engine op `hlDefine {lexers: {name: {source, flags, incremental}}}` → `{failed: [name…]}`. It holds one `Lexers` per `Engine`, and `Engine` keeps `HashMap<u64, Option<DocHl>>` beside its docs, dropped on `close`.
  - Engine op `tokens {doc, lexer, first, count, exact?}` → `with_state` fields plus `{starts: [u32], kinds: [string|null]}`, or `{starts: [], kinds: [], skipped: true}` past `HL_MAX`. Error `"Unknown lexer"` when `lexer` was never defined or failed to compile.
  - IPC `doc:hlDefine(lexers)` and `doc:tokens(id, lexer, first, count, exact)`.
  - Renderer types in `core.ts`: `hlDefine(lexers: Record<string, { source: string; flags: string; incremental: boolean }>): Promise<{ failed: string[] }>` and `tokens(id: number, lexer: string, first: number, count: number, exact: boolean): Promise<DocState & { starts: number[]; kinds: (string | null)[]; skipped?: true }>`.
  - `docargs.ts`: `docLexers(v)` (at most 64 entries; names match `/^[a-z_]{1,24}$/`; `source` is a string of at most 65 536 chars; `flags` matches `/^[gimsy]{0,5}$/`; `incremental` is boolean; anything else throws `bad()`), and `docLexer(v)` (the same name rule).

- [ ] **Step 1: Write the failing tests.**
  - `proto.rs` `tokens_shape`: open `f.js` holding `let a`, send `hlDefine` with lexer `t`, then `tokens {doc:1, lexer:"t", first:0, count:10}`. Expect `starts == [0,3]`, `kinds == ["kw", null]`, and `lines == 1`.
  - `proto.rs` `unknown_lexer_error`: `tokens` with lexer `"zz"` gives `error == "Unknown lexer"`.
  - `proto.rs` `tokens_follow_edits`: after an `edit` inserting `"if "` at 0:0, `tokens` gives starts `[0,2,3,6]`.
  - `test/docargs.test.js`: `docLexers({js: {source: 'a', flags: 'g', incremental: true}})` passes. `docLexers({'A!': …})`, a 70 000-char source, `flags: 'x'` and 65 entries each throw.
- [ ] **Step 2: Run, expect failure.** Run `cargo test --manifest-path engine/Cargo.toml proto::` and `node --test test/docargs.test.js`.
- [ ] **Step 3: Implement** the two ops in `proto.rs`, beside `"lint"`. Add `handle('doc:hlDefine', …)` and `handle('doc:tokens', …)` in `main.ts` next to `doc:lint` (`main.ts:1389`), through `textEngine().request`. Add the preload entries next to `lint` (`preload.ts:81`), the types in `core.ts:338`, and the validators in `docargs.ts`.
- [ ] **Step 4: Run, expect pass.** Same commands, then `npx tsc` clean.
- [ ] **Step 5: Commit.** `git commit -am "feat(engine): hlDefine and tokens requests"`

### Task 4: The page sends its lexers, and both sides agree

**Files:**
- Modify: `src/renderer/breeze/languages.ts`
- Create: `test/hlengine.test.js`

**Interfaces:**
- Consumes: Task 3's engine ops (the test drives `Engine` from `src/main/engine.js` directly, as `test/lintengine.test.js` does).
- Produces: `function HL_SOURCES(): Record<string, { source: string; flags: string; incremental: boolean }>` in `languages.ts`. It holds every entry of `LEXERS` (`incremental: INCREMENTAL.has(name)`), plus `html_tag` (`HTML_TAG`), `html_embedded` (`EMBEDDED`), `html_type` (the `type|lang` regex), `html_scripttype` (the `javascript|…|typescript` regex) and `php_block` (`PHP_BLOCK`). Move those inline regexes into named `const`s so both sides use the same object.

- [ ] **Step 1: Write the test** `test/hlengine.test.js`, set up like `test/lintengine.test.js` (vm context, `skip` when the engine isn't built).
  - `every lexer compiles in the engine`: `hlDefine(HL_SOURCES())` returns `failed: []`.
  - `engine tokens match fullToks`: one sample per lexer (at least: js with a regex literal, a template with `${}`, and JSX; py triple quotes; rs; css with a nested block; html with `<style>`, `<script>` and `<script type="text/template">`; php mixed with HTML; yaml values; md; and a CRLF js file). Write each to a temp file, open it, and compare `tokens(doc, lexer, 0, 1e6)` with `fullToks(text, lexer)` (text with `\r\n` → `\n`).
  - `engine relex matches fullToks after edits`: for js, py and yaml samples, apply three edits through the `edit` op (inserting a quote, deleting a line, typing `/*`). After each, compare with `fullToks` of the edited text.
- [ ] **Step 2: Run, expect failure.** `node --test test/hlengine.test.js` fails because `HL_SOURCES` is not defined.
- [ ] **Step 3: Implement** `HL_SOURCES` and the moved `const`s. Where a sample differs, fix the Rust side. If a pattern truly can't match the same way in `regress`, leave it failing in `hlDefine` (Review Focus 4). Note it in a `shortcut:` comment beside that lexer, and drop its sample from the comparison with a reason.
- [ ] **Step 4: Run, expect pass.** `node --test test/hlengine.test.js test/languages.test.js`
- [ ] **Step 5: Commit.** `git commit -am "test(engine): engine syntax tokens match the page's"`

### Task 5: The editor draws engine tokens

**Files:**
- Create: `src/renderer/breeze/hlsync.ts`
- Modify: `src/renderer/breeze/languages.ts` (`HlDoc.cover`, `lineHtmlOf`), `src/renderer/breeze/editor.ts` (`highlighted`, `exactLater`, `minimapStrip`), the root `tsconfig.json` `files` list (add `hlsync.ts` beside `docsync.ts`)
- Test: `test/hlsync.test.js` (pure parts loaded in a vm, as `test/docsync.test.js` does)

**Interfaces:**
- Consumes: Task 3's `api.doc.hlDefine` / `api.doc.tokens`, Task 4's `HL_SOURCES`, and `shiftToks` / `editSpan` from `languages.ts`.
- Produces:
  - `HlDoc` gains `cover?: [from: number, to: number]` (unit offsets; absent means the whole text). `lineHtmlOf` draws a line outside `cover` as plain escaped text.
  - In `hlsync.ts`:
    - `function engineHl(b: EditorBuffer, lexer: string, first: number, count: number): HlDoc | null`. It returns null when the page should lex itself (no `b.doc`, engine off, lexer failed, `skipped`). Otherwise it returns at once with the newest tokens it has: moved by `shiftToks` when `b.text` changed since they were fetched, and `cover` set to the fetched window. If the window or text moved, it starts one fetch (at most one in flight per buffer; a newer request replaces a queued one). On the answer it calls `queueRender()` / `paintSplit()` as `exactLater` does.
    - `function hlEngineReset(): void` clears the "defined" flag. It is called when a request fails with `Unknown lexer`, and then the define is re-sent once and the fetch retried.
  - An answer is used only if its `lines === lineStartsOf(b.text).length` at the `rev` it came back with. Otherwise it is kept as `prev` and shifted, never drawn raw.

- [ ] **Step 1: Write the failing tests** in `test/hlsync.test.js` with a fake `api.doc`:
  - `first draw is plain, second is coloured`: `engineHl` first returns a doc with empty `cover`. After the fake answer resolves, it returns `kinds` from the answer.
  - `stale answer is shifted, not drawn raw`: change `b.text` (insert 2 chars at 0) before the answer resolves. The drawn starts are the answer's plus 2.
  - `redefines after an engine restart`: the fake `tokens` rejects once with `Unknown lexer`. `hlDefine` is called twice in total, and the retry's tokens are used.
  - `failed lexer stays on the page`: with `hlDefine` returning `failed: ['js']`, `engineHl(b, 'js', …)` returns null.
  - `lineHtmlOf outside cover is plain`: a line outside `cover` has no `tk-` span.
- [ ] **Step 2: Run, expect failure.** `node --test test/hlsync.test.js`
- [ ] **Step 3: Implement.** In `highlighted(b)` (`editor.ts:724`), try `engineHl(b, lexer, winFirst - OVERSCAN, winLast - winFirst + 2 * OVERSCAN)` first, and fall back to today's code on null. `exactLater` sends `exact: true` through `engineHl` for engine-backed buffers. `minimapStrip` asks `engineHl` for its own strip's lines (`first`, `count` of the strip). It reads `starts` / `kinds` only inside `cover` and draws plain outside.
- [ ] **Step 4: Run, expect pass.** Run `node --test test/hlsync.test.js test/hlengine.test.js`, then `npx tsc` clean.
- [ ] **Step 5: Commit.** `git commit -am "feat(editor): draw syntax colours from the engine"`

### Task 6: Check it in the app, and update the doc

**Files:**
- Modify: `docs/renderer-rust-and-typescript.md`

- [ ] **Step 1: Run the app checks** over CDP (see the CDP memory: launch `electron . --remote-debugging-port=9333`). These are functional only, with no timing.
  - Open a `.ts` file and type `/*` on line 1. Everything below turns comment colour within one frame after the answer, and back when it's deleted.
  - Open a CRLF file with an emoji line. The colours line up with the characters.
  - Open a 600 KB `.html` file and type in the middle. Colours stay put while typing, and are exact after a pause.
  - Kill the engine process (`taskkill /im breeze-engine.exe /f`), then type. Colours return after the engine restarts.
- [ ] **Step 2: Update the doc.** Move the `languages.ts` High row of "Still in TypeScript" into "Done so far" as one line: "**Syntax colours.** For an engine-backed file the engine lexes with the page's own regexes (`hl.rs`, `regress`) and returns the tokens for the lines on screen (`tokens`, `hlsync.ts`); `test/hlengine.test.js` keeps the two in step." Then remove item 1 from "Next changes".
- [ ] **Step 3: Commit.** `git commit -am "docs: syntax tokens now come from the engine"`
- [ ] **Step 4: Hand off for speed.** Ask the user to compare typing in a 300 KB `.ts` file before and after on the unplugged laptop.
