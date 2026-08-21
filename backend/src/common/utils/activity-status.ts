import { env } from '../../config/env';

export type ActivityStatus = 'active' | 'unactive';

export function activityCutoff(reference = new Date()): Date {
  return new Date(reference.getTime() - env.ACCOUNT_INACTIVITY_DAYS * 24 * 60 * 60 * 1000);
}

/** Server-authoritative activity from last login / last active / createdAt. */
export function resolveActivityStatus(input: {
  lastActiveAt?: Date | string | null;
  lastLoginAt?: Date | string | null;
  createdAt?: Date | string | null;
}, reference = new Date()): ActivityStatus {
  const cutoff = activityCutoff(reference);
  const stamp = input.lastActiveAt ?? input.lastLoginAt ?? input.createdAt;
  if (!stamp) return 'unactive';
  const date = stamp instanceof Date ? stamp : new Date(stamp);
  if (Number.isNaN(date.getTime())) return 'unactive';
  return date.getTime() >= cutoff.getTime() ? 'active' : 'unactive';
}

export function sellerTypeLabel(role?: string, sellerType?: string, sellerStatus?: string): string {
  if (role === 'admin') return 'Admin';
  if (sellerType === 'business' && (role === 'seller' || sellerStatus === 'verified')) {
    return 'Business Seller';
  }
  if (role === 'seller' || sellerStatus === 'verified') return 'Seller';
  return 'Buyer';
}
