import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const dummy = `${'00'.repeat(16)}:${'00'.repeat(64)}`;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, options, (error, result) => {
      if (error) reject(error);
      else resolve(result);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt)).toString('hex')}`;
}

export async function verifyPassword(
  password: string,
  hash: string | undefined,
): Promise<boolean> {
  const value = hash ?? dummy;
  if (!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(value)) return false;
  const [salt, expected] = value.split(':');
  const actual = await derive(password, Buffer.from(salt, 'hex'));
  return Boolean(hash) && timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}

export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
