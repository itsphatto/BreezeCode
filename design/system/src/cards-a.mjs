import { card, i, b, ib, sw, tag, row, list, set, dd, seg, tabs, mark, who, meter, input, check, range, code, pop, dlg, FORM, prompt, title, rail, status } from './h.mjs';

const CHATS = [row('Fix the contact form', { sel: 1 }), row('Speed up the home page', { sel: 0, tail: '<span class="spin" title="Working"></span>' }), row('Rename the blog folder', { sel: 0, tail: '<span class="dot warn" title="Needs you"></span>' })];
const OLD = [row('Set up tests', { sel: 0, end: 'Mon' }), row('Pick a colour palette', { sel: 0, end: 'Fri' })];
const side = `<aside class="side"><header>Chats ${ib('plus', 'New chat', 'sm')}</header><div class="group">Today</div>${list(CHATS, 'Today')}<div class="group">Earlier</div>${list(OLD, 'Earlier')}</aside>`;
const reply = `<div class="reply">${who('claude', 'Claude', '2 min')}<div><div class="step">${i('search')}Read <code>form.ts</code> and 2 more</div><div class="step">${i('pencil')}Edited <code>form.ts</code> <span class="add">+3</span> <span class="del">−1</span></div><div class="step">${i('check')}12 tests passed</div></div><p>The button stayed active while the first request was running, so a second click sent the form again. It now locks until the reply arrives.</p></div>`;

/* ---------- The window ---------- */
card('Workspace', 'Window', 700, `The main window: the chat sits in the middle and everything else opens beside it.

- The left panel follows the rail: chats, files or changes. Press the lit rail button again to fold it.
- The right panel holds tabs for files, preview and terminal. It opens when you or the agent touch a file, and one button closes it.
- On a narrow window the left panel folds first, then the right one covers the chat. The chat keeps at least 300px.
- Drag a divider to resize, double-click it to reset. Sizes are kept per project.`,
['3.4', '3.5', '7.2', '24.2', '39.7', '36.1'],
`<div class="app frame">${title()}${rail()}${side}<main class="talk"><div class="log" tabindex="0" aria-label="Chat"><div class="mine">The contact form sends twice when you double-click. Fix it and add a test.</div>${reply}</div><div class="foot">${prompt()}<div class="under"><span>my-website</span><span>main</span><span class="grow"></span><span>Plan 38%</span>${meter(38)}</div></div></main><section class="bench" aria-label="Beside the chat">${tabs(['form.ts', 'Preview', 'Terminal'], 0, 'Beside the chat', ['w1', 'w2', 'w3'])}<div style="overflow:auto"><div id="w1">${code(FORM, 10)}</div><div id="w2" hidden style="padding:12px"><div class="sheet-view"><b style="font-size:20px;line-height:28px">Contact us</b><span>We reply within one working day.</span></div></div><div id="w3" hidden><div class="term"><span class="c">PS C:\\my-website&gt;</span> npm test\n<span class="ok-t">✓</span> sends the form once\n<span class="ok-t">✓</span> ignores a second click\n\n<span class="ok-t">12 passed</span></div></div></div></section>${status()}</div>`, 1180);

card('TitleBar', 'Window', 84, `The top bar: one menu button, back and forward, search, sharing, the panel button, your picture and the window buttons.

- The five menus, and the hidden Go, Run and Help, fold into **Menu**. Alt opens it, and every shortcut still works.
- The mark at the left goes Home.
- **Update** appears before Share when a new version is ready. After the update, **What's new** takes its place until you open it once.
- On a Mac the system's own window buttons stay on the left.`,
['3.1', '3.2', '36.6'], `<div class="frame">${title(b('What\'s new', 'quiet sm'))}</div>`, 1100);

card('Rail', 'Window', 330, `The five fixed places: Chats, Files, Changes, Board and Settings.

- Chats shows the mark of the agent you are using, and changes when you switch agent.
- A selected place gets a gray block that slides to the next one. The count on Changes is the number of changed files.
- Debugger and People join the rail only while a debug run or a shared session is on.
- Search lives in the title bar, so it has no rail button.`,
['3.3'], `<div class="cols"><div class="frame" style="width:50px;height:280px;display:flex">${rail('Changes')}</div><div class="stackv muted"><div class="line"><span>Chats with each agent:</span>${ib('claude', 'Chats, Claude')}${ib('codex', 'Chats, Codex')}${ib('gemini', 'Chats, Gemini')}</div><p>Always there: Chats, Files, Changes, Board, Settings.</p><p>Only during a debug run: Debugger.</p><p>Only during a shared session: People.</p></div></div>`);

card('StatusLine', 'Window', 120, `One quiet line at the bottom with the branch and problems. File details show only while a file is open.

- Items appear when they matter: a debug run, a shared session, a connected host, Live Share or a board that is still working.
- Each item is a button that opens its own place.`,
['3.11', '16.1', '29.2'], `<div class="frame">${status()}</div><div class="frame">${status(`<button>${i('bug')}Debugging app.py, paused</button><button>${i('layoutGrid')}Board, 2 working</button><button>${i('users')}3 in session</button><button>${i('globe')}Live Share on</button>`)}</div>`);

