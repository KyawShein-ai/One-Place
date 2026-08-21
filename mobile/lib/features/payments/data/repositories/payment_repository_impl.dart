import '../../../checkout/domain/entities/checkout_session.dart';
import '../../domain/entities/payment.dart';
import '../../domain/repositories/payment_repository.dart';
import '../datasources/payment_remote_data_source.dart';

class PaymentRepositoryImpl implements PaymentRepository {
  PaymentRepositoryImpl(this._remote);

  final PaymentRemoteDataSource _remote;

  @override
  Future<({Payment payment, CheckoutSession checkout})> initialize({
    required String checkoutSessionId,
    required String method,
    required String idempotencyKey,
  }) async {
    final response = await _remote.initialize(
      checkoutSessionId: checkoutSessionId,
      method: method,
      idempotencyKey: idempotencyKey,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return (
      payment: Payment.fromJson(data['payment'] as Map<String, dynamic>? ?? {}),
      checkout: CheckoutSession.fromJson(
        data['checkout'] as Map<String, dynamic>? ?? {},
      ),
    );
  }

  PaymentProcessResult _parseProcess(Map<String, dynamic> response) {
    final data = response['data'] as Map<String, dynamic>? ?? {};
    final orderJson = data['order'];
    return PaymentProcessResult(
      payment: Payment.fromJson(data['payment'] as Map<String, dynamic>? ?? {}),
      order: orderJson is Map<String, dynamic>
          ? OrderBrief.fromJson(orderJson)
          : null,
    );
  }

  @override
  Future<PaymentProcessResult> processCard({
    required String paymentId,
    required String cardNumber,
    required int expMonth,
    required int expYear,
    required String cvv,
    required String holderName,
  }) async {
    return _parseProcess(
      await _remote.process(paymentId, {
        'method': 'card',
        'cardNumber': cardNumber,
        'expMonth': expMonth,
        'expYear': expYear,
        'cvv': cvv,
        'holderName': holderName,
      }),
    );
  }

  @override
  Future<PaymentProcessResult> processMobile({
    required String paymentId,
    required String wallet,
    required String phone,
    required String confirmationCode,
  }) async {
    return _parseProcess(
      await _remote.process(paymentId, {
        'method': 'mobile',
        'wallet': wallet,
        'phone': phone,
        'confirmationCode': confirmationCode,
      }),
    );
  }

  @override
  Future<Payment> cancel(String paymentId) async {
    final response = await _remote.cancel(paymentId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Payment.fromJson(data);
  }

  @override
  Future<Payment> getStatus(String paymentId) async {
    final response = await _remote.getStatus(paymentId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Payment.fromJson(data);
  }

  @override
  Future<PaymentReceipt> getReceipt(String paymentId) async {
    final response = await _remote.getReceipt(paymentId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return PaymentReceipt.fromJson(data);
  }
}
