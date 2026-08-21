import { createHmac, timingSafeEqual } from 'crypto';
import type { CookieOptions, Response } from 'express';
import { env } from '../../config/env';

/** HttpOnly admin access JWT cookie (API host). */
export const ADMIN_ACCESS_COOKIE = 'op_admin_at';

/** Header required for cookie-authenticated mutating requests. */
export const ADMIN_CSRF_HEADER = 'x-csrf-token';

function csrfSecret(): string {
  return `${env.JWT_ACCESS_SECRET}:admin-csrf-v1`;
}

/**
 * Stateless synchronizer CSRF token bound to session + user.
 * Safe to return to the SPA in JSON (not a session secret like the JWT).
 * Cross-origin SPAs cannot read API-domain cookies, so double-submit via
 * readable cookie is not used; the SPA stores this value in memory and
 * sends it as X-CSRF-Token.
 */
export function createAdminCsrfToken(sessionId: string, userId: string): string {
  return createHmac('sha256', csrfSecret()).update(`${sessionId}:${userId}`).digest('base64url');
}

export function verifyAdminCsrfToken(
  token: string | undefined,
  sessionId: string,
  userId: string,
): boolean {
  if (!token || typeof token !== 'string') {
    return false;
  }
  const expected = createAdminCsrfToken(sessionId, userId);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

function parseExpiresToMs(value: string): number {
  const match = /^(\d+)([smhd])$/i.exec(value.trim());
  if (!match) {
    return 15 * 60 * 1000;
  }
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  if (unit === 's') return amount * 1000;
  if (unit === 'm') return amount * 60 * 1000;
  if (unit === 'h') return amount * 60 * 60 * 1000;
  if (unit === 'd') return amount * 24 * 60 * 60 * 1000;
  return 15 * 60 * 1000;
}

export function adminAccessCookieMaxAgeMs(): number {
  return parseExpiresToMs(env.JWT_ACCESS_EXPIRES_IN);
}

export function adminAccessCookieOptions(): CookieOptions {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    // Cross-origin admin SPA ↔ API requires None; Secure is mandatory with None in browsers.
    // Production always Secure. Non-production uses Secure=false so http://localhost tests work.
    secure: isProd,
    sameSite: 'none',
    path: '/',
    maxAge: adminAccessCookieMaxAgeMs(),
  };
}

export function clearAdminAccessCookieOptions(): CookieOptions {
  const isProd = env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: 'none',
    path: '/',
    maxAge: 0,
  };
}

export function setAdminAccessCookie(res: Response, accessToken: string): void {
  res.cookie(ADMIN_ACCESS_COOKIE, accessToken, adminAccessCookieOptions());
}

export function clearAdminAccessCookie(res: Response): void {
  res.clearCookie(ADMIN_ACCESS_COOKIE, clearAdminAccessCookieOptions());
}
