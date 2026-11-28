import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const digest = await deriveKey(password, salt, 64) as Buffer;
  return `${salt}:${digest.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string) {
  const [salt, digest] = storedHash.split(':');
  const expected = Buffer.from(digest, 'hex');
  const actual = await deriveKey(password, salt, expected.length) as Buffer;
  return timingSafeEqual(expected, actual);
}

export function hashSession(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function digestCode(secret: string, challengeId: string, code: string) {
  return createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex');
}

export function equalDigest(first: string, second: string) {
  return timingSafeEqual(Buffer.from(first, 'hex'), Buffer.from(second, 'hex'));
}
