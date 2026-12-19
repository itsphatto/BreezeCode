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


---

## Consuming this system (generated — do not edit)

Every path named below is under `project/` in this design system: read `project/api/tokens.md`, not `api/tokens.md`.

`components/bundle.js` defines `window.Breeze` (84 components); `components/bundle.css` is its stylesheet; `tokens.css` is every token as a CSS variable plus `@font-face` for the fonts. `components/bundle.css` reads its variables from `tokens.css`. Build any UI by mounting these components; never hand-build a control or draw an icon the system provides.

- **Standalone page:** inline `tokens.css` and `components/bundle.css` in a `<style>`, then `components/bundle.js` as a classic script (a file containing `</style`, `</script` or `<!--` breaks an inline element: write the sequence `<\/style`, `<\/script` or `\x3C!--` in your copy, or load that file by URL).
- **Design canvas:** bring `tokens.css`, `components/bundle.css` and `components/bundle.js` onto the canvas in full, as the canvas type’s design-system components reference says (a server-side copy first where it offers one); in each artboard that uses this system, right after the `support.js` line, load `tokens.css` first, then the stylesheet, then the script; mount with `<x-import component-from-global-scope="Breeze.<Comp>" …>`.
- **Slides deck, or any surface that cannot run the bundle:** tokens and fonts — the values are on `api/tokens.md`; the deck takes `tokens.json` by file path for its colour pickers, and fonts as “Fonts” below says.

Fonts: `tokens.css` loads each font from its file, by path.

- **Design canvas:** copy `fonts/Unbounded-500.woff2`, `fonts/InstrumentSans-Variable.woff2` and `fonts/GoogleSansCode-Latin.woff2` to the same paths under the canvas’s `project/ds/<folder>/` (`<folder>` is the folder you install this system under; `fonts/Unbounded-500.woff2` lands on `project/ds/<folder>/fonts/Unbounded-500.woff2`), in the same call that installs this system; the copy of `tokens.css` that each artboard links loads them from there. If the install’s reply leaves a font out, bring that font in as for any other page.
- **Slides deck:** for each family you use in the deck (`faces` holds at most the number of typefaces Slides’ `deck-files.md` gives), install its file with the system and name the path it lands on as that family’s `src` in `project/deck.json` `faces`, under the key in the Slides column. A deck takes a font as a file only under the rule in Slides’ `fonts.md` (no space or leading underscore in its path, for two): any other font, or one kept by id, is uploaded as `fonts.md` says.
- **Any other page:** one file per family is enough (below: the upright face nearest regular weight; bold and italic synthesize). Fetch it as the fetch column says (Artifact tool `read`, that id or path as `path`), upload it as an asset (`publish`, `file_path`, `asset:true`) and declare it with an `@font-face { font-family: "<family>"; src: url(<uploaded>) }` rule.

| family | file | fetch | CSS | Slides `faces` key |
| --- | --- | --- | --- | --- |
| Unbounded | `fonts/Unbounded-500.woff2` (weight 500) | `read` the file with `project/` in front | `var(--font-display)` | `unbounded` |
| Instrument Sans | `fonts/InstrumentSans-Variable.woff2` (weight 400 700) | `read` the file with `project/` in front | `var(--font-display)` | `instrument-sans` |
| Google Sans Code | `fonts/GoogleSansCode-Latin.woff2` (weight 300 800) | `read` the file with `project/` in front | `var(--font-code)` | `google-sans-code` |

**Read, per thing:** a component’s props, parts and examples: `api/components/<Comp>.md`; token values: `api/tokens.md`; stored assets and their paths: `api/assets/<Group>.md`. After this README, fetch the cards and fonts you need in ONE message as parallel calls — none depends on another.

**Two rules.** Before you use a thing — a component, a token group, an icon, an asset — read its card from the index below; a value you did not read from a card is a guess. `tokens.json`, `manifest.json` and `design-system.json` are sources for tools: hand them over. `components/<Comp>/README.md` and `assets/<Group>/README.md` are the long-form second read a card links to; `SKILL.md` and `artifact-type/` beside them are authoring guidance, not needed to consume the system.

## Index (generated — do not edit)

**Tokens**

- `api/tokens.md` — Every token: text, fill, palette, type, spacing, radius, shadow, height. (12.1k)

**Icons and assets**

- `api/assets/Brand.md` — 5 files, by asset id. (1.5k)
- `api/assets/Icons.md` — 24 files, by asset id. (3.3k)

**Guidelines** (the rest of this brand book, a file each)

- `Decisions for you.md` · `Where everything goes.md`

**Components** (`api/components/<Comp>.md`, 84)

