// src/main/collabwire.ts: payloads too big for one relay frame go in parts.
const test = require('node:test');
const assert = require('node:assert/strict');
const { splitPayload, PartJoiner, MAX_MESSAGE, KIND_SYNC } = require('../src/main/collabwire.js');
const big = n => Uint8Array.from({ length: n }, (_, i) => i === 0 ? KIND_SYNC : (i * 7) & 0xff);

test('a small payload is sent as it is; a big one comes back whole', () => {
  const small = big(100), j = new PartJoiner();
  assert.deepEqual(splitPayload(small), [small]);
  assert.equal(j.add('a', small), small);
  const whole = big(MAX_MESSAGE * 3 + 17), parts = splitPayload(whole);
  assert.equal(parts.length, 4);
  assert.ok(parts.every(p => p.length <= MAX_MESSAGE));
  const other = splitPayload(big(MAX_MESSAGE + 5));
  assert.equal(j.add('b', other[0]), null); // another sender's parts in between
  const got = parts.map(p => j.add('a', p));
  assert.deepEqual(got.slice(0, 3), [null, null, null]);
  assert.ok(Buffer.from(got[3]).equals(Buffer.from(whole)));
});
test('parts out of turn, or of an absurd message, are dropped', () => {
  const parts = splitPayload(big(MAX_MESSAGE * 2)), j = new PartJoiner();
  assert.equal(j.add('a', parts[1]), null);
  assert.equal(j.add('a', parts[0]), null);
  assert.equal(j.add('a', parts[2]), null);
  assert.equal(j.add('a', parts[1]), null);
  assert.equal(j.add('a', Uint8Array.from([2, 0, 0, 0xff, 0xff, 1])), null);
  assert.equal(j.add('a', Uint8Array.from([2, 0, 1, 0xff, 0xff, 1])), null);
});
