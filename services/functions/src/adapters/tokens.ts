import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** 128-bit random, URL-safe. */
export function newToken(): string {
  return randomBytes(16).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Constant-time string comparison (equal-length buffers only). */
export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

export function verifyEditToken(raw: string | undefined, storedHash: string): boolean {
  return raw !== undefined && raw.length > 0 && safeEqual(hashToken(raw), storedHash);
}

/** "atul@gmail.com" → "a***@gmail.com" */
export function maskEmail(email: string): string {
  const [user = '', domain = ''] = email.split('@');
  return `${user.slice(0, 1)}***@${domain}`;
}
