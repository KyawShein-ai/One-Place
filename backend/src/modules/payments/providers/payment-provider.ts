export type PaymentProviderMethod = 'card' | 'mobile';

export type PaymentProviderOutcome =
  | { outcome: 'succeeded'; providerReference: string; cardBrand?: string; cardLast4?: string; mobileWallet?: string }
  | { outcome: 'failed'; failureCode: string; failureReason: string }
  | { outcome: 'cancelled'; failureCode: string; failureReason: string }
  | { outcome: 'expired'; failureCode: string; failureReason: string };

export interface PaymentInitRequest {
  amount: number;
  currency: string;
  method: PaymentProviderMethod;
  transactionId: string;
  idempotencyKey: string;
  buyerId: string;
  checkoutSessionId: string;
}

export interface PaymentInitResult {
  provider: string;
  providerReference: string;
  expiresAt: Date;
  status: 'pending';
}

export interface CardPaymentInput {
  method: 'card';
  /** Digits only; never persisted. Required for non-production mock auth only. */
  cardNumber?: string;
  expMonth?: number;
  expYear?: number;
  /** Never persisted or logged. Required for non-production mock auth only. */
  cvv?: string;
  holderName?: string;
}

export interface MobilePaymentInput {
  method: 'mobile';
  wallet: 'kbz' | 'wave' | 'other';
  phone: string;
  /** Simulated confirmation code; never persisted. Non-production mock only. */
  confirmationCode?: string;
}

export type PaymentProcessInput = CardPaymentInput | MobilePaymentInput;

export interface PaymentProcessRequest {
  amount: number;
  currency: string;
  transactionId: string;
  providerReference: string;
  input: PaymentProcessInput;
  expiresAt: Date;
}

/**
 * Provider interface — swap MockPaymentProvider for an approved live gateway
 * later without rewriting checkout/order flows. No live PSP is wired today.
 */
export interface PaymentProvider {
  readonly name: string;
  initialize(request: PaymentInitRequest): Promise<PaymentInitResult>;
  process(request: PaymentProcessRequest): Promise<PaymentProviderOutcome>;
}
