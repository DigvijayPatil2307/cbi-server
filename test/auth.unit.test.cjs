const assert = require('node:assert/strict');
const test = require('node:test');
const { digestCode, equalDigest, hashPassword, hashSession, verifyPassword } = require('../dist/modules/auth/auth-crypto');
const { AuthAttempts } = require('../dist/modules/auth/auth-attempts.service');
const { readSessionCookie } = require('../dist/modules/auth/auth.guard');

test('password hashes have unique salts and verify only the original password', async () => {
  const password = 'test-password-only';
  const [first, second] = await Promise.all([hashPassword(password), hashPassword(password)]);
  assert.notEqual(first, second);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword(password + '!', first), false);
});

test('OTP digests bind the code to both the challenge and server secret', () => {
  const original = digestCode('secret-a', 'challenge-one', '000001');
  assert.equal(equalDigest(original, digestCode('secret-a', 'challenge-one', '000001')), true);
  assert.equal(equalDigest(original, digestCode('secret-a', 'challenge-two', '000001')), false);
  assert.equal(equalDigest(original, digestCode('secret-b', 'challenge-one', '000001')), false);
  assert.equal(equalDigest(original, digestCode('secret-a', 'challenge-one', '000002')), false);
});

test('only the admin session cookie is read and its token is stored as a digest', () => {
  const request = (cookie) => ({ headers: { cookie } });
  assert.equal(readSessionCookie(request('__next_hmr_refresh_hash__=11')), undefined);
  assert.equal(readSessionCookie(request('other=first; sg_admin_session=raw-token')), 'raw-token');
  assert.match(hashSession('raw-token'), /^[a-f0-9]{64}$/);
  assert.notEqual(hashSession('raw-token'), hashSession('changed-token'));
});

test('auth attempts are isolated by key and return 429 after the window limit', () => {
  const attempts = new AuthAttempts();
  attempts.check('first', 2, 2000);
  attempts.check('first', 2, 2000);
  assert.throws(() => attempts.check('first', 2, 2000), (failure) => failure.getStatus() === 429);
  assert.doesNotThrow(() => attempts.check('another', 2, 2000));
});
