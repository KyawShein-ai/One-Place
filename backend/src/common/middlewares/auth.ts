import type { NextFunction, Request, Response } from 'express';
import * as jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { SessionRepository } from '../../modules/auth/session.repository';
import type { JwtPayload, UserRole } from '../../modules/auth/auth.types';
import { UserRepository } from '../../modules/users/user.repository';
import {
  ADMIN_ACCESS_COOKIE,
  ADMIN_CSRF_HEADER,
  verifyAdminCsrfToken,
} from '../../modules/auth/admin-auth-cookies';
import { AppError } from '../errors/app-error';
import { extractIpAddress } from '../utils/request-context';

const sessionRepository = new SessionRepository();
const userRepository = new UserRepository();

const CSRF_SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function getResolvedUser(req: Request) {
  return req.currentUserDoc;
}

async function bindSessionUser(
  req: Request,
  payload: JwtPayload,
  options?: { touchActivity?: boolean },
): Promise<boolean> {
  const touchActivity = options?.touchActivity ?? true;

  if (!payload.sid || !payload.sub) {
    return false;
  }

  const session = await sessionRepository.findById(payload.sid);
  if (!session || session.expiresAt <= new Date()) {
    if (session) {
      await sessionRepository.deleteById(session._id.toString());
    }
    return false;
  }

  if (String(session.userId) !== String(payload.sub)) {
    return false;
  }

  if (touchActivity) {
    await sessionRepository.touchSession(payload.sid, extractIpAddress(req));
  }

  const user = touchActivity
    ? await userRepository.touchLastActiveAtAndGet(payload.sub)
    : await userRepository.findById(payload.sub);
  if (!user) {
    return false;
  }

  req.user = payload;
  req.currentUserDoc = user;
  return true;
}

async function resolveBearerUser(req: Request, options?: { touchActivity?: boolean }): Promise<boolean> {
  const header = req.headers.authorization;
  if (!header) {
    return false;
  }

  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) {
    return false;
  }

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    }) as JwtPayload;

    const ok = await bindSessionUser(req, payload, options);
    if (ok) {
      req.authSource = 'bearer';
    }
    return ok;
  } catch {
    return false;
  }
}

async function resolveAdminCookieUser(
  req: Request,
  options?: { touchActivity?: boolean },
): Promise<boolean> {
  const token = req.cookies?.[ADMIN_ACCESS_COOKIE];
  if (!token || typeof token !== 'string') {
    return false;
  }

  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      algorithms: ['HS256'],
    }) as JwtPayload;

    const ok = await bindSessionUser(req, payload, options);
    if (ok) {
      req.authSource = 'cookie';
    }
    return ok;
  } catch {
    return false;
  }
}

function enforceCookieCsrf(req: Request): void {
  if (req.authSource !== 'cookie') {
    return;
  }
  if (CSRF_SAFE_METHODS.has(req.method.toUpperCase())) {
    return;
  }

  const headerValue = req.headers[ADMIN_CSRF_HEADER];
  const token = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  const sid = req.user?.sid;
  const sub = req.user?.sub;

  if (!sid || !sub || !verifyAdminCsrfToken(token, sid, sub)) {
    throw new AppError('CSRF validation failed.', 403, 'CSRF_INVALID');
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const viaBearer = await resolveBearerUser(req, { touchActivity: true });
    if (viaBearer) {
      enforceCookieCsrf(req);
      next();
      return;
    }

    const viaCookie = await resolveAdminCookieUser(req, { touchActivity: true });
    if (viaCookie) {
      enforceCookieCsrf(req);
      next();
      return;
    }

    const header = req.headers.authorization;
    if (!header && !req.cookies?.[ADMIN_ACCESS_COOKIE]) {
      next(new AppError('Authentication is required.', 401, 'UNAUTHORIZED'));
      return;
    }

    if (header) {
      const [scheme] = header.split(' ');
      if (scheme !== 'Bearer') {
        next(new AppError('Authorization header is invalid.', 401, 'UNAUTHORIZED'));
        return;
      }
    }

    next(new AppError('Invalid or expired token.', 401, 'UNAUTHORIZED'));
  } catch (error) {
    next(error);
  }
}

/**
 * Attaches req.user when a valid Bearer token is present.
 * Does not fail the request when the token is missing or invalid.
 * Skips session/lastActive writes to keep public marketplace reads cheap.
 * Admin cookies are intentionally ignored here (public marketplace reads).
 */
export async function optionalAuthenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  await resolveBearerUser(req, { touchActivity: false });
  next();
}

export async function requireActiveAccount(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    next(new AppError('Unauthorized request.', 401, 'UNAUTHORIZED'));
    return;
  }

  const user = getResolvedUser(req) ?? await userRepository.findById(req.user.sub);
  if (!user) {
    next(new AppError('Unauthorized request.', 401, 'UNAUTHORIZED'));
    return;
  }

  req.currentUserDoc = user;
  const status = user.status ?? 'ACTIVE';
  if (status !== 'ACTIVE') {
    next(new AppError('This account is not available.', 403, 'ACCOUNT_UNAVAILABLE'));
    return;
  }

  next();
}

export async function requireVerifiedEmail(req: Request, _res: Response, next: NextFunction): Promise<void> {
  if (!req.user) {
    next(new AppError('Unauthorized request.', 401, 'UNAUTHORIZED'));
    return;
  }

  const user = getResolvedUser(req) ?? await userRepository.findById(req.user.sub);
  if (!user) {
    next(new AppError('Unauthorized request.', 401, 'UNAUTHORIZED'));
    return;
  }

  req.currentUserDoc = user;
  if (!user.verifiedEmail) {
    next(new AppError('Email verification is required to continue.', 403, 'EMAIL_NOT_VERIFIED'));
    return;
  }

  next();
}

export function authorize(roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Unauthorized request.', 401, 'UNAUTHORIZED'));
      return;
    }

    // Prefer live DB role over JWT claim so demotions/seller approvals apply immediately.
    const role = (req.currentUserDoc?.role ?? req.user.role) as UserRole;
    if (!roles.includes(role)) {
      next(new AppError('You are not allowed to perform this action.', 403, 'FORBIDDEN'));
      return;
    }

    next();
  };
}
