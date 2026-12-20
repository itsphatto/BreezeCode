const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { Log, errorText } = require('../src/main/log.js');

const temp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'breeze-log-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('lines are added with a time, and keys are cut out', t => {
  const file = path.join(temp(t), 'sub', 'breeze.log');
  new Log(file).write('first');
  new Log(file).write('401 for sk-ant-api03-abcdefgh12345 with Bearer abc.def.ghi123');
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^\d{4}-\d\d-\d\dT.* first$/);
  assert.match(lines[1], /401 for \[key\] with \[key\]$/);
});

test('a full log moves aside once, and a folder that cannot be written is ignored', t => {
  const dir = temp(t), file = path.join(dir, 'breeze.log');
  const log = new Log(file, 100);
  for (let i = 0; i < 9; i++) log.write(`line ${i} ${'x'.repeat(40)}`);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['breeze.log', 'breeze.log.old']);
  assert.ok(fs.statSync(file).size < 250);
  assert.match(fs.readFileSync(file, 'utf8'), /line 8/);
  new Log(path.join(file, 'under-a-file', 'x.log')).write('nowhere'); // must not throw
});

test('an error is logged with its stack, anything else as text', () => {
  assert.match(errorText(new Error('boom')), /boom[^]*at /);
  assert.equal(errorText('plain'), 'plain');
});
