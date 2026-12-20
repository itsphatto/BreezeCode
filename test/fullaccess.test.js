const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.ts'), 'utf8');

test('full access is off unless the user turned it on, and changing it closes waiting Claude processes', () => {
  assert.match(src, /const fullAccess = \(\) => loadState\(\)\.agentFullAccess === true;/);
  assert.match(src, /handle\('agent:fullAccess'[^]{0,200}saveState\(\{ agentFullAccess: on \}\);[^]{0,120}rcClose\(h\)/);
  assert.match(src, /const rcKey = .*fullAccess\(\)\]\);/);
});
