# Breeze Code 1.2.2

## New
- **Agent Board button on Home** opens a "No Folder" board, so you can start chats without picking a project.
- **No Folder keeps its chats in app data**, and the folder chip is now a menu (Choose folder / Create folder).
- **Resizable chats side bar**: drag its right edge.
- **Microphone picker** and a way back to the board.
- Board follows renamed and deleted folders, and you can delete all chats in a folder.

## Improved
- Dragging chats from the side bar is smoother: a solid chip instead of a blurred one, and no re-layout of every chat on each move.
- Box content stays pinned while the side bar's column eases.
- Tab and editor close animations no longer use blur filters; the power-saver page morph is simpler.
- One dotted line for every resize handle; longer side titles.

## Fixed
- Removed the stray blue "1" count badge beside "Agents".
- The open folder's chats stay shown, and folder checks no longer block the main process.
- The Agent Board button always opens the No Folder board.

## Platforms
Windows installer built locally. Linux files are attached by CI (untested). No macOS build.

**Full changelog:** https://github.com/itsphatto/BreezeCode/compare/v1.2.1...v1.2.2
