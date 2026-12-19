import { card, i, b, ib, sw, tag, row, list, set, dd, seg, tabs, mark, who, meter, input, check, range, code, pop, dlg, FORM, hl, title, rail, winbtns } from './h.mjs';

/* ---------- Files and code ---------- */
card('FileTree', 'Files and code', 330, `The project's files, in the left panel.

- Status letters sit at the end: M changed, U new, A added, D deleted. A red dot means errors, and its folders show one too.
- A file an agent is editing carries that agent's mark.
- New File and New Folder open a name box in place. Everything else is in the right-click menu.
- While you drag, the target folder turns gray and a line shows the new place.`, ['9.2', '9.4', '9.5', '29.4', '36.2'],
`<div class="cols"><aside class="side frame" style="width:260px">${`<header>my-website <span>${ib('filePlus', 'New file', 'sm')}${ib('folderPlus', 'New folder', 'sm')}</span></header>`}${list([row('src', { ic: 'folderOpen', tail: '<span class="dot err" title="Has errors"></span>' }), row('form.ts', { ic: 'file', pad: 1, sel: 1, tail: mark('claude'), end: '<span class="warn-t">M</span>' }), row('form.test.ts', { ic: 'file', pad: 1, sel: 0, end: '<span class="ok-t">U</span>' }), row('mail.ts', { ic: 'file', pad: 1, sel: 0, tail: '<span class="dot err" title="Has errors"></span>' }), row('public', { ic: 'folder' }), row('package.json', { ic: 'file', sel: 0 })], 'Files')}</aside><div class="stackv"><span class="muted">Naming a new file</span><div class="row">${i('file')}${input('contact.ts', 'File name')}</div><span class="muted">Dropping a file on a folder</span><div class="row" style="background:var(--press)">${i('folderOpen')}<span class="grow">src</span><span class="end">Move here</span></div></div></div>`);

card('EditorTabs', 'Files and code', 90, `The open files and tools in the panel beside the chat.

- A dot in place of the close button means unsaved. Two files with the same name also show their folder.
- Drag to reorder, or drag to the edge to split. Closed tabs reopen with the project.`, ['11.1', '11.3', '11.4', '11.5', '12.1', '12.13'],
`<div class="frame"><div class="toolbar" style="background:none;padding-block:0"><div class="tabs" role="tablist" aria-label="Open files"><button role="tab" aria-selected="true">${i('file')}form.ts <span class="dot" title="Unsaved"></span></button><button role="tab" aria-selected="false">${i('file')}index.ts <span class="faint">src</span></button><button role="tab" aria-selected="false">${i('globe')}Preview</button></div><span class="grow"></span>${ib('play', 'Run file', 'sm')}${ib('columns', 'Split', 'sm')}${ib('more', 'More', 'sm')}</div></div>`);

card('CodeEditor', 'Files and code', 420, `Where you read and change code.

- The line you are on has a soft gray fill. Line numbers are quiet, and fold arrows show on hover.
- An AI suggestion is gray text after the caret. Tab takes it and Esc drops it.
- Errors have a wavy red line and a dot in the side slider. Changed lines have a thin mark beside the number.
- Another person's or agent's caret has its own colour and a name flag for two seconds.
- The minimap is off at first. Huge files open without colours, with a note that says so.`,
['12.2', '12.3', '12.4', '12.5', '12.6', '12.7', '12.8', '12.9', '12.10', '12.11', '12.12', '12.17', '13.2', '13.3', '21.10', '24.9', '36.8'],
`<div class="frame"><div style="height:8px"></div>${code(['<K>import</K> { <F>send</F> } <K>from</K> <S>"./mail"</S>;', '', '<C>// Runs on click and on Enter</C>', ['bp', '<K>async function</K> <F>submit</F>(event: SubmitEvent) {'], '  event.preventDefault();', ['now', '  <K>const</K> data = <K>new</K> FormData(form);<span class="caret"></span><span class="ghost"> data.set("sent", String(Date.now()));</span>'], '  <K>await</K> <span class="wrong">sendd</span>(data, <N>3</N>);', '  note.textContent = <S>"Thanks"</S>;<span class="caret" style="--c:var(--agent-claude)"><b>Claude</b></span>', '}'])}</div><div class="line t-small"><span class="kbd">Tab</span> takes the suggestion <span class="kbd">Esc</span> drops it <span class="kbd">F8</span> goes to the next problem</div>`);

