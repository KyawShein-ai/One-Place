import '../entities/payment.dart';
import '../../../checkout/domain/entities/checkout_session.dart';

abstract class PaymentRepository {
  Future<({Payment payment, CheckoutSession checkout})> initialize({
    required String checkoutSessionId,
    required String method,
    required String idempotencyKey,
  });

  Future<PaymentProcessResult> processCard({
    required String paymentId,
    required String cardNumber,
    required int expMonth,
    required int expYear,
    required String cvv,
    required String holderName,
  });

  Future<PaymentProcessResult> processMobile({
    required String paymentId,
    required String wallet,
    required String phone,
    required String confirmationCode,
  });

  Future<Payment> cancel(String paymentId);
  Future<Payment> getStatus(String paymentId);
  Future<PaymentReceipt> getReceipt(String paymentId);
}
