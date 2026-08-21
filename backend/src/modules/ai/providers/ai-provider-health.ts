import type { AiFailureCode, AiProviderId } from './ai-provider.types';

const cooldownUntil = new Map<AiProviderId, number>();

export const MAX_PROVIDER_RETRY_AFTER_SECONDS = 15 * 60;
const MAX_RETRY_AFTER_MS = MAX_PROVIDER_RETRY_AFTER_SECONDS * 1000;
export const AUTH_COOLDOWN_SECONDS = 15 * 60;
export const UNAVAILABLE_COOLDOWN_SECONDS = 2 * 60;
export const RATE_LIMIT_DEFAULT_SECONDS = 60;
export const INVALID_RESPONSE_COOLDOWN_SECONDS = 30;

export function resetAiProviderHealth(): void {
  cooldownUntil.clear();
}

export function isProviderInCooldown(id: AiProviderId, now = Date.now()): boolean {
  const until = cooldownUntil.get(id);
  if (!until) return false;
  if (until <= now) {
    cooldownUntil.delete(id);
    return false;
  }
  return true;
}

export function remainingCooldownMs(id: AiProviderId, now = Date.now()): number {
  const until = cooldownUntil.get(id) ?? 0;
  return Math.max(0, until - now);
}

function cooldownMsFor(code: AiFailureCode, retryAfterSeconds?: number, status?: number): number {
  if (status === 401 || status === 403) {
    return AUTH_COOLDOWN_SECONDS * 1000;
  }
  if (code === 'RATE_LIMITED') {
    const fromHeader =
      retryAfterSeconds && retryAfterSeconds > 0
        ? retryAfterSeconds * 1000
        : RATE_LIMIT_DEFAULT_SECONDS * 1000;
    return Math.min(MAX_RETRY_AFTER_MS, fromHeader);
  }
  if (code === 'TIMEOUT' || code === 'PROVIDER_UNAVAILABLE' || code === 'PROVIDER_ERROR') {
    return UNAVAILABLE_COOLDOWN_SECONDS * 1000;
  }
  if (code === 'INVALID_RESPONSE') {
    return INVALID_RESPONSE_COOLDOWN_SECONDS * 1000;
  }
  return RATE_LIMIT_DEFAULT_SECONDS * 1000;
}

export function soonestConfiguredCooldownMs(
  configuredIds: readonly AiProviderId[],
  now = Date.now(),
): number {
  let soonest = Number.POSITIVE_INFINITY;
  for (const id of configuredIds) {
    const remaining = remainingCooldownMs(id, now);
    if (remaining > 0 && remaining < soonest) {
      soonest = remaining;
    }
  }
  return Number.isFinite(soonest) ? soonest : 0;
}

export function markProviderFailure(
  id: AiProviderId,
  code: AiFailureCode,
  retryAfterSeconds?: number,
  now = Date.now(),
  status?: number,
): void {
  cooldownUntil.set(id, now + cooldownMsFor(code, retryAfterSeconds, status));
}

export function parseRetryAfterSeconds(header: string | null): number | undefined {
  if (!header) return undefined;
  const asNumber = Number(header);
  if (Number.isFinite(asNumber) && asNumber >= 0) {
    return asNumber;
  }
  const asDate = Date.parse(header);
  if (!Number.isNaN(asDate)) {
    return Math.max(0, (asDate - Date.now()) / 1000);
  }
  return undefined;
}
