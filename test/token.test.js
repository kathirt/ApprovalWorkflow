const test = require('node:test');
const assert = require('node:assert/strict');

const { signApprovalToken, verifyApprovalToken } = require('../src/shared/token');

test('approval token round-trip', () => {
  const key = 'unit-test-key';
  const payload = { requestId: 'abc', decision: 'approve', exp: Date.now() + 60_000 };
  const token = signApprovalToken(key, payload);

  const verified = verifyApprovalToken(key, token);
  assert.equal(verified.ok, true);
  assert.equal(verified.payload.requestId, 'abc');
  assert.equal(verified.payload.decision, 'approve');
});

test('approval token rejects bad signature', () => {
  const key = 'unit-test-key';
  const payload = { requestId: 'abc', decision: 'approve', exp: Date.now() + 60_000 };
  const token = signApprovalToken(key, payload);

  const tampered = token.replace(/.$/, token.endsWith('A') ? 'B' : 'A');
  const verified = verifyApprovalToken(key, tampered);
  assert.equal(verified.ok, false);
});