- **Window**: `Workspace` — The main window: the chat sits in the middle and everything else opens beside it · `TitleBar` — The top bar: one menu button, back and forward, search, sharing, the panel button, your picture and the window buttons · `Rail` — The five fixed places: Chats, Files, Changes, Board and Settings · `StatusLine` — One quiet line at the bottom with the branch and problems · `CommandSearch` — One search field for files and for every command in the app
- **Controls**: `Button` — A button does one thing, and its label is the verb · `IconButton` — A square button with only an icon, for actions people already know · `TextField` — A box for one line of text, with its label above and help or an error below · `Dropdown` — A button that shows the current choice and opens a list of others · `SegmentedControl` — Two to four choices side by side, for a setting or to split one page in parts · `Tabs` — Tabs switch between things that are open at the same time · `Switch` — Turns one thing on or off at once · `CheckAndRadio` — Ticks pick any number of items, and dots pick exactly one · `Slider` — Sets a level where the exact number matters less than the feel · `Tag` — A small label for a state or a kind · `Link` — A link opens something · `ListRow` — The one row every list is made from: files, chats, changes, models and settings
- **Pop-ups**: `Menu` — A list of actions from a button or a right-click · `Dialog` — A dialog stops you for a decision that can't wait or can't be undone · `Toast` — A toast tells you the result of something you can't see happen · `Tooltip` — The name of an icon button, with its shortcut · `Note` — A message that stays where the problem or the information is · `Working` — Shows that something is running, without three dots · `EmptyState` — What an empty place says: what will appear there, and the next step · `ColorPicker` — Picks a colour for syntax, the whiteboard or a page you are editing
- **Home and setup**: `Home` — The first screen: a greeting, the prompt box and your recent folders · `Usage` — How much each agent has used, and your GitHub contributions, on one page · `Setup` — The four steps of the first run: name, account, tools, then Home · `AccountMenu` — Your picture opens this: who you are, your other accounts, Usage and Settings · `TourBubble` — A short tip that points at one button during the tour
- **Agent**: `PromptBox` — Where you write to the agent · `AddMenu` — What the + button, @ and / open: files, agents and skills · `ModelMenu` — Chooses the model and how hard it thinks · `AccessMenu` — How much the agent may do without asking · `ChatMessage` — Your message is a gray bubble on the right · `StepLine` — What the agent is doing now, and what it did · `QuestionCard` — The agent asks you to choose · `ApprovalCard` — The agent needs a yes before it runs a command or uses the web · `PlanCard` — The agent's plan and its to-do list · `FollowUp` — Small cards after a reply: quick answers, a reached limit, or a missing sign-in · `TeamCard` — Shows who does what when a message names two or more agents · `LongTask` — A task with many steps, a schedule or a trigger · `ContextMeter` — How full the agent's memory or your plan is · `SkillsDialog` — Skills, plugins and MCP servers in one dialog with three tabs
- **Files and code**: `FileTree` — The project's files, in the left panel · `EditorTabs` — The open files and tools in the panel beside the chat · `CodeEditor` — Where you read and change code · `SuggestList` — Words and names offered while you type, and the help for the thing under the pointer · `FindBar` — Find and replace in one file, and search across all files · `ExplainCard` — A one-time answer about the code you selected · `Diff` — Shows what changed in a file · `Preview` — Your page, live beside the chat · `Terminal` — The command line, as a tab beside the chat or below it · `TerminalWindow` — The terminal in its own window · `Notebook` — A Python notebook, cell by cell · `DocumentView` — Word, Excel, PowerPoint, PDF and SVG files, opened as documents
- **Source control**: `Changes` — What you changed, ready to commit · `Checkpoints` — Your commits as a line of points, newest first · `BranchPicker` — Switches or creates a branch · `PullRequest` — Reads and merges a pull request without leaving the app · `Conflict` — Two versions of the same lines, and the result you want
- **Agent Board**: `AgentBoard` — Up to eight chats working at the same time on one page · `BoardBox` — One chat on the board · `RelayCard` — One agent asks another for something it owns · `BoxBrowser` — A small browser in a board box, for project pages and websites · `Whiteboard` — A board to sketch on, shared with the agents · `SecondBrain` — What the agents remember about a folder, as a map or a list
- **Debugger**: `Debugger` — Stops your program on a line and shows what is in memory · `Breakpoints` — The places where the program stops, and the values you are watching
- **Together and remote**: `PeoplePanel` — Who is in a shared session, and what they may do · `SshHosts` — Connects to other computers over SSH · `Ports` — Ports you forwarded from another computer
- **Settings**: `SettingsWindow` — A large dialog over the page you are on, with six sections · `LookSettings` — Theme, background, fonts and code colours · `KeySettings` — Every shortcut, with search · `AgentSettings` — Which agents you use, your keys and your standing instructions · `DiscordSettings` — Shows friends on Discord what you are doing · `BreakTimer` — Reminds you to rest · `AboutPage` — Versions, build tools, language help and shortcuts
- **Outside the window**: `TrayMenu` — What you see when the window is closed or behind others · `ErrorAlert` — An optional loud alert when a program you ran fails
- **Foundations**: `Icons` — The whole icon set, at 16px with its names · `Logos` — Breeze's own marks, and the logo of every agent and service it works with · `Motion` — The moves that all parts share
