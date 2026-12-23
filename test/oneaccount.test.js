const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { stripTypeScriptTypes } = require('node:module');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.ts'), 'utf8');

// The account functions, cut out of main.ts (which needs Electron) to run on a made-up state file.
function accounts(state) {
  const code = src.slice(src.indexOf('const accountId = '), src.indexOf('app.whenReady().then(forgetOtherAccounts)'));
  const forgotten = [];
  const saveState = patch => { state = JSON.parse(JSON.stringify({ ...state, ...patch })); };
  const api = new Function('loadState', 'saveState', 'forgetSignIn', `${stripTypeScriptTypes(code)}; return { setAccount, forgetOtherAccounts };`)(
    () => structuredClone(state), saveState, id => forgotten.push(id));
  return { ...api, forgotten, state: () => state };
}
const mina = { provider: 'GitHub', login: 'mina' }, work = { provider: 'Google', login: 'work@example.com' };

test('accounts remembered by an older version are forgotten, except the one in use', () => {
  const a = accounts({ lastRoot: 'x', user: mina, accounts: [work, mina] });
  a.forgetOtherAccounts();
  assert.deepEqual(a.forgotten, ['Google:work@example.com']);
  assert.deepEqual(a.state(), { lastRoot: 'x', user: mina });
});

test('signing in replaces the account, and signing in to the same one keeps its new tokens', () => {
  const a = accounts({ user: mina });
  a.setAccount({ ...mina, name: 'Mina' });
  assert.deepEqual(a.forgotten, []);
  a.setAccount(work);
  assert.deepEqual(a.forgotten, ['GitHub:mina']);
  assert.deepEqual(a.state(), { user: work });
});
