// What the terminal's input line sends to a running program (runCommand in src/renderer/breeze/terminal.ts, a page
// script, so it is lifted out of its source and run on its own).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { stripTypeScriptTypes } = require('node:module');
const src = fs.readFileSync(path.join(__dirname, '..', 'src/renderer/breeze/terminal.ts'), 'utf8').replace(/\r\n/g, '\n');
const runCommand = src.match(/\n(async function runCommand\b[\s\S]*?\n})\n/)[1];

async function typed(session, line) {
  const sent = [];
  const ctx = vm.createContext({
    activeTermSession: session, background: () => {}, termWrite: () => {},
    api: { term: { write: (id, text) => { sent.push([id, text]); } } },
  });
  vm.runInContext(stripTypeScriptTypes(runCommand), ctx);
  await ctx.runCommand(line);
  return sent;
}

// ssh -tt gives the far side a terminal, where Enter is a carriage return: a Windows server never runs a line that
// ends in \n alone.
test('an SSH tab ends each line with the Enter key (\\r)', async () => {
  assert.deepEqual(await typed({ proc: 7, remote: true }, 'hostname'), [[7, 'hostname\r']]);
  assert.deepEqual(await typed({ proc: 7, remote: true }, ''), [[7, '\r']]);
});

test('a program running on this computer still gets a newline on its input', async () => {
  assert.deepEqual(await typed({ proc: 3 }, 'Ada'), [[3, 'Ada\n']]);
});