card('SuggestList', 'Files and code', 250, `Words and names offered while you type, and the help for the thing under the pointer.

- The list opens under the caret. The typed letters are bold, and the kind shows at the end.
- Hover help waits half a second and shows the type first, then one paragraph.`, ['13.1', '14.1'],
`<div class="cols"><div>${pop(list([row('<b>sen</b>d', { ic: 'code', end: 'function', sel: 1 }), row('<b>sen</b>dLater', { ic: 'code', end: 'function', sel: 0 }), row('<b>sen</b>der', { ic: 'diamond', end: 'constant', sel: 0 })]), 260)}</div><div>${pop(`<div style="padding:6px 8px;display:grid;gap:8px"><div class="t-code">${hl('<K>function</K> <F>send</F>(data: FormData): Promise&lt;Response&gt;')}</div><p class="muted">Sends the form and waits for the server's answer.</p></div>`, 300)}</div></div>`);

card('FindBar', 'Files and code', 290, `Find and replace in one file, and search across all files.

- The bar floats at the top right of the editor. Replace folds out below it.
- Matches are amber, and the current one has an outline.
- Search across files uses the left panel, grouped by file.`, ['12.14', '12.16'],
`<div class="cols"><div class="stackv"><div class="card" style="padding:8px;gap:6px;background:var(--raised);border:1px solid var(--line-hi)"><div class="line" style="flex-wrap:nowrap;gap:4px"><label class="input grow"><input value="send" aria-label="Find"><span class="t-small">2 of 5</span></label>${ib('arrowUp', 'Previous', 'sm')}${ib('down', 'Next', 'sm')}${ib('x', 'Close', 'sm')}</div><div class="line" style="flex-wrap:nowrap;gap:4px">${input('', 'Replace with')}${b('Replace', 'sm')}${b('All', 'sm')}</div></div><div class="frame">${code(['<K>await</K> <mark>send</mark>(data);', '<K>return</K> <mark class="cur">send</mark>Later(data);'], 14)}</div></div><aside class="side frame"><header>Search</header>${input('send', 'Search in all files')}<div class="group">5 results in 2 files</div>${list([row('form.ts', { ic: 'file', end: '3' }), row('<span class="t-code">await <b>send</b>(data)</span>', { pad: 1 }), row('mail.ts', { ic: 'file', end: '2' })])}</aside></div>`);

card('ExplainCard', 'Files and code', 230, `A one-time answer about the code you selected.

- It opens at the selection with the agent's mark and the line numbers.
- **Ask** carries the code into a new chat. Closing the card keeps nothing.`, ['18.2'],
pop(`<div style="padding:8px 10px;display:grid;gap:10px"><div class="apart">${who('claude', 'Lines 12 to 16')}${ib('x', 'Close', 'sm')}</div><p>This locks the button while the form is being sent, so a second click does nothing. The last line unlocks it, even if sending fails.</p><div class="line" style="justify-content:flex-end;gap:6px">${b('Copy', 'quiet sm')}${b('Ask about this', 'sm')}</div></div>`, 360).replace('max-width:100%', 'max-width:min(100%,360px)'));

card('Diff', 'Files and code', 250, `Shows what changed in a file.

- Added lines have a soft green fill and a plus. Removed lines have a soft red fill and a minus.
- Long unchanged parts fold into one row. Files over 400 lines start folded.`, ['21.4'],
`<div class="frame"><div class="toolbar"><span class="file">src/form.ts</span><span class="add">+3</span><span class="del">−1</span><span class="grow"></span>${ib('file', 'Open file', 'sm')}${ib('undo', 'Discard', 'sm')}</div>${code([['', '  <K>async function</K> <F>submit</F>(event) {'], ['', '    event.preventDefault();'], ['d', '−   <K>await</K> send(form);'], ['a', '+   button.disabled = <K>true</K>;'], ['a', '+   <K>try</K> { <K>await</K> send(form); }'], ['a', '+   <K>finally</K> { button.disabled = <K>false</K>; }'], ['', '  }']], 12)}</div>`);

card('Preview', 'Files and code', 330, `Your page, live beside the chat.

- It reloads after a save or an agent's edit and keeps its scroll place.
- **Inspect** outlines what is under the pointer. Right-click there to edit the text, show the code or ask the agent.
- Live Share and fullscreen are in the ⋯ menu.`, ['15.1', '15.2', '15.3', '15.4'],
`<div class="frame"><div class="toolbar">${ib('refresh', 'Reload', 'sm')}<span class="input" style="height:28px">${i('globe')}<span class="grow clip">localhost:5173/contact</span></span>${ib('pointer', 'Inspect', 'sm', 'aria-pressed="true" data-toggle')}${ib('external', 'Open in browser', 'sm')}${ib('more', 'More', 'sm')}</div><div style="padding:12px"><div class="sheet-view" style="position:relative"><b style="font-size:22px;line-height:30px">Contact us</b><span>We reply within one working day.</span><span style="justify-self:start;position:relative;padding:8px 18px;background:#141414;color:#fff;outline:2px solid #005eff;outline-offset:2px">Send<span class="tip" style="position:absolute;left:0;top:44px;background:#141414;color:#fff">button.send <span>84 × 36</span></span></span><span style="height:34px"></span></div></div></div>`);

card('Terminal', 'Files and code', 310, `The command line, as a tab beside the chat or below it.

- A gray hint completes from your history. The right arrow takes it.
- A dot beside each command shows how it ended. File names with a line number open that place.
- From two terminals on, a list shows beside the output.
- Pop out, move below and clear are in the ⋯ menu.`, ['3.12', '34.1', '34.2', '34.3', '34.4', '34.5', '34.7'],
`<div class="frame"><div class="toolbar" style="background:none">${tabs(['Terminal', 'Ports 1'], 0, 'Panel')}<span class="grow"></span>${ib('plus', 'New terminal', 'sm')}${ib('stop', 'Stop', 'sm')}${ib('more', 'More', 'sm')}</div><div style="display:grid;grid-template-columns:minmax(0,1fr) 160px"><div class="term"><span class="dot ok" style="display:inline-block"></span> <span class="c">PS C:\\my-website&gt;</span> <span class="f">npm</span> test\n<span class="ok-t">✓</span> 12 passed\n<span class="dot err" style="display:inline-block"></span> <span class="c">PS C:\\my-website&gt;</span> <span class="f">npm</span> run build\n<span class="err-t">error</span> <a class="link" href="#x">src/mail.ts:8</a> Cannot find name 'sendd'\n<span class="c">PS C:\\my-website&gt;</span> git pu<span class="faint">sh origin main</span></div><div class="side" style="background:none">${list([row('Terminal', { ic: 'terminal', sel: 1 }), row('Dev server', { ic: 'terminal', sel: 0 })], 'Terminals')}</div></div></div>`);

card('TerminalWindow', 'Files and code', 190, `The terminal in its own window.

- It has the same theme, font, prompt and history as the main window.
- Closing the main window closes it too.`, ['34.6'],
`<div class="frame"><div class="titlebar"><span class="mark breeze"></span><span style="font-weight:600">Terminal</span><span class="grow"></span>${ib('collapse', 'Put it back', 'sm')}${ib('more', 'More', 'sm')}${winbtns()}</div><div class="term"><span class="c">PS C:\\my-website&gt;</span> </div></div>`);

card('Notebook', 'Files and code', 380, `A Python notebook, cell by cell.

- Each code cell has a run button and its run number. While it runs, the button stops it.
- Move, change kind and delete show on hover. A thin gap between cells adds a new one.`, ['19.1', '19.2', '19.3', '19.4'],
`<div class="frame"><div class="toolbar">${b('Run all', 'sm', 'play')}${b('Restart', 'quiet sm')}<span class="grow"></span><span class="t-small"><span class="dot ok" style="display:inline-block"></span> Python ready</span>${ib('more', 'More', 'sm')}</div><div style="padding:16px;display:grid;gap:12px"><div><b style="font-size:16px;line-height:24px">Visitors per day</b><p class="muted">Counted from the server log.</p></div><div style="display:grid;grid-template-columns:40px minmax(0,1fr);gap:4px 8px"><div>${ib('play', 'Run cell', 'sm')}<div class="t-small" style="text-align:center">3</div></div><div class="card" style="padding:0">${code(['<K>import</K> csv', 'rows = <F>list</F>(csv.reader(<F>open</F>(<S>"log.csv"</S>)))', '<F>len</F>(rows)'])}</div><span></span><div class="t-code" style="padding:4px 12px">1482</div></div><div class="line" style="justify-content:center">${b('Code', 'quiet sm', 'plus')}${b('Text', 'quiet sm', 'plus')}</div></div></div>`);

card('DocumentView', 'Files and code', 340, `Word, Excel, PowerPoint, PDF and SVG files, opened as documents.

- Paper stays white in both themes, so it looks like the real file.
- Click and type to edit. **Edit as code** in the bar shows the source.
- If a file can't be shown, a Note says why and offers the source.`, ['20.1', '20.2', '20.3', '20.4', '20.5', '20.6'],
`<div class="frame"><div class="toolbar">${i('file')}<b>prices.xlsx</b>${tag('Excel')}<span class="grow"></span>${b('Edit as code', 'quiet sm')}</div><div style="padding:12px;overflow:auto"><table class="grid cells"><tr><th></th><th>A</th><th>B</th><th>C</th></tr><tr><th>1</th><td>Plan</td><td class="num">Price</td><td class="num">Seats</td></tr><tr><th>2</th><td>Small</td><td class="num sel">12</td><td class="num">1</td></tr><tr><th>3</th><td>Team</td><td class="num">40</td><td class="num">5</td></tr></table><div style="margin-top:8px">${tabs(['Prices', 'Costs'], 0, 'Sheets')}</div></div></div>`);

/* ---------- Source control ---------- */
card('Changes', 'Source control', 440, `What you changed, ready to commit. It opens from the rail in the left panel.

- Order: message, one blue button, files. The button says what it will do: Commit, Commit and push, or Publish.
- Tick the files that go in. Open, stage and discard are in the right-click menu, and discarding always asks.
- The agent's mark in the message box writes a message for you, with the agent you are using.
- Pull requests and checkpoints fold below. Fetch and pull are in ⋯.`, ['21.1', '21.2', '21.3', '21.7'],
`<aside class="side frame" style="width:300px"><header>Changes <span>${ib('refresh', 'Refresh', 'sm')}${ib('more', 'More', 'sm')}</span></header><span class="input"><input value="Stop the form sending twice" aria-label="Commit message">${ib('claude', 'Write a message with Claude', 'sm')}</span><button class="btn primary">Commit and push</button><div class="group">3 files</div><div>${[['form.ts', '+3', '−1', 1], ['form.test.ts', '+24', '−0', 1], ['package.json', '+1', '−1', 0]].map(([n, a, d, on]) => `<label class="row pick"><input type="checkbox" ${on ? 'checked' : ''}><span class="box">${i('check')}</span><span class="grow clip">${n}</span><span class="t-small add">${a}</span><span class="t-small del">${d}</span></label>`).join('')}</div>${list([row('Waiting on the remote', { ic: 'chevronRight', end: '2' }), row('Pull requests', { ic: 'chevronRight', end: '1' }), row('Checkpoints', { ic: 'chevronRight' })])}</aside>`);

card('Checkpoints', 'Source control', 210, `Your commits as a line of points, newest first.

- A filled dot is where you are now. Branches are drawn beside each other.
- Click a row to see its files. Going back to a point asks first.`, ['21.5'],
`<div class="graph frame" style="padding:8px">${[['Stop the form sending twice', 'Now', 1, 0], ['Add the contact form', '2 h', 0, 1], ['New colours', 'Yesterday', 0, 2], ['First version', 'Monday', 0, 3]].map(([t, w, on, n]) => `<button class="row"><svg viewBox="0 0 34 32" aria-hidden="true"><path d="M12 ${n ? 0 : 16}V${n === 3 ? 16 : 32}${n === 1 ? 'M12 32C12 18 24 24 24 10V0' : ''}${n === 0 ? 'M24 32V26' : ''}" fill="none" stroke="var(--line-strong)" stroke-width="1.5"/><circle cx="12" cy="16" r="4.5" fill="var(${on ? '--text' : '--bg'})" stroke="var(${on ? '--text' : '--line-strong'})" stroke-width="1.5"/></svg><span class="grow clip">${t}</span>${on ? tag('main', 'on') : ''}<span class="end">${w}</span></button>`).join('')}</div>`);

card('BranchPicker', 'Source control', 250, `Switches or creates a branch. It opens from the branch name in the status line.

- Type a name that doesn't exist to create it.
- Remote branches come after yours.`, ['21.6'], pop(`<label class="input" style="margin-bottom:5px">${i('search')}<input placeholder="Find or create a branch" aria-label="Find or create a branch"></label>` + list([row('main', { ic: 'gitBranch', sel: 1, tail: i('check') }), row('contact-form', { ic: 'gitBranch', sel: 0, end: '2 h' })]) + '<div class="group">On GitHub</div>' + list([row('new-colours', { ic: 'gitBranch', end: 'Mon' })]), 290));

card('PullRequest', 'Source control', 400, `Reads and merges a pull request without leaving the app.

- The state comes first: ready, draft, or has conflicts.
- **Merge** is the only blue button, and it opens the three ways to merge. If it can't merge, it says why.
- Comments take formatted text and up to ten text files.`, ['22.1', '22.2', '22.3'],
`<div class="frame" style="padding:20px;display:grid;gap:14px"><div class="apart" style="flex-wrap:wrap"><div><h2 class="t-dialog">Contact form</h2><p class="t-small">Number 12, contact-form into main</p></div><span class="line" style="gap:6px">${b('Close', 'quiet')}${b('Approve')}${b('Merge', 'primary')}</span></div><div class="line">${tag('Ready to merge', 'ok')}<span class="t-small">3 commits by Mina K.</span></div>${tabs(['Commits 3', 'Files 5', 'Comments 2'], 2, 'Pull request')}<div class="line" style="flex-wrap:nowrap;align-items:flex-start"><span class="person">JO</span><div><b>Jon</b> <span class="t-small">1 h</span><p>Should the button say "Sending" while it waits?</p></div></div><div class="line" style="flex-wrap:nowrap">${input('', 'Leave a comment')}${ib('paperclip', 'Attach', '')}${b('Send')}</div></div>`);

card('Conflict', 'Source control', 400, `Two versions of the same lines, and the result you want.

- **Mine** and **Theirs** sit side by side over an editable **Result**. Words name each side, not only colours.
- The counter walks through the conflicts. Commit stays off until none are left.
- **Let agents decide** has one argue for each side and a third suggest a merge. Nothing changes until you accept.`, ['23.1', '23.2', '23.3', '23.4'],
`<div class="frame"><div class="toolbar"><span class="file">src/form.ts</span><span class="t-small">1 of 3 left</span>${ib('arrowUp', 'Previous', 'sm')}${ib('down', 'Next', 'sm')}<span class="grow"></span>${b('Let agents decide', 'quiet sm', 'users')}<button class="btn primary sm" disabled>Commit, 3 left</button></div><div class="panes"><div><header>Mine <span class="grow"></span>${b('Use mine', 'sm')}</header>${code([['now', 'button.textContent = <S>"Sending"</S>;']], 14)}</div><div><header>Theirs <span class="grow"></span>${b('Use theirs', 'sm')}</header>${code([['now', 'button.textContent = <S>"Please wait"</S>;']], 14)}</div><div class="wide"><header>Result <span class="grow"></span>${b('Use both', 'quiet sm')}${ib('undo', 'Undo', 'sm')}</header>${code(['button.disabled = <K>true</K>;', ['now', 'button.textContent = <S>"Sending"</S>;<span class="caret"></span>'], '<K>await</K> send(form);'], 13)}</div></div></div>`);

/* ---------- Agent Board ---------- */
card('AgentBoard', 'Agent Board', 560, `Up to eight chats working at the same time on one page.

- Boxes share the page evenly: one fills it, two sit side by side, up to eight in two rows.
- Drag a chat from the left panel onto the board, or press the empty spot. The boxes make room.
- Boxes keep working when you leave, and the status line says how many.
- New boxes greet you with one line and put the prompt in the middle.`, ['2.1', '30.2', '30.3', '30.6', '30.8'],
`<div class="app full frame" style="height:520px">${title()}${rail('Board')}<aside class="side"><header>Chats ${ib('plus', 'New chat', 'sm')}</header><div class="group">my-website</div>${list([row('Fix the contact form', { sel: 1, tail: '<span class="spin"></span>' }), row('Write the tests', { sel: 0, tail: '<span class="dot on" title="Finished, not seen"></span>' })], 'my-website')}<div class="group">recipe-app</div>${list([row('Import recipes', { sel: 0, end: 'Mon' })], 'recipe-app')}</aside><main class="board"><div class="boxed"><div class="apart">${who('claude', 'Claude')}${tag('Working')}</div><div class="step"><span class="spin"></span><span class="shimmer">Editing form.ts</span></div></div><div class="boxed"><div class="apart">${who('codex', 'Codex')}${tag('Done', 'ok')}</div><p class="muted">Added 3 tests. All of them pass.</p></div><div class="boxed"><div class="apart">${who('gemini', 'Gemini')}${tag('Waiting', 'warn')}</div><p class="muted">Needs mail.ts, which Codex owns.</p></div><div class="spot"><b>Add an agent</b><span>Pick one, or drop a chat here.</span>${b('Pick an agent', 'sm')}</div></main><div class="statusline"><button>${i('layoutGrid')}1 working</button></div></div>`, 1100);

card('BoardBox', 'Agent Board', 380, `One chat on the board.

- The header keeps only the name, state, context ring, panel button and close. The panel button holds code, terminal, browser and whiteboard.
- Double-click the header to fill the page, and press Esc to go back.
- Closing a working box leaves it running in the background.
- Files this box owns are in its right-click menu, each with Release.`, ['30.4', '30.5'],
`<div class="frame" style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)"><div style="padding:12px;display:grid;gap:12px;align-content:space-between;min-height:320px"><div class="apart">${who('claude', 'Claude')}<span class="line" style="gap:6px;flex-wrap:nowrap">${tag('Working')}<span class="ring" style="--p:12%" title="12% of context"></span>${ib('panelRight', 'Open a panel', 'sm', 'aria-pressed="true" data-toggle')}${ib('x', 'Close', 'sm')}</span></div><div class="reply"><p>I'm locking the button while the form is sent.</p><div class="step"><span class="spin"></span><span class="shimmer">Editing form.ts</span></div></div><div class="prompt"><textarea rows="1" aria-label="Message" placeholder="Add to this task"></textarea></div></div><div class="bench">${tabs(['Code', 'Terminal', 'Browser', 'Whiteboard'], 0, 'Box panel')}${code(FORM.slice(0, 6), 10)}</div></div>`, 860);

card('RelayCard', 'Agent Board', 200, `One agent asks another for something it owns.

- The first box to change a file owns it. Others ask, and the request shows in both chats.
- With Auto-relay off, you press Send or Drop.`, ['30.7'],
`<div class="cols"><div class="card"><div class="apart"><b>Asked Codex</b>${tag('Waiting', 'warn')}</div><span class="muted">Please export <span class="file">sendLater</span> from <span class="file">mail.ts</span>.</span></div><div class="card"><b>Claude wants to ask Codex</b><span class="muted">Export <span class="file">sendLater</span> from <span class="file">mail.ts</span>.</span><div class="acts">${b('Drop', 'quiet sm')}${b('Send', 'primary sm')}</div></div></div>`);

card('BoxBrowser', 'Agent Board', 330, `A small browser in a board box, for project pages and websites.

- One field takes a page, an address or search words.
- The marker draws on the page so the agent sees what you mean. Its tools show only while the marker is on.
- An agent's pointer carries its name.`, ['31.1', '31.2', '31.3', '31.4', '31.5'],
`<div class="frame"><div class="toolbar">${ib('arrowLeft', 'Back', 'sm')}${ib('refresh', 'Reload', 'sm')}<span class="input" style="height:28px"><span class="clip">index.html</span></span>${ib('highlighter', 'Marker', 'sm', 'aria-pressed="true" data-toggle')}${ib('pointer', 'Inspect', 'sm')}${ib('more', 'More', 'sm')}</div><div style="padding:12px;position:relative"><div class="sheet-view" style="min-height:170px"><b style="font-size:20px;line-height:28px">Contact us</b><span>We reply within one working day.</span></div><svg viewBox="0 0 200 60" style="position:absolute;left:24px;top:24px;width:170px;height:56px" aria-label="A circle drawn around the title"><path d="M20 30C20 8 180 4 184 28S40 58 16 34" fill="none" stroke="#cf2a30" stroke-width="3" stroke-linecap="round"/></svg><span class="pointer" style="left:56%;top:100px"><svg viewBox="0 0 16 16"><path d="M2 1l12 6-5 2-2 5z" fill="#d97757"/></svg><b>Claude</b></span></div><div class="toolbar" style="justify-content:center"><button class="swatch" aria-label="Red" aria-checked="true" role="radio" style="--c:#cf2a30"></button><button class="swatch" aria-label="Blue" role="radio" aria-checked="false" style="--c:#005eff"></button><span class="sep"></span>${ib('eraser', 'Eraser', 'sm')}${ib('undo', 'Undo', 'sm')}${ib('trash', 'Clear drawing', 'sm')}</div></div>`);

card('Whiteboard', 'Agent Board', 380, `A board to sketch on, shared with the agents.

- Six tools stay in view: select, pen, shape, arrow, text and note. The rest open from the one they belong to.
- Colour and width show only when something is selected.
- Single keys pick tools. Grid, save as picture and clear are in ⋯.`, ['32.1', '32.2'],
`<div class="frame canvas" style="height:340px"><svg viewBox="0 0 640 340" role="img" aria-label="A sketch: form goes to server, then to email"><defs><marker id="ah" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L8 4L0 8z" fill="var(--text-2)"/></marker></defs><g fill="var(--raised)" stroke="var(--text-2)" stroke-width="1.5"><rect x="60" y="70" width="130" height="64" rx="12"/><rect x="266" y="70" width="130" height="64" rx="12"/><ellipse cx="530" cy="102" rx="66" ry="36"/></g><g stroke="var(--text-2)" stroke-width="1.5" marker-end="url(#ah)"><path d="M194 102H260"/><path d="M400 102H458"/></g><rect x="266" y="180" width="130" height="76" rx="4" fill="#f2d16b"/><g text-anchor="middle"><text x="125" y="107">Form</text><text x="331" y="107">Server</text><text x="530" y="107">Email</text><text x="331" y="214" style="fill:#141414">Ask about</text><text x="331" y="232" style="fill:#141414">spam checks</text></g><rect x="260" y="174" width="142" height="88" fill="none" stroke="var(--text)" stroke-width="1.5"/></svg><div class="float" data-one>${ib('pointer', 'Select, V', '', 'aria-pressed="true"')}${ib('pencil', 'Pen, P')}${ib('square', 'Shape, R')}${ib('arrowUpRight', 'Arrow, A')}${ib('type', 'Text, T')}${ib('stickyNote', 'Note, N')}${ib('more', 'More')}</div></div>`);

const brain = [[150, 120, 9, 'Contact form'], [250, 70, 6, 'Uses Zod'], [270, 170, 6, 'Email only'], [90, 210, 6, 'Add tests'], [370, 120, 8, 'form.ts'], [470, 70, 5, ''], [480, 180, 5, '']];
card('SecondBrain', 'Agent Board', 380, `What the agents remember about a folder, as a map or a list.

- Bigger dots have more links. Names show when there is room and never overlap.
- Click a dot to read it, hop to linked ones, or forget it.
- The map uses one colour. Decisions, tasks, facts and files are filters with counts, so nothing depends on colour.`, ['33.1', '33.2', '33.3', '33.4', '33.5'],
`<div class="frame"><div class="toolbar"><b>Second brain</b><span class="t-small">my-website, 24 memories</span><span class="grow"></span>${seg(['Map', 'List'], 0, 'View')}${b('Summarize chats', 'sm')}${ib('x', 'Close', 'sm')}</div><div style="display:grid;grid-template-columns:minmax(0,1fr) 230px"><svg viewBox="0 0 560 270" role="img" aria-label="A map of linked memories"><g stroke="var(--line-hi)" stroke-width="1.5"><path d="M150 120L250 70M150 120L270 170M150 120L90 210M250 70L370 120M270 170L370 120M370 120L470 70M370 120L480 180" fill="none"/></g>${brain.map(([x, y, r, t], n) => `<circle cx="${x}" cy="${y}" r="${r}" fill="var(${n ? '--text-3' : '--text'})"/>${t ? `<text x="${x}" y="${y + r + 16}" text-anchor="middle" style="font:500 12px var(--font-ui);fill:var(--text-2)">${t}</text>` : ''}`).join('')}</svg><div class="stackv" style="padding:12px;border-left:1px solid var(--line)"><b>Contact form</b><span class="muted">Sent messages go to email only. Decided on 12 December.</span>${list([row('Uses Zod', { end: 'Decision' }), row('form.ts', { end: 'File' })])}<div class="line" style="gap:6px">${b('Copy', 'sm')}${b('Forget', 'quiet sm')}</div></div></div></div>`, 860);

/* ---------- Debugger ---------- */
card('Debugger', 'Debugger', 560, `Stops your program on a line and shows what is in memory.

- The code is in the middle, with values on the left and output below. The paused line is amber with an arrow.
- The controls are one small bar. Continue is blue while paused.
- When it can't start, a Note names the missing tool and installs it.`, ['35.1', '35.2', '35.3', '35.4', '35.5', '35.8'],
`<div class="app no-side frame" style="height:520px;grid-template-rows:44px minmax(0,1fr)">${title()}<nav class="rail" aria-label="Main">${ib('claude', 'Chats')}${ib('files', 'Files')}${ib('gitBranch', 'Changes')}${ib('layoutGrid', 'Board')}${ib('bug', 'Debugger', '', 'aria-current="true"')}<span class="grow"></span>${ib('gear', 'Settings')}</nav><div style="display:grid;grid-template-columns:250px minmax(0,1fr)"><aside class="side"><header>Variables</header>${list([row('<span class="t-code">data</span>', { ic: 'chevronDown' }), row('<span class="t-code">name</span>', { pad: 1, end: '"Mina"' }), row('<span class="t-code">tries</span>', { pad: 1, end: '<span class="warn-t">2, changed</span>' })])}<header>Call stack</header>${list([row('<span class="t-code">send</span>', { sel: 1, end: 'mail.ts:8' }), row('<span class="t-code">submit</span>', { sel: 0, end: 'form.ts:14' })], 'Call stack')}</aside><main style="display:grid;grid-template-rows:auto minmax(0,1fr) 150px;border-left:1px solid var(--line)"><div class="toolbar">${b('Continue', 'primary sm', 'play')}${ib('stepOver', 'Step over, F10', 'sm')}${ib('stepInto', 'Step into, F11', 'sm')}${ib('stepOut', 'Step out, Shift+F11', 'sm')}${ib('rotateCw', 'Restart', 'sm')}${ib('stop', 'Stop', 'sm')}<span class="grow"></span><span class="t-small">Paused on line 8</span></div>${code(['<K>export async function</K> <F>send</F>(data) {', ['bp', '  <K>const</K> tries = data.tries + <N>1</N>;'], ['paused', '  <K>const</K> reply = <K>await</K> fetch(<S>"/api/mail"</S>, { body: data });'], '  <K>return</K> reply;', '}'], 6)}<div style="border-top:1px solid var(--line)">${tabs(['Output', 'Console'], 0, 'Debug output')}<div class="term" style="padding-top:4px">Sending to mina@example.com</div></div></main></div></div>`, 1100);

card('Breakpoints', 'Debugger', 270, `The places where the program stops, and the values you are watching.

- A filled dot always stops. A ring stops only when its condition is true.
- Condition, hit count and log message are in the right-click menu, with an example in the box.
- Double-click a value to change it. Values dim while the program runs.`, ['35.6', '35.7'],
`<div class="cols"><aside class="side frame"><header>Breakpoints ${ib('trash', 'Remove all', 'sm')}</header><div class="row">${check('', 1)}<span class="dot err"></span><span class="grow file">mail.ts:7</span></div><div class="row">${check('', 1)}<span class="dot" style="background:none;border:2px solid var(--err);width:9px;height:9px"></span><span class="grow"><span class="file">form.ts:14</span> <span class="t-small">if tries > 2</span></span></div>${set('Stop on uncaught errors', sw('Stop on uncaught errors', 1))}${set('Stop on every error', sw('Stop on every error'))}</aside><aside class="side frame"><header>Watch ${ib('plus', 'Watch an expression', 'sm')}</header>${list([row('<span class="t-code">data.size</span>', { end: '4' }), row('<span class="t-code">reply.ok</span>', { end: 'Not available yet' })])}</aside></div>`);

/* ---------- Together and remote ---------- */
card('PeoplePanel', 'Together and remote', 330, `Who is in a shared session, and what they may do.

- It joins the rail only while a session is on. Sharing copies the link by itself.
- Each person has a name, a role and their own caret colour.
- A person asking to join shows a card in the corner, with read-only as the first choice.`, ['29.1', '29.3'],
`<div class="cols"><aside class="side frame"><header>3 people <span class="line" style="gap:6px"><span class="dot ok"></span><span class="t-small">Live</span></span></header><div class="line" style="flex-wrap:nowrap;gap:6px">${input('breeze://join/9f3k', 'Invite link', 'readonly')}${ib('copy', 'Copy link')}</div>${list([row('Mina', { pre: '<span class="person">MK</span>', end: 'Host' }), row('Jon', { pre: '<span class="person">JO</span>', end: 'Can edit' }), row('Ada', { pre: '<span class="person">AD</span>', end: 'Read-only' })])}${b('End session')}</aside><div class="toast" style="display:grid;gap:10px"><div class="line" style="flex-wrap:nowrap"><span class="person">SK</span><div><b>Sam wants to join</b><div class="t-small">my-website</div></div></div><div class="line" style="gap:6px;justify-content:flex-end">${b('Deny', 'quiet sm')}${b('Let edit', 'sm')}${b('Let read', 'primary sm')}</div></div></div>`);

card('SshHosts', 'Together and remote', 370, `Connects to other computers over SSH.

- Adding a host starts with one box: paste an SSH command and the fields fill in.
- The first connection shows the computer's key and asks. Passwords are never saved.
- Setup of this PC lists what will change before it starts.`, ['5.7', '17.1', '17.2', '17.3'],
`<div class="cols"><div class="stackv">${list([row('Home server', { ic: 'monitor', sub: 'mina@192.168.1.20', tail: tag('Connected', 'ok as-btn') }), row('Work machine', { ic: 'monitor', sub: 'mina@build.example.com', tail: '<span class="btn sm">Connect</span>' })])}<div class="line">${b('Add a computer', '', 'plus')}</div></div><div class="stackv"><label class="field"><span>Paste an SSH command</span><input class="input" value="ssh mina@192.168.1.20 -p 2222"></label><div class="cols" style="grid-template-columns:1fr 90px;gap:8px"><label class="field"><span>Computer</span><input class="input" value="192.168.1.20"></label><label class="field"><span>Port</span><input class="input" value="2222"></label></div><div class="line" style="justify-content:flex-end">${b('Cancel', 'quiet')}${b('Save', 'primary')}</div></div></div>`, 820);

card('Ports', 'Together and remote', 220, `Ports you forwarded from another computer.

- A tab beside Terminal that shows only while you are connected.
- Each row opens in the preview or in your browser.`, ['17.4'],
`<div>${[['3000', 'Home server', tag('Open', 'ok as-btn') + b('Preview', 'sm')], ['5432', 'Home server', tag('Connecting', 'as-btn')]].map(([n, h, t]) => `<div class="row two">${i('plug')}<span class="grow">Port ${n}<small>localhost:${n} from ${h}</small></span>${t}${ib('x', 'Stop port ' + n, 'sm')}</div>`).join('')}</div><div class="line">${b('Forward a port', '', 'plus')}</div>`);

/* ---------- Settings ---------- */
const nav = on => list(['General', 'Look', 'Keys', 'Agents', 'Connections', 'About'].map(n => row(n, { sel: n === on })), 'Sections');
card('SettingsWindow', 'Settings', 470, `A large dialog over the page you are on, with six sections.

- Rows are flat: no boxes and no lines. Each has at most one short line of help.
- Long sections split into pages with a SegmentedControl, so a page rarely scrolls.
- An option that depends on a switch appears when the switch turns on.
- Search looks through every row, forgives a typo, and opens the row it finds.
- General holds sound, saving, power and breaks. Connections holds SSH, Discord and shared sessions.`, ['5.1', '5.2', '5.3', '5.10', '5.12', '37.1'],
`<div class="dlg still" role="dialog" aria-label="Settings" style="width:760px"><div class="apart" style="margin-bottom:14px"><h2 class="t-dialog">Settings</h2><span class="line" style="flex-wrap:nowrap;gap:6px"><label class="input" style="width:200px">${i('search')}<input placeholder="Search" aria-label="Search settings"></label>${ib('x', 'Close')}</span></div><div class="settings"><div>${nav('General')}</div><div><div style="margin-bottom:8px">${seg(['Basics', 'Sound', 'Breaks'], 0, 'General')}</div>${set('Auto save', `<div style="width:190px">${dd('After a delay', ['Off', 'After a delay', 'When you leave the file'], 'Auto save')}</div>`)}${set('Power saver', `<div style="width:190px">${dd('Automatic', ['Automatic', 'Always on', 'Off'], 'Power saver')}</div>`, 'On now, because you are on battery')}${set('Show file path on hover', sw('Show file path on hover'))}${set('Show compiled JavaScript files', sw('Show compiled JavaScript files'))}${set('Panel sizes', b('Reset', 'sm'))}</div></div></div>`, 860);

card('LookSettings', 'Settings', 450, `Theme, background, fonts and code colours.

- Themes show as small windows. Changing one fades the whole app over.
- Glass and a picture are two choices of one setting, so they can't both be on. Their sliders show only then.
- Code colours and fonts show a live sample.`, ['5.4', '39.1', '39.2', '39.3'],
`<div class="cols" role="radiogroup" aria-label="Theme" style="grid-template-columns:repeat(3,1fr);gap:8px">${[['Dark', '#1b1b1b', '#262626', '#f2f2f2', 1], ['High contrast', '#000', '#141414', '#fff', 0], ['Light', '#fff', '#f0f0f0', '#141414', 0]].map(([n, w, p, c, on]) => `<button class="themecard" role="radio" aria-checked="${!!on}"><span class="mini" style="--w:${w};--p:${p};--i:${c}"><i></i><i></i><u></u><b></b></span><span class="line apart" style="flex-wrap:nowrap">${n}<span class="box round"><b></b></span></span></button>`).join('')}</div><div class="cols"><div>${set('Background', seg(['Plain', 'Picture', 'Glass'], 1, 'Background'))}${set('Picture strength', `<div style="width:190px">${range(40, { min: 10, unit: '%' }, 'Picture strength')}</div>`)}${set('Blur', `<div style="width:190px">${range(12, { max: 40, unit: 'px' }, 'Blur')}</div>`)}</div><div>${set('Code font', `<div style="width:190px">${dd('Google Sans Code', ['Google Sans Code', 'JetBrains Mono', 'Fira Code'], 'Code font')}</div>`)}${set('Code colours', `<div style="width:190px">${dd('Default', ['Default', 'Ocean', 'Sunset', 'Forest'], 'Code colours')}</div>`)}${set('Text size', `<div style="width:190px">${range(13, { min: 10, max: 24, unit: 'px' }, 'Text size')}</div>`)}</div></div><div class="frame">${code(['<K>const</K> <F>total</F> = prices.reduce((a, b) => a + b, <N>0</N>); <C>// live sample</C>'])}</div>`, 860);

card('KeySettings', 'Settings', 250, `Every shortcut, with search. Click one and press the new keys.

- While it waits, the box says so. Esc cancels and Backspace removes the shortcut.
- If another command had those keys, a Toast says which one lost them.
- Shortcuts are always written with a plus: Ctrl+Shift+P.`, ['4.10', '5.5'],
`<div style="max-width:560px"><div class="line" style="flex-wrap:nowrap;margin-bottom:8px"><label class="input">${i('search')}<input placeholder="Search shortcuts" aria-label="Search shortcuts"></label>${b('Reset all', 'quiet')}</div>${set('Search files and commands', '<span class="kbd">Ctrl+P</span>')}${set('Toggle terminal', '<span class="tag on as-btn">Press the new keys</span>')}${set('Start debugging', `<span class="line" style="gap:6px"><span class="kbd">F4</span>${ib('rotateCcw', 'Back to Ctrl+Shift+D', 'sm')}</span>`, 'Changed by you')}</div>`);

card('AgentSettings', 'Settings', 420, `Which agents you use, your keys and your standing instructions.

- Click an agent to make it the default. A missing one shows Install in the same place.
- One box takes any API key and works out which service it is for.
- Usage is not repeated here. It has its own page.`, ['5.6'],
`<div class="cols"><div class="stackv">${list([row('Claude Code', { pre: mark('claude'), sub: 'Opus 5.5', sel: 1, tail: tag('Default', 'on as-btn') }), row('Codex', { pre: mark('codex'), sub: 'Installed', sel: 0 }), row('Antigravity', { pre: mark('antigravity'), sub: 'Installed', sel: 0 }), row('Gemini', { pre: mark('gemini'), sub: 'API key', sel: 0 }), row('OpenCode', { pre: mark('opencode'), sub: 'Not installed', sel: 0, tail: '<span class="btn sm">Install</span>' }), row('Copilot', { pre: mark('copilot'), sub: 'Not installed', sel: 0, tail: '<span class="btn sm">Install</span>' })], 'Agents')}<label class="field"><span>Add an API key</span><input class="input" placeholder="Paste a key, or leave empty to look for a local model"></label></div><div class="stackv"><label class="field"><span>Instructions for every agent</span><textarea class="input" rows="3" style="height:auto;padding:8px 10px;resize:vertical">Use British spelling in comments.</textarea></label><div>${set('AI code suggestions', sw('AI code suggestions', 1))}${set('Remote Control', sw('Remote Control'), 'See Claude Code chats in the Claude app')}${set('Device Control', sw('Device Control'), 'Lets Claude use your mouse and keyboard. It asks first.')}</div></div></div>`, 860);

card('DiscordSettings', 'Settings', 220, `Shows friends on Discord what you are doing.

- The switch comes first. The rest appears when it is on.
- A live sample shows exactly what friends will see.`, ['5.8'],
`<div class="cols"><div>${set('Show activity on Discord', sw('Show activity on Discord', 1), 'Connected')}${set('Show project and file names', sw('Show project and file names'))}</div><div class="card"><span class="t-small">Friends will see</span><div class="line" style="flex-wrap:nowrap"><span class="mark app" style="width:40px;height:40px"></span><div><b>Breeze Code</b><div class="muted">Writing TypeScript</div><div class="t-small">12 minutes</div></div></div></div></div>`);

card('BreakTimer', 'Settings', 210, `Reminds you to rest.

- While it runs, a small ring with the time left sits in the search field. Click it to stop.
- At zero, the search field opens into one line of text with Snooze and Stop.`, ['5.9'],
`<div class="cols"><div>${set('Remind me to take a break', sw('Remind me to take a break', 1))}${set('Every', '<span class="input" style="width:110px"><input value="50" aria-label="Minutes"><span class="t-small">minutes</span></span>')}${set('After a break', seg(['Repeat', 'Once'], 0, 'After a break'))}</div><div class="stackv"><span class="input"><span class="ring" style="--p:70%"></span><span class="grow muted">Search my-website</span><span class="t-small">34:10</span></span><div class="card"><b>Look at something far away for a minute.</b><div class="acts">${b('Snooze 5 minutes', 'sm')}${b('Stop', 'primary sm')}</div></div></div></div>`);

card('AboutPage', 'Settings', 290, `Versions, build tools, language help and shortcuts.

- Anything missing has its Install button in the row.
- Run setup again, the tour and the release notes are here too.
- Memory use opens a list of what each part of the app takes, biggest first.
- Developer tools appear here once unlocked.`, ['5.11', '4.8'],
`<div class="cols"><div>${set('Breeze Code 1.2.8', b("What's new", 'sm'), 'Up to date')}${set('Keyboard shortcuts', b('Open', 'sm'))}${set('Setup and tour', b('Run again', 'sm'))}${set('Memory use', b('Show', 'sm'), '612 MB now')}</div><div>${set('Node.js', tag('Ready', 'ok as-btn'), 'Version 24.2')}${set('Python', b('Install', 'sm'), 'Not found')}${set('TypeScript help', tag('Ready', 'ok as-btn'))}</div></div>`);

/* ---------- Outside the window ---------- */
card('TrayMenu', 'Outside the window', 250, `What you see when the window is closed or behind others.

- The tray icon shows only while a task or a chat is still working.
- A notification appears only when the window isn't in front. Clicking it opens the right chat.`, ['36.3', '36.4', '36.5'],
`<div class="cols"><div>${pop(list([row('Open Breeze Code'), row('Check for broken links', { end: 'Pause' })]) + '<div class="t-small" style="padding:6px 8px">1 chat still working</div><hr>' + list([row('Stop all tasks'), row('Quit')]), 260)}</div><div class="toast"><span class="mark app" style="width:20px;height:20px"></span><div><b>Claude has a question</b><div class="t-small">Where should sent messages be stored?</div></div></div></div>`);

card('ErrorAlert', 'Outside the window', 170, `An optional loud alert when a program you ran fails.

- Off at first. When on, the window's edge turns red for three seconds and a sound plays.
- With less motion on, the edge shows once and doesn't flash.`, [], `<div class="frame" style="height:120px;display:grid;place-items:center;box-shadow:inset 0 0 0 3px var(--err)"><div class="line">${i('alert')}<span><b>app.py stopped with an error</b> <span class="muted">Line 14</span></span>${b('Show', 'sm')}</div></div>`);

/* ---------- Foundations ---------- */
card('Icons', 'Foundations', 620, `The whole icon set, at 16px with its names. Hover one to see its motion. Press one and the big icon turns into it.

- Hugeicons, stroke rounded. The motion follows Animate UI: a bell swings, an arrow moves its way, a file opens.
- An icon that changes its meaning turns into the new one, whichever two they are: change its data-i. It takes 350ms, and a new change picks up from where the lines are. Window buttons swap at once.
- Ask before adding one, and take it from the same set.`, [], `<div class="line" style="gap:16px;margin-bottom:12px"><span class="ico" id="big" data-i="play" style="width:48px;height:48px"></span><span class="grow"><b id="bigName">play</b><br><span class="muted">Press any icon below and this one turns into it</span></span><button class="btn" id="nextIcon">Next icon</button></div><script>(() => {
  const big = document.querySelector('#big'), name = document.querySelector('#bigName'), show = n => { big.dataset.i = name.textContent = n; };
  const some = ['play', 'pause', 'check', 'x', 'bell', 'gear', 'folder', 'folderOpen', 'copy', 'send'].filter(n => Breeze.icons.includes(n));
  document.querySelector('#nextIcon').onclick = () => show(some[(some.indexOf(big.dataset.i) + 1) % some.length]);
  document.querySelector('.stage').addEventListener('click', e => { const i = e.target.closest('.row')?.querySelector('.ico'); if (i) show(i.dataset.i); });
})()</script><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:2px">@ICONS@</div>`);

card('Logos', 'Foundations', 300, `Breeze's own marks, and the logo of every agent and service it works with.

- Every logo comes from the project's assets/brand and assets/icons folders, except GitHub's, which is in the app's own page. Never redraw, stretch or outline one.
- A logo with its own colours keeps them. A one-ink logo takes the text colour, so it works in dark and light.
- 16px in rows and menus, 18px in the rail. The name stands beside it, or is its label for screen readers.
- Codex shows the OpenAI logo.`, [], `<div class="line" style="gap:24px"><span class="wordmark"></span><span class="line">${mark('breeze')}<span class="muted">In the app</span></span><span class="line"><span class="mark app" style="width:32px;height:32px"></span><span class="muted">App icon</span></span></div><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:2px">${[['claude', 'Claude'], ['codex', 'Codex'], ['gemini', 'Gemini'], ['antigravity', 'Antigravity'], ['opencode', 'OpenCode'], ['copilot', 'GitHub Copilot'], ['deepseek', 'DeepSeek'], ['openrouter', 'OpenRouter'], ['ollama', 'Ollama, local models'], ['google', 'Google sign-in'], ['github', 'GitHub sign-in'], ['discord', 'Discord activity']].map(([m, n]) => `<div class="row">${mark(m)}<span class="grow clip">${n}</span></div>`).join('')}</div>`);

card('Motion', 'Foundations', 330, `The moves that all parts share. Press a button to play one.

- Menus and dialogs take 360 to 440ms to open and about 300ms to close.
- The edge in front of a sliding block takes 380ms and the edge behind 520ms, which makes the stretch.
- Hover changes take 120ms. Pressing a button shrinks it to 97%.
- Use ease-out for things that enter, spring for things that move to a new place, and spring-pop for ticks.`, [],
`<div class="cols"><div class="stackv"><button class="btn" data-replay=".pop" style="justify-self:start">Play a menu</button>${pop(list([row('Open folder', { end: 'Ctrl+O' }), row('Open recent'), row('Join a session')]), 240)}</div><div class="stackv"><button class="btn" data-replay=".dlg" style="justify-self:start">Play a dialog</button>${dlg('Delete this chat?', '<p class="muted">You can\'t get it back.</p>', b('Cancel', 'quiet') + b('Delete chat', 'danger'), 300)}</div><div class="stackv"><span class="muted">Choose another one</span>${seg(['Dark', 'Contrast', 'Light'], 0, 'Try it')}${tabs(['Skills', 'Plugins', 'MCP'], 0, 'Try it')}<div class="line">${sw('Drag me', 1)}${check('Tick me', 1)}</div></div></div>`, 900);
