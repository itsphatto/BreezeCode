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