card('CommandSearch', 'Window', 400, `One search field for files and for every command in the app.

- It opens from its own place in the title bar with no dimming or blur. F1, Ctrl+P and Ctrl+Shift+P open it.
- Plain words find files and a few commands. Type > for commands only.
- Commands show their shortcut, so the list also teaches them. Recent ones come first.
- Open Recent, the SSH host list and Rename Symbol reuse this field.`,
['3.6', '4.2', '4.3', '4.4', '4.5', '4.6', '4.7', '4.8', '12.15', '40.1'], `<div style="max-width:460px;width:100%;margin:0 auto" class="stackv"><label class="input">${i('search')}<input value="form" aria-label="Search files and commands"></label>${pop(list([row('<b>form</b>.ts', { ic: 'file', end: 'src', sel: 1 }), row('<b>form</b>.test.ts', { ic: 'file', end: 'src', sel: 0 })]) + '<hr>' + list([row('Toggle terminal', { ic: 'terminal', end: 'Ctrl+`' }), row('Start debugging', { ic: 'bug', end: 'Ctrl+Shift+D' }), row('New file', { ic: 'filePlus', end: 'Ctrl+N' })]) + '<hr><div class="t-small" style="padding:4px 8px">Type > for commands only</div>', 460).replace('max-width:100%', 'max-width:100%;min-width:100%')}</div>`);

/* ---------- Controls ---------- */
card('Button', 'Controls', 130, `A button does one thing, and its label is the verb.

- **Primary** (blue): the one main action in a view. Never two side by side.
- **Normal** for other actions, **quiet** for the least important, **danger** only inside a confirmation.
- 32px by default, 26px inside cards and toolbars, 40px in setup.`, ['39.4'],
`<div class="line">${b('Commit', 'primary')}${b('Open folder')}${b('Cancel', 'quiet')}${b('Delete chat', 'danger')}<button class="btn" disabled>Not ready</button></div><div class="line">${b('Small', 'sm')}${b('Default')}${b('Large', 'lg')}${b('New file', '', 'filePlus')}<button class="btn"><span class="spin"></span>Cloning</button></div>`);

card('IconButton', 'Controls', 80, `A square button with only an icon, for actions people already know.

- Always give it a name for screen readers and a Tooltip with its shortcut.
- A pressed toggle is gray, never blue. Blue is only for Send.`, [],
`<div class="line">${ib('refresh', 'Refresh')}${ib('terminal', 'Terminal', '', 'aria-pressed="true" data-toggle')}${ib('more', 'More')}${ib('trash', 'Delete', '', 'disabled')}${ib('arrowUp', 'Send', 'blue')}${ib('search', 'Search', 'sm')}</div>`);

card('TextField', 'Controls', 170, `A box for one line of text, with its label above and help or an error below.

- Typing in it darkens the edge to a stronger gray. There is no ring or glow.
- An error says what is wrong and how to fix it. The red edge never stands alone.
- Suggested words show in gray after the caret. Tab takes them, and Enter still sends.`, ['13.4'],
`<div class="cols"><label class="field"><span>Name</span><input class="input" value="Contact form fix"></label><label class="field"><span>Port</span><input class="input bad" value="70000" aria-invalid="true"><small class="t-small err-t">Ports go from 1 to 65535. To fix: enter a lower number.</small></label><label class="field"><span>Search</span><span class="input">${i('search')}<input placeholder="Search settings"></span></label></div>`);

card('Dropdown', 'Controls', 240, `A button that shows the current choice and opens a list of others.

- The empty sheet opens to full size first, then the words follow. Closing runs it backwards.
- Leave a small gap between rows so a hovered and a chosen row never touch.
- Never use the system's own list. For two to four short options use SegmentedControl.`, [],
`<div style="max-width:260px">${dd('After a delay', ['Off', 'After a delay', 'When you leave the file'], 'Auto save')}</div>`);

card('SegmentedControl', 'Controls', 80, `Two to four choices side by side, for a setting or to split one page in parts.

- The gray block stretches towards the new choice, then springs.
- Switching applies at once. There is no Save.`, [], seg(['7 days', '14 days', '30 days'], 1, 'Range'));

card('Tabs', 'Controls', 80, `Tabs switch between things that are open at the same time.

- A white bar (near black in light) stretches and springs to the new tab. The tab's background stays clear.
- Left and right arrows move between tabs.`, [], tabs(['Commits 3', 'Files 5', 'Comments 2'], 1, 'Pull request'));

card('Switch', 'Controls', 80, `Turns one thing on or off at once.

- Click it or drag the knob: it follows the mouse exactly and blurs sideways while it moves.
- Options that depend on a switch stay hidden until it is on.`, ['5.13'], `<div class="line">${sw('Sound effects', 1)}${sw('Minimap')}${sw('Not available', 0, 1)}</div>`);

card('CheckAndRadio', 'Controls', 120, `Ticks pick any number of items, and dots pick exactly one.

- The mark springs in and springs out again.
- The whole label is clickable.`, [], `<div class="line">${check('Include tests', 1)}${check('Push after commit')}</div><div class="line" role="radiogroup" aria-label="Merge method">${check('Merge commit', 1, 'mm')}${check('Squash', 0, 'mm')}${check('Rebase', 0, 'mm')}</div>`);

card('Slider', 'Controls', 130, `Sets a level where the exact number matters less than the feel.

- The value always shows beside it. The mouse wheel and arrow keys work.
- With named steps, such as effort, it snaps and shows the name.`, [], `<div class="cols">${range(25, {}, 'Volume')}${range(1, { steps: ['Low', 'Medium', 'High', 'Extra', 'Max'] }, 'Effort')}</div>`);

card('Tag', 'Controls', 120, `A small label for a state or a kind. It is never clickable.

- It keeps a small squircle corner and is never a pill, not even at its smallest.
- Colour always comes with a word. At the end of a two-line row it matches the height of the small button it replaces.`, [],
`<div class="line">${tag('Draft')}${tag('Default', 'on')}${tag('Ready', 'ok')}${tag('Waiting', 'warn')}${tag('Failed', 'err')}</div><div class="line">${tag('Installed', 'ok as-btn')}${b('Install', 'sm')}</div>`);

card('Link', 'Controls', 80, `A link opens something. It looks like plain words until you hover it.

- On hover or keyboard focus it turns blue and its underline runs in from the left and glides to a stop, with no bounce. Leaving runs the underline out to the right.
- A quiet link, for small print, gets the underline but keeps its colour.
- Nothing marks a link at rest, so its words must say what opens: "View on GitHub", never "here".
- Web links open in your browser, never inside the app.`, [], `<div class="line"><a class="link" href="#x">View on GitHub</a><span class="t-small">I have read the <a class="qlink" href="#x">Terms of Service</a> and <a class="qlink" href="#x">Privacy Policy</a></span></div>`);

card('ListRow', 'Controls', 190, `The one row every list is made from: files, chats, changes, models and settings.

- 32px for one line, 48px for two. The icon is first, the detail is last. A chat's icon is the mark of its agent.
- Hover and selection are gray. One block glides between rows under the pointer.
- Extra row actions show on hover and always exist in the right-click menu too.`, [], list([row('Contact form', { ic: 'claude', end: '2 min', sel: 1 }), row('Home page', { ic: 'gemini', end: 'Mon', sel: 0 }), row('my-website', { ic: 'folder', sub: 'D:\\Projects\\my-website', sel: 0, end: 'Today' })], 'Example rows'));

/* ---------- Pop-ups ---------- */
card('Menu', 'Pop-ups', 470, `A list of actions from a button or a right-click.

- It opens like a dropdown, beside the thing you clicked.
- Order: the likely action first, then groups split by one line, with Delete last.
- A row may carry a shortcut, a tick or an arrow to a second menu. Keep labels under four words.
- Right-click menus hold what used to crowd the toolbars: paste, reveal, pin, rename, discard.`,
['3.7', '4.1', '4.9', '9.3', '11.2', '18.1'], `<div class="cols"><div>${pop(list([row('New file', { end: 'Ctrl+N' }), row('Open folder', { end: 'Ctrl+O' }), row('Open recent', { tail: i('chevronRight') }), row('Join a session')]) + '<hr>' + list([row('Save', { end: 'Ctrl+S' }), row('Save all', { end: 'Ctrl+Alt+S' })]) + '<hr>' + list([row('Close folder'), row('Exit')]), 250)}<p class="t-small" style="margin-top:10px">Menu, File</p></div><div>${pop(list([row('New file'), row('Open beside', { end: '' }), row('Show in File Explorer')]) + '<hr>' + list([row('Cut', { end: 'Ctrl+X' }), row('Copy', { end: 'Ctrl+C' }), row('Paste form.ts', { end: 'Ctrl+V' })]) + '<hr>' + list([row('Rename', { end: 'F2' }), row('Delete', { end: 'Delete', cls: 'err-t' })]), 250)}<p class="t-small" style="margin-top:10px">Right-click on a file</p></div><div>${pop(`<label class="input" style="margin-bottom:5px"><input placeholder="Ask AI about this code" aria-label="Ask AI about this code"></label>` + list([row('Explain with agents', { ic: 'claude' }), row('Rename symbol', { end: 'F2' }), row('Refactor', { end: 'Ctrl+Shift+R' })]) + '<hr>' + list([row('Copy', { end: 'Ctrl+C' }), row('Paste', { end: 'Ctrl+V' })]), 270)}<p class="t-small" style="margin-top:10px">Right-click in code</p></div></div>`, 900);

card('Dialog', 'Pop-ups', 290, `A dialog stops you for a decision that can't wait or can't be undone.

- The title is the question, and the main button repeats its verb. Cancel gets the focus when something would be lost.
- The page behind is always blurred. The empty sheet opens first, then the words.
- Esc, Cancel and a click outside all close it without doing anything.`,
['3.8', '4.11', '36.7'], `<div class="cols">${dlg('Save changes to 2 files?', '<p class="muted">Closing the folder without saving loses what you typed.</p><div style="margin-top:8px">' + check('form.ts', 1) + '<br>' + check('mail.ts', 1) + '</div>', b('Cancel', 'quiet') + b("Don't save") + b('Save all', 'primary'))}<div class="line">${'<button class="btn" data-replay=".dlg">Play the motion</button>'}</div></div>`);

card('Toast', 'Pop-ups', 250, `A toast tells you the result of something you can't see happen.

- One at a time, bottom right, gone after 2.6 seconds. A new one replaces the old one.
- Green with a tick when it worked, red with a warning sign when it failed. The whole toast takes the colour.
- First line: what happened. Second line: the detail or how to undo it.
- Don't use one for a failure that needs fixing: show a Note where the problem is.`,
['3.10', '41.1-41.37'], `<div class="stackv" style="justify-items:start">${[['ok', 'Committed to main', 'Fix double submit on the contact form'], ['ok', 'Deleted mail.ts', 'Press Ctrl+Z to bring it back.'], ['err', "Couldn't attach photo.psd", 'This file type isn\'t supported. To fix: save it as PNG.']].map(([d, t, s]) => `<div class="toast ${d}" role="${d === 'err' ? 'alert' : 'status'}">${i(d === 'err' ? 'alert' : 'check')}<div><b>${t}</b><div class="t-small">${s}</div></div></div>`).join('')}</div>`);

card('Tooltip', 'Pop-ups', 80, `The name of an icon button, with its shortcut.

- Shows after 0.8 seconds. Moving to the next button changes the same tip instead of opening a new one.
- Only on controls without a visible label, and on points in a chart.`, ['3.9', '42.1', '42.2'], `<div class="line"><span class="tip">Terminal <span>Ctrl+\`</span></span><span class="tip">New chat</span><span class="tip">12 contributions <span>4 March</span></span></div>`);

card('Note', 'Pop-ups', 260, `A message that stays where the problem or the information is.

- A failure says what failed, why, and how to fix it: "To fix: pull first, then push again."
- If one button fixes it, put that button in the note.
- Use red only for failures. Everything else is plain gray.`, ['10.1', '21.8', '21.9', '41.8'],
`<div class="note err">${i('alert')}<div class="grow"><p><b>Couldn't push to main</b></p><p>The remote has 2 commits you don't have yet. To fix: pull first, then push again.</p></div>${b('Pull', 'sm')}</div><div class="note">${i('info')}<div class="grow"><p><b>form.ts changed on disk</b></p><p>You have unsaved edits in it too.</p></div>${b('Use disk version', 'quiet sm')}${b('Keep mine', 'sm')}</div><div class="note">${i('shield')}<div class="grow"><p><b>Do you trust this folder?</b></p><p>Git can run scripts that come with it.</p></div>${b('Trust folder', 'sm')}</div>`);

card('Working', 'Pop-ups', 100, `Shows that something is running, without three dots.

- Text shimmers while it runs. The spinner is only the moving line, with no ring behind it.
- If it takes over ten seconds, say what is happening now or show a percentage.`, ['39.6'], `<div class="line"><span class="spin"></span><span class="shimmer">Installing Python tools</span></div><div style="max-width:320px"><div class="apart" style="margin-bottom:6px"><span class="shimmer">Downloading voice typing</span><span class="t-small">64%</span></div>${meter(64)}</div>`);

card('EmptyState', 'Pop-ups', 190, `What an empty place says: what will appear there, and the next step.

- One sentence and at most one button.
- No picture, no joke and no apology.`, ['9.1'], `<div class="cols"><div class="spot"><b>No folder open</b><span>Open one so the agent knows what to work on.</span>${b('Open folder', 'primary')}</div><div class="spot"><b>No earlier chats</b><span>Chats you finish show up here.</span></div></div>`);

card('ColorPicker', 'Pop-ups', 330, `Picks a colour for syntax, the whiteboard or a page you are editing.

- Drag in the field, drag the hue bar, or type a hex value.
- The colour applies as you drag. Reset brings back the default.`, [], pop(`<div style="padding:6px;display:grid;gap:10px"><div style="height:140px;border-radius:var(--r-sm);background:linear-gradient(transparent,#000),linear-gradient(90deg,#fff,#005eff);position:relative"><span style="position:absolute;right:18px;top:18px;width:14px;height:14px;border:2px solid #fff;border-radius:50%;corner-shape:round"></span></div><div style="height:12px;border-radius:6px;background:linear-gradient(90deg,red,#ff0,#0f0,#0ff,#00f,#f0f,red)"></div><div class="line" style="flex-wrap:nowrap">${input('#1A6DFF', 'Hex')}${b('Reset', 'quiet')}</div></div>`, 260));

/* ---------- Home and setup ---------- */
card('Home', 'Home and setup', 560, `The first screen: a greeting, the prompt box and your recent folders.

- The prompt box is the main thing, so you can start by asking. Sending without a folder asks for one first.
- Start actions are plain rows with their shortcuts. Ten recent folders show, then **More**.
- The greeting line changes with the time of day and on holidays. On those days only this line changes.
- Usage and contributions live on the Usage page, one press away.`, ['2.1', '2.2', '2.3', '7.1', '25.5', '38.1', '38.2', '39.5'],
`<div class="app no-side frame" style="height:520px;grid-template-rows:44px minmax(0,1fr)">${title()}${rail('')}<main style="overflow:auto;padding:36px 24px"><div style="max-width:720px;margin:0 auto;display:grid;gap:24px"><div><h1 class="t-hero">Welcome back, Mina</h1><p class="muted" style="margin-top:6px">A quiet Saturday is good for small fixes.</p></div>${prompt({ hint: 'What should we build?' })}<div class="cols"><div><div class="t-panel" style="padding:0 8px 6px">Start</div>${list([row('Open folder', { ic: 'folderOpen', end: 'Ctrl+O' }), row('New file', { ic: 'filePlus', end: 'Ctrl+N' }), row('Clone a repository', { ic: 'gitBranch' }), row('Join a session', { ic: 'users' })])}</div><div><div class="t-panel" style="padding:0 8px 6px">Recent</div>${list([row('my-website', { ic: 'folder', end: 'Today' }), row('recipe-app', { ic: 'folder', end: 'Yesterday' }), row('old-notes', { ic: 'folder', end: 'Folder not found', cls: 'faint' }), row('More', { ic: 'chevronDown' })])}</div></div></div></main></div>`, 1000);

card('Usage', 'Home and setup', 560, `How much each agent has used, and your GitHub contributions, on one page.

- Plan limits come first because they can stop your work. The chart and the year follow.
- Agents that don't report usage say so in one gray row.
- This page replaces the dashboard that was repeated on Home and in Settings.`, ['2.4', '7.3', '5.6'],
`<div class="apart"><h2 class="t-page">Usage</h2>${seg(['Claude', 'Codex', 'Gemini'], 0, 'Agent')}</div><div class="cols"><div class="stackv"><div><div class="apart" style="margin-bottom:6px"><span>5-hour limit</span><span class="t-small">38%, resets in 2 h</span></div>${meter(38)}</div><div><div class="apart" style="margin-bottom:6px"><span>Weekly limit</span><span class="t-small">84%, resets Monday</span></div>${meter(84, 'warn')}</div><p class="muted" style="margin-top:8px"><span class="big" style="color:var(--text)">4.2M</span> tokens this month</p></div><div><div class="bars" role="img" aria-label="Tokens per day for 14 days, highest on day 11">${[30, 46, 22, 60, 52, 18, 12, 48, 66, 58, 100, 72, 40, 55].map((h, n) => `<i class="${n === 10 ? 'on' : ''}" style="height:${h}%"></i>`).join('')}</div><div class="apart t-small" style="margin-top:6px"><span>6 December</span><span>Today</span></div></div></div><div><div class="apart" style="margin-bottom:10px"><span class="t-panel">612 contributions this year</span>${seg(['2026', '2025'], 0, 'Year')}</div><div style="overflow:auto"><div class="year" role="img" aria-label="A year of contributions">${Array.from({ length: 364 }, (_, n) => `<i class="l${[0, 0, 1, 2, 0, 3, 1, 4, 2, 0, 1][(n * 7 + (n >> 3) * 5) % 11]}"></i>`).join('')}</div></div></div>`, 820);

card('Launch', 'Home and setup', 432, `The animation that plays once, the very first time Breeze Code starts on a computer.

- A small light moves, opens into the sky, and the swirl settles in the middle. It takes 3.9 seconds, then fades into the first step of setup.
- It never plays again. Every later start opens straight on the screen you left, with no splash window.
- A click or any key skips it. Sound stays off while it plays.
- With less motion turned on there is no moving light, only the sky and the swirl, then a fade.`, ['1.1'],
`<div class="intro frame"><div class="app-in"><span class="wordmark"></span><h1 class="t-page">What should we call you?</h1>${input('', 'Your name')}${b('Continue', 'primary lg', '')}</div><div class="light"><div class="sky"></div><div class="glint"></div>${mark('breeze')}</div></div><div class="line">${'<button class="btn" data-intro>' + i('play') + 'Play the first start</button>'}</div>`);

card('Setup', 'Home and setup', 430, `The four steps of the first run: name, account, tools, then Home.

- One question per step, with one large blue button. Dots below go back to earlier steps.
- An account is optional: with none, the button reads **Continue as guest**.
- The tools step lists what is missing and installs it with one click. You also pick the default agent here.
- Waiting for a browser sign-in shows the code, a copy button and Cancel.`, ['1.2', '1.3', '1.4', '1.5', '1.6', '7.4'],
`<div class="cols" style="align-items:stretch"><div class="frame" style="padding:32px 24px;display:grid;gap:16px;align-content:center"><span class="wordmark"></span><h1 class="t-page">What should we call you?</h1>${input('Mina', 'Name')}${b('Continue', 'primary lg')}<div class="line" style="justify-content:center;gap:6px"><span class="dot on"></span><span class="dot"></span><span class="dot"></span></div></div><div class="frame" style="padding:24px;display:grid;gap:14px;align-content:center"><h1 class="t-page">Set up your tools</h1>${list([row('Claude Code', { pre: mark('claude'), sub: 'Version 3.1', tail: tag('Default', 'on as-btn') }), row('Codex', { pre: mark('codex'), sub: 'Not installed', tail: '<span class="btn sm">Install</span>' }), row('Git', { ic: 'gitBranch', sub: 'Version 2.51', tail: tag('Ready', 'ok as-btn') })])}${b('Continue', 'primary lg')}</div><div class="frame" style="padding:24px;display:grid;gap:14px;align-content:center"><h1 class="t-page">Sign in, or don't</h1>${b('Continue with GitHub', 'lg', 'github')}${b('Continue with Google', 'lg', 'google')}${check('I have read the Terms and Privacy Policy', 1)}${b('Continue as guest', 'primary lg')}</div></div>`, 980);

card('AccountMenu', 'Home and setup', 270, `Your picture opens this: who you are, your other accounts, Usage and Settings.

- A tick marks the account in use. Click another to switch.
- Removing an account is in its right-click menu and asks first. It replaces the five-second hold.`, ['2.5'], pop(`<div class="line" style="padding:6px 8px 10px;flex-wrap:nowrap"><span class="person lg">MK</span><div><b>Mina K.</b><div class="t-small">GitHub</div></div></div>` + list([row('Mina K.', { pre: '<span class="person">MK</span>', tail: i('check'), sel: 1 }), row('Work', { pre: '<span class="person">W</span>', sel: 0 }), row('Add account', { ic: 'plus' })]) + '<hr>' + list([row('Usage', { ic: 'chart' }), row('Settings', { ic: 'gear', end: 'Ctrl+,' }), row('Sign out', { ic: 'logout' })]), 260));

card('TourBubble', 'Home and setup', 180, `A short tip that points at one button during the tour.

- Title, one sentence, and two buttons: **Skip** ends the tour, **Show me** does the thing and moves on.
- At most five stops on the first run. The rest wait in Menu, Help.
- The button it points at gets a gray outline.`, ['1.7', '30.1'], `<div class="bubble"><b>Ask for a change here</b><p class="muted" style="margin:4px 0 12px">Describe it in your own words. The agent opens the files it needs.</p><div class="apart"><span class="t-small">1 of 5</span><span class="line" style="gap:6px">${b('Skip', 'quiet sm')}${b('Show me', 'primary sm')}</span></div></div>`);

/* ---------- Agent ---------- */
card('PromptBox', 'Agent', 330, `Where you write to the agent. It looks the same on Home, in the chat and in each board box.

- **+** holds attach, mention (@), skills (/) and Improve prompt. Access, model, voice and Send stay in view.
- Enter sends and Shift+Enter adds a line. While the agent works, Send becomes Stop and new messages queue above the box.
- Attachments sit above the text as small chips.
- While you talk, a wave replaces the model name. Enter types the words and Esc throws them away.`,
['25.1', '25.2', '25.3', '25.4', '25.6', '25.7', '25.8', '25.9'],
`<div class="cols"><div class="stackv">${prompt({ text: 'Make the send button bigger on phones' })}<div class="prompt"><div class="line" style="gap:6px"><span class="tag as-btn">${i('image')}screenshot.png ${i('x')}</span><span class="tag as-btn">${i('file')}form.ts ${i('x')}</span></div><textarea rows="1" aria-label="Message" placeholder="Listening"></textarea><div class="tools">${ib('plus', 'Add', 'sm')}<span class="grow"></span><span class="wave" aria-label="Listening">${[6, 12, 18, 9, 15, 20, 11, 7, 14, 8].map(h => `<i style="--h:${h}"></i>`).join('')}</span>${ib('x', 'Throw away', 'sm')}${ib('check', 'Type it', 'sm blue')}</div></div></div><div class="stackv"><div class="card" style="padding:8px;gap:4px"><div class="row" style="background:none"><span class="faint">Next</span><span class="grow clip">Then update the docs</span>${ib('pencil', 'Edit', 'sm')}${ib('x', 'Remove', 'sm')}</div></div>${prompt({ stop: 1, hint: 'Add to the running task' })}<div class="under" style="padding-top:0"><span>my-website</span><span>main</span><span class="grow"></span><span>Plan 38%</span>${meter(38)}</div></div></div>`, 860);

card('AddMenu', 'Agent', 220, `What the + button, @ and / open: files, agents and skills.

- Typing @ or / in the text opens the same lists at the caret.
- A skill shows its description beside the list when you stop on it.`, [], `<div class="cols"><div>${pop(list([row('Attach a file', { ic: 'paperclip' }), row('Mention a file or agent', { ic: 'atSign', end: '@' }), row('Use a skill', { ic: 'zap', end: '/' }), row('Improve prompt', { ic: 'claude' })]), 260)}</div><div>${pop(list([row('Claude', { pre: mark('claude'), sel: 1 }), row('Codex', { pre: mark('codex'), sel: 0 }), row('form.ts', { ic: 'file', end: 'src', sel: 0 })]), 240)}</div></div>`);

card('ModelMenu', 'Agent', 400, `Chooses the model and how hard it thinks.

- The agent you use comes first, then the others. Search covers them all.
- Effort is one slider at the bottom with its name beside it. Highest effort says that it uses more of your plan.
- Fast mode and similar extras show only for models that have them.`, ['8.1', '8.2'],
pop(`<label class="input" style="margin-bottom:5px">${i('search')}<input placeholder="Search models" aria-label="Search models"></label>` + list([row('Opus 5.5', { pre: mark('claude'), sel: 1, tail: i('check') }), row('Sonnet 5.5', { pre: mark('claude'), sel: 0 }), row('Haiku 5.5', { pre: mark('claude'), sel: 0 })]) + '<div class="group">Other agents</div>' + list([row('Codex', { pre: mark('codex'), tail: i('chevronRight') }), row('Gemini', { pre: mark('gemini'), tail: i('chevronRight') })]) + `<hr><div style="padding:4px 8px"><div class="apart"><span>Effort</span></div>${range(2, { steps: ['Low', 'Medium', 'High', 'Extra', 'Max'] }, 'Effort')}</div>${set('Fast mode', sw('Fast mode'))}`, 290));

card('AccessMenu', 'Agent', 200, `How much the agent may do without asking.

- The default is **Ask first**. Full access shows in amber in the prompt box, so you notice it is on.
- Secret files such as .env stay closed at every level.`, ['36.9'], pop(list([row('Ask first', { ic: 'shield', sub: 'Asks before commands and the web', sel: 1 }), row('Edit files freely', { ic: 'shieldCheck', sub: 'Still asks before commands', sel: 0 }), row('Full access', { ic: 'zap', sub: 'Never asks', sel: 0 })]), 290));

card('ChatMessage', 'Agent', 420, `Your message is a gray bubble on the right. The agent's reply is plain text on the page.

- A reply is signed with the agent's mark and name. Time and tokens show on hover.
- A code block carries its file name, Copy and Open. A finished page or drawing runs live in its card.
- Test results take one line and open into the failures.
- Chat names come from the agent. Yours wins if you rename it.`, ['24.1', '24.3', '24.5', '24.8'],
`<div style="max-width:640px;display:flex;flex-direction:column;gap:16px"><div class="mine">Add a thank-you message after sending <span class="f">@form.ts</span></div><div class="reply">${who('claude', 'Claude', '40 s, 2.1k tokens')}<p>The form now shows a short message once the server confirms.</p><div class="frame"><div class="toolbar"><span class="file">form.ts</span><span class="grow"></span>${ib('copy', 'Copy', 'sm')}${ib('arrowUpRight', 'Open', 'sm')}</div>${code(['<K>if</K> (reply.ok) {', '  note.textContent = <S>"Thanks, we got it."</S>;', '}'], 18)}</div><div class="step">${i('check')}<span>40 tests passed, <span class="err-t">1 failed</span></span>${b('Show', 'quiet sm')}</div></div></div>`);

card('StepLine', 'Agent', 220, `What the agent is doing now, and what it did.

- While it works, one line names the current step and shimmers. Click it to see the earlier ones.
- When it finishes, all steps fold into one line with the line counts. Notes stay visible.
- Files the agent touches open beside the chat, unless you are typing.`, ['24.4', '24.7', '10.2'],
`<div class="step"><span class="spin"></span><span class="shimmer">Running the tests</span><span class="faint">11 s</span></div><details class="card" open><summary>${i('chevronRight')}Edited 2 files, ran 1 command <span class="add">+28</span> <span class="del">−6</span></summary><div><div class="step">${i('pencil')}Edited <code>form.ts</code></div><div class="step">${i('pencil')}Edited <code>form.test.ts</code></div><div class="step">${i('terminal')}Ran <code>npm test</code></div></div></details>`);

card('QuestionCard', 'Agent', 250, `The agent asks you to choose.

- Neutral gray with no border. Click an answer or press its number.
- The last row takes your own words. Skip is always possible.
- Once answered, it shrinks to the question and your answer on one line.`, ['24.6'],
`<div class="card" style="max-width:460px">${who('claude', 'Claude has a question')}<b style="font-weight:500">Where should sent messages be stored?</b><div class="list" role="radiogroup" aria-label="Answer">${['Email only', 'A database', 'Both'].map((t, n) => `<button class="row" role="radio" aria-checked="${!n}"><span class="key">${n + 1}</span><span class="grow">${t}</span><span class="box round"><b></b></span></button>`).join('')}</div>${input('', 'Or write your own answer')}<div class="acts">${b('Skip', 'quiet sm')}${b('Send', 'primary sm')}</div></div>`);

card('ApprovalCard', 'Agent', 190, `The agent needs a yes before it runs a command or uses the web.

- Show the exact command, in code type, never shortened.
- Run it is the blue button. Allowing everything is for this run only.`, [], `<div class="cols"><div class="card"><b>Run this command?</b><div class="cmd" tabindex="0">npm install zod</div><div class="acts">${b('Skip', 'quiet sm')}${b('Allow all this run', 'sm')}${b('Run it', 'primary sm')}</div></div><div class="card"><b>Let Claude use the web?</b><span class="muted">It wants to read the docs for zod.</span><div class="acts">${b('Not now', 'quiet sm')}${b('Allow', 'primary sm')}</div></div></div>`, 760);

card('PlanCard', 'Agent', 260, `The agent's plan and its to-do list.

- Before work starts it asks for your approval. After that the same card ticks itself off.
- The current step shimmers and finished ones stay readable.
- Helpers the agent starts are listed under the steps. Click one to read its own chat.`, [],
`<div class="cols"><div class="card">${who('claude', 'Plan for the contact form')}<ol style="margin:0;padding-left:20px;display:grid;gap:4px"><li>Build the form</li><li>Check the email address</li><li>Save each message</li><li>Add tests</li></ol><div class="acts">${b('Ask for changes', 'quiet sm')}${b('Approve and build', 'primary sm')}</div></div><div class="card"><div class="who">Contact form <small>2 of 4 done</small></div><div class="list"><div class="row"><span class="ok-t">${i('check')}</span>Build the form</div><div class="row"><span class="ok-t">${i('check')}</span>Check the email address</div><div class="row"><span class="spin"></span><span class="shimmer">Save each message</span></div><div class="row faint">${i('circleDot')}Add tests</div></div></div></div>`, 760);

card('FollowUp', 'Agent', 180, `Small cards after a reply: quick answers, a reached limit, or a missing sign-in.

- Quick answers are at most four buttons. Ctrl+Enter sends the first.
- A reached limit names the time it lifts, and carries on by itself if the switch is on.`, [],
`<div class="line">${b('Yes, add it', 'sm')}${b('Only on phones', 'sm')}${b('No', 'sm')}${ib('x', 'Dismiss', 'sm')}</div><div class="note">${i('clock')}<div class="grow"><p><b>Plan limit reached</b></p><p>It lifts at 18:00. Breeze continues by itself then.</p></div>${sw('Continue by itself', 1)}</div>`);

card('TeamCard', 'Agent', 300, `Shows who does what when a message names two or more agents.

- One column per agent with its task and files. If two want the same file, you pick the owner.
- The summary lists each agent's files, and any changed file nobody claimed, with Undo and Keep.`, ['26.1', '26.2', '26.3'],
`<div class="card"><div class="who">Who does what</div><div class="cols"><div class="stackv" style="gap:4px">${who('claude', 'Claude')}<span class="muted">Build the form</span><span class="file">form.ts</span><span class="file">form.css</span></div><div class="stackv" style="gap:4px">${who('codex', 'Codex')}<span class="muted">Write the tests</span><span class="file">form.test.ts</span></div></div><div class="apart"><span>Both want <span class="file">mail.ts</span></span>${seg(['Claude', 'Codex'], 0, 'Owner of mail.ts')}</div><div class="acts">${b('Cancel', 'quiet sm')}${b('Start', 'primary sm')}</div></div>`);

card('LongTask', 'Agent', 190, `A task with many steps, a schedule or a trigger.

- It starts with a plan card. Then each step takes one line in the chat.
- Every running task can be paused from here or from the tray icon. Ctrl+Alt+Esc pauses them all.`, ['27.1', '27.2'],
`<div class="card"><div class="apart"><div class="who">${i('timer')}Check for broken links <small>Every morning at 9:00</small></div><span class="line" style="gap:6px">${b('Pause', 'sm')}${b('Cancel task', 'quiet sm')}</span></div><div class="step"><span class="ok-t">${i('check')}</span>Step 1 of 3, found 214 links</div><div class="step"><span class="spin"></span><span class="shimmer">Step 2 of 3, testing each link</span></div></div>`);

card('ContextMeter', 'Agent', 130, `How full the agent's memory or your plan is.

- White while there is room (near black in light), amber from 80%. The number always sits beside it.
- In tight places such as a board box it becomes a small ring.`, [], `<div class="cols"><div><div class="apart" style="margin-bottom:6px"><span>Context</span><span class="t-small">84%, 168k of 200k</span></div>${meter(84, 'warn')}</div><div class="line"><span class="ring" style="--p:12%"></span><span class="t-small">12%, 24k of 1M</span></div></div>`);

card('SkillsDialog', 'Agent', 400, `Skills, plugins and MCP servers in one dialog with three tabs.

- Opens from the + button and from Settings, Agents.
- Each row says where it came from. Your own can be removed, and that asks first.
- Connecting a server asks for a name, then a command or a URL.`, ['28.1', '28.2', '28.3', '28.4'],
dlg('Skills and plugins', tabs(['Skills', 'Plugins', 'MCP'], 0, 'Kind') + `<label class="input" style="margin:8px 0">${i('search')}<input placeholder="Search skills" aria-label="Search skills"></label>` + list([row('Code review', { ic: 'zap', sub: 'Finds bugs in your changes', tail: tag('Built-in') }), row('Release notes', { ic: 'zap', sub: 'Writes notes from commits', tail: tag('Yours') }), row('Figma', { ic: 'puzzle', sub: '12 skills', tail: tag('Synced') })]), '', 520));
