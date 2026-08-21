import { createHash, randomBytes } from 'crypto';
import type {
  PaymentInitRequest,
  PaymentInitResult,
  PaymentProcessRequest,
  PaymentProvider,
  PaymentProviderOutcome,
} from './payment-provider';

const SESSION_TTL_MS = 15 * 60 * 1000;

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

function luhnValid(number: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = number.length - 1; i >= 0; i -= 1) {
    let n = Number(number[i]);
    if (Number.isNaN(n)) {
      return false;
    }
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function detectBrand(number: string): string {
  if (/^4/.test(number)) return 'visa';
  if (/^5[1-5]/.test(number) || /^2[2-7]/.test(number)) return 'mastercard';
  if (/^3[47]/.test(number)) return 'amex';
  return 'card';
}

/**
 * Internal checkout provider used for development, tests, and explicit
 * staging opt-in. Simulates card/mobile authorization outcomes without
 * calling an external gateway. Sensitive card/CVV data is never stored
 * or logged.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'internal_checkout';

  async initialize(request: PaymentInitRequest): Promise<PaymentInitResult> {
    const seed = `${request.idempotencyKey}:${request.transactionId}:${request.amount}`;
    const providerReference = `CHK_${createHash('sha256').update(seed).digest('hex').slice(0, 24).toUpperCase()}`;
    return {
      provider: this.name,
      providerReference,
      expiresAt: new Date(Date.now() + SESSION_TTL_MS),
      status: 'pending',
    };
  }

  async process(request: PaymentProcessRequest): Promise<PaymentProviderOutcome> {
    if (request.expiresAt.getTime() <= Date.now()) {
      return {
        outcome: 'expired',
        failureCode: 'PAYMENT_EXPIRED',
        failureReason: 'This payment session has expired. Please try again.',
      };
    }

    if (request.input.method === 'card') {
      return this.processCard(request);
    }
    return this.processMobile(request);
  }

  private processCard(request: PaymentProcessRequest): PaymentProviderOutcome {
    const input = request.input;
    if (input.method !== 'card') {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_METHOD',
        failureReason: 'Invalid payment method.',
      };
    }

    const number = digitsOnly(input.cardNumber ?? '');
    if (number.length < 13 || number.length > 19 || !luhnValid(number)) {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_CARD',
        failureReason: 'Please enter a valid card number.',
      };
    }

    const now = new Date();
    const expMonth = input.expMonth ?? 0;
    const expYear = input.expYear ?? 0;
    const expOk =
      expYear > now.getFullYear() ||
      (expYear === now.getFullYear() && expMonth >= now.getMonth() + 1);
    if (expMonth < 1 || expMonth > 12 || !expOk) {
      return {
        outcome: 'failed',
        failureCode: 'CARD_EXPIRED',
        failureReason: 'This card appears to be expired.',
      };
    }

    if (!input.cvv || !/^\d{3,4}$/.test(input.cvv)) {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_CVV',
        failureReason: 'Please enter a valid security code.',
      };
    }

    if (!input.holderName?.trim() || input.holderName.trim().length < 2) {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_HOLDER',
        failureReason: 'Please enter the cardholder name.',
      };
    }

    // Deterministic QA scenarios (never logged as full PAN).
    if (number.endsWith('0002')) {
      return {
        outcome: 'failed',
        failureCode: 'CARD_DECLINED',
        failureReason: 'Your card was declined. Please try another card.',
      };
    }
    if (number.endsWith('0069')) {
      return {
        outcome: 'expired',
        failureCode: 'PAYMENT_TIMEOUT',
        failureReason: 'Payment timed out. Please try again.',
      };
    }
    if (number.endsWith('0001')) {
      return {
        outcome: 'cancelled',
        failureCode: 'PAYMENT_CANCELLED',
        failureReason: 'Payment was cancelled.',
      };
    }

    return {
      outcome: 'succeeded',
      providerReference: request.providerReference,
      cardBrand: detectBrand(number),
      cardLast4: number.slice(-4),
    };
  }

  private processMobile(request: PaymentProcessRequest): PaymentProviderOutcome {
    const input = request.input;
    if (input.method !== 'mobile') {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_METHOD',
        failureReason: 'Invalid payment method.',
      };
    }

    const phone = digitsOnly(input.phone);
    if (phone.length < 8 || phone.length > 15) {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_PHONE',
        failureReason: 'Please enter a valid mobile number.',
      };
    }

    if (!['kbz', 'wave', 'other'].includes(input.wallet)) {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_WALLET',
        failureReason: 'Please select a mobile payment option.',
      };
    }

    const code = (input.confirmationCode ?? '').trim();
    if (code === '000000') {
      return {
        outcome: 'failed',
        failureCode: 'MOBILE_DECLINED',
        failureReason: 'Mobile payment was declined. Please try again.',
      };
    }
    if (code === '999999') {
      return {
        outcome: 'cancelled',
        failureCode: 'PAYMENT_CANCELLED',
        failureReason: 'Payment was cancelled.',
      };
    }
    if (code === '111111') {
      return {
        outcome: 'expired',
        failureCode: 'PAYMENT_TIMEOUT',
        failureReason: 'Payment timed out. Please try again.',
      };
    }
    if (!/^\d{6}$/.test(code) || code !== '123456') {
      return {
        outcome: 'failed',
        failureCode: 'INVALID_CONFIRMATION',
        failureReason: 'Invalid confirmation code. Please try again.',
      };
    }

    return {
      outcome: 'succeeded',
      providerReference: request.providerReference,
      mobileWallet: input.wallet,
    };
  }
}

export function createTransactionId(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(6).toString('hex').toUpperCase();
  return `TXN_${stamp}_${rand}`;
}

export function createOrderNumber(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(3).toString('hex').toUpperCase();
  return `OP-${stamp}-${rand}`;
}
