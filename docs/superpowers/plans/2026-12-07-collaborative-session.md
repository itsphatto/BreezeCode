# Collaborative Session Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a Breeze host share their open project over the internet so approved guests, strangers included, edit the same files live with each other's cursors visible.

**Architecture:** Yjs runs in Electron's main process: one `Y.Doc` per shared file, plus Yjs awareness for cursors. Host and guests each open an outbound WebSocket to a Cloudflare Worker relay (one Durable Object per session) that forwards frames and stores nothing. The host's main process is the only one that touches disk. Guests see a virtual file tree sent by the host.

**Tech Stack:** TypeScript (main as CJS, renderer as global scripts), `yjs`, `y-protocols`, `lib0`, Node's global `WebSocket`, Cloudflare Workers + Durable Objects (WebSocket hibernation API), `wrangler`, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-07-collaborative-session-design.md`

## Global Constraints

- The project stays on the host's PC. The relay stores nothing: no database and no KV writes of file content.
- v1 shares: the file tree, opening and editing text files, and live cursors and selections with names and colors. It does not share terminals, agents, the preview, debugging, git or running code.
- Every join needs the host's approval: **Allow (edit) / Allow (read-only) / Deny**.
- The shared list leaves out `.gitignore`d files, `.env*`, `.git/`, and files over 50 MB. `large`, binary, image, video and PDF files are listed but can't be opened by guests.
- Max **8** people per session, host included.
- Only the host writes to disk. A guest's Ctrl+S asks the host to save.
- Undo only reverts your own edits.
- If the host drops off, guests go read-only. The session ends if the host isn't back within **60 s**.
- Session ids are random 128-bit values, hex-encoded (32 chars).
- Invite link: `breeze://join/<sessionId>`, with an https fallback at `<relayUrl>/j/<sessionId>`.
- The relay URL comes from `breeze.config.json` `collab.relayUrl` or the env var `BREEZE_COLLAB_RELAY_URL` (same pattern as `authConfig()` in `src/main/main.ts:6491`).
- `src/main/*.js` is generated. Edit only the `.ts` files. Optional class fields set later must be `declare`d.
- New renderer `.ts` files must be added to the root `tsconfig.json` `files` list and to `breeze.html`'s `<script defer>` list, after `docsync.js`.
- Verify every task with `npx tsc --noEmit -p .` (exit code 0, unpiped).
- UI follows the Breeze design system (Unbounded headlines, the size and spacing scale, panel easing).
- Commit with plain `git` in the terminal. Never push.

## Review Focus

1. **Two people typing at the same spot at the same moment:** both edits land, and every copy ends with the same text. Covered in Task 2 (`concurrent inserts converge`).
2. **A read-only guest sends a Yjs update anyway (modified client):** the host drops it, and the host text is unchanged. Covered in Task 4 (`read-only update is dropped`).
3. **A guest asks for `../../secret.txt`, an absolute path, `.env` or `.git/config`:** refused. Covered in Task 3 (`sharedPath rejects escapes`).
4. **The host's file changes on disk mid-session (git checkout):** guests get it as one edit, and their carets stay on the same text. Covered in Task 7 (`disk reload reaches guests`) and Task 6 (`shiftOffset`).
5. **A ninth person tries to join, or a connection floods messages:** turned away or disconnected. The session keeps working for everyone else. Covered in Task 1 (`room full`, `rate limit closes`).

---

### Task 1: Relay (Cloudflare Worker + Durable Object)

**Files:**
- Create: `relay/package.json`, `relay/wrangler.toml`, `relay/tsconfig.json`
- Create: `relay/src/room.ts` (pure routing logic, no Cloudflare imports)
- Create: `relay/src/worker.ts` (fetch handler, `Session` Durable Object, join fallback page)
- Test: `relay/test/room.test.ts`

