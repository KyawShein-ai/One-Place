const blockedDisposableEmailDomains = new Set([
  '10minutemail.com',
  'guerrillamail.com',
  'mailinator.com',
  'tempmail.com',
]);

const emailPattern = /^(?!.*\.\.)[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]{0,61}[A-Z0-9])?)+$/i;
const myanmarPhonePattern = /^959\d{7,9}$/;
const specialCharacterPattern = /[^A-Za-z0-9]/;
const commonWeakPasswords = new Set([
  '12345678',
  'aaaaaaaa',
  'password',
  'password123',
  'qwerty123',
]);

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function getEmailDomain(email: string): string {
  return normalizeEmail(email).split('@')[1] ?? '';
}

export function isDisposableEmailDomain(email: string): boolean {
  const domain = getEmailDomain(email);
  if (!domain) {
    return false;
  }

  return [...blockedDisposableEmailDomains].some(
    (blockedDomain) => domain === blockedDomain || domain.endsWith(`.${blockedDomain}`),
  );
}

export function isValidEmailAddress(email: string): boolean {
  const normalized = normalizeEmail(email);
  return emailPattern.test(normalized);
}

export function normalizeMyanmarPhone(phone: string): string {
  const sanitized = phone.trim().replace(/[\s\-()+]/g, '');

  if (sanitized.startsWith('09')) {
    return `959${sanitized.slice(2)}`;
  }

  if (sanitized.startsWith('959')) {
    return sanitized;
  }

  return sanitized;
}

export function isValidMyanmarPhone(phone: string): boolean {
  return myanmarPhonePattern.test(normalizeMyanmarPhone(phone));
}

export function getPasswordValidationError(password: string): string | null {
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }

  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.';
  }

  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.';
  }

  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.';
  }

  if (!specialCharacterPattern.test(password)) {
    return 'Password must include at least one special character.';
  }

  const lowered = password.toLowerCase();
  if (commonWeakPasswords.has(lowered)) {
    return 'Password is too weak. Choose a stronger password.';
  }

  if (/^(.)\1+$/.test(password)) {
    return 'Password is too weak. Choose a stronger password.';
  }

  return null;
}

export function isStrongPassword(password: string): boolean {
  return getPasswordValidationError(password) == null;
}

export function getBlockedDisposableEmailDomains(): string[] {
  return [...blockedDisposableEmailDomains];
}
