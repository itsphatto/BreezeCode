// Source-text checks: setup's steps (breeze.html) and the scripts and styles that work them must name the same parts.
// $() on a part that isn't there throws while the page loads, and Breeze opens blank.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8');
const page = read('renderer/breeze.html'), steps = read('renderer/breeze/onboarding.ts'), setup = read('renderer/breeze/setup.ts');

test('every setup part the scripts look up by id is on the page', () => {
  const ids = new Set([...(steps + setup).matchAll(/['"`(\s,]#(ob[A-Z]\w*|rescan)/g)].map(m => m[1]));
  assert.ok(ids.size > 6);
  for (const id of ids) assert.ok(page.includes(`id="${id}"`), id);
});

test('both sign-in panels have the parts startSignIn and its events fill in', () => {
  const dialog = /const SIGNIN_PANEL = `([\s\S]*?)`;/.exec(steps)[1];
  const step = page.slice(page.indexOf('id="obSignin"'), page.indexOf('id="obConnected"'));
  for (const [name, html] of [['dialog', dialog], ['step', step]]) {
    for (const part of ['choices', 'wait', 'error', 'errorText', 'msg', 'code', 'codeText', 'copy', 'openPage', 'cancel']) {
      assert.ok(html.includes(`data-si="${part}"`), `${name}: ${part}`);
    }
  }
});

test('every icon the page asks for exists', () => {
  const icons = read('renderer/breeze/platform.ts');
  for (const [, name] of page.matchAll(/data-i="(\w+)"/g)) assert.match(icons, new RegExp(`^  ${name}:`, 'm'), name);
});

test('the launch plays on the very first start only, decided before start-up saves anything', () => {
  const main = read('main/main.ts');
  assert.match(main, /let firstStart = !fs\.existsSync\(statePath\(\)\);/);
  assert.match(main, /if \(firstStart && !startHidden\) createSplash\(/);
  assert.ok(main.indexOf('let firstStart') < main.indexOf('applyPower(power.state());'));
});

test('the splash holds its pop until main.ts lets it go', () => {
  assert.match(read('main/main.ts'), /classList\.add\('go'\)/);
  assert.match(read('renderer/launch.css'), /:root\.splash:not\(\.go\)[^{]*\{\s*opacity: \.01;\s*animation: none;/);
});

test('the welcome has no button, so whatever shows it also moves it on', () => {
  const welcome = page.slice(page.indexOf('data-step="0"'), page.indexOf('data-step="1"'));
  assert.doesNotMatch(welcome, /<button/);
  const init = read('renderer/breeze/init.ts'), reveal = /const reveal = [\s\S]*?\n\};/.exec(init)[0];
  assert.match(reveal, /goStep\(STEP\.name\)/);
  assert.match(/async function replayLaunch[\s\S]*?\n\}/.exec(init)[0], /welcomeTimers\.forEach\(clearTimeout\);/);
});

test('the name step has no button, so Enter goes on, and its size and typewriter line follow the text', () => {
  const name = page.slice(page.indexOf('data-step="1"'), page.indexOf('data-step="2"'));
  assert.doesNotMatch(name, /<button/);
  assert.match(steps, /e\.key !== 'Enter' \|\| e\.isComposing[\s\S]{0,120}requestSubmit\(\)/);
  assert.match(steps, /\$\('#obNameForm'\)\.onsubmit/);
  assert.match(steps, /\['input', 'selectionchange'\][^\n]*placeName\)/);
});

test('the agent and build tools steps follow sign-in, and every build tool has a logo', () => {
  assert.match(steps, /signIn: 2, agent: 3, tools: 4, home: 5/);
  const at = id => page.lastIndexOf('data-step="', page.indexOf(`id="${id}"`));
  for (const [id, n] of [['obAgentList', 3], ['obToolList', 4], ['homeTitle', 5]]) assert.ok(page.startsWith(`data-step="${n}"`, at(id)), id);
  const table = /const OB_TOOLS[\s\S]*?\n\};/.exec(setup)[0], icons = read('renderer/breeze/languages.ts');
  const used = [...table.matchAll(/icon: '(\w+)'/g)].map(m => m[1]);
  assert.ok(used.length > 8);
  for (const icon of used) assert.match(icons, new RegExp(`^  ${icon}: `, 'm'), icon);
});

test('the "onboarding" code plays the launch before the welcome', () => {
  assert.match(read('renderer/breeze/settings.ts'), /v === ONBOARDING_CODE\) \{ closeModal\(\); void replayLaunch\(\);/);
  const replay = /async function replayLaunch[\s\S]*?\n\}/.exec(read('renderer/breeze/init.ts'))[0];
  // The page goes back to the welcome only once the launch covers it, and the launch is always lifted again.
  assert.match(replay, /prepend\(intro\);[\s\S]*wait\(800\);[\s\S]*backToOnboarding\(STEP\.welcome\);[^\n]*\n\s*stopObMotion\(\);[^\n]*\n\s*await liftLaunch\(intro\);/);
});

test("Home's New file and New folder start in a view of their own, not in the folder that was open", () => {
  const file = /async function newUntitledFile[\s\S]*?\n\}/.exec(setup)[0];
  // Cancelling the name, or staying in the folder, leaves everything as it was.
  assert.match(file, /if \(!name\) return;\s+if \(rootInfo && !\(await closeFolderCmd\(\)\)\) return;\s+enterIde\(\);\s+const b = untitledBuffer\(name\);/);
  const folder = /async function chooseProject[\s\S]*?\n\}/.exec(setup)[0];
  assert.match(folder, /if \(create && !rootInfo\) resetWorkspace\(\);[^\n]*\n\s+await loadWorkspace\(r\);/);
});

test("every part of Home the scripts look up by id is on the page, and none of its actions is lost", () => {
  const ask = read('renderer/breeze/homeask.ts');
  const ids = new Set([...(steps + setup + ask + read('renderer/breeze/home.ts')).matchAll(/['"`(\s,]#(home[A-Z]\w*)/g)].map(m => m[1]));
  assert.ok(ids.size > 15);
  for (const id of ids) assert.ok(page.includes(`id="${id}"`), id);
  for (const run of ['chooseProject(false)', 'chooseProject(true)', 'chooseFile()', 'newUntitledFile()', 'cloneRepo(url)', 'joinTyped(link)']) assert.ok(setup.includes(run), run);
  for (const id of [...page.matchAll(/popovertarget="(home\w+)"/g)].map(m => m[1])) assert.match(page, new RegExp(`<form class="home-pop" id="${id}" popover`), id);
  assert.ok(page.includes('breeze/homeask.js') && page.includes('breeze/home.js'));
  // A button inside the prompt's form would send it unless it says it is a plain button.
  for (const id of ['pickFolder', 'pickFile', 'createFile', 'createFolder', 'cloneRepo', 'homeJoin', 'homeAskDir']) assert.match(page, new RegExp(`<button[^>]*type="button"[^>]*id="${id}"`), id);
  // A message sent from Home gets a chat of its own before it is put in the panel's box, so a draft there survives.
  assert.ok(ask.indexOf('newAgentTabAction(s);') > 0 && ask.indexOf('newAgentTabAction(s);') < ask.indexOf('s.prompt.value = text;'));
});