**Interfaces:**
- Produces (wire protocol, used by Tasks 4–5):
  - URL: `wss://<relay>/s/<sessionId>?role=host|guest&token=<providerToken>&provider=github|google`
  - Text frames are JSON control messages: `{ t: string, to?: string, from?: string, ...}`. The relay stamps `from` with the sender's peer id and routes on `to`. With no `to`, a guest's message goes to the host, and a host's message goes to all guests.
  - The relay itself sends `{ t:'welcome', peer, user }` to a new socket, `{ t:'peer-joined', peer, user }` (host only), `{ t:'peer-left', peer }` (everyone), `{ t:'host-gone' }` (guests) and `{ t:'host-back' }` (guests).
  - Binary frames are `[u8 toLen][to peer id utf8][Yjs payload]`. An empty `to` means broadcast. The relay rewrites the header to the sender's id before forwarding.
  - `user` = `{ provider, login, name, avatar }`, verified by the relay.
- `class Room { constructor(opts: { maxPeers: number; ratePerSec: number; now: () => number }); join(peer: string, role: 'host'|'guest', user: User): { ok: true } | { ok: false; reason: 'full' | 'host-exists' | 'no-host' }; leave(peer: string): Out[]; text(from: string, msg: object): Out[]; binary(from: string, to: string, payload: Uint8Array): Out[]; allow(from: string): boolean }`, where `Out = { to: string; data: string | Uint8Array }`

- [ ] **Step 1: Write the failing tests** in `relay/test/room.test.ts`
  - `room full`: with `maxPeers: 8`, the 9th `join` returns `{ ok:false, reason:'full' }`.
  - `second host refused`: `join('b','host',…)` after a host returns `host-exists`.
  - `guest before host`: returns `no-host`.
  - `guest text goes to host only`: `text('g1', {t:'join-request'})` returns one `Out` with `to === hostPeer`, `from === 'g1'`.
  - `host text with to is unicast`: `{t:'accept', to:'g2'}` returns only `g2`.
  - `binary broadcast skips sender`: three peers, an empty `to` from `g1` returns 2 `Out`s, each with a header naming `g1`.
  - `rate limit closes`: with `ratePerSec: 50`, the 51st `allow('g1')` within one fake second returns `false`.
  - `host leave tells guests`: `leave(host)` returns `{t:'host-gone'}` to each guest.
- [ ] **Step 2: Run them and see them fail.** Run `cd relay && node --test test/` (Node ≥ 22.18 strips types natively). Expected: FAIL, cannot find `../src/room.ts`.
- [ ] **Step 3: Implement `Room` in `relay/src/room.ts`.** The rate limit is a per-peer token bucket of `ratePerSec`.
- [ ] **Step 4: Implement `relay/src/worker.ts`**
  - `GET /s/:id` upgrades to a WebSocket on the Durable Object `SESSION` named `id`. Reject an id that doesn't match `/^[0-9a-f]{32}$/`.
  - The Durable Object verifies the token once before accepting:
    - GitHub: `GET https://api.github.com/user` (`Authorization: Bearer`, `User-Agent: breeze-relay`)
    - Google: `GET https://www.googleapis.com/oauth2/v3/userinfo`
  - It keeps only `{provider, login, name, avatar}` and drops the token.
  - It uses `state.acceptWebSocket` (hibernation) and stores the peer id and user via `ws.serializeAttachment`.
  - Settings: `maxPeers: 8`, `ratePerSec: 200`, frames over 1 MiB are closed with code 1009, and a rate-limit hit closes with 1008.
  - The host-gone grace is a Durable Object alarm at `now + 60_000`. If the host hasn't rejoined by then, it closes every guest with code 4000 `"session ended"`.
  - `GET /j/:id` returns a small HTML page with an "Open in Breeze" link to `breeze://join/:id`.
- [ ] **Step 5: Run the tests and see them pass.** Run `cd relay && node --test test/`. Expected: all pass.
- [ ] **Step 6: Add `relay/README.md` deploy notes:** `npx wrangler login`, then `npx wrangler deploy`, then copy the URL into `collab.relayUrl`.
- [ ] **Step 7: Commit.** `git add relay && git commit -m "feat(collab): relay worker"`

