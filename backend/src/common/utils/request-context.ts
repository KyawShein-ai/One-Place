import type { Request } from 'express';

export function extractIpAddress(req: Request): string {
  const forwardedFor = req.headers['x-forwarded-for'];
  if (typeof forwardedFor === 'string' && forwardedFor.trim().length > 0) {
    return forwardedFor.split(',')[0].trim();
  }

  return req.ip || 'unknown';
}

export function resolveAuditDevice(req: Request): string {
  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.deviceName === 'string' && body.deviceName.trim().length > 0) {
    return body.deviceName.trim();
  }

  const userAgent = req.headers['user-agent'];
  if (typeof userAgent === 'string' && userAgent.trim().length > 0) {
    return userAgent.trim();
  }

  return 'unknown-device';
}
