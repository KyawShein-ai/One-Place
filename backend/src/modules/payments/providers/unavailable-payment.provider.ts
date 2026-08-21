import { AppError } from '../../../common/errors/app-error';
import type {
  PaymentInitRequest,
  PaymentInitResult,
  PaymentProcessRequest,
  PaymentProvider,
  PaymentProviderOutcome,
} from './payment-provider';

export const PAYMENT_PROVIDER_UNAVAILABLE_CODE = 'PAYMENT_PROVIDER_UNAVAILABLE';
export const PAYMENT_PROVIDER_UNAVAILABLE_MESSAGE =
  'Online payments are not available. A live payment provider has not been configured.';

/**
 * Fail-closed stand-in used when NODE_ENV=production and mock charges are not
 * explicitly opted in. This is not a payment service provider.
 */
export class UnavailablePaymentProvider implements PaymentProvider {
  readonly name = 'unavailable';

  async initialize(_request: PaymentInitRequest): Promise<PaymentInitResult> {
    throw new AppError(
      PAYMENT_PROVIDER_UNAVAILABLE_MESSAGE,
      503,
      PAYMENT_PROVIDER_UNAVAILABLE_CODE,
    );
  }

  async process(_request: PaymentProcessRequest): Promise<PaymentProviderOutcome> {
    return {
      outcome: 'failed',
      failureCode: PAYMENT_PROVIDER_UNAVAILABLE_CODE,
      failureReason: PAYMENT_PROVIDER_UNAVAILABLE_MESSAGE,
    };
  }
}
