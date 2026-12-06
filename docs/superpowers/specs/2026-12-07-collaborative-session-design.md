# Collaborative Session: design

Date: 2026-12-07
Status: draft for review

## Goal

Let a Breeze user share their open project with other Breeze users, including strangers, so they can edit the same files at the same time, see each other's cursors, and work as one session. It is a built-in app feature, in the style of VS Code Live Share: the project stays on the host's PC, and the session lasts as long as the host keeps it open.

## Decisions

| Question | Decision |
|---|---|
| Where the project lives | On the host's PC. Nothing is stored on a server. No database. |
| Who can join | Anyone with the invite link, strangers included, once the host lets them in |
| How edits merge | Yjs (CRDT), one `Y.Doc` per shared file |
| How peers reach each other | A small relay on Cloudflare Workers + Durable Objects, one Durable Object per session. It passes messages along and stores nothing. |
| What v1 shares | The file tree, opening and editing files, live cursors and selections with names and colors |
| What v1 does not share | Terminals, agents, the preview, debugging, git, running code. These come later, each behind host approval. |

## Approaches considered

1. **Yjs + relay (chosen).** Proven merging that also handles cursors (awareness) and reconnects. The relay costs nothing at small scale. Trade-off: one new library, and the Yjs text has to stay in step with the editor and the Rust engine.
2. **Host-authoritative custom merging.** The host's Rust engine orders every edit. There's no new library, but merge bugs corrupt text and take a long time to shake out (about 3–4 weeks plus a bug tail).
3. **Hosted service (Liveblocks, PartyKit).** The fastest start, but it brings monthly per-user fees and ties Breeze to the vendor.

## Goals / non-goals / anti-goals

- **Goals:** joining takes one click from a link; typing feels instant; edits never get lost or garbled; the host always stays in control.
- **Non-goals (v1):** a cloud copy of the project, sessions that outlive the host, voice or video, shared terminals or agents.
- **Anti-goals:** anything that lets a guest run code or read files outside the project on the host's PC; storing anyone's code on our server.

## Architecture

```
Host Breeze                                     Guest Breeze
renderer (collab.ts: UI, remote cursors)        renderer (collab.ts)
   │ window.breeze.collab.* (preload)              │
main: src/main/collab.ts                        main: src/main/collab.ts
   Y.Doc per file, awareness, file access          Y.Doc per open file, awareness
   │ WebSocket (wss)                               │ WebSocket
   └──────────►  Cloudflare relay (relay/)  ◄──────┘
                 Durable Object per session id
```

- **Yjs runs in the main process.** The renderer has no bundler, so Yjs, `y-protocols` and `lib0` are loaded there as CJS. The renderer already sends every edit through `docSync` (`src/renderer/breeze/docsync.ts`). A shared buffer also sends the same edits to `collab:edit`, and main applies them to the file's `Y.Text`.
- **Remote edits** come back to the renderer as `collab:remote` events carrying `{ path, edits }`. The renderer applies them to `b.text` and the surface, keeps the local caret where it was, and calls `docSync` so the engine follows. Remote edits do not go onto the local undo stack: undo only reverts your own edits (my call).
- **Live cursors** use Yjs awareness: `{ name, color, path, anchor, head }`, positions as Yjs relative positions so they survive other people's edits. The renderer draws a colored caret, a selection band and a name flag on the surface.
- **The relay** (`relay/`, a separate Worker project in this repo) accepts `wss://<relay>/s/<sessionId>`. It forwards binary Yjs sync and awareness messages between the host and guests, plus small JSON control messages (join request, accept, kick, tree, open, end). It uses the WebSocket hibernation API so idle sessions cost nothing.

## Session flow

1. **Host clicks "Share session"** (status bar and command palette). Main creates a random 128-bit session id and connects to the relay as host. Breeze copies the invite link `breeze://join/<sessionId>` (registered as a protocol handler) and an https fallback page on the relay that opens Breeze.
2. **A guest opens the link.** Breeze connects as a guest and sends a join request with their display name.
3. **The host sees a prompt:** "Alex wants to join: Allow (edit) / Allow (read-only) / Deny". Nobody gets in without this.
4. **Accepted guests get the file tree.** The host sends a list of the project's files. `.gitignore`d files, `.env*`, `.git/` and files larger than the engine's 50 MB text limit are left out (my call).
5. **A guest opens a file.** The guest asks for the path, the host checks it is inside the root and on the shared list, then creates the `Y.Doc` from the host's buffer text (or the file on disk) and syncs it. Guest tabs show a "shared" marker.
6. **Saving.** Only the host writes to disk. A guest's Ctrl+S asks the host's Breeze to save that file. Host-side autosave and save behavior stay as they are today.
7. **Leaving.** A guest can leave at any time. The host can kick one guest or end the session, which closes it for everyone. If the host drops off, guests see "Host disconnected". Their open tabs turn read-only, and the session ends if the host doesn't reconnect within 60 seconds.

## Identity

Guests and the host appear by the name of their signed-in Breeze account (the GitHub or Google account the Friends feature already uses), with an avatar if there is one. Joining requires being signed in, so a stranger is never anonymous to the host (my call). The relay checks the Firebase ID token on connect.

## Safety

- Guests can only read and edit files on the shared list, through the host's main process. Paths are resolved and checked against the root on the host every time.
- Read-only guests' edits are rejected by the host, not just hidden in the UI.
- No terminals, agents, commands or tasks for guests in v1.
- Limits: 8 people per session (my call) and a relay message size cap. The relay drops a connection that exceeds a message rate limit.
- Session ids are unguessable, and the host has to approve every join, so a leaked link alone gets nobody in.

## Edge cases

- **Big files** (`kind: 'large'`, BigSurface) and binary files: not shared in v1. Guests see them in the tree but can't open them.
- **The host's file changes on disk** while it's shared (git checkout, a formatter): the host's existing "changed on disk" path replaces the text through the same `docSync`/collab route, so guests get it as one edit.
- **Line endings and BOM** stay host-side, as today. `Y.Text` holds `\n` text only, the same as `b.text`.
- **Reconnects:** Yjs resyncs state vectors on reconnect, so nothing typed while briefly offline is lost.

## UI

- A "Share" button in the status bar, which shows the number of people while a session is live
- A session panel: participants (name, color, read-only badge, kick), copy link, end session
- Remote carets with name flags that fade after 2 seconds idle; clicking a participant follows their cursor
- Visuals follow the Breeze design system (Downloads design-system folder)

## Left to the builder

- Exact IPC channel names and message schemas
- The cursor rendering details inside `CodeSurface`
- The relay's rate-limit numbers
- The fallback join page's look

## Prerequisites from the owner

- A Cloudflare account, to deploy the relay (the free tier is enough to start)
- The relay URL goes into `breeze.config.json` as `collab.relayUrl`, following the existing config pattern