### Task 2: Yjs text bridge (main)

**Files:**
- Modify: `package.json` (dependencies: `yjs`, `y-protocols`, `lib0`)
- Create: `src/main/collabdoc.ts`
- Test: `test/collabdoc.test.js`

**Interfaces:**
- Produces:
  - `interface TextEdit { start: number; end: number; text: string }` (same shape as `src/renderer/editcore.ts:30`: sorted, non-overlapping, in the *before* text's offsets)
  - `class SharedText { readonly doc: Y.Doc; constructor(doc?: Y.Doc); get text(): string; seed(text: string): void; applyLocal(edits: TextEdit[]): void; onRemote(fn: (edits: TextEdit[]) => void): () => void; encodeCursor(off: number): Uint8Array; decodeCursor(rel: Uint8Array): number | null }`
  - The text lives in `doc.getText('t')`. Local edits are applied in one transaction with origin `LOCAL` (a module-level symbol), last edit first. `onRemote` fires only for transactions whose origin isn't `LOCAL`, converting the `Y.YTextEvent.delta` to `TextEdit[]` in the before text's offsets.

- [ ] **Step 1: Write the failing tests**
  - `seed then text`
  - `applyLocal multi-edit` (two edits in one call give the same result as `editcore` `applyEdit` applied last-first)
  - `remote edits reported in before-offsets` (apply A's update to B, so B's `onRemote` edits turn B's old text into A's text)
  - `local edits not echoed`
  - `concurrent inserts converge` (A and B both insert at offset 3 before exchanging updates, and both end with an identical `text`)
  - `cursor survives remote insert before it` (decodeCursor shifts by the inserted length)
- [ ] **Step 2: Run them and see them fail.** Run `npx tsc -p . && node --test test/collabdoc.test.js`. Expected: FAIL, module missing.
- [ ] **Step 3: Implement `src/main/collabdoc.ts`.** `npm i yjs y-protocols lib0`.
- [ ] **Step 4: Run them and see them pass.** Same command. Expected: all pass.
- [ ] **Step 5: Commit.** `git commit -m "feat(collab): Yjs text bridge"`

### Task 3: Shared file list and path guard (main)

**Files:**
- Create: `src/main/collabshare.ts`
- Test: `test/collabshare.test.js`

**Interfaces:**
- Produces:
  - `listShared(root: string): Promise<SharedEntry[]>` with `interface SharedEntry { path: string; size: number; openable: boolean }`
  - `sharedPath(root: string, rel: unknown, list: ReadonlySet<string>): string | null` returns the absolute path or `null`
- Listing: inside a git repo, use `git ls-files -co --exclude-standard -z`. Otherwise walk the tree with the Explorer's default ignores. Always drop `.git/**` and `.env*` (any folder level). `openable` is false for files over 50 MB and for files the engine won't treat as text. Reuse the existing binary sniff that `readBuffer` relies on (`src/main/main.ts` `fs:read`) by extracting it into an exported helper if it isn't one already.

- [ ] **Step 1: Write the failing tests** against a temp dir
  - `ignores gitignored, .env, .env.local, sub/.env, .git`
  - `marks 51 MB file not openable`
  - `sharedPath rejects escapes`: `'../x'`, `'C:\\x'`, `'/etc/passwd'`, `'a/../../x'`, `'.env'`, a path not in the list, a non-string. All return `null`.
  - `sharedPath accepts listed file with forward or back slashes`
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Then run `npx tsc --noEmit -p .`.
- [ ] **Step 5: Commit.** `git commit -m "feat(collab): shared file list and path guard"`

### Task 4: Session engine, host and guest (main)

**Files:**
- Create: `src/main/collabwire.ts` (relay socket with reconnect, frame encode/decode)
- Create: `src/main/collabsession.ts` (`HostSession`, `GuestSession`)
- Test: `test/collabsession.test.js` (an in-memory fake relay that wraps `Room` logic or a minimal equivalent; no network)

**Interfaces:**
- Consumes: `SharedText` (Task 2), `listShared` and `sharedPath` (Task 3), the wire protocol (Task 1).
- Produces:
  - `class RelayLink extends EventEmitter { constructor(url: string, socketFactory?: (url: string) => WebSocket); send(msg: object): void; sendBin(to: string, payload: Uint8Array): void; close(): void }` emits `'text'`, `'bin' (from, payload)`, `'open'`, `'down'`. It reconnects with backoff of 0.5, 1, 2, 4 and 8 s (capped at 8 s).
  - `type Role = 'edit' | 'read'`
  - `class HostSession extends EventEmitter`
    - `constructor({ link, root, readBuffer: (rel) => Promise<string>, save: (rel, text) => Promise<void> })`
    - `start(): Promise<void>`; `approve(peer, role: Role | null)` (null = deny); `kick(peer)`; `end()`
    - `localEdit(rel, edits: TextEdit[])`; `localCursor(rel, anchor, head)`; `docText(rel): string | null`
    - Emits `'join-request' {peer,user}`, `'participants' Participant[]`, `'remote-edit' {rel, edits}`, `'cursors' {rel, list: RemoteCaret[]}`
  - `class GuestSession extends EventEmitter`
    - `constructor({ link })`
    - `open(rel): Promise<string>` (resolves with the synced text); `close(rel)`
    - `localEdit(rel, edits)`; `localCursor(rel, anchor, head)`; `save(rel)`; `leave()`
    - Emits `'status' 'waiting'|'joined'|'denied'|'kicked'|'host-gone'|'host-back'|'ended'`, `'tree' SharedEntry[]`, `'role' Role`, `'remote-edit'`, `'cursors'`, `'participants'`
  - `interface Participant { peer: string; name: string; login: string; avatar: string; color: string; role: Role | 'host' }`
  - `interface RemoteCaret { peer: string; name: string; color: string; anchor: number; head: number }`
- Control messages:
  - guest → host: `join-request`, `open {rel}`, `close {rel}`, `save {rel}`
  - host → guest: `accept {role}`, `deny`, `kick`, `tree {entries}`, `opened {rel}`, `refused {rel}`, `participants {list}`, `ended`
  - Binary Yjs payloads are `[u8 kind 0=sync 1=awareness][u16 relLen][rel utf8][y-protocols message]`.
  - Colors come from a fixed palette of 8 design-system accent colors, assigned in join order.
- Host rules:
  - The host makes its `SharedText` for a path on the first `open`, seeded from `readBuffer(rel)`.
  - It accepts sync step 1 from any approved guest, but sync step 2 and updates only from `edit` guests. Anything from unapproved or read-only peers is dropped.
  - On `host-gone`, the guest emits `'status','host-gone'` and the renderer goes read-only. On `ended` or close code 4000, it emits `'ended'`.

- [ ] **Step 1: Write the failing tests**
  - `join needs approval` (no tree before `approve`)
  - `deny sends denied`
  - `guest open gets host text`
  - `guest edit reaches host as remote-edit`
  - `host edit reaches guest`
  - `read-only update is dropped` (a forged update from a `read` guest leaves the host's `docText` unchanged)
  - `open outside list refused`
  - `kick stops edits`
  - `cursor awareness reaches other side with name and color`
  - `ninth join refused` (8 people total)
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement `collabwire.ts`, then `collabsession.ts`.**
- [ ] **Step 4: Run them and see them pass.** Then run `npx tsc --noEmit -p .`.
- [ ] **Step 5: Commit.** `git commit -m "feat(collab): host and guest sessions"`

### Task 5: Main wiring: IPC, preload, invite links

**Files:**
- Modify: `src/main/main.ts` (config, IPC, protocol handler, `second-instance` at `:257`, `launchTarget` at `:229`)
- Modify: `src/main/preload.ts` (add a `collab` section next to `doc` at `:70`)
- Modify: `package.json` `build` (`protocols: [{ name: "Breeze Code", schemes: ["breeze"] }]`)
- Modify: `breeze.config.example.json` (add `"collab": { "relayUrl": "" }`)
- Test: `test/collab.wiring.test.js` (source-text checks, the same style as `test/agentsession.wiring.test.js`)

**Interfaces:**
- Consumes: Task 4 classes, `githubToken(id)` (`main.ts:6539`), `accountsState()`, the existing Google token getter.
- Produces (`window.breeze.collab`, every handler returning `{ error, code }` on failure):
  - `share(): Promise<{ sessionId, link, httpsLink }>`
  - `approve(peer, role|null)`; `kick(peer)`; `end()`
  - `join(sessionId)`; `leave()`
  - `open(rel): Promise<{ text } | { error }>`; `close(rel)`; `save(rel)`
  - `edit(rel, edits)`; `cursor(rel, anchor, head)`
  - `on(fn: (ev: CollabEvent) => void): () => void`
  - `CollabEvent` is `{ type: 'join-request'|'participants'|'status'|'tree'|'role'|'remote-edit'|'cursors'|'invite', ... }`. `invite` carries `{ sessionId }` from a `breeze://join/` launch.
- Error codes: `'not-configured'` (no relayUrl), `'signed-out'`, `'no-folder'` (share with no root), `'network'`.
- `app.setAsDefaultProtocolClient('breeze')`. `launchTarget` skips `breeze://` args, and a new `inviteFrom(argv)` picks them up (also macOS `open-url`).
- The host's `save` callback runs the same path as the page's save. Main sends `collab:saveRequest {rel}` to the renderer, which saves the buffer if it's open. Otherwise main writes the `SharedText` text with the file's own EOL and BOM.

- [ ] **Step 1: Write the failing wiring tests:** `main registers collab IPC channels`, `preload exposes collab`, `breeze protocol registered`, `launchTarget ignores breeze urls`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Then run `npx tsc --noEmit -p .`.
- [ ] **Step 5: Commit.** `git commit -m "feat(collab): IPC, preload and invite links"`

### Task 6: Remote carets in the editor surface

**Files:**
- Create: `src/renderer/breeze/collabcore.ts` (pure)
- Modify: `src/renderer/codeview.ts` (a remote-caret layer beside `extraCarets`, `:64` and `:640-658`)
- Modify: `src/renderer/breeze.css`
- Test: `test/collabcore.test.js` (loaded with `stripTypeScriptTypes` + `vm`, like `test/docsync.test.js`)

**Interfaces:**
- Produces:
  - `shiftOffset(off: number, edits: readonly TextEdit[]): number` (an offset in the before text, moved through the edits; an insert exactly at `off` pushes it right only if it's a remote edit, so the local caret stays put)
  - `applyEdits(text: string, edits: readonly TextEdit[]): string`
  - `CodeSurface.setRemoteCarets(list: RemoteCaret[]): void` draws a colored 2px caret, a selection band at 25% of the color, and a name flag above the caret. The flag fades out 2 s after that caret last moved. Carets repaint on scroll like the extras.

- [ ] **Step 1: Write the failing tests:** `shiftOffset before/inside/after edits`, `insert at caret keeps caret`, `applyEdits matches sequential applyEdit`.
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.** Add `collabcore.ts` to tsconfig `files` and to `breeze.html` before `collab.js`.
- [ ] **Step 4: Run them and see them pass.** Then run `npx tsc --noEmit -p .`.
- [ ] **Step 5: Commit.** `git commit -m "feat(collab): remote carets"`

### Task 7: Collab UI and the buffer hook (renderer)

**Files:**
- Create: `src/renderer/breeze/collab.ts`
- Modify: `src/renderer/breeze/workspace.ts:5` (`EditorBuffer` gains `collab?: { rel: string; guest: boolean; readOnly: boolean }`)
- Modify: `src/renderer/breeze/docsync.ts:102` (`docSync` also calls `collabSync(b, before, edits)` when `b.collab` is set, before the `docQ` check)
- Modify: `src/renderer/breeze.html` (status bar Share button inside `footer.statusbar` at `:783`, the session panel and the join-prompt markup, and the script tag)
- Modify: `src/renderer/breeze/commands.ts` (palette entries: Share Session, Join Session…, End Session, Leave Session)
- Modify: `src/renderer/breeze.css`, `tsconfig.json`
- Test: `test/collab.page.test.js` (vm harness with a fake `api.collab`, like `test/docsync.test.js`)

**Interfaces:**
- Consumes: `window.breeze.collab` (Task 5), `shiftOffset`/`applyEdits`/`setRemoteCarets` (Task 6), `docSync`, `blankBuffer`, the tab-opening path in `tabs.ts`, and `resetWorkspace` (`buffers.ts:84`).
- Produces:
  - `collabSync(b, before, edits)` sends `api.collab.edit(rel, edits ?? [textEdit(before, b.text)])`, except while applying a remote edit (a module flag).
  - `applyRemote(b, edits)` updates `b.text` and `b.ta.value`, moves the selection with `shiftOffset`, calls `docSync` (host only, so the engine follows), and leaves `undo`/`redo` alone. Remote edits clear `b.redo` only if they overlap a redo snapshot's span. Otherwise they're left as they are.
- Host: every open text buffer whose path is on the shared list gets `b.collab = { rel, guest:false, readOnly:false }` while sharing. A disk reload goes through `docSync`, so guests get it (Review Focus 4).
- Guest:
  1. Joining asks about unsaved files like a folder switch does, then calls `resetWorkspace()` and shows the host's tree (rendered by `collab.ts` into `#tree` with the existing row markup from `treeRow`).
  2. Opening a file builds a buffer with `blankBuffer('collab:' + rel, text)`, `docSkip = true` and `b.collab.guest = true`.
  3. Ctrl+S calls `api.collab.save(rel)`.
  4. `readOnly` (role `read`, or `host-gone`) sets the surface read-only and shows a toast.
  5. `ended`, `kicked` or `denied` shows a toast and returns to Home.
- Join prompt copy: **"{name} (@{login}) wants to join"** with buttons **Allow (edit)**, **Allow (read-only)**, **Deny**.
- Status bar: **Share** when idle, and **{n} in session** while live (click opens the panel).
- Panel: the participant list (avatar, name, color dot, read-only badge, Kick), **Copy invite link** and **End session** (host). Guests get **Leave session**.

- [ ] **Step 1: Write the failing tests**
  - `host edit calls collab.edit with surface edits`
  - `remote edit updates text, keeps caret, skips undo stack`
  - `remote edit not echoed back`
  - `disk reload reaches guests`
  - `guest save calls collab.save`
  - `read-only guest surface rejects typing`
  - `host-gone makes guest read-only, host-back restores`
- [ ] **Step 2: Run them and see them fail.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run them and see them pass.** Then run `npx tsc --noEmit -p .`.
- [ ] **Step 5: Commit.** `git commit -m "feat(collab): session UI and live buffers"`

### Task 8: End-to-end check in the app

**Files:** none (manual check, only if the owner asks for app runs)

- [ ] **Step 1:** Deploy the relay (`cd relay && npx wrangler deploy`) and set `collab.relayUrl`.
- [ ] **Step 2:** Start two Breeze instances signed in to different accounts. Use a second `--user-data-dir`, because of the single-instance lock at `main.ts:256`.
- [ ] **Step 3:** Host shares, guest joins from the link, host allows (edit). Expected: the guest sees the tree.
- [ ] **Step 4:** Both type in the same line of the same file. Expected: identical text on both sides, and the other person's named caret visible.
- [ ] **Step 5:** The guest presses Ctrl+S. Expected: the host's file on disk is updated.
- [ ] **Step 6:** Quit the host. Expected: the guest goes read-only, then sees "session ended" after 60 s.
