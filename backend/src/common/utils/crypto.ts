import { createHash, randomBytes, randomInt } from 'crypto';

export function createSecureToken(size = 32): string {
  return randomBytes(size).toString('hex');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function createNumericOtp(): string {
  return randomInt(100000, 1000000).toString();
}
