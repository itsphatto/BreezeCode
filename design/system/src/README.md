Breeze Code is a code editor where you ask an agent for changes and check its work in the same window. This system covers the whole app in dark and light. Every part here is live: hover it, click it, drag it.

## What it is for

1. **The chat comes first.** It sits in the middle. Files, the editor, the preview and the terminal open beside it when they are needed.
2. **One place for each thing.** A feature has one home. Menus and the search field can also open it, but no second copy of it exists.
3. **Show less, lose nothing.** What you use daily is in view, and the rest is in a menu, in the search field or in Settings.
4. **One blue button.** Blue marks the single main action in a view. Hover and selection are gray.
5. **Say what happened.** A failure names what failed, why, and how to fix it.

## Layout

| Place | What lives there | Size |
|---|---|---|
| Title bar | Menu, back and forward, search, Share, account | 44px tall |
| Rail | Chats, Files, Changes, Board, Settings | 48px wide |
| Left panel | The list for the lit rail button | 210px, can be dragged or folded |
| Middle | The chat | What is left, at least 300px |
| Right panel | Tabs for files, preview and terminal | Half of the rest, can be dragged or folded |
| Status line | Branch, problems, and what is running | 28px tall |

- The board, the debugger and Home take the whole area right of the rail. The rail never moves, so the way back is always in the same spot.
- When the window gets narrow, fold the left panel first, then let the right panel cover the chat.
- Settings is a dialog over the page, so closing it returns you to where you were.
- Split a long page into parts with a SegmentedControl before you let it scroll.

## Colour

- `blue` (#005EFF) fills the one main action, switches that are on and ticked boxes. Words on it are `on-blue`.
- Thin marks are `text`: white on dark, near black on light. That covers the tab bar, meters, sliders, dots and the outline of a selected thing.
- `blue-text` is only for a link under the pointer. Never use a pale blue for anything else.
- Grays are neutral, with no blue tint. Surfaces go `bg`, `bg-1`, `bg-2`, and `raised` for anything above the page.
- Hover is `hover` and selection is `press`, laid over the surface. They are gray in every theme.
- Focus is a `line-strong` edge. There is no glow and no blue ring.
- `ok`, `warn` and `err` always come with a word, a sign or an icon. Colour alone never carries the meaning.

## Type

- **Unbounded** is for big headings only: `t-hero`, `t-page` and `t-dialog`. Use one in a view.
- **Instrument Sans** is for everything else. Panel and card titles are `t-panel`, at weight 650.
- **Google Sans Code** is for code, the terminal, commands and file names.
- **Google Sans** is for Thai letters, in every style. The three fonts above have none, so it follows each of them in the font list.
- Text is 13px on 20px. The smallest reading size is 12px. Only counts and initials inside a badge go to 10 or 11px.
- Use numbers of equal width wherever they line up in a column.

## Space and shape

- Space moves in steps: 4, 8, 12, 16, 24 and 32px.
- Rows, buttons and fields are 32px tall. Small ones inside cards are 26px.
- Corners are squircles: `r-xs` for tags, `r-sm` for rows, `r-md` for buttons and menus, `r-lg` for cards and dialogs. Nothing is a pill.
- Switch tracks, knobs, dots and pictures of people are the only round shapes.
- Separate things with space, then with a surface. Use a line only between two panels of the same colour.
- Only things above the page have a shadow.

## Motion

- Motion shows where something came from or what changed. Nothing moves by itself except a running task, and the launch animation on the very first start.
- Menus and dialogs open as an empty sheet first, then the words follow. Closing runs it backwards and faster.
- Blocks and bars stretch towards the new choice, then spring.
- Icons play their own small move on hover.
- With less motion turned on in the system, everything goes straight to its end and running text stops shimmering.

## Icons

- Use the Hugeicons line set at 16px, and 18px in the rail. The line is 1.6 wide. Never mix in another set.
- Anything an agent does shows the mark of the agent in use, never a sparkle. A chat in a list keeps the mark of its own agent.
- Logos come from `assets/brand` and `assets/icons` in the project. Gemini, Antigravity, DeepSeek and Google keep their own colours. Claude is `agent-claude`, OpenRouter is `agent-openrouter`, and the one-ink logos are `text`.
- An icon without a label needs a name for screen readers and a Tooltip.

## Words

| Write | Don't write |
|---|---|
| Couldn't push to main. The remote has 2 commits you don't have yet. To fix: pull first, then push again. | Error: failed to push some refs |
| Delete chat | OK |
| Running the tests | Loading... |
| Ctrl+Shift+P | Ctrl Shift P |

- Use short everyday words and sentence case.
- A button says what it does. The title of a dialog is the question it answers.
- Running work shimmers, so it never needs three dots.
- Greetings on Home may be friendly. Errors, settings and buttons are plain.

## Everyone can use it

- Words have at least 4.5:1 contrast and control edges at least 3:1, measured in both themes.
- Everything works with the keyboard. Arrow keys walk lists and tabs, and Esc closes whatever is on top.
- Click targets are at least 24px, and 32px wherever there is room.
- Nothing exists only on hover. Row actions are also in the right-click menu.

## Sound and the desktop

- A sound plays when an agent finishes or needs you. The volume is in Settings, General.
- Closing the window while work is running keeps it in the tray. With nothing running, the app quits.
- A notification shows only when the window isn't in front.

## Adding a part

1. Look for a part here that does the job.
2. If none fits, show the new part here first, in dark and light, with its rules.
3. Use it in a screen only after it is approved.
