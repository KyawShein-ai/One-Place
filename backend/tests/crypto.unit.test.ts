import { describe, expect, it } from 'vitest';
import { createNumericOtp, hashToken } from '../src/common/utils/crypto';

describe('crypto helpers', () => {
  it('creates a 6-digit numeric OTP', () => {
    const otp = createNumericOtp();
    expect(otp).toMatch(/^\d{6}$/);
  });

  it('hashes tokens deterministically', () => {
    expect(hashToken('sample-token')).toBe(hashToken('sample-token'));
    expect(hashToken('sample-token')).not.toBe(hashToken('different-token'));
  });
});
