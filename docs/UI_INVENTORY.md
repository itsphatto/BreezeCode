Breeze Code 1.2.8: what the app does, read from the source on 2026-12-19. Every line is numbered; tick it once the new design covers it.

- 1. Launch and first run
- 2. Home
- 3. App shell
- 4. Commands and shortcuts
- 5. Settings
- 7. Home: Recent, dashboard and agent detection (details)
- 8. Model menu
- 9. Explorer (files side bar)
- 10. Files changed outside the editor
- 11. Editor tabs
- 12. Code editor
- 13. Suggestions while typing
- 14. Language servers
- 15. Preview (pages and Markdown)
- 16. Live Share
- 17. SSH and ports
- 18. Explain and Ask AI in code
- 19. Jupyter notebooks
- 20. Documents (Word, PowerPoint, Excel, PDF, SVG)
- 21. Source Control page
- 22. Pull requests
- 23. Resolving conflicts
- 24. Agents panel (chat)
- 25. Prompt box (Home, Agents panel and each board box)
- 26. Agent teams (two or more @agents in one message)
- 27. Agentic tasks (long or scheduled jobs)
- 28. Skills, plugins and MCP (pop-up)
- 29. Collaborative sessions
- 30. Agent Board
- 31. Browser in a board box
- 32. Whiteboard (per project, in a board box)
- 33. Second brain (a folder's memory)
- 34. Terminal (bottom panel)
- 35. Debugger
- 36. Desktop app behavior
- 37. Sounds
- 38. Greetings and holidays
- 39. Look and motion
- 40. Reference: every command
- 41. Reference: toast messages
- 42. Reference: controls and their tooltips

# 1. Launch and first run

## 1.1 Launch animation
- [ ] **1.1.1** The very first start opens with the launch: the sky and the swirl logo (150px) pop out of the middle on a spring as one piece, then the logo goes straight on to its place on the welcome.
- [ ] **1.1.2** Desktop: the intro plays in a separate splash window over the desktop while the main window loads hidden. It runs about 1s, then the main window fades in over it.
- [ ] **1.1.3** The main window only fades in once it is drawing frames steadily, so a slow PC doesn't stutter.
- [ ] **1.1.4** In a browser preview the intro plays inside the page and lifts once the swirl is at rest, 1.2s in. A time cap makes sure it never stays up.
- [ ] **1.1.5** The welcome logo parks exactly where the launch swirl was, then morphs into its place on the page.
- [ ] **1.1.6** The sky's drift carries on from where the splash's was, and holds still during the fade.
- [ ] **1.1.7** Reduced motion: no logo morph.
- [ ] **1.1.8** Sounds stay off until the first click or key press after launch.
- [ ] **1.1.9** A window reload (Ctrl+R) skips the intro and goes straight back to the screen you were on.
- [ ] **1.1.10** The app reopens on the editor or board if that was the last screen and its project still exists. If the project is gone it opens on Home. A debug session doesn't survive a restart: you land in the editor.
- [ ] **1.1.11** "Open with Breeze Code" from Explorer opens the folder straight in the editor with the right-clicked file. On a first run setup still comes first.
- [ ] **1.1.12** "Open with Breeze Code" while Breeze is running asks about unsaved files first, then switches folder.

## 1.2 Setup: shared behavior
- [ ] **1.2.1** Five steps: Welcome, Your name, Account, Tools, Home. Progress dots sit at the bottom.
- [ ] **1.2.2** Dots before the current one are clickable (and answer Enter and Space) and go back to that step.
- [ ] **1.2.3** Dots hide when the window is too short for them, and go away on Home.
- [ ] **1.2.4** Moving between steps morphs pieces into each other: buttons, text box and card travel and cross-fade. Going forward, heading letters hop in one by one. Going back, parts fade in.
- [ ] **1.2.5** The leaving step fades out in place and can't be focused or clicked.
- [ ] **1.2.6** Second clicks of a double-click are swallowed on these screens.
- [ ] **1.2.7** Reduced motion: the new step just fades in.
- [ ] **1.2.8** Focus moves to the new step (the heading, or the name box on the name step).
- [ ] **1.2.9** A drag strip at the top moves the window.
- [ ] **1.2.10** Window buttons draw light over the setup sky, and in theme colours on Home.

## 1.3 Setup: Welcome
- [ ] **1.3.1** Logo, "Breeze Code", "Imagination to Reality.". No button: 1.5s after it has landed it goes on to the name step by itself.

## 1.4 Setup: Name
- [ ] **1.4.1** "So what's your name?" with the name as large as the window lets it be, 40 characters at most. It shrinks as it grows, and breaks at a space onto a second line when that comes out larger. A thick typewriter line is the caret.
- [ ] **1.4.2** No button, only "Press Enter to continue": Enter goes on once the name has something other than spaces.
- [ ] **1.4.3** Prefilled with the name you gave earlier, or the one from your account.
- [ ] **1.4.4** The tool scan starts in the background on this step.

## 1.5 Setup: Account
- [ ] **1.5.1** **Continue with GitHub** and **Continue with Google**.
- [ ] **1.5.2** "Already have an account? Sign in" flips the wording to "Sign in with your account" / "Don't have an account? Create one". The buttons do the same thing either way. The heading retypes itself.
- [ ] **1.5.3** Checkbox: "I have read the Terms of Service and Privacy Policy", with links to both. Continue needs it ticked, with or without an account.
- [ ] **1.5.4** With terms ticked and no account, the button retypes to **Continue as Guest**.
- [ ] **1.5.5** Waiting state: spinner, "Waiting for your browser", and Cancel.
- [ ] **1.5.6** GitHub shows a device code with **Copy** and **Open page**. The code is copied for you and the GitHub page opens.
- [ ] **1.5.7** Google finishes in the browser and returns by itself.
- [ ] **1.5.8** Errors show in red under the buttons. A missing client ID gets its own message.
- [ ] **1.5.9** Signed in: the buttons are replaced by your picture, "Connected as NAME" and the provider.
- [ ] **1.5.10** Leaving the step mid sign-in cancels that sign-in.
- [ ] **1.5.11** Panel height changes glide instead of jumping.

## 1.6 Setup: Agent and build tools
- [ ] **1.6.1** "Pick a favorite to start with": a row of logos, the chosen one lit. The button names it ("Continue with Claude"). An agent that isn't installed turns the button into a green "Get NAME" and becomes the main one once it is found.
- [ ] **1.6.2** "Got everything you need?": every build tool and language server Settings lists, under **You have** and **You can get**, side by side. The list scrolls in a short window. "Looking for your tools" shows during the first scan, and **Scan again** if one fails.
- [ ] **1.6.3** Clicking gray tools lights them up; a green "Get Java and continue" installs what is picked in terminals of its own and goes on. **Continue without it** (or **them**) installs nothing.
- [ ] **1.6.4** **Continue** goes to Home.

# 2. Home

## 2.1 Home layout
- [ ] **2.1.1** Title bar: logo, What's new, Update, **Settings**. No left rail. Signing in and out is in Settings.
- [ ] **2.1.2** The sky, the same in dark and light: greeting, prompt box, six start buttons, folders. Its prompt box is white in the light theme.
- [ ] **2.1.5** Under it, open chats on the left, contributions (or tokens a day) and agent usage on the right (stacked in a narrow window). Everything starts and ends at the sky's edges.
- [ ] **2.1.3** At the bottom: **Tools**, **Second brain** and "© 2026–2027 Breeze Code".
- [ ] **2.1.4** **Second brain** opens that of the folder the prompt box names, on the Agent Board page; with no folder it asks for one.

## 2.2 Home: Start
- [ ] **2.2.1** **Open folder** (Ctrl+O), **Open file** (Ctrl+K), **New file** (Ctrl+N), **New folder** (Ctrl+Shift+N), **Clone a repository** and **Join a session**: six white buttons under the prompt box.
- [ ] **2.2.3** Join a session opens a box under its button for the invite link (a copied invite is filled in unless its session has ended), then opens the editor while the host decides. A refused invite says why in the box.
- [ ] **2.2.4** An invite on the clipboard whose session is still going shows a card in Home's bottom right corner with the host's name, **Not now** and **Join**. An ended session shows nothing; an answered invite isn't offered again. With a relay too old to say, the card is shown without a name.
- [ ] **2.2.2** Clone a repository opens a box under its button: the link, the folder it goes into (the last one picked, else Documents; click to change) and **Clone**. Esc or a click elsewhere closes it. Errors show in the box.

## 2.3 Home: greeting
- [ ] **2.3.1** "Welcome back, NAME" with a rotating line over it. Before setup is finished it reads "Ready when you are" under "Open a folder, or just ask." With no name it reads "Welcome to Breeze".
- [ ] **2.3.2** The greeting types itself in once per launch, after the window is fully visible.
- [ ] **2.3.3** Signed out, the line invites you to sign in or just open a project.

## 2.6 Home: prompt box
- [ ] **2.6.1** "What should we build?": sending opens the folder the empty box names ("What should we build in my-website?") and starts a new chat there. A message half written in the Agents panel is kept.
- [ ] **2.6.2** Clicking a folder opens it, and the agent works there from then on. **All folders** lists every recent one, **Choose folder…** and **No folder**, and picks where the agent works without opening it; the branch is at the row's end. With no folder yet, sending asks for one first.
- [ ] **2.6.3** Agents have full access from the start; the switch is only in Settings → Agents → Access.
- [ ] **2.6.4** "+", "@", "/", files (picked, dropped or pasted), model and effort, and voice typing work as in the Agents panel. Improve prompt is only there.
- [ ] **2.6.5** The unsent text is kept, also after a restart. No word suggestions here.

## 2.7 Home: open chats
- [ ] **2.7.1** The 5 latest chats of every folder on the Recent list, those that need you or are working first: agent logo, title, folder, and Needs you, Working or Done, live.
- [ ] **2.7.2** A click opens the chat on the Agent Board; one working in the editor's Agents panel opens there.
- [ ] **2.7.3** **Search** finds any chat from those folders by title or folder.

## 2.8 Home: agent usage
- [ ] **2.8.1** Up to 3 agents, the default first: what is left of the tightest limit, as a bar, and when it resets. An agent without limits shows this month's tokens.
- [ ] **2.8.2** A click opens its usage (7.3): the sky shrinks to a strip with the same prompt box, text and all. The logo or Esc goes back.

## 2.4 Home: GitHub contributions
- [ ] **2.4.1** Shown only when the signed-in account is a GitHub one.
- [ ] **2.4.5** Without one, or if GitHub doesn't answer, its place shows the tokens every agent used: a bar a day for 30 days, the total, the busiest day, and a tip on each day.
- [ ] **2.4.2** A year of squares with month names, Mon/Wed/Fri labels, a Less to More legend and a total.
- [ ] **2.4.3** Hovering a day with contributions shows a tip. Empty days show nothing.
- [ ] **2.4.4** One button per year you have contributions in. The newest goes back to the last twelve months. The grey marker slides at once; the squares then change colour in place.
- [ ] **2.4.5** Changing year cross-fades the squares, slides the pill to the new button and rolls the total.
- [ ] **2.4.6** A year that fails to load leaves the graph as it was and shows a toast.
- [ ] **2.4.7** **View on GitHub** opens your profile.

## 2.5 Account
- [ ] **2.5.1** Signed in, the picture opens a menu: who you are, **Settings**, **Sign Out**.
- [ ] **2.5.2** Signed out, it offers **Sign in**.
- [ ] **2.5.3** One account at a time: signing in with another replaces the current one. Signing out shows "Signed out".
- [ ] **2.5.4** No picture: initials. Not signed in: a gray silhouette.
- [ ] **2.5.5** Signing in or signing out refreshes the pull request list.

# 3. App shell

## 3.1 Title bar
- [ ] **3.1.1** Logo (goes Home), menu bar, Back, Forward, search pill, default agent's logo, What's new, Update, three layout buttons, window buttons.
- [ ] **3.1.2** Menu bar shows File, Edit, Selection, View and Terminal. Go, Run and Help are hidden from the bar, but their shortcuts and palette entries work.
- [ ] **3.1.3** Back and Forward are disabled when there is nowhere to go.
- [ ] **3.1.4** The agent logo button toggles the Agents panel. It is hidden when there is no agent.
- [ ] **3.1.5** Layout buttons: side bar, panel (terminal) and agents. Their icons fill in when that panel is open.
- [ ] **3.1.6** Minimize, Maximize/Restore and Close are drawn by Breeze on Windows and Linux, over every screen.

## 3.2 Update button and What's new
- [ ] **3.2.1** Updates download and install on their own. Breeze restarts by itself only when there are no unsaved files, no agent or debug run, no running terminal command, and no input for 30 seconds. Otherwise it installs when Breeze closes.
- [ ] **3.2.2** The **Update** button shows only on macOS, where it opens the releases page.
- [ ] **3.2.3** After an update, a blue **What's new** appears in the title bars about 0.7s after start-up. Clicking it opens the release notes, and it then goes away for that version.
- [ ] **3.2.4** Release notes keep plain formatting only, drop pictures, and open links in the browser. Buttons: **View on GitHub** and **Got it**.
- [ ] **3.2.5** A fresh install doesn't show it. Offline, it tries again next launch.

## 3.3 Activity bar
- [ ] **3.3.1** Explorer, Search, Checkpoints (with a change count badge), People, Debug, Agent board, and Settings at the bottom.
- [ ] **3.3.2** An indicator slides to the active view.
- [ ] **3.3.3** Clicking the active view again collapses the side bar. For Source Control it closes the page.
- [ ] **3.3.4** Checkpoints opens a full page, not a side bar panel. Debug and Agent board are full screens too.
- [ ] **3.3.5** Switching views by click morphs the header icons from the old view to the new one. Shortcuts switch at once.
- [ ] **3.3.6** The debug page and the board carry a copy of this bar with their own icon lit.

## 3.4 Side bar
- [ ] **3.4.1** Widths from 170 to 640px, 240 by default. Dragging it under 120px closes it. Dragging back out reopens it.
- [ ] **3.4.2** Every side bar view has a **Hide Side Bar** button in its header.

## 3.5 Panels, resizing and layout
- [ ] **3.5.1** Default first layout: side bar open at 240, Agents closed (340), Terminal closed (200 high, or 420 wide beside the editor), Preview closed (460), Source Control column 320.
- [ ] **3.5.2** Drag limits: Agents 260 to 720 (closes under 180), Preview from 220 (closes under 140), Terminal from 80 high (closes under 60), Terminal as a side bar from 260 wide (closes under 160), Source Control column 240 to 560.
- [ ] **3.5.3** The grab area is 8px in the gap between cards. Hovering lights a line.
- [ ] **3.5.4** Double-clicking a divider resets that panel to its default size.
- [ ] **3.5.5** On a narrow window the side bar and Agents shrink together so the editor keeps 300px. Saved widths come back when the window widens.
- [ ] **3.5.6** Panels slide open and closed. While the window itself is being resized nothing eases.
- [ ] **3.5.7** Layout is saved and restored.
- [ ] **3.5.8** Layout changes go on the app's undo list, so Ctrl+Z outside the editor undoes them.
- [ ] **3.5.9** **Reset Layout** returns every panel to its default and keeps the current view.

## 3.6 Search pill (command center)
- [ ] **3.6.1** Opens with F1, Ctrl+P, Ctrl+Shift+P or a click. The pill widens and unfolds its results underneath.
- [ ] **3.6.2** Plain text searches files (8 at most) plus a few commands (5). A leading `>` searches commands only (80 at most).
- [ ] **3.6.3** With an empty box it shows files (shortest paths first) and recent commands. The last 8 commands are remembered, per machine.
- [ ] **3.6.4** Matching is fuzzy and the matched letters light up.
- [ ] **3.6.5** File rows show a mark when the file has errors. Command rows show their shortcut and a tick when on.
- [ ] **3.6.6** A file row can be dragged into a chat (attaches it) or the editor (opens it). The panel folds up as the drag starts.
- [ ] **3.6.7** Up and Down wrap around, Enter runs, Esc or Tab closes. Clicking elsewhere or leaving the window closes it.
- [ ] **3.6.8** The highlight is one block that glides between rows. The panel's height springs as results change.
- [ ] **3.6.9** Placeholder: "Search PROJECT · type > for commands", or "Search commands" with no folder.
- [ ] **3.6.10** Footer hints change with the mode. Empty states: "Loading files", "No files or commands match".
- [ ] **3.6.11** The same field is reused for Open Recent, the remote picker and Rename Symbol's new name.
- [ ] **3.6.12** On the debug page, which has no pill, the older centered dialogs open instead.
- [ ] **3.6.13** On the board, choosing a file or an editor command goes back to the editor first.
- [ ] **3.6.14** It won't open while the break timer's panel has the bar.

## 3.7 Menus
- [ ] **3.7.1** Click opens a menu, a second click closes it. With one open, hovering moves along the bar.
- [ ] **3.7.2** Alt alone opens the menu bar. Alt+Click doesn't.
- [ ] **3.7.3** Arrow keys move, Left and Right move between menus or into submenus, Enter picks, Esc closes. Disabled rows are skipped.
- [ ] **3.7.4** Submenus open on hover. A "safe triangle" keeps them open while the pointer heads to them (300ms grace).
- [ ] **3.7.5** Submenus flip to the left when there's no room on the right.
- [ ] **3.7.6** Popups grow out of the button that opened them and shrink back into it.
- [ ] **3.7.7** Menus taller than 520px scroll, with their own slider and a filter field. Long labels end in "…" and show in full on hover.
- [ ] **3.7.8** Rows can carry: a tick, a shortcut, a submenu arrow, a hold-to-delete button, a stepped slider, a search field, or an explanation card beside the menu.
- [ ] **3.7.9** One highlight glides between rows, for mouse and keyboard.
- [ ] **3.7.10** Leaving the window closes menus.

## 3.8 Dialogs
- [ ] **3.8.1** Dialogs grow out of the button that opened them and shrink back onto it. Their parts come in one after another.
- [ ] **3.8.2** Esc, the close button or a click outside closes them.
- [ ] **3.8.3** A dialog opened from Settings sits on top of it. Closing it uncovers Settings.

## 3.9 Tooltips
- [ ] **3.9.1** Show after 0.8s of hover, follow the pointer, and stay inside the window.
- [ ] **3.9.2** They appear, change and go at once, with no animation; so does the card on the usage page's token chart. Moving from one control to the next keeps the tip up with the new text. Pressing or scrolling hides it.
- [ ] **3.9.3** Shown on icon-only controls, the Explorer, the debug toolbar, the contribution graph and the setup steps. Elsewhere the system tooltip is suppressed.

## 3.10 Toasts
- [ ] **3.10.1** One at a time, with a ping sound, gone after 2.6s. A new one replaces the old one.

## 3.11 Status bar
- [ ] **3.11.1** Left: Remote (SSH) button, branch (switch branch), tools status ("Checking tools", then the result), problem count, debugger state.
- [ ] **3.11.2** The problem count shows only when there are problems and jumps to the next one (F8).
- [ ] **3.11.3** The debugger item shows only during a session and opens the debugger.
- [ ] **3.11.4** Right: **Share** (collaborative session), **Live Share** (only when there is an index.html to host), line and column (opens Go to Line), language, encoding, signed-in account.

## 3.12 Popped-out terminal and window title
- [ ] **3.12.1** The terminal can live below the editor, beside it, or in its own window. See Terminal.

# 4. Commands and shortcuts

## 4.1 File menu
- [ ] **4.1.1** Home
- [ ] **4.1.2** New File: Ctrl+N
- [ ] **4.1.3** New Folder
- [ ] **4.1.4** Open File: Ctrl+K
- [ ] **4.1.5** Open Folder: Ctrl+O
- [ ] **4.1.6** Open Recent: a picker of recent folders. With none, a toast says so.
- [ ] **4.1.7** Share Session: needs an open folder and no session running
- [ ] **4.1.8** Join Session…
- [ ] **4.1.9** Session Panel: while in a session
- [ ] **4.1.10** End Session: host only
- [ ] **4.1.11** Leave Session: guest only
- [ ] **4.1.12** Save: Ctrl+S. Saves the split's file when the split has focus.
- [ ] **4.1.13** Save All: Ctrl+Alt+S
- [ ] **4.1.14** Close Editor: Ctrl+W
- [ ] **4.1.15** Close Folder
- [ ] **4.1.16** Exit

## 4.2 Edit menu
- [ ] **4.2.1** Undo: Ctrl+Z
- [ ] **4.2.2** Redo: Ctrl+Y (also Ctrl+Shift+Z)
- [ ] **4.2.3** Cut: Ctrl+X
- [ ] **4.2.4** Copy: Ctrl+C
- [ ] **4.2.5** Paste: Ctrl+V
- [ ] **4.2.6** Find: Ctrl+F
- [ ] **4.2.7** Replace: Ctrl+H
- [ ] **4.2.8** Find in Files: Ctrl+Shift+F. Takes the selected text along.
- [ ] **4.2.9** Toggle Line Comment: Ctrl+/

## 4.3 Selection menu
- [ ] **4.3.1** Select All: Ctrl+A. Outside a text field it selects the open file, not the page.
- [ ] **4.3.2** Select Line: Ctrl+L
- [ ] **4.3.3** Copy Line Down: Shift+Alt+Down
- [ ] **4.3.4** Move Line Up: Alt+Up
- [ ] **4.3.5** Move Line Down: Alt+Down
- [ ] **4.3.6** Add Next Occurrence: Ctrl+D
- [ ] **4.3.7** Select All Occurrences: Ctrl+Shift+L
- [ ] **4.3.8** Add Cursor Above: Ctrl+Alt+Up
- [ ] **4.3.9** Add Cursor Below: Ctrl+Alt+Down

## 4.4 View menu
- [ ] **4.4.1** Command Palette…: Ctrl+Shift+P
- [ ] **4.4.2** Explorer: Ctrl+Shift+E
- [ ] **4.4.3** Search: Ctrl+Shift+F
- [ ] **4.4.4** Checkpoints: Ctrl+Shift+G
- [ ] **4.4.5** Agent Board: Ctrl+Shift+B
- [ ] **4.4.6** Primary Side Bar: Ctrl+B
- [ ] **4.4.7** Agents Panel: Ctrl+Alt+B
- [ ] **4.4.8** Terminal: Ctrl+`
- [ ] **4.4.9** Preview
- [ ] **4.4.10** Notebook View: for .ipynb files
- [ ] **4.4.11** Document View: for Office and PDF files
- [ ] **4.4.12** Minimap
- [ ] **4.4.13** Split Editor Right: Ctrl+\
- [ ] **4.4.14** Reset Layout
- [ ] **4.4.15** Reload Window: Ctrl+R. Works on every page and over dialogs.
- [ ] **4.4.16** Toggle Developer Tools: Ctrl+Shift+I

## 4.5 Go commands
- [ ] **4.5.1** Back: Alt+Left
- [ ] **4.5.2** Forward: Alt+Right
- [ ] **4.5.3** Go to File: Ctrl+P
- [ ] **4.5.4** Go to Line: Ctrl+G
- [ ] **4.5.5** Next Problem: F8
- [ ] **4.5.6** Go to Definition: F12
- [ ] **4.5.7** Find References: Shift+F12
- [ ] **4.5.8** Rename Symbol: F2 (in the Explorer, F2 renames the file)
- [ ] **4.5.9** Refactor…: Ctrl+Shift+R
- [ ] **4.5.10** Organize Imports: Shift+Alt+O
- [ ] **4.5.11** Toggle Mark: Ctrl+Alt+K
- [ ] **4.5.12** Next Mark: Ctrl+Alt+L
- [ ] **4.5.13** Previous Mark: Ctrl+Alt+J
- [ ] **4.5.14** Clear Marks in File
- [ ] **4.5.15** Next Editor: Ctrl+Tab
- [ ] **4.5.16** Previous Editor: Ctrl+Shift+Tab

## 4.6 Run commands
- [ ] **4.6.1** Run File
- [ ] **4.6.2** Start Preview / Run File: F5. Continues a paused debugger first. Otherwise runs the file if it can run, or starts or reloads the preview.
- [ ] **4.6.3** Reload Preview: Ctrl+F5
- [ ] **4.6.4** Stop Preview: Shift+F5. Stops the debugger instead while a session is going, or a running file.
- [ ] **4.6.5** Start Debugging: Ctrl+Shift+D
- [ ] **4.6.6** Open Debug View
- [ ] **4.6.7** Continue: F5
- [ ] **4.6.8** Pause: F6
- [ ] **4.6.9** Step Over: F10
- [ ] **4.6.10** Step Into: F11
- [ ] **4.6.11** Step Out: Shift+F11
- [ ] **4.6.12** Restart Debugging: Ctrl+Shift+F5
- [ ] **4.6.13** Stop Debugging: Shift+F5
- [ ] **4.6.14** Toggle Breakpoint: F9
- [ ] **4.6.15** Toggle Live Share

## 4.7 Terminal menu
- [ ] **4.7.1** New Terminal: Ctrl+Shift+`
- [ ] **4.7.2** New Terminal Window
- [ ] **4.7.3** New SSH Terminal
- [ ] **4.7.4** Forward a Port
- [ ] **4.7.5** Toggle Terminal: Ctrl+`
- [ ] **4.7.6** Clear Terminal
- [ ] **4.7.7** Stop Running Command

## 4.8 Help commands
- [ ] **4.8.1** Settings: Ctrl+,
- [ ] **4.8.2** Keyboard Shortcuts: a searchable list, which also covers gestures
- [ ] **4.8.4** Show All Commands: F1
- [ ] **4.8.5** Run Setup Again
- [ ] **4.8.6** Memory Usage: a table of RAM per process, biggest first, with a total. Desktop only.
- [ ] **4.8.8** Sound Effects: on or off
- [ ] **4.8.9** Home, Breeze Code, Agent Board: switch screens
- [ ] **4.8.10** Sign In (when signed out)
- [ ] **4.8.11** Sign Out

## 4.9 Other gestures
- [ ] **4.9.1** Tab / Shift+Tab: indent and outdent
- [ ] **4.9.2** Alt+Click: add a cursor
- [ ] **4.9.3** Shift+Alt+Drag: column select
- [ ] **4.9.4** Esc: back to one cursor
- [ ] **4.9.5** Tab: expand an Emmet abbreviation
- [ ] **4.9.6** F2: rename the selected file
- [ ] **4.9.7** Alt: menu bar
- [ ] **4.9.8** Drag a tab: reorder

## 4.10 How shortcuts behave
- [ ] **4.10.1** Nearly every command can be rebound in Settings → Keys. The native editing ones (undo, copy, paste and so on) can't.
- [ ] **4.10.2** Giving a command a combo that another has takes it away from the other.
- [ ] **4.10.3** Editor-only commands do nothing unless the code editor has focus.
- [ ] **4.10.4** Shortcuts are ignored while a dialog is up, apart from Esc and Reload.
- [ ] **4.10.5** Esc closes the first of these that is open: menu, dialog, find bar.
- [ ] **4.10.6** Undo works in layers: text in the focused editor first, then app actions (file moves, layout). A file action newer than your last typing is undone first.
- [ ] **4.10.7** The split editor has its own undo history.
- [ ] **4.10.8** The debug page takes only debugger keys, the palette, Settings, shortcuts help, reload, dev tools and the board. The board takes only the debugger, palette, Go to File and board keys.

## 4.11 Unsaved files dialog
- [ ] **4.11.1** Leaving a folder with unsaved files asks "Save changes to N files?" and lists them, with **Cancel**, **Don't Save** and **Save All**.

# 5. Settings

## 5.1 Settings window
- [ ] **5.1.1** One pop-up (1000 × 720 at most, as tall as Tools), opened by the gear or Ctrl+, . The gear turns while it is open. The page behind blurs and fades as it does behind Tools.
- [ ] **5.1.2** A darker frame holds the search field and six sections: General, Look, Keys, Agents, Connections, About. The page is a lighter sheet set into it. Over Glass or a picture the frame is Tools' frosted panel, with its corners, and the page a light tint on it (solid in the Light theme, like Tools). Agents wears the logo of the agent in use.
- [ ] **5.1.3** A section's title is large; its parts are a sliding choice under it. General: Basics, Layout. Look: Theme, Background, Code. Agents: Agents, Instructions, Suggestions, Access. Connections: SSH, Discord. About: Breeze Code, Build tools, Languages, and Developer when unlocked.
- [ ] **5.1.4** Changing section slides the page up or down, changing part slides it sideways, and the gray highlight flows to the new pick. Picking another default agent does the same in its list, with the Default tag riding along, and the Agents logo in the side list melts into the new agent's. Section icons play a motion on hover.
- [ ] **5.1.5** It opens as an empty sheet, then the words come in. Redraws don't replay it.
- [ ] **5.1.6** Options that depend on a switch stay out of sight until it is on, then the rows below make room.
- [ ] **5.1.7** In a very narrow window the side list becomes icons, and the search field grows while you use it.

## 5.2 Settings search
- [ ] **5.2.1** Searches every row's title, description, section, part and shortcut, hidden options too. Knows synonyms (dark, hotkey, battery). Forgives one typo per word when nothing fits as typed.
- [ ] **5.2.2** Results replace the page with a count, each showing where it lives. The typed words are bold.
- [ ] **5.2.3** Enter opens the best result. Arrow keys walk the results. Esc clears the field first, then closes Settings.
- [ ] **5.2.4** Picking a result opens its part, scrolls to the row and lights it up for a moment. A shortcut result opens Keys already filtered. A hidden option lights its switch instead.

## 5.3 General
- [ ] **5.3.1** **Basics**: who you are (picture, name, email) with **Sign out** or **Sign in**.
- [ ] **5.3.2** **Auto save**: Off, After a delay (1 second), When you leave the file.
- [ ] **5.3.3** **Format on save**.
- [ ] **5.3.4** **Power saver**: Automatic, Always on, Off. It drops looping motion and idle work. Automatic turns on for battery or a slower machine. The row says whether it is on now and why.
- [ ] **5.3.5** **Layout**: **Side bar**, **Agents panel**, **Terminal** and **Preview** with their shortcuts, **Reset layout**, and for the file list **Show file path on hover** and **Show compiled JavaScript files**.
- [ ] **5.3.6** **Sound**, on the Basics page: volume 0 to 100, snaps at 25 (the default). The speaker icon mutes and brings back the old level. Wheel works.
- [ ] **5.3.7** **Super Error Alert**: when a file you run or compile fails, the window's corners flash red and a siren plays for 3 seconds. Turning it on plays it once.

## 5.4 Look
- [ ] **5.4.1** **Theme**: Dark, High contrast, Light, shown as cards with a small picture of the window and a dot on the one in use.
- [ ] **5.4.2** Light's description is a random joke in red (about 1,000 of them), new on each visit.
- [ ] **5.4.3** Changing theme cross-fades the whole window.
- [ ] **5.4.4** **Interface font**: Instrument Sans (default), Google Sans, Inter, System default, Segoe UI Variable, Roboto. System fonts are listed only when installed.
- [ ] **5.4.5** **Background**: Plain, Picture or Glass, with a live preview of the window over it.
- [ ] **5.4.6** Picture: first use opens the picker. **Change** and **Remove** after that, with the file's name and size, **Strength** 10 to 100% (40 by default) and **Blur** 0 to 40px.
- [ ] **5.4.7** Glass: see-through, frosted window (Windows 10, 11 and macOS) with **Panel strength**. If the system can't do it, Glass turns back off with a toast.
- [ ] **5.4.8** Readability is automatic: Glass watches how bright the screen behind the window is and makes panels more solid when text would be hard to read. With a picture, text colours shift instead.
- [ ] **5.4.9** **Code**: a live sample in the colours, font and size in use, with the minimap and inline types while those are on.
- [ ] **5.4.10** **Code colours**: Default, Ocean, Sunset, Forest, Lavender, High contrast. Each has a light and a dark version.
- [ ] **5.4.11** **Your own colours** for Keywords, Strings and Numbers, through the app's colour picker, with **Reset**. Picking one replaces the set.
- [ ] **5.4.12** **Code font**: Google Sans Code (default), JetBrains Mono, Fira Code, Cascadia Code, Geist Mono, Source Code Pro.
- [ ] **5.4.13** **Text size** 10 to 24px, 14 by default. Code updates as you drag.
- [ ] **5.4.14** **Minimap** and **Inline types** on or off.

## 5.5 Keys
- [ ] **5.5.1** Every rebindable command grouped by menu, with its own search (Esc clears it first) and **Reset all**.
- [ ] **5.5.2** Click a shortcut and press new keys. Backspace removes it, Esc cancels, clicking away cancels.
- [ ] **5.5.3** A shortcut needs Ctrl or Alt, or must be a function key. Otherwise it says "Add Ctrl or Alt".
- [ ] **5.5.4** Changed shortcuts get a reset button. A toast says when a combo was taken from another command.

## 5.6 Agents
- [ ] **5.6.1** **Agents**: logo, name and model, with "Default" on the one in use. Click to change it.
- [ ] **5.6.2** Missing agents are dimmed with **Install**, which runs the install command in a terminal, or shows the command and opens the site.
- [ ] **5.6.3** **API keys**: each connected one with **Remove**, and one field for Gemini, OpenRouter, DeepSeek or a local model. Breeze works out which one from the key. Left empty, it looks for Ollama or LM Studio.
- [ ] **5.6.4** **Usage** opens Home's agent usage (7.3).
- [ ] **5.6.5** **Instructions**: up to 8,000 characters, sent to every agent with every message.
- [ ] **5.6.6** **Suggestions**: AI code suggestions on or off, then the agent and model used.
- [ ] **5.6.7** **Access**: **Full access** for every agent.
- [ ] **5.6.8** **Device Control**: Claude can take screenshots and use the mouse and keyboard. It asks first in each reply.
- [ ] **5.6.9** **Remote Control**: Claude Code chats also show in the Claude app and on claude.ai. Needs a Claude subscription.
- [ ] **5.6.10** **Web search for local agents**: a Brave Search key, checked when saved. **Get a key** and **Remove**.
- [ ] **5.6.11** **Agent Board**: **Send requests between agents** (off, each waits for Send) and **Show code beside each chat**.

## 5.7 Connections: SSH
- [ ] **5.7.1** Saved hosts, this PC's SSH server, and key setup. See Remote (SSH).

## 5.8 Connections: Discord
- [ ] **5.8.1** **Show activity on Discord** with its status (Connected, Off, Not connected).
- [ ] **5.8.2** While it is on: **Show project and file names**. Off, friends see a random verb instead.
- [ ] **5.8.3** "Friends will see": a live preview of the card with the language icon and elapsed time.
- [ ] **5.8.4** Presence lost after it was working shows one toast. Not having Discord open at launch stays quiet.

## 5.9 Breaks (General, on the Basics page)
- [ ] **5.9.1** **Remind me to take a break**, then **Every** (minutes up to 180, and seconds) and **After a break**: Repeat or Once. The row counts down to the next one.
- [ ] **5.9.2** The countdown sits in the search pill as a draining ring with the time left. Clicking it stops the timer.
- [ ] **5.9.3** At zero the search bar opens into a break panel with one of 20 messages, **Snooze** (5 minutes) and **Stop**, over a light blur of the window. Esc closes it.
- [ ] **5.9.4** On Repeat, Stop starts the next round. On Once, Stop turns the timer off.
- [ ] **5.9.5** The end time survives a reload.

## 5.10 About
- [ ] **5.10.1** **Breeze Code**: app and engine version with **What's new**, **Keyboard shortcuts** (opens Keys), **Setup** (run again) and **Memory use**.
- [ ] **5.10.2** **Enter a code**: one code unlocks the Developer part, another reopens the setup screens. A wrong code shows a toast.
- [ ] **5.10.3** **Build tools** and **Languages**: each says Ready with its version, or has **Install** or **Download**.

# 7. Home: Recent, dashboard and agent detection (details)

## 7.1 Recent folders
- [ ] **7.1.1** Home shows 4 recent folders as buttons; **All folders** lists the rest.
- [ ] **7.1.2** The list shows when each was last open (Today, Yesterday, 3d ago); hovering shows its path. Two folders of the same name also say which folder they are in.
- [ ] **7.1.3** The × in the list, or right-click and **Remove from this list**, removes it from the list only; the folder on disk is untouched.
- [ ] **7.1.4** A folder that no longer exists is only in the list, marked "Not found"; clicking it drops it from the list.
- [ ] **7.1.5** Left and Right arrows move between the folder buttons.
- [ ] **7.1.6** With no folders the button reads "Choose a folder".
- [ ] **7.1.12** A click, or right-click and **Open in the editor**, opens the folder in the editor.
- [ ] **7.1.7** Open folder brings back the page it was last on (editor or Agent Board).
- [ ] **7.1.8** **New file** on Home asks for a name (placeholder "untitled.txt") closes the folder that was open and opens an untitled tab in an empty editor that asks where to save later.
- [ ] **7.1.9** **Open file** uses the file's own folder as the project, unless it is inside the folder already open.
- [ ] **7.1.10** **Clone** takes a link with or without https://; success toasts "Cloned X", errors stay in the box (a toast if it was closed meanwhile).
- [ ] **7.1.11** The contribution graph's header link opens your GitHub profile in the browser.

## 7.2 Switching screens
- [ ] **7.2.1** Home, editor, debugger and Agent Board morph into each other in place (view transitions).
- [ ] **7.2.2** The last screen is remembered for the app and separately for each project.
- [ ] **7.2.3** The switch waits for the page to draw steady frames before it animates.

## 7.3 Agent dashboard (Home; Settings → Agents → Usage opens it)
- [ ] **7.3.1** One tab per agent, default agent first with a "Default" tag.
- [ ] **7.3.2** Antigravity, OpenCode and Copilot have no tab here.
- [ ] **7.3.3** Shows tokens used this month and the trend against the previous week.
- [ ] **7.3.4** Facts row: tool calls, last used and similar.
- [ ] **7.3.5** Plan limits draw as bars of what is left, with "Resets in…".
- [ ] **7.3.6** Chart range 7, 14 or 30 days; 14 is the default and your pick is remembered.
- [ ] **7.3.7** Each day is one bar, from grey (quiet) to white (busy; black in the light theme), the busiest in blue.
- [ ] **7.3.8** Hovering a day shows its numbers with an estimated cost.
- [ ] **7.3.9** Legend shows Total and Est. cost, with a note that it uses API list prices.
- [ ] **7.3.10** Refreshes every 5 seconds while on screen, every 15 under the power saver, never while hidden, and again when the window gets focus.
- [ ] **7.3.11** Digits roll and bars morph when numbers change. Another agent's tab: its grey slides over, the numbers fade out and in together, and the bars morph. 7d, 14d and 30d fade the chart's numbers the same way.
- [ ] **7.3.12** A skeleton bar shows while loading.
- [ ] **7.3.13** Empty text starts "No agents on this computer yet…".

## 7.4 Finding agents
- [ ] **7.4.1** Agents are looked for again on window focus and when Home, or Agents or About in Settings, opens, at most every 30 seconds.
- [ ] **7.4.2** For 10 minutes after an install starts, every return to the window checks again.
- [ ] **7.4.3** Toasts say when an agent was added or removed.
- [ ] **7.4.4** If the default agent disappears, the first usable one takes over.
- [ ] **7.4.5** A pasted API key picks its provider from its prefix (AIza/AQ. → Gemini, sk-or → OpenRouter, sk- plus 32 hex → DeepSeek, otherwise a local/custom endpoint).
- [ ] **7.4.6** The "Choose your AI agent" dialog shows Selected, Detected and Ready pills, **Get it** links, a model select, a key field with a link to get a key, **Remove** and **Done**.

# 8. Model menu

## 8.1 Contents
- [ ] **8.1.1** Opens from the model button in a chat, the status bar, or the command "Switch Model".
- [ ] **8.1.2** A search field comes first; results cover this agent and every other installed agent, 80 at most.
- [ ] **8.1.3** No match shows "No matching models".
- [ ] **8.1.4** Each model row has its maker's logo; the one in use is ticked.
- [ ] **8.1.5** Other agents' models are listed below: a few inline, many in a submenu.
- [ ] **8.1.6** More than 20 models are grouped by provider and then vendor, each with its own search.
- [ ] **8.1.7** Picking another agent's model also makes that agent the default; a toast confirms.

## 8.2 Effort
- [ ] **8.2.1** An effort slider sits at the bottom: Low, Medium, High, Extra, Max, each with a hint line.
- [ ] **8.2.2** Effort is saved per agent.
- [ ] **8.2.3** API agents have no effort slider except Gemini; DeepSeek CLI and Copilot have none.
- [ ] **8.2.4** Dragging the slider plays a rising hum, and its bubbles move faster with more effort.
- [ ] **8.2.5** At Max the slider turns red.
- [ ] **8.2.6** Claude Code adds a **Fast mode** toggle on the left and **Ultracode** on the right.
- [ ] **8.2.7** Codex adds **Persistent mode**, only on the GPT Astra 6.3 model.
- [ ] **8.2.8** Ultracode draws drifting glyphs; Fast mode draws a lightning streak.
- [ ] **8.2.9** When Fast mode is on but Claude Code can't use it, the chat says why, once.

# 9. Explorer (files side bar)

## 9.1 The tree
- [ ] **9.1.1** Folders come first, then A–Z, unless you dragged your own order; that order is saved per project.
- [ ] **9.1.2** With no folder open: "You have not opened a folder yet.", **Open Folder** and recent folders.
- [ ] **9.1.3** Git letters sit at the right: M changed, U untracked, A added, D deleted.
- [ ] **9.1.4** "M↓" marks a file with incoming changes on the remote.
- [ ] **9.1.5** Ignored files are dimmed.
- [ ] **9.1.6** Files with errors get a red dot, and so do their parent folders.
- [ ] **9.1.7** A file an agent is editing carries that agent's name tag.
- [ ] **9.1.8** A cut row is dimmed until it is pasted.
- [ ] **9.1.9** Compiled .js files next to their source are hidden unless **Show Generated Files** is on; an open file always shows.
- [ ] **9.1.10** A single file opened on its own shows only open files instead of a folder tree.

## 9.2 Making, renaming, moving
- [ ] **9.2.1** New File and New Folder open a name box in place, in the folder that is selected.
- [ ] **9.2.2** Enter or clicking away commits the name; Esc cancels.
- [ ] **9.2.3** F2 renames in place.
- [ ] **9.2.4** Ctrl+X, Ctrl+C and Ctrl+V cut, copy and paste entries.
- [ ] **9.2.5** A pasted duplicate is named "a copy.js".
- [ ] **9.2.6** A folder can't be pasted into itself.
- [ ] **9.2.7** Delete sends to the Recycle Bin without a question; the toast says Ctrl+Z undoes it.
- [ ] **9.2.8** Ctrl+Z outside the editor undoes rearrange, move, import, delete, layout and attachment steps (last 50).

## 9.3 Right-click menu
- [ ] **9.3.1** New File, New Folder.
- [ ] **9.3.2** Open in Split View (files only), Reveal in File Explorer.
- [ ] **9.3.3** Cut, Copy, Paste (names the item it will paste; disabled when nothing was copied).
- [ ] **9.3.4** Rename (F2), Delete (Delete).
- [ ] **9.3.5** Copy Absolute Path, Copy Relative Path; both toast "Path copied".
- [ ] **9.3.6** Add to .gitignore (also stops tracking it), Remove from .gitignore (enabled only for ignored items).
- [ ] **9.3.7** Git History (files only): a list of commits, each opening its diff, with Back, Open File and Close.
- [ ] **9.3.8** Attach to Agent Chat.
- [ ] **9.3.9** Show Generated Files (ticked when on).
- [ ] **9.3.10** Right-clicking empty space offers New File, New Folder, Paste and Show Generated Files.
- [ ] **9.3.11** The clicked row stays marked while the menu is open.

## 9.4 Dragging inside the tree
- [ ] **9.4.1** Dropping on the top or bottom quarter of a folder row places the item before or after it; the middle drops it into the folder.
- [ ] **9.4.2** Dropping on the top half of a file places the item before it, the bottom half after it.
- [ ] **9.4.3** A line marks the spot; a highlight marks "into this folder".
- [ ] **9.4.4** A blurred ghost of the row follows the pointer.
- [ ] **9.4.5** The tree scrolls by itself within 48px of its edges.
- [ ] **9.4.6** A row can also be dragged onto the editor or an agent chat.
- [ ] **9.4.7** Dropping a folder on itself or its own child does nothing.

## 9.5 Dropping files from the computer
- [ ] **9.5.1** Files are copied into the folder under the pointer, or the open file's folder when dropped on the editor.
- [ ] **9.5.2** Limits: 500 files, 50 MB each; .git and node_modules are skipped.
- [ ] **9.5.3** A toast says "Added N files".
- [ ] **9.5.4** Dropping on the editor's right half opens the file in the split view; a dotted line shows where it starts. A text file must already be open.
- [ ] **9.5.5** Dropping on an agent chat or Agent Board box attaches the files, with a fluid glow (off under the power saver).
- [ ] **9.5.6** Dragging over the Agents button opens the closed agents panel.
- [ ] **9.5.7** Anywhere else refuses the drop.

# 10. Files changed outside the editor

## 10.1 On disk
- [ ] **10.1.1** A file without unsaved edits reloads by itself.
- [ ] **10.1.2** A file with unsaved edits is kept, with a toast; the next save asks Cancel, Use disk version or Overwrite.
- [ ] **10.1.3** A toast says when the folder can no longer be watched.

## 10.2 Agent edits
- [ ] **10.2.1** An agent's change is typed out in the editor, in about 2.5 seconds at most.
- [ ] **10.2.2** Removed lines show first, red and struck through; new lines stay lit for 2.5 seconds.
- [ ] **10.2.3** The agent's own cursor is drawn while it types, with key sounds.
- [ ] **10.2.4** The editor jumps to the file the agent is editing, unless you are typing or Source Control is open.
- [ ] **10.2.5** New files stream in as they are written.

# 11. Editor tabs

## 11.1 Tab strip
- [ ] **11.1.1** A tab shows icon, name, folder prefix (only when two open files share a name), agent dot, git letter, unsaved mark and ×.
- [ ] **11.1.2** Ctrl+W or a middle click closes a tab.
- [ ] **11.1.3** The mouse wheel scrolls the strip sideways.
- [ ] **11.1.4** Tabs drag to reorder; neighbours slide out of the way.
- [ ] **11.1.5** A blue underline glides to the active tab.
- [ ] **11.1.6** New tabs grow in and closed ones fold shut.
- [ ] **11.1.7** A clipped name fades out instead of showing "…".
- [ ] **11.1.8** **Run** (or **Preview** for pages, F5) sits at the right and shrinks to an icon when there is little room.
- [ ] **11.1.9** **Split** sits beside it.
- [ ] **11.1.10** Switching files cross-fades the editor.
- [ ] **11.1.11** The title bar's search pill shows a red dot while the open file has errors.

## 11.2 Tab right-click menu
- [ ] **11.2.1** Close, Close Other Tabs, Close Tabs to the Right, Close Saved Tabs, Close All Tabs.
- [ ] **11.2.2** Open in Split Right, Copy Relative Path, Reveal in Explorer.

## 11.3 Back and Forward
- [ ] **11.3.1** Each folder keeps its own history of visited places; going back reopens files that were closed.

## 11.4 Saving
- [ ] **11.4.1** Auto save is on by default, 1 second after you stop typing, and also when the window loses focus.
- [ ] **11.4.2** Auto save skips untitled files, files changed on disk, files an agent is editing and huge files.
- [ ] **11.4.3** Closing an unsaved file asks Cancel, Don't Save or Save.
- [ ] **11.4.4** Saving an untitled file opens the Windows Save dialog.
- [ ] **11.4.5** Save All toasts how many were saved.

## 11.5 Coming back after a restart
- [ ] **11.5.1** Unsaved text, caret and scroll position of every tab are restored.
- [ ] **11.5.2** Changing folder morphs the old tree into the new one.
- [ ] **11.5.3** Unsaved edits in huge files come back from a crash journal, with "Restored unsaved edits to X".
- [ ] **11.5.4** A file that can't be read toasts "Couldn't open X".

# 12. Code editor

## 12.1 What the editor area can show
- [ ] **12.1.1** No file open: the Breeze mark, "No file open" and the keys for Go to file, New file, Search files and Terminal.
- [ ] **12.1.2** No folder open: "Open a folder to start" and the keys for Open folder, side bar and agents.
- [ ] **12.1.3** Binary file: "This file is binary, so Breeze can't show it as text."
- [ ] **12.1.4** Images fit the editor; a click zooms to actual size around the clicked point and another click fits again. Size in pixels and bytes is shown.
- [ ] **12.1.5** Videos play in a player fitted to the editor, with their dimensions and size.
- [ ] **12.1.6** PDFs open as text pages (Documents, below); one too large or locked opens in the built-in PDF viewer with the reason.
- [ ] **12.1.7** A file too large to open says so with its size in MB.

## 12.2 Text and layout
- [ ] **12.2.1** Default 13px font with 21px lines; the line height keeps that ratio at other sizes.
- [ ] **12.2.2** The code font also changes the terminal and debugger.
- [ ] **12.2.3** The editor indents with 2 spaces; a tab character is drawn 4 wide.
- [ ] **12.2.4** Syntax colours follow the theme.
- [ ] **12.2.5** Very long lines are cut with a **Show more** chip.
- [ ] **12.2.6** The line the caret is on is highlighted.
- [ ] **12.2.7** The caret blinks about once a second, restarts solid when it moves and stays solid under reduced motion.
- [ ] **12.2.8** The mouse wheel glides over 110 ms; touchpads and reduced motion scroll directly.
- [ ] **12.2.9** Shift+wheel scrolls sideways.
- [ ] **12.2.10** Thin scroll sliders sit on the right and bottom edges; drag the thumb or click the track to jump.

## 12.3 Line numbers gutter
- [ ] **12.3.1** A grey dot appears before a line number on hover; clicking turns it red and marks the line.
- [ ] **12.3.2** Marks are saved per file and folder and move with their lines.
- [ ] **12.3.3** Next/previous mark jumps through every marked file and wraps; with none it toasts "No marks yet…".
- [ ] **12.3.4** A second dot column holds breakpoints.
- [ ] **12.3.5** Changed lines carry a change bar (added, changed, removed).
- [ ] **12.3.6** Numbers of lines with a problem are coloured, with the message as tooltip.
- [ ] **12.3.7** A chevron folds each function, tag or block.

## 12.4 Folding
- [ ] **12.4.1** Ctrl+Shift+[ folds the innermost block; Ctrl+Shift+] opens it.
- [ ] **12.4.2** A folded block leaves a "…" chip that opens it when clicked.
- [ ] **12.4.3** Jumping, finding, undoing or moving the caret into folded lines opens them.

## 12.5 Guides and matching
- [ ] **12.5.1** Thin lines run from a block's first line to its end; the innermost one around the caret is brighter, and lines fade out behind text.
- [ ] **12.5.2** With the caret in an HTML tag, its opening and closing names are boxed.
- [ ] **12.5.3** Renaming one half of a tag pair renames the other.

## 12.6 Problems
- [ ] **12.6.1** Errors get a red line background, a squiggle and the message after the code; warnings are weaker, and an error outranks a warning on the same line.
- [ ] **12.6.2** Checks run 450 ms after typing stops.
- [ ] **12.6.3** Messages hide while a suggestion is being shown on that line.
- [ ] **12.6.4** F8 jumps to the next problem and wraps; with none: "No problems in this file".

## 12.7 Colours in code
- [ ] **12.7.1** Every hex colour gets a small colour box before it.
- [ ] **12.7.2** Clicking the box opens a picker: colour area, hue bar, opacity bar, hex field.
- [ ] **12.7.3** Dragging changes the code live; release makes one undo step.
- [ ] **12.7.4** The picker keeps the original's style (case, short form, alpha only when needed).
- [ ] **12.7.5** Enter, Esc, a click outside or switching file closes it; it fades and lifts away.
- [ ] **12.7.6** Lines over 2,000 characters get no colour boxes.

## 12.8 Minimap
- [ ] **12.8.1** The whole file zoomed out beside the right slider; on by default, switch in Settings.
- [ ] **12.8.2** Shows only when the file is taller than the editor and narrows (130 to 56px) for files with long lines.
- [ ] **12.8.3** The shaded box is the part on screen; drag it, or click anywhere on the map to jump.
- [ ] **12.8.4** The wheel scrolls over it.

## 12.9 Typing help
- [ ] **12.9.1** Typing ( [ { " ' ` adds the closing half; typing the closer steps over it.
- [ ] **12.9.2** Backspace in an empty pair removes both.
- [ ] **12.9.3** With a selection, an opener wraps it.
- [ ] **12.9.4** Quotes after a letter stay single.
- [ ] **12.9.5** Enter keeps indentation; between a pair it opens an indented line.
- [ ] **12.9.6** Typing `</` closes the innermost open tag; finishing an opening tag adds its closing tag.
- [ ] **12.9.7** Tab indents the selected lines, Shift+Tab outdents.
- [ ] **12.9.8** Emmet abbreviations expand with Tab, with a preview at the top of the list.
- [ ] **12.9.9** Ctrl+/ toggles comments; "No comment syntax for this file type" otherwise.
- [ ] **12.9.10** Alt+Up/Down move lines, Shift+Alt+Down duplicates, Ctrl+L selects the line.
- [ ] **12.9.11** Shift+Delete cuts the selection.

## 12.10 Several cursors
- [ ] **12.10.1** Alt+Click adds a cursor; Shift+Alt+drag selects a column box.
- [ ] **12.10.2** Ctrl+D selects the word, then the next copy of it.
- [ ] **12.10.3** Ctrl+Shift+L selects every copy.
- [ ] **12.10.4** Ctrl+Alt+Up/Down adds a cursor above or below and keeps its column.
- [ ] **12.10.5** Esc returns to one cursor.
- [ ] **12.10.6** Copying from several selections puts each on its own line.
- [ ] **12.10.7** Word suggestions, auto pairs and smart indent are off while there are several cursors.

## 12.11 Undo
- [ ] **12.11.1** 500 steps or 20 million characters per file; words are grouped and a 1-second pause starts a new step.

## 12.12 Mouse selection
- [ ] **12.12.1** Double-click selects a word, triple-click a line; dragging keeps that unit.
- [ ] **12.12.2** Shift+click extends.
- [ ] **12.12.3** Dragging past an edge scrolls, faster the further out.

## 12.13 Split editor
- [ ] **12.13.1** Opens a second text file on the right, sliding in from the edge, and slides out when closed.
- [ ] **12.13.2** Picks the next open tab so both sides start different.
- [ ] **12.13.3** The same file can be open on both sides; each keeps its own caret.
- [ ] **12.13.4** Drag the border to share the width.
- [ ] **12.13.5** Ctrl+S saves the side that has focus.
- [ ] **12.13.6** Only text files: "Open a text file to split the editor".

## 12.14 Find and replace in file
- [ ] **12.14.1** Ctrl+F opens the bar with the selected text; Ctrl+H adds the replace row.
- [ ] **12.14.2** The count reads "3 of 12" (a + when over 20,000) or "No results".
- [ ] **12.14.3** Enter goes to the next match, Shift+Enter the previous, with a tick sound.
- [ ] **12.14.4** Match case toggle.
- [ ] **12.14.5** Replace changes the selected match and goes on; the first press only selects.
- [ ] **12.14.6** Replace All (Ctrl+Alt+Enter) is one undo step and toasts "Replaced N matches".
- [ ] **12.14.7** Esc closes the bar and returns to the code.

## 12.15 Go to line, Go to file
- [ ] **12.15.1** Go to line asks "Go to line (1 – N)".
- [ ] **12.15.2** Go to File ranks name starts, then names, then paths, then letters in order.
- [ ] **12.15.3** Arrows move, Enter opens, and typing ">" first turns it into the Command Palette.
- [ ] **12.15.4** "No matching files." when nothing fits.

## 12.16 Search across files
- [ ] **12.16.1** Enter runs the search; results are grouped by file with the match highlighted.
- [ ] **12.16.2** Texts: "Open a folder to search it.", "Type and press Enter to search across files.", "Searching", "No results."
- [ ] **12.16.3** Shown results update by themselves 400 ms after files change and keep their scroll position.

## 12.17 Huge files
- [ ] **12.17.1** Files above the normal limit open in the Rust engine and edit the same way.
- [ ] **12.17.2** A file that isn't valid UTF-8 can't be edited; a toast says so once.
- [ ] **12.17.3** The find count stops at "9999+ results".
- [ ] **12.17.4** Replace All runs in the engine and one undo takes it back.
- [ ] **12.17.5** A huge file with unsaved edits can't be moved: "Save X before moving it".
- [ ] **12.17.6** If the engine stops, files reopen where they were; unrecoverable edits are named in a toast.

# 13. Suggestions while typing

## 13.1 Word list in the code editor
- [ ] **13.1.1** Offers the language's keywords, words from this file, and names from other open files of the same language (at half weight).
- [ ] **13.1.2** Words near the caret and words you picked before rank higher.
- [ ] **13.1.3** Matched letters are bold; the rest of the top item shows grey after the caret.
- [ ] **13.1.4** Up/Down move, Tab or Enter accepts, Esc closes, Ctrl+Space opens it.
- [ ] **13.1.5** Opens below the caret, above when there is no room, and scrolls with the text.
- [ ] **13.1.6** After a "." the language server's members are listed, each with its kind (method, property, class…).

## 13.2 Next line hint
- [ ] **13.2.1** After Enter, the line above may be offered again with its numbers counted up; Tab takes it.

## 13.3 AI code suggestions
- [ ] **13.3.1** Grey text after the caret: the rest of the line or a few lines.
- [ ] **13.3.2** Waits 250 ms after typing with fast agents, 600 ms with ones that start a command-line tool.
- [ ] **13.3.3** Tab accepts, Esc dismisses, Alt+\ asks right away.
- [ ] **13.3.4** Typing what it suggests keeps the rest on screen.
- [ ] **13.3.5** With closing brackets after the caret, the suggestion pushes them right.
- [ ] **13.3.6** A thinking mark shows in the editor while waiting.
- [ ] **13.3.7** With the word list open, it shows only when it continues the picked word.
- [ ] **13.3.8** Coming back to the same spot shows the earlier answer at once.
- [ ] **13.3.9** A model your plan doesn't include is reported once.
- [ ] **13.3.10** Settings: on/off, agent (Auto is Copilot, else the default agent), model (Auto/Fastest first).
- [ ] **13.3.11** With Copilot a **Fast suggestions** row offers GitHub sign-in by device code (copied for you), New code and Sign out.

## 13.4 Word suggestions in other text boxes
- [ ] **13.4.1** Chat boxes and forms suggest words from what you wrote before, common English and names in open files.
- [ ] **13.4.2** After a word and a space the next likely word is offered.
- [ ] **13.4.3** Tab or a click takes it; Enter still sends.
- [ ] **13.4.4** Your own spelling and capitals are kept ("GitHub", "I'm"); one-off typos are not learned.
- [ ] **13.4.5** Fields that look like they hold a key, token or password are never learned from.

# 14. Language servers

## 14.1 Help in code
- [ ] **14.1.1** Servers start for a file's language when installed; otherwise a one-time toast gives the install command (not for tabs restored at start).
- [ ] **14.1.2** Resting the mouse for half a second shows type and docs.
- [ ] **14.1.3** F12 or Ctrl+click goes to the definition; one outside the folder only names its file.
- [ ] **14.1.4** Find References lists results in the Search side bar; "No references found" otherwise.
- [ ] **14.1.5** F2 renames a symbol, asked in the title bar's search field; toast "Renamed N places in N files".
- [ ] **14.1.6** Ctrl+Shift+R lists refactorings grouped Extract, Inline, Move, Rewrite, Other; type to filter.
- [ ] **14.1.7** Shift+Alt+O organizes imports.
- [ ] **14.1.8** Edits in open files are one undo step and stay unsaved; other files are written to disk.
- [ ] **14.1.9** Toasts cover no file, no server, nothing found and changes left out because they are outside the folder.

# 15. Preview (pages and Markdown)

## 15.1 Opening
- [ ] **15.1.1** Shows the open HTML or Markdown file, else the project's index.html.
- [ ] **15.1.2** An untitled page is saved first.
- [ ] **15.1.3** Empty pane: a button for the page it found, or "Add an index.html to preview it here."
- [ ] **15.1.4** The address reads "Not running" when stopped; clicking it lists every page in the project.
- [ ] **15.1.5** Can also show a forwarded SSH port.
- [ ] **15.1.6** Plays a launch sound when it starts.

## 15.2 Live reload
- [ ] **15.2.1** Reloads after a save, an agent's edit or any change on disk to a page, style, script, image or JSON file.
- [ ] **15.2.2** A changed stylesheet is swapped in without a reload.
- [ ] **15.2.3** Scroll position is kept.
- [ ] **15.2.4** A different page fades out and the new one fades in (waits 3 seconds at most).
- [ ] **15.2.5** Reloads wait while inspecting or editing.

## 15.3 Inspect
- [ ] **15.3.1** The mouse button outlines the element under the pointer with tag, id, classes and size.
- [ ] **15.3.2** Right-click offers **Edit Manually**, **Show in Source** and **Ask AI**.
- [ ] **15.3.3** Esc in the page turns inspecting off.
- [ ] **15.3.4** Edit Manually changes text right in the page and writes it back to the source file (HTML or Markdown).
- [ ] **15.3.5** Ctrl+Z / Ctrl+Y in the preview step through those edits, unless the file changed since.
- [ ] **15.3.6** Ask AI puts the page and element into the agent's prompt.

## 15.4 Fullscreen
- [ ] **15.4.1** The preview covers the whole window; Esc leaves.

# 16. Live Share

## 16.1 In the status bar
- [ ] **16.1.1** Reads "Live Share", or "Live Share: on" while running; clicking toggles it.
- [ ] **16.1.2** Serves the project's page locally, opens it in your browser, and toasts the address.

# 17. SSH and ports

## 17.1 Settings → Connections → SSH
- [ ] **17.1.1** **Sign in to this PC** (Windows) says whether its SSH server is missing, off, on or working.
- [ ] **17.1.2** Its buttons: Set up this PC, Turn on, Turn off, Connect, Check again.
- [ ] **17.1.3** It lists what will change and whether Windows will ask for permission; setup can take 15 minutes in the background.
- [ ] **17.1.4** Hosts list: Connect, and a "…" menu with Set up key sign-in, Edit and Remove.
- [ ] **17.1.5** Add or edit a host: Paste an SSH command, Name, User, Host, Port, Key file with Browse, Save, Cancel; Enter saves.
- [ ] **17.1.6** Port forwarding → **Open Ports**.

## 17.2 Connecting
- [ ] **17.2.1** A first-time host asks to confirm its key (Connect / Cancel).
- [ ] **17.2.2** Passwords and passphrases use a hidden field with "Breeze does not save it".
- [ ] **17.2.3** The terminal tab reads "Connecting…" and gives up after 20 seconds.
- [ ] **17.2.4** Failed sign-in, server off and unreachable each show a notice with a fitting button (such as Edit host).
- [ ] **17.2.5** Key setup asks the server type (Linux/macOS or Windows), warns about passphrases, and offers Copy public key, Use Breeze's key and Set up.

## 17.3 Remote menu (button in the search pill)
- [ ] **17.3.1** Connect to each saved host, Add New SSH Host…, Forward a Port…, preview a forwarded port, SSH Settings.
- [ ] **17.3.2** The button shows how many forwards are open.

## 17.4 Ports tab (bottom panel)
- [ ] **17.4.1** Table: Port, Forwarded address, Host, State (Open, Connecting, Stopped).
- [ ] **17.4.2** Per row: Preview in Breeze, Open in browser, Stop or Dismiss.
- [ ] **17.4.3** Add row: remote port, host, local port (same as remote by default); 1–65535 only.
- [ ] **17.4.4** Tab shows a count; empty text "No forwarded ports".
- [ ] **17.4.5** Terminal-only header buttons hide here; clicking the shown tab folds the panel.

# 18. Explain and Ask AI in code

## 18.1 Editor right-click menu
- [ ] **18.1.1** A text field on top, "Ask AI about this code…", ready to type; Enter asks about the selection, or the caret's line.
- [ ] **18.1.2** **Explain with Agents** explains the selection (enabled only with a selection).
- [ ] **18.1.3** Rename Symbol (F2), Refactor… and Organize Imports, enabled when a language server runs.
- [ ] **18.1.4** Clipboard commands follow below.

## 18.2 Explanation card
- [ ] **18.2.1** Opens at the click and shows the agent's name, the lines asked about, and Explain or Ask.
- [ ] **18.2.2** Is a one-off, read-only question; nothing is added to the Agents chat.
- [ ] **18.2.3** **Ask** opens a new agent chat with the code already in the message box.
- [ ] **18.2.4** **Copy** copies the answer (icon becomes a tick for 1.4 seconds); **Close** or Esc or a click elsewhere closes it.
- [ ] **18.2.5** Failures show in the card: "The agent didn't answer" or "The agent wrote no reply".

# 19. Jupyter notebooks

## 19.1 Toolbar
- [ ] **19.1.1** Run all, Restart, Clear outputs, kernel state, Open as text.
- [ ] **19.1.2** Kernel state reads Python: not started, ready, running… or stopped.
- [ ] **19.1.3** A notebook that can't be read shows why, with **Open as text**.

## 19.2 Cells
- [ ] **19.2.1** Code cells have a run button and a count like [3]; while running it becomes a stop button that restarts Python.
- [ ] **19.2.2** Hover tools per cell: Move up, Move down, change between code and Markdown, Delete.
- [ ] **19.2.3** Markdown cells show formatted; a double-click edits them. An empty one says so.
- [ ] **19.2.4** Code is coloured by the editor's own rules.
- [ ] **19.2.5** Outputs show text, errors with traceback, PNG, JPEG and SVG pictures, and plain HTML tables (scripts and styles removed).
- [ ] **19.2.6** Buttons between cells add a code or Markdown cell.

## 19.3 Keys
- [ ] **19.3.1** Shift+Enter runs and moves on (adds a cell at the end), Ctrl+Enter runs and stays, Alt+Enter runs and adds one below.
- [ ] **19.3.2** Tab indents, Esc leaves the cell.

## 19.4 Limits
- [ ] **19.4.1** Only Python notebooks run; others toast that they are for another language.
- [ ] **19.4.2** An untitled notebook must be saved first.
- [ ] **19.4.3** Edits reach the file's text 400 ms after typing and count as normal unsaved changes and undo steps.
- [ ] **19.4.4** View → Notebook View switches between cells and raw JSON.

# 20. Documents (Word, PowerPoint, Excel, PDF, SVG)

## 20.1 All of them
- [ ] **20.1.1** Open as a document over the editor with the kind named in a top bar and **Edit as code**.
- [ ] **20.1.2** In code, a "Document view" pill brings the document back; the two cross-fade.
- [ ] **20.1.3** A document that can't be shown says why and offers Edit as code.
- [ ] **20.1.4** Typing is written into the file's source 400 ms later; Ctrl+Z and Ctrl+Y work.

## 20.2 Word
- [ ] **20.2.1** Paragraphs, headings, title, subtitle, indents, tables and pictures are drawn and can be typed into.
- [ ] **20.2.2** Enter splits a paragraph; Backspace at its start or Delete at its end joins it.

## 20.3 PowerPoint
- [ ] **20.3.1** Slides are stacked, each labelled "Slide N", drawn at the panel's width.
- [ ] **20.3.2** Text in shapes can be typed into; bullets are drawn.

## 20.4 Excel
- [ ] **20.4.1** A grid with row and column headers, and a tab per sheet.
- [ ] **20.4.2** Clicking a cell edits it: number, =formula, text or empty.
- [ ] **20.4.3** Enter goes down, Tab goes right, Shift reverses, Esc cancels.
- [ ] **20.4.4** New formulas are worked out when Excel next opens the file.
- [ ] **20.4.5** At most 40,000 cells are drawn; a note says how many rows show.

## 20.5 PDF
- [ ] **20.5.1** Shows in the built-in viewer; with unsaved code changes it notes that it shows the saved file.

## 20.6 SVG
- [ ] **20.6.1** Draws the picture from the current text, with its size, over a checkerboard that goes dark for light pictures.
- [ ] **20.6.2** Notes for an empty SVG and for one with a mistake in its markup.

# 21. Source Control page

## 21.1 The page
- [ ] **21.1.1** Takes the side bar's place as a wider column, with the editor or a detail view to its right.
- [ ] **21.1.2** Opening and closing morphs the column; closing brings the old layout back exactly.
- [ ] **21.1.3** The activity bar badge counts local changes; files waiting on the remote show as ↓N, or a dot beside the count.
- [ ] **21.1.4** The branch name shows in the status bar; clicking opens the branch picker.
- [ ] **21.1.5** No folder: "Open a folder to use source control." Not a repository: a note and **Initialize Repository**.
- [ ] **21.1.6** Placeholder rows show until the first status arrives.
- [ ] **21.1.7** Header buttons: refresh and a more menu (Pull, Push, Fetch, Switch Branch, Create Branch).

## 21.2 Commit box
- [ ] **21.2.1** Message box with the hint "Message (Ctrl+Enter to commit on 'branch')"; it grows with the text, with an eased height.
- [ ] **21.2.2** The message is kept per folder until it is committed, also after a restart.
- [ ] **21.2.3** A sparkle button writes a message with the active agent; it turns into a spinner, then the message types itself in with key sounds. Typing yourself stops it.
- [ ] **21.2.4** Without a usable agent it writes a simple message from the file list.
- [ ] **21.2.5** Commit button reads Commit, Commit All, and adds "& Push" when there is a remote.
- [ ] **21.2.6** A second button grows out of Commit: Publish Branch, Push ↑N or Sync ↓N ↑N.
- [ ] **21.2.7** Committing saves open files first, and stops with a toast if one can't be saved.
- [ ] **21.2.8** Empty message and nothing to commit each toast and focus the box.
- [ ] **21.2.9** With some files staged and others not, a dialog asks Cancel, Staged only or Commit all.
- [ ] **21.2.10** Toasts: "Checkpoint saved · id — pushing", then "saved and pushed"; or that there is no remote.

## 21.3 Change lists
- [ ] **21.3.1** Sections: Incoming (not pulled), Staged Changes, Changes, Pull requests, Checkpoints. Each folds, and that is remembered.
- [ ] **21.3.2** A row shows icon, name, folder and a status letter (M, A, D, R, U, ! for conflict).
- [ ] **21.3.3** Row buttons on hover: Open File, Discard Changes, Stage or Unstage.
- [ ] **21.3.4** Section buttons: Unstage All, Discard All, Stage All.
- [ ] **21.3.5** Discarding always asks first.
- [ ] **21.3.6** New rows grow in, gone rows shrink away, and a file moving between lists slides there.
- [ ] **21.3.7** Clean text: "No changes. Everything is saved in a checkpoint."

## 21.4 Diff view
- [ ] **21.4.1** Clicking a row shows its diff to the right (elsewhere it is a dialog), with a status pill.
- [ ] **21.4.2** Buttons: **Open File** and **Stage** / **Unstage**.
- [ ] **21.4.3** Switching files fades only the lines that differ.

## 21.5 Checkpoints graph
- [ ] **21.5.1** Commits with coloured branch lines (6 colours), branch and tag labels, author and time; 60 rows load at a time as you scroll.
- [ ] **21.5.2** Clicking a commit slides open its details: message, files with +/− counts and totals.
- [ ] **21.5.3** Detail buttons: **Branch from here**, **Copy id**; clicking a file opens it.
- [ ] **21.5.4** No commits: "No checkpoints yet…".

## 21.6 Branch picker
- [ ] **21.6.1** A field filters branches or names a new one ("Create branch "x"").
- [ ] **21.6.2** Enter or a click switches.
- [ ] **21.6.3** Deleting a branch means holding its bin button for 5 seconds; letting go early toasts to keep holding.

## 21.7 Remote
- [ ] **21.7.1** Fetches quietly every 5 minutes, 15 under the power saver.
- [ ] **21.7.2** A toast says when a file changed on the remote: "Pull to get it."
- [ ] **21.7.3** Status refreshes 400 ms after changes and when the window gets focus.

## 21.8 Trust question
- [ ] **21.8.1** A repository whose own settings or hooks can run programs asks once: **Trust repository** or **Not now**, listing them.
- [ ] **21.8.2** It asks again if they change; until then status and history still show.

## 21.9 Errors
- [ ] **21.9.1** Short git errors toast; long ones open a "Git said no" dialog.

## 21.10 Change marks in the editor
- [ ] **21.10.1** Green bar for added or changed lines, red notch where lines were removed.

# 22. Pull requests

## 22.1 List (in Source Control)
- [ ] **22.1.1** Rows show a status dot (Ready to merge, Has conflicts, Checking for conflicts, Draft), title, number, branches, author picture, commits and a Draft pill.
- [ ] **22.1.2** Refresh button; refreshes with the branch.
- [ ] **22.1.3** States: loading, not on a branch, sign in, sign-in expired, not on GitHub, no origin remote, rate limit with the time it ends, couldn't load (Retry), none open.
- [ ] **22.1.4** Rows work with Enter and Space.

## 22.2 Detail
- [ ] **22.2.1** Title, number, branches, **Open on GitHub**, **Approve**, **Merge**, **Close**.
- [ ] **22.2.2** Tabs with counts: Commits, Files, Comments, and Conflict when there is one.
- [ ] **22.2.3** Commits open to show their files and diffs.
- [ ] **22.2.4** File diffs have old and new line numbers; those over 400 lines start folded; a missing one links to GitHub.
- [ ] **22.2.5** Merge opens a menu: Create a merge commit, Squash and merge, Rebase and merge (disabled when the repository forbids it).
- [ ] **22.2.6** Merge is disabled with a reason during conflicts or checking; drafts have none.
- [ ] **22.2.7** If new commits arrived while reviewing, merging is refused with **Reload**.
- [ ] **22.2.8** After merging into the branch you are on, Breeze pulls it.
- [ ] **22.2.9** Close asks first.
- [ ] **22.2.10** Toasts: Merged #N, Approved #N, Closed #N.

## 22.3 Comments
- [ ] **22.3.1** Formatted comments with author and time; "No comments yet" when empty.
- [ ] **22.3.2** Box "Leave a comment (Ctrl+Enter to send)" grows with the text.
- [ ] **22.3.3** Up to 10 Markdown or text files can be attached, by button or drop; images are refused.
- [ ] **22.3.4** Attachments show as removable chips; too long a comment says so.
- [ ] **22.3.5** The draft survives switching tabs.

# 23. Resolving conflicts

## 23.1 The page
- [ ] **23.1.1** **Resolve conflicts** merges in a separate copy, so the open folder is not touched.
- [ ] **23.1.2** File tabs with a tick when resolved or the number left; a progress line counts files.
- [ ] **23.1.3** Panes: Ours (red lines), Theirs (green lines) and the editable Result, all coloured and numbered.
- [ ] **23.1.4** Ours and Theirs scroll sideways together; the changed part of a line is brighter.
- [ ] **23.1.5** Counter "Conflict 1 of 3" with previous and next.

## 23.2 Choosing
- [ ] **23.2.1** Use ours (Alt+1), Use theirs (Alt+2), Use both (Alt+3), previous/next (Alt+↑/↓), Undo (Ctrl+Z).
- [ ] **23.2.2** Lines just put in are lit for 1.6 seconds.
- [ ] **23.2.3** Clicking in a conflict in the result makes it the current one.
- [ ] **23.2.4** A file one side deleted: Keep file or Delete file. A non-text file: Keep ours, Keep theirs or Delete file.
- [ ] **23.2.5** When a file is done, a button offers the next one.

## 23.3 Duel
- [ ] **23.3.1** An agent argues for ours, then for theirs, then judges; three cards fill in one after the other with "Thinking…".
- [ ] **23.3.2** The judge's merge is a proposal: **Accept merge**, **Accept and edit** or **Reject**; nothing changes before that.
- [ ] **23.3.3** If the conflict changed meanwhile, accepting is disabled and says why.

## 23.4 Finishing
- [ ] **23.4.1** **Commit resolution** (Ctrl+Enter) commits and pushes; disabled with a count while files are left.
- [ ] **23.4.2** If the push fails: **Retry push** and **Copy resolved file**.
- [ ] **23.4.3** If nothing conflicts after all: **Push merge**.
- [ ] **23.4.4** **Cancel** throws the merge away.

# 24. Agents panel (chat)

## 24.1 Empty chat
- [ ] **24.1.1** Shows the logo and name of the agent that will answer, "X is ready"; with none found, Breeze's own animated logo and "Your agents are ready".
- [ ] **24.1.2** The animated logo is a still under reduced motion or the power saver.

## 24.2 Chats
- [ ] **24.2.1** One chat shows at a time; there is no tab row.
- [ ] **24.2.2** **New chat** does nothing if this chat is still unused.
- [ ] **24.2.3** The ⋯ menu has New chat, Rename chat, and other open chats marked "Working" or "Needs you".
- [ ] **24.2.4** The ⋯ button gets a dot when another chat is working or needs you.
- [ ] **24.2.5** A chat is first named from its first message, then the agent gives it a short title; a name you type wins.
- [ ] **24.2.6** The clock button lists earlier chats with how long ago, and **Clear chat history**. Empty: "No earlier chats yet".
- [ ] **24.2.7** 30 chats are kept, up to about 1.5 MB of text.
- [ ] **24.2.8** Opening an old chat marks its unanswered cards "Earlier session".
- [ ] **24.2.9** Chats follow a project folder that was renamed or moved.
- [ ] **24.2.10** A chat still working when the page reloads comes back and carries on live.

## 24.3 Your messages
- [ ] **24.3.1** Show attached pictures as thumbnails and files or folders as chips.
- [ ] **24.3.2** Clicking a picture shows it full size; a file chip opens it; a folder chip reveals it in the Explorer.
- [ ] **24.3.3** @agents and /skills show in blue.

## 24.4 While the agent works
- [ ] **24.4.1** A header with the agent's logo says what it is doing now ("Running ls 11s").
- [ ] **24.4.2** The word changes every 3 seconds, morphing letter by letter, with one of ten moving dot styles.
- [ ] **24.4.3** It opens into the steps so far, each with its time; open or closed is remembered.
- [ ] **24.4.4** Under the power saver words fade instead of morphing; they rest while the window is hidden.
- [ ] **24.4.5** A quiet hum plays while any agent is thinking, and a light patter while text streams in.
- [ ] **24.4.6** The Send button turns into Stop.
- [ ] **24.4.7** The chat scrolls along as text arrives.

## 24.5 Replies
- [ ] **24.5.1** Signed with the agent's name and logo.
- [ ] **24.5.2** Formatting: headings, bold, italic, strikethrough, inline code, lists and code blocks.
- [ ] **24.5.3** A code block is a card with its file name, **Copy** and **Download**.
- [ ] **24.5.4** A whole HTML page or SVG runs live in its card, with **Show the code** and **Open large**.
- [ ] **24.5.5** Steps fold into one "N steps" line; notes stay visible.
- [ ] **24.5.6** A step line shows an icon, a verb and a file chip or search text.
- [ ] **24.5.7** Pictures from the agent show with a caption; one in the project opens in the editor from its name.
- [ ] **24.5.8** Test results show on one line ("Tests node:test 40 passed · 1 failed"); it opens into the failures, each opening its file at the line.
- [ ] **24.5.9** "Edited app.ts, ran a command +12 −3 · View changes" opens a list of files with line counts; each opens.
- [ ] **24.5.10** A tick line ends the reply with time and tokens ("12s · 599 tokens").
- [ ] **24.5.11** "Stopped by you" shows after Stop; errors show a card with a hint.

## 24.6 Cards in the chat
- [ ] **24.6.1** **To-do card:** the agent's steps, ticked when done, the current one turning; stays at the bottom of the chat.
- [ ] **24.6.2** **Subagents:** listed in that card with title and latest action; a click opens the subagent's own chat with its model, state and **Back** (Esc).
- [ ] **24.6.3** **Question:** "X has a question" with options; keys 1–9 pick, a highlight glides between rows, and a box takes your own words. Several may be allowed, then **Send**.
- [ ] **24.6.4** **Command approval:** "Run this command?" with Run it, Allow all this run and a refuse button; "Let the agent use the web?" for web use.
- [ ] **24.6.5** **Plan:** the plan with **Approve & build** and a way to ask for changes.
- [ ] **24.6.6** **Follow-up:** a question at the end of a reply becomes up to 4 answer buttons; Ctrl+Enter in an empty prompt sends the first; × dismisses it.
- [ ] **24.6.7** **Usage limit reached:** a switch, on by default, continues by itself once the limit lifts, naming the time (or day).
- [ ] **24.6.8** **Sign-in required:** a sign-in button, or the command to run.
- [ ] **24.6.9** Answered cards shrink to the answer.

## 24.7 Files while it works
- [ ] **24.7.1** Files the agent touches open and type out in the editor.
- [ ] **24.7.2** Draft tabs for files that never got written close again.

## 24.8 From the Claude app
- [ ] **24.8.1** With Remote Control on, messages sent from the Claude app show in the chat as yours, and the agent answers here too.
- [ ] **24.8.2** The chat shows its claude.ai link, which opens in the browser or the Claude app.

## 24.9 Agent's cursor
- [ ] **24.9.1** In a board box's code view, the agent's arrow with its name tag, in its colours, shows where it is writing.

# 25. Prompt box (Home, Agents panel and each board box)

## 25.1 Writing
- [ ] **25.1.1** Grows with the text up to 200px, easing, then scrolls.
- [ ] **25.1.2** The hint rotates every 2 seconds: "Describe a change… e.g. fix the router".
- [ ] **25.1.3** Enter sends, Shift+Enter adds a line.
- [ ] **25.1.4** Bold, italic and struck text show styled as you type.
- [ ] **25.1.5** The unsent text is kept per folder, also after a restart.
- [ ] **25.1.6** No folder open: "Open a folder first, so the agent knows what to work on".

## 25.2 "+" menu
- [ ] **25.2.1** Attach photos or files, Mention a file or agent (@), Use a skill (/), Improve prompt.
- [ ] **25.2.2** **Improve prompt** has the agent rewrite the draft; Ctrl+Z brings the original back. Edits made meanwhile are kept.

## 25.3 "@" menu
- [ ] **25.3.1** Lists installed agents; arrows move, Enter or Tab picks, Esc closes.
- [ ] **25.3.2** Naming an agent that isn't installed shows a warning and stops the send.

## 25.4 "/" menu
- [ ] **25.4.1** Lists skills and plugin skills; with Claude also its own commands (compact, context, model, usage, code-review and more).
- [ ] **25.4.2** The description shows in a card beside the menu.

## 25.5 Attachments
- [ ] **25.5.1** By button, drop, or Ctrl+V of a picture or file, even when the box isn't focused.
- [ ] **25.5.2** Chips show a thumbnail or icon, the name and ✕; the last one folds its row away.
- [ ] **25.5.3** Attaching twice toasts "Already attached".

## 25.6 Bottom row
- [ ] **25.6.2** **Model** chip: one per agent that will answer, with model and effort; new ones slide in, a changed one morphs.
- [ ] **25.6.3** **Mic**; right-click it to choose the microphone.
- [ ] **25.6.4** **Send** arrow, or Stop.

## 25.7 Line under the box
- [ ] **25.7.1** Folder, "Local", branch, and the plan's usage as a bar with a percentage.
- [ ] **25.7.2** Clicking the usage opens a bar for every limit window with its reset time.
- [ ] **25.7.3** Hidden for agents without a plan limit.
- [ ] **25.7.4** Refreshes at start, after each run and on focus (at most every 30 seconds).

## 25.8 Voice typing
- [ ] **25.8.1** Runs on the computer; the first use asks, then downloads 1.4 GB with a percentage. A broken download goes on from where it stopped.
- [ ] **25.8.2** Click to talk; click again or Enter types it; Esc throws it away.
- [ ] **25.8.3** A live waveform replaces the model chip and the hint reads "Listening…".
- [ ] **25.8.4** While your words are written out the mic is a spinner (only the moving line), and it shows no tip until the pointer has left it. Microphone menu (right-click the mic, or Shift+F10 on it): System default and each device.
- [ ] **25.8.5** Toasts for no permission, no microphone and "Didn't catch that".
- [ ] **25.8.6** Files (said with their ending) and packages of the open project are written their own way: "agent brain dot ts" gives agentbrain.ts.

## 25.9 Sending while it works
- [ ] **25.9.1** Enter adds the message to the running task (Claude Code); other agents queue it.
- [ ] **25.9.2** Ctrl+Enter always queues.
- [ ] **25.9.3** The queue shows above the box, "Queued · sends when the agent finishes", with edit and remove on each.

# 26. Agent teams (two or more @agents in one message)

## 26.1 Planning
- [ ] **26.1.1** A line "Planning who does what" shows each agent's badge.
- [ ] **26.1.2** A "Who does what" card shows a column per agent with its task and files, and **Remove**.
- [ ] **26.1.3** Files that more than one wants have a switch to pick the owner.
- [ ] **26.1.4** **Start** or **Cancel**; with one agent left it simply runs alone.

## 26.2 Working
- [ ] **26.2.1** Each line carries its agent's badge.
- [ ] **26.2.2** If an agent edits another's file, it is put back and a card says so, with **Undo** when that failed.

## 26.3 Summary
- [ ] **26.3.1** "Team finished", "Team stopped" or "Team finished, with problems".
- [ ] **26.3.2** Lists each agent's files, the number of crossings, and changed files nobody claimed, each with **Undo** and **Keep**.
- [ ] **26.3.3** Files too large to protect are named.

# 27. Agentic tasks (long or scheduled jobs)

## 27.1 How they start
- [ ] **27.1.1** A message with several steps, a schedule ("every morning") or a trigger ("when tests fail") becomes a task; `/task` and `/chat` override that and `/stop` ends them.
- [ ] **27.1.2** Only Claude Code and Codex can run them; Breeze switches to one and says so.

## 27.2 In the chat
- [ ] **27.2.1** A plan card asks for approval, then "Step 2 of 5 · title" lines follow.
- [ ] **27.2.2** Notes for retried, failed and skipped steps, scheduled runs, pauses and completion.
- [ ] **27.2.3** A toast says when a task in another chat needs an answer.
- [ ] **27.2.4** Ctrl+Alt+Esc pauses every running task.
- [ ] **27.2.5** A tray icon shows only while a task is running or waiting.

# 28. Skills, plugins and MCP (pop-up)

## 28.1 The pop-up
- [ ] **28.1.5** Opened by **Tools** on Home and in the board's chats side bar; the page behind blurs and fades, except the window buttons.
- [ ] **28.1.1** Grows out of its button and shrinks back onto it, with the same motion as Settings; Esc, the backdrop or the X closes it. The X turns red under the pointer, as in Settings.
- [ ] **28.1.2** Tabs Skills, Plugins, MCP; the highlight stretches and flows to the new pick, as in Settings; rows rise in one after another.
- [ ] **28.1.3** Search filters the list; "Nothing matches your search."
- [ ] **28.1.4** The **Add** button appears only on the MCP tab.

## 28.2 Skills
- [ ] **28.2.1** Rows show agent logos, name, description and a Synced or Built-in tag.
- [ ] **28.2.2** Clicking opens its text with the path.
- [ ] **28.2.3** Your own can be removed by holding the bin for 5 seconds; they go to the Recycle Bin.

## 28.3 Plugins
- [ ] **28.3.1** Fold open to their skills, with an on/off switch (Synced ones are managed by the Claude account).

## 28.4 MCP
- [ ] **28.4.1** Breeze's own says "Always on"; yours can be disconnected; others show where they were set up.
- [ ] **28.4.2** **Connect MCP server:** name, then Command (with environment variables) or URL (with headers).

# 29. Collaborative sessions

## 29.1 People side-bar view
- [ ] **29.1.1** Not in one: **Share this folder** and **Join with a link**.
- [ ] **29.1.2** In one: "Live · N people", the invite link with copy, each person with picture and role (Host, Can edit, Read-only), remove buttons for the host, and **End session** or **Leave session**.

## 29.2 Status bar
- [ ] **29.2.1** Reads Share, Sharing, "3 in session" or "Joining…".
- [ ] **29.2.2** During a session a click copies the link again (host) or shows the shared files (guest).

## 29.3 Joining
- [ ] **29.3.1** Sharing copies the link by itself.
- [ ] **29.3.2** Someone asking to join shows a corner card: Deny, Allow (read-only) or Allow (edit).
- [ ] **29.3.3** A breeze:// link opens the app and joins.

## 29.4 Working together
- [ ] **29.4.1** Others' cursors and selections show in their colour with a name flag for 2 seconds after moving.
- [ ] **29.4.2** A guest's Explorer shows the host's files; shared files open as their own tabs.
- [ ] **29.4.3** Guests who can edit can make files and folders; Ctrl+S saves on the host.
- [ ] **29.4.4** Read-only guests get "You can only read in this session".
- [ ] **29.4.5** Undo history is cleared when someone else edits the file.
- [ ] **29.4.6** Toasts: host away or back, denied, removed, ended, connection lost, file too big.

# 30. Agent Board

## 30.1 The page
- [ ] **30.1.1** A full page of its own with up to 8 chat boxes that work at the same time.
- [ ] **30.1.2** Opens from the activity bar, Home's open chats, the status bar pill or Ctrl+Shift+B.
- [ ] **30.1.3** No activity bar: the title bar has Home (the logo), search, What's new, Update, **Open the editor** and **Settings**. Without a project it opens in "No Folder", which hides the editor button.
- [ ] **30.1.5** The editor's activity bar button shows four boxes and the default agent's logo.
- [ ] **30.1.6** Boxes keep working when you leave; a status bar pill reads "Agent board — 2 working · Open".
- [ ] **30.1.7** Boxes, order, chats, models and panels are saved per folder and come back.

## 30.2 Layout
- [ ] **30.2.1** 1 box fills the page; 2 sit side by side; 3 are one tall plus two stacked; 4 are two by two; 5–8 are two rows.
- [ ] **30.2.2** Under 340px per box they go two to a row and the page scrolls.
- [ ] **30.2.3** Drag the gap between boxes to share room (least 260 × 160px); double-click evens it out. Sizes are kept per number of boxes.
- [ ] **30.2.4** Adding, closing and moving boxes morphs each from its old place to its new one.
- [ ] **30.2.5** Double-clicking a box's header fills the page with it; Esc brings the others back.

## 30.3 Empty spot
- [ ] **30.3.1** "Pick an agent or drop a chat here"; a click or Enter lists agents.
- [ ] **30.3.2** While a chat is dragged it reads "Drop here to add it · The boxes make room for it".

## 30.4 A box
- [ ] **30.4.1** Header: agent logo and name with its number, status in a word (Working, Needs you, Waiting, Done, Failed; nothing when idle), and the context used ("12% · 24k / 1M", amber from 80%).
- [ ] **30.4.2** Antigravity shows no context.
- [ ] **30.4.3** "N files" button lists the files this box owns, each with Open and Release.
- [ ] **30.4.4** Header buttons: code, terminal, browser preview, whiteboard, close.
- [ ] **30.4.5** A new chat greets you beside the agent's large logo, with the prompt in the middle; the greeting changes every 10 seconds.
- [ ] **30.4.6** The first message glides the prompt to the bottom.
- [ ] **30.4.7** Clicking empty water in a new chat sends out a ring of ASCII characters that bounces off text and the prompt (not under reduced motion or power saver).
- [ ] **30.4.8** Each box has its own model and effort; choosing another agent's model swaps the agent but keeps the chat.
- [ ] **30.4.9** @tagging another agent makes it answer in this box under its own logo, one after another.
- [ ] **30.4.10** Closing a working box leaves it running in the background, with a toast.
- [ ] **30.4.11** The folder chip offers Choose folder… and Create folder….
- [ ] **30.4.12** An agent can move its chat to another folder, which then opens.
- [ ] **30.4.13** Dropping onto a working box shakes it: "X is still working".

## 30.5 Side panel of a box
- [ ] **30.5.1** Shows one of: the file being edited, a terminal, the browser, or the whiteboard.
- [ ] **30.5.2** The code view follows the agent: new files type in, changed lines are marked; its head has **Open in Breeze Code** and close.
- [ ] **30.5.3** Drag its edge to widen it; double-click for the default.
- [ ] **30.5.4** Settings can turn the code view off for all boxes.
- [ ] **30.5.5** With one chat alone on the board, its edits are shown in the full editor, and the board comes back 1.6 seconds after the last change.

## 30.6 Chats side bar
- [ ] **30.6.1** **New chat** and **Search**, then chats grouped by folder, this folder first, newest first. Only folders on the Recent list are shown.
- [ ] **30.6.2** Also lists Claude Code's and Codex's own chats found on this computer.
- [ ] **30.6.3** Agent logo first. Row marks: working spinner, blue dot for finished unseen, flashing dot when it needs you, pin.
- [ ] **30.6.4** A click opens the chat alone on the board; dragging it places it beside others, left or right half of a box.
- [ ] **30.6.5** New chat can be dragged the same way.
- [ ] **30.6.6** Right-click a chat: Open chat, Pin or Unpin Chat, Rename chat, Delete chat. Double-click renames.
- [ ] **30.6.7** Right-click a folder: Second brain, Delete all chats (asks first).
- [ ] **30.6.8** Deleting an agent's own log chat only hides it here.
- [ ] **30.6.9** Folders fold with a chevron, remembered.
- [ ] **30.6.10** Deleted folders are left out; renamed ones are followed.
- [ ] **30.6.11** Width 180–420px by dragging, double-click for 284; a button hides it.
- [ ] **30.6.12** **Tools** (Skills, Plugins, MCP) and **Second brain** at the bottom.

## 30.7 File ownership and relays
- [ ] **30.7.1** The first box to touch a file owns it; another box's edit is put back and the owner is asked.
- [ ] **30.7.2** Cards show "Asked X", "From X", "Reply from X", with Waiting, Working on it, Answered, Stopped or Dropped.
- [ ] **30.7.3** With Auto-relay off, or after too many rounds between two boxes, **Send** or **Drop** is asked.
- [ ] **30.7.4** Emptied or stopped boxes tell whoever was waiting.

## 30.8 Limits
- [ ] **30.8.1** 8 boxes on the page: "The board is full: empty a box first".
- [ ] **30.8.2** 24 working chats in total.

# 31. Browser in a board box

## 31.1 Bar
- [ ] **31.1.1** Tabs with icon, title and close, plus New tab.
- [ ] **31.1.2** Back, Forward, Reload (spins while loading), address field, Marker, Inspect on Hover, Open in your browser, Fullscreen.
- [ ] **31.1.3** The address field takes a project page, a web address, or words to search the web.

## 31.2 New tab
- [ ] **31.2.1** "Open a page" with a search field and the project's .html files; arrows and Enter pick.
- [ ] **31.2.2** Messages for no folder, no pages and no match.

## 31.3 Pages and sites
- [ ] **31.3.1** Project pages live-reload and can be inspected and edited as in Preview.
- [ ] **31.3.2** Sites out of sight for 5 minutes are unloaded and load again when shown, unless playing sound.

## 31.4 Marker
- [ ] **31.4.1** Tools: Marker, Eraser, Colour, Brush size (3 sizes), Undo last stroke, Clear drawing.
- [ ] **31.4.2** Drawings scroll with the page and go when you leave it; the agent sees them in its screenshots.

## 31.5 The agent in the browser
- [ ] **31.5.1** Agents can click, type and draw; their pointer shows with a name, rings on a click and fades after 4 seconds.

# 32. Whiteboard (per project, in a board box)

## 32.1 Tools and keys
- [ ] **32.1.1** Select V, Pan H, Pen P, Highlighter M, Eraser E, Line L, Arrow A, Rectangle R, Ellipse O, Diamond D, Text T, Sticky note N.
- [ ] **32.1.2** Add a picture by button, paste or drop.
- [ ] **32.1.3** Line colour, fill colour, fill on/off, line width (3).
- [ ] **32.1.4** Undo, Redo, Duplicate (Ctrl+D), Bring to front, Send to back, Delete.
- [ ] **32.1.5** Zoom out, percentage (fits everything), zoom in, grid on/off, Save as a picture, Clear the board ("Undo brings it back").

## 32.2 Mouse and keys
- [ ] **32.2.1** Drag selects with a box; Shift adds or removes; drag the handle to resize.
- [ ] **32.2.2** Double-click edits the text of a shape, note or text.
- [ ] **32.2.3** Wheel pans; Ctrl+wheel zooms.
- [ ] **32.2.4** Arrow keys nudge by 1, with Shift by 10.
- [ ] **32.2.5** 60 undo steps; saved by itself.
- [ ] **32.2.6** Agents can look at the board and draw on it.

# 33. Second brain (a folder's memory)

## 33.1 Opening
- [ ] **33.1.1** From the board's side bar or a folder's right-click menu; boxes keep running underneath.
- [ ] **33.1.2** Title, folder and number of memories; **Summarize chats** and close.

## 33.2 Graph
- [ ] **33.2.1** Each dot is a memory; lines join related ones; files are hubs; unlinked ones sit on an outer ring.
- [ ] **33.2.2** Drag dots, drag the background, scroll to zoom, double-click empty space to fit.
- [ ] **33.2.3** Hover rings a dot and shows a card; resting 1 second lights its links.
- [ ] **33.2.4** Names appear as you zoom in and never overlap.
- [ ] **33.2.5** A click opens a side panel: text, linked memories to hop to, **Focus** / Show all, **Copy**, **Forget**.

## 33.3 List
- [ ] **33.3.1** The same memories as text, by kind, newest first.
- [ ] **33.3.2** Switching makes the dots fly to the rows and back.

## 33.4 Filtering
- [ ] **33.4.1** Search lights matches and dims the rest, with a count; Enter opens the best one.
- [ ] **33.4.2** Switches with counts for Decisions, Tasks, Facts and Files.
- [ ] **33.4.3** Keys: / search, F fit, + and − zoom, Esc clears, closes the card, then closes the page.

## 33.5 Filling it
- [ ] **33.5.1** Grows by itself each time a chat reply ends; deleting a chat forgets what only it said.
- [ ] **33.5.2** Summarize asks first with an estimate of tokens, then shows "Summarizing 2 of 5…".
- [ ] **33.5.3** Empty text: "Nothing remembered yet".

# 34. Terminal (bottom panel)

## 34.1 Panel
- [ ] **34.1.1** Tabs **Terminal** and **Ports** (with a count); clicking the header folds or opens the panel.
- [ ] **34.1.2** Buttons: New Terminal, Clear, Stop running command, and ⋯.
- [ ] **34.1.3** The ⋯ menu: Panel Below the Editor, Side Bar Beside the Editor, Pop out Terminal, Toggle Terminal.
- [ ] **34.1.4** The popped-out window has the same buttons and a small menu to bring it back.

## 34.2 Terminal list
- [ ] **34.2.1** From two terminals on, a list beside the output shows each with an icon, name and close button; with one it is hidden.
- [ ] **34.2.2** Names: Terminal, Terminal 2…, reusing freed numbers.
- [ ] **34.2.3** New ones grow in and closed ones fold away, their output fading out.
- [ ] **34.2.4** Moving the terminal closes blank ones left behind.

## 34.3 Typing
- [ ] **34.3.1** A PowerShell prompt ("PS C:\folder>") on Windows, "/folder $" elsewhere.
- [ ] **34.3.2** The command is coloured as you type.
- [ ] **34.3.3** Up and Down go through history, kept after a restart.
- [ ] **34.3.4** A grey hint completes from history and known commands; Right arrow or Tab takes it.
- [ ] **34.3.5** Tab completes files, folders, commands, git words and npm scripts; several matches list.
- [ ] **34.3.6** Ctrl+C stops the program, or copies a selection.
- [ ] **34.3.7** While a program runs, typing goes to it as input.
- [ ] **34.3.8** Clicking the panel focuses the prompt.

## 34.4 Output
- [ ] **34.4.1** Program colours are kept; plain output gets errors, warnings, successes and web addresses coloured.
- [ ] **34.4.2** Web addresses open in the browser.
- [ ] **34.4.3** File and line references open the file at that spot (C, C++, C#, Python, Rust, Java and similar).
- [ ] **34.4.4** Git summaries colour names by file type with green and red bars.
- [ ] **34.4.5** A circle by each command shows how it ended.
- [ ] **34.4.6** Ends with "✓ process completed (exit code 0)" or "✕ process failed with exit code N".
- [ ] **34.4.7** Keeps the last 3,000 pieces or 1 million characters.

## 34.5 Running a file
- [ ] **34.5.1** F5 or **Run** saves the file, opens the terminal and runs it; about 30 languages.
- [ ] **34.5.2** Cargo projects run from their own folder.
- [ ] **34.5.3** Errors are underlined in the open files until the next run.
- [ ] **34.5.4** A still-running command blocks it with a toast.
- [ ] **34.5.5** Super Error Alert (setting): red glowing corners and a 3-second siren on failure.

## 34.6 Terminal window
- [ ] **34.6.1** A separate window with its own title bar, theme and font of the main one.
- [ ] **34.6.2** Opens with facts about this PC.
- [ ] **34.6.3** Same prompt, history, colours and Ctrl+C; Ctrl+L clears.

## 34.7 Terminal in a board box
- [ ] **34.7.1** Its own folder, history, Stop and Clear.

# 35. Debugger

## 35.1 The page
- [ ] **35.1.1** Opens with Ctrl+Shift+D or from the activity bar; leaving it keeps the session.
- [ ] **35.1.2** A status bar pill reads "Debugging app.py — paused · Open".
- [ ] **35.1.3** Supports Python, JavaScript, TypeScript, C, C++, C#, Rust, Go and Java.
- [ ] **35.1.4** All columns and the bottom panel can be resized and are remembered.

## 35.2 Toolbar
- [ ] **35.2.1** Start or Continue (F5), Pause (F6), Step Over, Step Into, Step Out, Restart, Stop; each tooltip shows its key.
- [ ] **35.2.2** Continue and Pause share one place.

## 35.3 Source (middle)
- [ ] **35.3.1** Read-only copy of the file with its name, folder and "Read only".
- [ ] **35.3.2** The paused line has an arrow; the picked frame's line is lit.
- [ ] **35.3.3** Clicking a line number adds a breakpoint; F9 does it for the caret's line.
- [ ] **35.3.4** Hovering a name while paused shows its value after 0.3 seconds.
- [ ] **35.3.5** Right-click: Run to Here and breakpoint actions.

## 35.4 Note above the source
- [ ] **35.4.1** Not running, finished (with exit code), starting, running, paused on an exception, paused outside your code.
- [ ] **35.4.2** Failed starts offer the fix: Install debugpy, Install Delve, Download netcoredbg, Get GCC and GDB, Get a JDK, Get Node.js, Get Python, Get Go, plus **Try again**.
- [ ] **35.4.3** Installs run in the terminal and debugging then starts by itself.

## 35.5 Call stack
- [ ] **35.5.1** Frames with file and line; clicking one shows its code and variables. Frames outside the project are dimmed.

## 35.6 Breakpoints
- [ ] **35.6.1** List with a checkbox, place and any condition; click goes there, Delete removes.
- [ ] **35.6.2** Dots look different when conditional, a logpoint, off, or not accepted yet.
- [ ] **35.6.3** Menu: Add Breakpoint, Add Conditional Breakpoint, Add Logpoint, Edit Condition, Edit Hit Count, Edit Log Message, Turn On/Off, Remove.
- [ ] **35.6.4** Each extra opens a small dialog with examples and checks the hit count.
- [ ] **35.6.5** Remove all asks first.
- [ ] **35.6.6** Two switches: pause on uncaught exceptions (on by default), pause on all.
- [ ] **35.6.7** Breakpoints move with their lines and are kept per folder.

## 35.7 Variables and Watch
- [ ] **35.7.1** Trees that open to show contents; changed values are marked.
- [ ] **35.7.2** Double-click or F2 changes a value; Enter saves, Esc cancels, errors show under the row.
- [ ] **35.7.3** Watch takes expressions with +, edits on double-click and removes with ×.
- [ ] **35.7.4** Values dim while the program runs.
- [ ] **35.7.5** Arrow keys, Enter and Delete work in the trees.

## 35.8 Bottom tabs
- [ ] **35.8.1** **Output:** the program's text with an input line; keeps 5,000 lines.
- [ ] **35.8.2** **Debug Console:** evaluates expressions in the picked frame; ↑ ↓ for earlier ones.
- [ ] **35.8.3** A tab not in front gets a dot when something arrives.
- [ ] **35.8.4** Both follow new lines only while scrolled to the bottom.

# 36. Desktop app behavior

## 36.1 Window
- [ ] **36.1.1** One window only; opening Breeze again brings the running one forward.
- [ ] **36.1.2** Smallest size 900 × 600; terminal windows 420 × 240.
- [ ] **36.1.3** The app draws its own title bar and window buttons; macOS keeps its traffic lights.
- [ ] **36.1.4** The maximize icon switches however the window was maximized.
- [ ] **36.1.5** Links open in your browser, never inside the app.
- [ ] **36.1.6** Dropping a file on the window never navigates away from the app.
- [ ] **36.1.7** Closing the main window closes terminal windows too.

## 36.2 Opening from outside
- [ ] **36.2.1** Explorer's right-click has "Open with Breeze Code" on files, folders and empty space in a folder.
- [ ] **36.2.2** A file opened alone shows only the open files in the tree, not its whole folder.
- [ ] **36.2.3** With unsaved files, switching folders this way asks first.
- [ ] **36.2.4** breeze:// links open the app.

## 36.3 Closing while something runs
- [ ] **36.3.1** If a chat is working, closing hides the window to the tray with a notification, and Breeze quits when the chat is done.
- [ ] **36.3.2** If tasks are running or scheduled, it stays in the tray: "Breeze is still running".

## 36.4 Tray icon
- [ ] **36.4.1** Shown only when needed.
- [ ] **36.4.2** Menu: Open Breeze, running tasks each with Pause and Cancel, Stop all tasks, Quit Breeze, and a line for chats still working.
- [ ] **36.4.3** Its tooltip counts the running tasks.

## 36.5 Notifications
- [ ] **36.5.1** For tasks, only when the window isn't in front.

## 36.6 Updates
- [ ] **36.6.1** Checked at every launch and downloaded by itself, with progress on the taskbar button.
- [ ] **36.6.2** Restarts into the new version after 30 idle seconds, only with no unsaved files, running agent, terminal command or debugging; otherwise it installs on close.
- [ ] **36.6.3** A failed download you started shows "Update failed" with Open releases page; automatic ones fail silently.
- [ ] **36.6.4** On macOS the title bar button opens the releases page.

## 36.7 When something goes wrong
- [ ] **36.7.1** A frozen page asks after 10 seconds: Wait or Reload window.
- [ ] **36.7.2** A crashed page comes back by itself, with running chats still going.

## 36.8 File limits
- [ ] **36.8.1** Text files up to 50 MB open in the normal editor; past 5 MB without colours.
- [ ] **36.8.2** The Explorer lists up to 10,000 files; search shows up to 500 results.
- [ ] **36.8.3** Folders like node_modules, .git, dist and build are left out.

## 36.9 Safety
- [ ] **36.9.1** Agents can't read .env files or the .git folder; .env.example is allowed.
- [ ] **36.9.2** File actions can't reach outside the open folder, also not through links.
- [ ] **36.9.3** Safe commands (checks, builds, reading git) run without asking; others ask, depending on the access level.
- [ ] **36.9.4** Keys are stored encrypted by the system.

# 37. Sounds

## 37.1 Controls
- [ ] **37.1.1** All sounds are made live, none are files; on by default at volume 25.
- [ ] **37.1.2** Nothing plays during start-up.
- [ ] **37.1.3** Different sounds for buttons, menu items, switches, rows, choosing, closing, deleting, copying, dropping, sliders and disabled controls.
- [ ] **37.1.4** Hovering buttons and rows gives a faint tick, only when the pointer itself moved.
- [ ] **37.1.5** Typing ticks, with separate ones for Enter and Backspace.
- [ ] **37.1.6** Dragging a panel edge clicks in steps.
- [ ] **37.1.7** Sounds lean left or right with where you clicked.

## 37.2 Events
- [ ] **37.2.1** Message sent, agent thinking (hum), text streaming, reply finished, tool step, success, build started.
- [ ] **37.2.2** The effort slider hums higher with more effort; Fast mode, ultracode and persistent mode have their own.
- [ ] **37.2.3** The Super Error Alert siren plays even with sounds muted, unless the volume is 0.

# 38. Greetings and holidays

## 38.1 Greetings
- [ ] **38.1.1** Home's line depends on the time of day, some on the weekday, some include the clock, which stays current.
- [ ] **38.1.2** Special dates replace them.
- [ ] **38.1.3** At launch the title's letters rise in one by one and the line follows word by word.
- [ ] **38.1.4** New board chats use their own list, changing every 10 seconds.

## 38.2 Holidays
- [ ] **38.2.1** New Year, Valentine's, April Fools, Halloween and Christmas change the sky's colours at launch and on Home.
- [ ] **38.2.2** New Year adds fireworks on Home.

# 39. Look and motion

## 39.1 Themes
- [ ] **39.1.1** Dark (default), High contrast and Light.
- [ ] **39.1.2** Backdrops: none, Glass (see-through window) and Custom background (your picture, up to 40 MB).
- [ ] **39.1.3** Glass isn't offered on Linux.

## 39.2 Colours
- [ ] **39.2.1** Dark: page #191d25, surfaces #1f232b, #262a32, #2e323b, text #f4f5f7, secondary #a9aeb7.
- [ ] **39.2.2** High contrast: page #000, surfaces #080b12, #0f131b, #181d24.
- [ ] **39.2.3** Light: page #ffffff, surfaces #f9fafc, #f0f2f6, #e9ebef, text #171b23.
- [ ] **39.2.4** Accent blue: #005eff in every theme.
- [ ] **39.2.5** Signature "sky": a light blue to deep blue to violet gradient, the same in every theme.
- [ ] **39.2.6** Green for success, amber for warning, red for error; agents and sites have their own tints.

## 39.3 Type
- [ ] **39.3.1** Unbounded for headlines, Instrument Sans for the interface, Google Sans Code for code.
- [ ] **39.3.2** Other code fonts: JetBrains Mono, Fira Code, Cascadia Code, Geist Mono, Source Code Pro.
- [ ] **39.3.3** Most text is 11 to 13px; 12px is the most common.

## 39.4 Shape and edges
- [ ] **39.4.1** Corner radii: mostly 6 and 8px, then 4, 10 and 12px.
- [ ] **39.4.2** Prompt boxes, board boxes, cards, menus, toasts and fields share one thin edge and a soft wide shadow; focus darkens the edge on fields.
- [ ] **39.4.3** No scrollbars anywhere; the editor has its own thin sliders.

## 39.5 Motion
- [ ] **39.5.1** Screens cross-fade or morph when switching.
- [ ] **39.5.2** Menus grow from their button and shrink back into it.
- [ ] **39.5.3** Dialogs grow in; toasts slide in and out.
- [ ] **39.5.4** Lists rise in row by row; new rows grow, removed ones fold.
- [ ] **39.5.5** Tabs, chips and boxes slide to new places instead of jumping.
- [ ] **39.5.6** Highlights glide between items.
- [ ] **39.5.7** Text that changes morphs letter by letter.
- [ ] **39.5.8** Icons move: hop, nudge, pulse, spin, tilt or turn.

## 39.6 Less motion
- [ ] **39.6.1** **Power saver** (on battery or weak hardware, or by setting): looping decoration plays once, big slides finish at once, letter morphs become fades.
- [ ] **39.6.2** The system's "reduce motion" choice only counts while the power saver is on.

## 39.7 Small windows
- [ ] **39.7.1** The layout adapts below about 1000, 980, 900 and 620px wide, and below 640px high.

# 40. Reference: every command

## 40.1 Menu commands
- [ ] **40.1.1** Home
- [ ] **40.1.2** New File (Ctrl+N)
- [ ] **40.1.3** New Folder
- [ ] **40.1.4** Open File (Ctrl+K)
- [ ] **40.1.5** Open Folder (Ctrl+O)
- [ ] **40.1.6** Open Recent
- [ ] **40.1.7** Share Session
- [ ] **40.1.8** Join Session…
- [ ] **40.1.9** Session Panel
- [ ] **40.1.10** End Session
- [ ] **40.1.11** Leave Session
- [ ] **40.1.12** Save (Ctrl+S)
- [ ] **40.1.13** Save All (Ctrl+Alt+S)
- [ ] **40.1.14** Close Editor (Ctrl+W)
- [ ] **40.1.15** Close Folder
- [ ] **40.1.16** Exit
- [ ] **40.1.17** Undo (Ctrl+Z)
- [ ] **40.1.18** Redo (Ctrl+Y)
- [ ] **40.1.19** Cut (Ctrl+X)
- [ ] **40.1.20** Copy (Ctrl+C)
- [ ] **40.1.21** Paste (Ctrl+V)
- [ ] **40.1.22** Find (Ctrl+F)
- [ ] **40.1.23** Replace (Ctrl+H)
- [ ] **40.1.24** Find in Files (Ctrl+Shift+F)
- [ ] **40.1.25** Toggle Line Comment (Ctrl+/)
- [ ] **40.1.26** Select All (Ctrl+A)
- [ ] **40.1.27** Select Line (Ctrl+L)
- [ ] **40.1.28** Copy Line Down (Shift+Alt+Down)
- [ ] **40.1.29** Move Line Up (Alt+Up)
- [ ] **40.1.30** Move Line Down (Alt+Down)
- [ ] **40.1.31** Add Next Occurrence (Ctrl+D)
- [ ] **40.1.32** Select All Occurrences (Ctrl+Shift+L)
- [ ] **40.1.33** Add Cursor Above (Ctrl+Alt+Up)
- [ ] **40.1.34** Add Cursor Below (Ctrl+Alt+Down)
- [ ] **40.1.35** Command Palette… (Ctrl+Shift+P)
- [ ] **40.1.36** Explorer (Ctrl+Shift+E)
- [ ] **40.1.37** Search (Ctrl+Shift+F)
- [ ] **40.1.38** Checkpoints (Ctrl+Shift+G)
- [ ] **40.1.39** Agent Board (Ctrl+Shift+B)
- [ ] **40.1.40** Primary Side Bar (Ctrl+B)
- [ ] **40.1.41** Agents Panel (Ctrl+Alt+B)
- [ ] **40.1.42** Terminal (Ctrl+`)
- [ ] **40.1.43** Preview
- [ ] **40.1.44** Notebook View
- [ ] **40.1.45** Document View
- [ ] **40.1.46** Minimap
- [ ] **40.1.47** Split Editor Right (Ctrl+\\)
- [ ] **40.1.48** Reset Layout
- [ ] **40.1.49** Reload Window (Ctrl+R)
- [ ] **40.1.50** Toggle Developer Tools (Ctrl+Shift+I)
- [ ] **40.1.51** Back (Alt+Left)
- [ ] **40.1.52** Forward (Alt+Right)
- [ ] **40.1.53** Go to File (Ctrl+P)
- [ ] **40.1.54** Go to Line (Ctrl+G)
- [ ] **40.1.55** Next Problem (F8)
- [ ] **40.1.56** Go to Definition (F12)
- [ ] **40.1.57** Find References (Shift+F12)
- [ ] **40.1.58** Rename Symbol (F2)
- [ ] **40.1.59** Refactor… (Ctrl+Shift+R)
- [ ] **40.1.60** Organize Imports (Shift+Alt+O)
- [ ] **40.1.61** Toggle Mark (Ctrl+Alt+K)
- [ ] **40.1.62** Next Mark (Ctrl+Alt+L)
- [ ] **40.1.63** Previous Mark (Ctrl+Alt+J)
- [ ] **40.1.64** Clear Marks in File
- [ ] **40.1.65** Next Editor (Ctrl+Tab)
- [ ] **40.1.66** Previous Editor (Ctrl+Shift+Tab)
- [ ] **40.1.67** Run File
- [ ] **40.1.68** Start Preview / Run File (F5)
- [ ] **40.1.69** Reload Preview (Ctrl+F5)
- [ ] **40.1.70** Stop Preview (Shift+F5)
- [ ] **40.1.71** Start Debugging (Ctrl+Shift+D)
- [ ] **40.1.72** Open Debug View
- [ ] **40.1.73** Continue
- [ ] **40.1.74** Pause (F6)
- [ ] **40.1.75** Step Over (F10)
- [ ] **40.1.76** Step Into (F11)
- [ ] **40.1.77** Step Out (Shift+F11)
- [ ] **40.1.78** Restart Debugging (Ctrl+Shift+F5)
- [ ] **40.1.79** Stop Debugging
- [ ] **40.1.80** Toggle Breakpoint (F9)
- [ ] **40.1.81** Toggle Live Share
- [ ] **40.1.82** New Terminal (Ctrl+Shift+`)
- [ ] **40.1.83** New Terminal Window
- [ ] **40.1.84** New SSH Terminal
- [ ] **40.1.85** Forward a Port
- [ ] **40.1.86** Toggle Terminal (Ctrl+`)
- [ ] **40.1.87** Clear Terminal
- [ ] **40.1.88** Stop Running Command
- [ ] **40.1.89** Settings (Ctrl+,)
- [ ] **40.1.90** Keyboard Shortcuts
- [ ] **40.1.92** Show All Commands (F1)
- [ ] **40.1.93** Run Setup Again
- [ ] **40.1.94** Memory Usage
- [ ] **40.1.96** Sound Effects
- [ ] **40.1.97** Breeze Code
- [ ] **40.1.98** Agent Board
- [ ] **40.1.99** Sign In
- [ ] **40.1.100** Sign Out

# 41. Reference: toast messages

## 41.1 agentmode
- [ ] **41.1.1** An agentic task needs your answer in the Agents panel
- [ ] **41.1.2** Paused …
- [ ] **41.1.3** No task was running

## 41.2 agents
- [ ] **41.2.1** Couldn’t copy to the clipboard

## 41.3 aicomplete
- [ ] **41.3.1** Signed in to GitHub Copilot${a.user ?
- [ ] **41.3.2** : ''}. Code suggestions now come from its fast server.
- [ ] **41.3.3** Couldn’t start the GitHub sign-in: …
- [ ] **41.3.4** GitHub didn’t give a sign-in code. Try again.
- [ ] **41.3.5** Code … copied. Paste it on the GitHub page that opened to sign in to Copilot.
- [ ] **41.3.6** No AI agent is installed for code suggestions
- [ ] **41.3.7** … isn’t available for …. Pick another model in Settings → Agents → Suggestions.
- [ ] **41.3.8** … couldn’t suggest code: …

## 41.4 bigfile
- [ ] **41.4.1** This file isn't valid UTF-8, so it can't be edited here
- [ ] **41.4.2** Restored unsaved edits to …
- [ ] **41.4.3** Couldn't save …: …
- [ ] **41.4.4** Couldn't reload …: …
- [ ] **41.4.5** Replaced … …
- [ ] **41.4.6** No results
- [ ] **41.4.7** Unsaved edits to … could not be restored
- [ ] **41.4.8** Save … before moving it

## 41.5 board
- [ ] **41.5.1** … … in …
- [ ] **41.5.2** No agents found. Install one from Settings.
- [ ] **41.5.3** … is still working
- [ ] **41.5.4** … will use …${boxAgent(box) && hasEffort(boxAgent(box)!) ?
- [ ] **41.5.5** … will use …
- [ ] **41.5.6** Open a folder first, so the agents know what to work on
- [ ] **41.5.7** … keeps working in the background. Click its chat to open it again.
- [ ] **41.5.8** That chat could not be read
- [ ] **41.5.9** The board is full: empty a box first (… at most)
- [ ] **41.5.10** No agent is installed to carry on this chat
- [ ] **41.5.11** Chat removed from this list
- [ ] **41.5.12** Chat deleted
- [ ] **41.5.13** No chats to delete
- [ ] **41.5.14** … deleted
- [ ] **41.5.15** The chat couldn't be moved to …
- [ ] **41.5.16** … moved to …

## 41.6 boxbrowser
- [ ] **41.6.1** No page named … in this project

## 41.7 brain
- [ ] **41.7.1** Open a folder first
- [ ] **41.7.2** Nothing new to summarize since last time
- [ ] **41.7.3** No chats in this folder yet
- [ ] **41.7.4** Set up an agent first: none is available to summarize
- [ ] **41.7.5** Added … … to the second brain
- [ ] **41.7.6** Nothing new worth remembering
- [ ] **41.7.7** Couldn't summarize: …

## 41.8 buffers
- [ ] **41.8.1** Couldn't open …: …

## 41.9 collab
- [ ] **41.9.1** Open a folder to share it
- [ ] **41.9.2** Couldn't copy the invite link
- [ ] **41.9.3** Waiting for the host to let you in
- [ ] **41.9.4** Session ended
- [ ] **41.9.5** You left the session
- [ ] **41.9.6** You can only read in this session
- [ ] **41.9.7** … already exists
- [ ] **41.9.8** This file can't be opened in a session
- [ ] **41.9.9** Invite link copied
- [ ] **41.9.10** You're in. Every file you open is the shared one
- [ ] **41.9.11** … grew too big to share, so it closed
- [ ] **41.9.12** The host disconnected. Your edits will reach them when they're back
- [ ] **41.9.13** The host is back
- [ ] **41.9.14** The host didn't let you in
- [ ] **41.9.15** The host removed you from the session
- [ ] **41.9.16** The session ended
- [ ] **41.9.17** The session stopped: …

## 41.10 commands
- [ ] **41.10.1** Preview stopped
- [ ] **41.10.2** Live Share opened at …
- [ ] **41.10.3** Live Share turned off
- [ ] **41.10.4** Nothing is running
- [ ] **41.10.5** Memory usage is shown in the desktop app
- [ ] **41.10.6** Measuring memory…
- [ ] **41.10.7** No recent folders yet

## 41.11 composerui
- [ ] **41.11.2** Voice typing is ready. Click the mic and talk.
- [ ] **41.11.3** No microphone found.
- [ ] **41.11.4** Didn’t catch that. Try again a little closer to the mic.
- [ ] **41.11.5** … is wrapping up, so your message is queued as the next one
- [ ] **41.11.6** … can’t take a message mid-task, so it’s queued for when it finishes

## 41.12 conflicts
- [ ] **41.12.1** Conflicts resolved and pushed
- [ ] **41.12.2** File copied

## 41.13 debug
- [ ] **41.13.1** Save the file first to set a breakpoint.
- [ ] **41.13.2** Breeze can debug … files
- [ ] **41.13.3** Paused at … line …. Click Debugging in the status bar to see it.

## 41.14 debugview
- [ ] **41.14.1** netcoredbg didn't download: …
- [ ] **41.14.2** netcoredbg is ready
- [ ] **41.14.3** Open the terminal first
- [ ] **41.14.4** The terminal is busy. Stop what is running there, then try again.
- [ ] **41.14.5** This frame is outside your project, so there's no code to show

## 41.15 discord
- [ ] **41.15.1** Showing on Discord as …
- [ ] **41.15.2** Discord presence on

## 41.16 docview
- [ ] **41.16.1** Open a Word, PowerPoint, Excel, PDF or SVG file first

## 41.17 drop
- [ ] **41.17.1** Undid rearrange · …
- [ ] **41.17.2** Undid move · …
- [ ] **41.17.3** Undid import · …
- [ ] **41.17.4** Couldn't restore …: …
- [ ] **41.17.5** Restored …
- [ ] **41.17.6** Undid layout
- [ ] **41.17.7** Restored attachment · …
- [ ] **41.17.8** Redid rearrange · …
- [ ] **41.17.9** Redid move · …
- [ ] **41.17.10** Redid import · …
- [ ] **41.17.11** Cannot redo file import after items were moved to …
- [ ] **41.17.12** Moved … to the …
- [ ] **41.17.13** Redid layout
- [ ] **41.17.14** Removed · …
- [ ] **41.17.15** Moved to end · …
- [ ] **41.17.16** Moved … into …
- [ ] **41.17.17** Reordered · …
- [ ] **41.17.18** Moved … to …
- [ ] **41.17.19** Added ……

## 41.18 editor
- [ ] **41.18.1** No marks yet. Click the dot before a line number to add one.
- [ ] **41.18.2** Open a text file to split the editor
- [ ] **41.18.3** No problems in this file
- [ ] **41.18.4** No comment syntax for this file type
- [ ] **41.18.5** Open a file first

## 41.19 explain
- [ ] **41.19.1** Select some code to ask about

## 41.20 explorer
- [ ] **41.20.1** Path copied
- [ ] **41.20.2** Names cannot contain slashes
- [ ] **41.20.3** Moved … to the … · Ctrl+Z to undo
- [ ] **41.20.4** A folder can't be pasted inside itself
- [ ] **41.20.5** … is already in .gitignore
- [ ] **41.20.6** Added … to .gitignore and stopped tracking it
- [ ] **41.20.7** Added … to .gitignore
- [ ] **41.20.8** There is no .gitignore here
- [ ] **41.20.9** … is ignored by a pattern, not a line of its own. Edit .gitignore to change it
- [ ] **41.20.10** Removed … from .gitignore
- [ ] **41.20.11** This folder is not a git repository
- [ ] **41.20.12** … has no commits yet
- [ ] **41.20.13** … changed on disk. Your unsaved edits are kept.
- [ ] **41.20.14** Breeze stopped noticing outside file changes. Reopen the folder to watch it again.

## 41.21 git
- [ ] **41.21.1** … changed on the remote. Pull to get it.
- [ ] **41.21.2** … files changed on the remote. Pull to get them.
- [ ] **41.21.3** No changes to generate commit message for
- [ ] **41.21.4** Commit message generated
- [ ] **41.21.5** Commit message generated with …
- [ ] **41.21.6** Commit message generated (…)
- [ ] **41.21.7** Repository trusted
- [ ] **41.21.8** Commit id copied
- [ ] **41.21.9** Write a short message describing this checkpoint
- [ ] **41.21.10** Not committed: some files could not be saved
- [ ] **41.21.11** Nothing to commit
- [ ] **41.21.12** Checkpoint saved · … (no remote to push to yet)
- [ ] **41.21.13** Checkpoint saved · … — pushing
- [ ] **41.21.14** Keep holding for 5 seconds to …

## 41.22 history
- [ ] **41.22.1** Chat history cleared
- [ ] **41.22.2** Revealed folder · …
- [ ] **41.22.3** Image attached · …
- [ ] **41.22.4** Already attached · …
- [ ] **41.22.5** … attached · …
- [ ] **41.22.6** Couldn't attach …: …

## 41.23 layout
- [ ] **41.23.1** Couldn't open a window for the terminal

## 41.24 lsp
- [ ] **41.24.1** For autocomplete and go to definition in .… files, install a language server: …. It's also in Settings → About → Languages.
- [ ] **41.24.2** No language server for .… files
- [ ] **41.24.3** Defined in …, outside this folder
- [ ] **41.24.4** No definition found
- [ ] **41.24.5** No references found
- [ ] **41.24.6** Put the caret on a name to rename it
- [ ] **41.24.7** That can't be renamed
- [ ] **41.24.8** Renamed … in …
- [ ] **41.24.9** Couldn't … in …: …
- [ ] **41.24.10** …: nothing to change
- [ ] **41.24.11** . Left out … outside this folder or to rename files
- [ ] **41.24.12** Can't refactor here: …
- [ ] **41.24.13** The language server for .… files can't organize imports

## 41.25 mentions
- [ ] **41.25.1** Couldn’t improve the prompt: …
- [ ] **41.25.2** The prompt changed while it was being improved, so your edits were kept
- [ ] **41.25.3** Open a folder first, so the agent knows what to work on
- [ ] **41.25.4** … isn't installed. Install it from Settings → Agents

## 41.26 notebook
- [ ] **41.26.1** Breeze runs Python notebooks. This one is for another language.
- [ ] **41.26.2** Save the notebook first
- [ ] **41.26.3** Open a .ipynb notebook first

## 41.27 onboarding
- [ ] **41.27.1** Could not load that year from GitHub
- [ ] **41.27.2** Signed out
- [ ] **41.27.3** Code copied
- [ ] **41.27.4** Signed in as …

## 41.28 preview
- [ ] **41.28.1** Add an index.html (or open an .html or .md file) to preview it
- [ ] **41.28.2** No HTML or Markdown pages in this project
- [ ] **41.28.3** Only text changes can be saved from the preview
- [ ] **41.28.4** Editing in the preview works on HTML and Markdown pages
- [ ] **41.28.5** Couldn't find that … in …
- [ ] **41.28.6** Couldn't find that text in …
- [ ] **41.28.7** … changed since, so the preview's edits can't be …
- [ ] **41.28.8** Couldn't go fullscreen: …

## 41.29 prs
- [ ] **41.29.1** Merged #…
- [ ] **41.29.2** Merged #…, but pulling … failed: …
- [ ] **41.29.3** Approved #…
- [ ] **41.29.4** Closed #…
- [ ] **41.29.5** Couldn't post your comment

## 41.30 setup
- [ ] **41.30.1** … disconnected
- [ ] **41.30.2** Couldn't confirm a … sign-in, so it isn't connected. Try Connect again and sign in first.
- [ ] **41.30.3** … connected
- [ ] **41.30.4** … added
- [ ] **41.30.5** … removed
- [ ] **41.30.6** … added · …
- [ ] **41.30.7** … model · …
- [ ] **41.30.8** Codex model · …
- [ ] **41.30.9** Launched terminal command: …
- [ ] **41.30.10** Breeze can't run that command. Run it yourself: …
- [ ] **41.30.11** Failed to run command: …
- [ ] **41.30.12** Codex model set to … (… effort)
- [ ] **41.30.13** … model set to … (… effort)
- [ ] **41.30.14** … model set to …${hasEffort(a) ?
- [ ] **41.30.15** … was moved or deleted, so it's off the list
- [ ] **41.30.16** Removed … from Recent
- [ ] **41.30.17** Created …
- [ ] **41.30.18** Opened …
- [ ] **41.30.19** Cloned …

## 41.31 skills
- [ ] **41.31.1** Disconnected …
- [ ] **41.31.2** Connected …. Claude Code gets it from the next run.
- [ ] **41.31.3** Removed …. Restore it from the Recycle Bin to get it back.
- [ ] **41.31.4** Couldn't remove …: …
- [ ] **41.31.5** … is on
- [ ] **41.31.6** … is off: Claude Code won't load its skills in new chats
- [ ] **41.31.7** Couldn't change …: …

## 41.32 ssh
- [ ] **41.32.1** Forwarding 127.0.0.1:… to …:…
- [ ] **41.32.2** Forward to … stopped: …
- [ ] **41.32.3** That host is no longer saved
- [ ] **41.32.4** Breeze could not make its key
- [ ] **41.32.5** Public key copied
- [ ] **41.32.6** Could not set the key
- [ ] **41.32.7** … now signs in with Breeze's key
- [ ] **41.32.8** Key sign-in is ready for …
- [ ] **41.32.9** Key sign-in did not work
- [ ] **41.32.10** Cancelled. Nothing changed.
- [ ] **41.32.11** That did not work
- [ ] **41.32.12** The SSH server on this PC is off
- [ ] **41.32.13** This PC is ready. Choose Connect to open a terminal on it.
- [ ] **41.32.14** Could not save the host
- [ ] **41.32.15** Host saved
- [ ] **41.32.16** Ports are whole numbers from 1 to 65535

## 41.33 tabs
- [ ] **41.33.1** Only text files open in the split view
- [ ] **41.33.2** Choose where to save …
- [ ] **41.33.3** Saved …

## 41.34 terminal
- [ ] **41.34.1** Save the file first
- [ ] **41.34.2** A command is still running — press Ctrl+C to stop it

## 41.35 wellbeing
- [ ] **41.35.1** Break timer stopped

## 41.36 whiteboard
- [ ] **41.36.1** Board cleared. Undo brings it back.
- [ ] **41.36.2** That picture couldn't be opened

## 41.37 Settings window
- [ ] **41.37.1** Glass isn’t available on this system
- [ ] **41.37.2** … moved here from …
- [ ] **41.37.3** Every shortcut is back to its default
- [ ] **41.37.4** Installing … in a terminal. It shows up here once it's done.
- [ ] **41.37.5** Run this to install …
- [ ] **41.37.6** Couldn't start the install: …
- [ ] **41.37.7** Breeze doesn't recognise that key.
- [ ] **41.37.8** Still scanning for agents. Try again in a moment.
- [ ] **41.37.9** … added · …
- [ ] **41.37.10** Couldn't add the key: …
- [ ] **41.37.11** Brave Search key saved. Local agents can search the web.
- [ ] **41.37.12** Couldn't save the key: …
- [ ] **41.37.13** Brave Search key removed
- [ ] **41.37.14** That code didn’t work
- [ ] **41.37.15** Developer unlocked

# 42. Reference: controls and their tooltips

## 42.1 Always in the page
- [ ] **42.1.1** Scan again
- [ ] **42.1.2** Account
- [ ] **42.1.3** Home
- [ ] **42.1.4** Agent Board
- [ ] **42.1.5** Agent
- [ ] **42.1.6** Settings
- [ ] **42.1.7** Repository URL
- [ ] **42.1.8** Ctrl+N
- [ ] **42.1.9** Ctrl+K
- [ ] **42.1.10** Ctrl+O
- [ ] **42.1.11** Ctrl+Shift+N
- [ ] **42.1.12** Contribution year
- [ ] **42.1.13** Agents
- [ ] **42.1.14** Days shown
- [ ] **42.1.15** Go to Home
- [ ] **42.1.16** Application menu
- [ ] **42.1.17** Back (Alt+Left)
- [ ] **42.1.18** Back
- [ ] **42.1.19** Forward (Alt+Right)
- [ ] **42.1.20** Forward
- [ ] **42.1.21** Search files and commands (Ctrl+P, F1)
- [ ] **42.1.22** Search files and commands
- [ ] **42.1.23** Results
- [ ] **42.1.24** Toggle Agents (Ctrl+Alt+B)
- [ ] **42.1.25** Toggle Agents
- [ ] **42.1.26** Toggle Primary Side Bar (Ctrl+B)
- [ ] **42.1.27** Toggle Panel (Ctrl+`)
- [ ] **42.1.28** Views
- [ ] **42.1.29** Explorer (Ctrl+Shift+E)
- [ ] **42.1.30** Search (Ctrl+Shift+F)
- [ ] **42.1.31** Checkpoints (Ctrl+Shift+G)
- [ ] **42.1.32** People in session
- [ ] **42.1.33** Debug (Ctrl+Shift+D)
- [ ] **42.1.34** Debug
- [ ] **42.1.35** Agent board (Ctrl+Shift+B)
- [ ] **42.1.36** Agent board
- [ ] **42.1.37** Side bar
- [ ] **42.1.38** New File
- [ ] **42.1.39** New Folder
- [ ] **42.1.40** Collapse Folders
- [ ] **42.1.41** Hide Side Bar
- [ ] **42.1.42** Find in project
- [ ] **42.1.43** Match Case
- [ ] **42.1.44** Toggle Replace (Ctrl+H)
- [ ] **42.1.45** Find in file
- [ ] **42.1.46** Previous (Shift+Enter)
- [ ] **42.1.47** Next (Enter)
- [ ] **42.1.48** Close (Escape)
- [ ] **42.1.49** Replace with
- [ ] **42.1.50** Replace (Enter)
- [ ] **42.1.51** Replace All (Ctrl+Alt+Enter)
- [ ] **42.1.52** File in the right split
- [ ] **42.1.53** Unsaved changes
- [ ] **42.1.54** Swap Sides
- [ ] **42.1.55** Close Split (Ctrl+\)
- [ ] **42.1.56** Switch page
- [ ] **42.1.57** Inspect on Hover
- [ ] **42.1.58** Fullscreen
- [ ] **42.1.59** Reload Preview
- [ ] **42.1.60** Close Preview
- [ ] **42.1.61** Preview
- [ ] **42.1.62** Generate commit message
- [ ] **42.1.63** Refresh
- [ ] **42.1.64** Refresh Source Control
- [ ] **42.1.65** More actions
- [ ] **42.1.66** Close Source Control
- [ ] **42.1.67** Panel
- [ ] **42.1.68** New Terminal (Ctrl+Shift+`)
- [ ] **42.1.69** Clear
- [ ] **42.1.70** Stop running command (Ctrl+C)
- [ ] **42.1.71** More terminal options
- [ ] **42.1.72** Terminal input
- [ ] **42.1.73** Terminals
- [ ] **42.1.75** New chat and more
- [ ] **42.1.76** Chat history
- [ ] **42.1.77** Hide Agents
- [ ] **42.1.78** Message to the agent
- [ ] **42.1.79** Add files, mentions and more
- [ ] **42.1.80** Voice typing
- [ ] **42.1.81** Send (Enter)
- [ ] **42.1.82** Send
- [ ] **42.1.83** Agents run on this computer
- [ ] **42.1.84** Usage limit used
- [ ] **42.1.85** Open a remote connection (SSH)
- [ ] **42.1.86** Open a remote connection
- [ ] **42.1.87** Switch branch
- [ ] **42.1.88** Go to the next problem (F8)
- [ ] **42.1.89** Open the debugger
- [ ] **42.1.90** Share this folder with others
- [ ] **42.1.91** Host index.html locally and open it in your browser
- [ ] **42.1.92** Show chats
- [ ] **42.1.93** Earlier chats in this folder. Pick one to open it in a free box.
- [ ] **42.1.94** Back to the editor. The boxes keep running.
- [ ] **42.1.95** Chats
- [ ] **42.1.96** A new chat with your default agent. Drag it onto a chat to open them side by side.
- [ ] **42.1.97** Hide chats
- [ ] **42.1.98** Search chats
- [ ] **42.1.99** Boxes
- [ ] **42.1.100** Debug controls
- [ ] **42.1.101** Back to the editor. The program keeps running.
- [ ] **42.1.102** Call stack and breakpoints
- [ ] **42.1.103** Resize the call stack
- [ ] **42.1.104** Pause on uncaught exceptions
- [ ] **42.1.105** Pause on all exceptions
- [ ] **42.1.106** Resize the left column
- [ ] **42.1.107** Source
- [ ] **42.1.108** Resize the output
- [ ] **42.1.109** Output and Debug Console
- [ ] **42.1.110** Program output
- [ ] **42.1.111** Input for your program
- [ ] **42.1.112** Debug Console
- [ ] **42.1.113** Expression to evaluate
- [ ] **42.1.114** Resize the right column
- [ ] **42.1.115** Variables and watch
- [ ] **42.1.116** Resize the variables
- [ ] **42.1.117** Add an expression to watch
- [ ] **42.1.121** Window
- [ ] **42.1.122** Minimize
- [ ] **42.1.123** Maximize
- [ ] **42.1.124** Close

## 42.2 Added while the app runs
- [ ] **42.2.1** Show the code
- [ ] **42.2.2** Open large
- [ ] **42.2.3** Copy
- [ ] **42.2.4** Files this box owns
- [ ] **42.2.5** Hide the file the agent is editing
- [ ] **42.2.6** Close this chat (a working agent carries on)
- [ ] **42.2.7** Add files, mentions and more
- [ ] **42.2.8** Voice typing
- [ ] **42.2.9** Send (Enter)
- [ ] **42.2.10** New tab
- [ ] **42.2.11** Back
- [ ] **42.2.12** Forward
- [ ] **42.2.13** Reload
- [ ] **42.2.14** Marker and eraser
- [ ] **42.2.15** Inspect on Hover
- [ ] **42.2.16** Open in your browser
- [ ] **42.2.17** Fullscreen
- [ ] **42.2.18** Marker
- [ ] **42.2.19** Eraser
- [ ] **42.2.20** Colour
- [ ] **42.2.21** Brush size
- [ ] **42.2.22** Undo last stroke
- [ ] **42.2.23** Clear drawing
- [ ] **42.2.24** Close tab
- [ ] **42.2.25** Your agent reads this folder's chats and adds what's worth remembering. Uses tokens; you see an estimate first.
- [ ] **42.2.26** Close (Esc)
- [ ] **42.2.27** Zoom in (+)
- [ ] **42.2.28** Zoom out (−)
- [ ] **42.2.29** Fit to screen (F)
- [ ] **42.2.30** Show only this memory and what it links to
- [ ] **42.2.31** Copy invite link
- [ ] **42.2.32** This file can't be opened in a session
- [ ] **42.2.33** Voice typing (right-click to choose a microphone)
- [ ] **42.2.34** Edit: move it back to the prompt
- [ ] **42.2.35** Remove from the queue
- [ ] **42.2.36** This side deleted the file
- [ ] **42.2.37** Previous conflict (Alt+↑)
- [ ] **42.2.38** Next conflict (Alt+↓)
- [ ] **42.2.39** Keep both: ours, then theirs (Alt+3)
- [ ] **42.2.40** Undo (Ctrl+Z)
- [ ] **42.2.41** Accept, then put the caret on it to change it
- [ ] **42.2.42** Close
- [ ] **42.2.43** Remove
- [ ] **42.2.44** Ask a follow-up in a new agent chat
- [ ] **42.2.45** Copy explanation
- [ ] **42.2.46** Discard Changes
- [ ] **42.2.47** Unstage Changes
- [ ] **42.2.48** Stage Changes
- [ ] **42.2.49** Open File
- [ ] **42.2.50** Unstage All
- [ ] **42.2.51** Discard All Changes
- [ ] **42.2.52** Stage All Changes
- [ ] **42.2.53** Pull
- [ ] **42.2.54** Hold for 5 seconds to delete
- [ ] **42.2.55** Minimize
- [ ] **42.2.56** Maximize
- [ ] **42.2.57** Open in Breeze Code
- [ ] **42.2.58** Run every code cell, top to bottom
- [ ] **42.2.59** Start Python again: every variable is forgotten
- [ ] **42.2.60** Remove every cell's output
- [ ] **42.2.61** Show the notebook's JSON
- [ ] **42.2.62** Move up
- [ ] **42.2.63** Move down
- [ ] **42.2.64** Delete cell
- [ ] **42.2.65** Refresh pull requests
- [ ] **42.2.66** Attach a Markdown or text file
- [ ] **42.2.67** The source repository no longer exists
- [ ] **42.2.68** Remove from Recent
- [ ] **42.2.69** Connect MCP server
- [ ] **42.2.70** Preview in Breeze
- [ ] **42.2.71** Open in browser
- [ ] **42.2.72** Open this subagent’s chat
- [ ] **42.2.73** Back to the main chat (Esc)
- [ ] **42.2.74** Run File (F5)
- [ ] **42.2.75** Preview this page (F5)
- [ ] **42.2.76** Let the agent decide
- [ ] **42.2.77** Show the failures
- [ ] **42.2.78** Dismiss
- [ ] **42.2.79** The agent stops without changing files
- [ ] **42.2.80** Stop (Ctrl+C)
- [ ] **42.2.81** Clear
- [ ] **42.2.82** Line and text colour
- [ ] **42.2.83** Fill colour
- [ ] **42.2.84** Fill shapes
- [ ] **42.2.85** Line width
- [ ] **42.2.86** Fit everything
- [ ] **42.2.87** Grid
