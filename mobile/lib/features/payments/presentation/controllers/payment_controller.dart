import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../checkout/domain/entities/checkout_session.dart';
import '../../domain/entities/payment.dart';
import '../../domain/repositories/payment_repository.dart';

class PaymentController extends ChangeNotifier {
  PaymentController(this._paymentRepository);

  final PaymentRepository _paymentRepository;

  bool _disposed = false;
  bool isInitializing = false;
  bool isProcessing = false;
  String? errorMessage;
  Payment? payment;
  CheckoutSession? checkout;
  OrderBrief? order;
  PaymentReceipt? receipt;

  Future<Payment?> initialize({
    required String checkoutSessionId,
    required String method,
    required String idempotencyKey,
  }) async {
    if (isInitializing || isProcessing) return null;
    isInitializing = true;
    errorMessage = null;
    _safeNotify();

    try {
      final result = await _paymentRepository.initialize(
        checkoutSessionId: checkoutSessionId,
        method: method,
        idempotencyKey: idempotencyKey,
      );
      payment = result.payment;
      checkout = result.checkout;
      return payment;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to initialize payment.',
      );
      return null;
    } finally {
      isInitializing = false;
      _safeNotify();
    }
  }

  Future<PaymentProcessResult?> processCard({
    required String cardNumber,
    required int expMonth,
    required int expYear,
    required String cvv,
    required String holderName,
  }) async {
    final paymentId = payment?.id;
    if (paymentId == null || isProcessing) return null;
    isProcessing = true;
    errorMessage = null;
    _safeNotify();

    try {
      final result = await _paymentRepository.processCard(
        paymentId: paymentId,
        cardNumber: cardNumber,
        expMonth: expMonth,
        expYear: expYear,
        cvv: cvv,
        holderName: holderName,
      );
      payment = result.payment;
      order = result.order;
      receipt = result.payment.receipt;
      return result;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Payment could not be completed.',
      );
      return null;
    } finally {
      isProcessing = false;
      _safeNotify();
    }
  }

  Future<PaymentProcessResult?> processMobile({
    required String wallet,
    required String phone,
    required String confirmationCode,
  }) async {
    final paymentId = payment?.id;
    if (paymentId == null || isProcessing) return null;
    isProcessing = true;
    errorMessage = null;
    _safeNotify();

    try {
      final result = await _paymentRepository.processMobile(
        paymentId: paymentId,
        wallet: wallet,
        phone: phone,
        confirmationCode: confirmationCode,
      );
      payment = result.payment;
      order = result.order;
      receipt = result.payment.receipt;
      return result;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Payment could not be completed.',
      );
      return null;
    } finally {
      isProcessing = false;
      _safeNotify();
    }
  }

  Future<void> refreshStatus() async {
    final paymentId = payment?.id;
    if (paymentId == null) return;
    try {
      payment = await _paymentRepository.getStatus(paymentId);
      receipt = payment?.receipt;
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
    }
    _safeNotify();
  }

  Future<PaymentReceipt?> loadReceipt() async {
    final paymentId = payment?.id;
    if (paymentId == null) return null;
    try {
      receipt = await _paymentRepository.getReceipt(paymentId);
      return receipt;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Receipt is not available yet.',
      );
      _safeNotify();
      return null;
    }
  }

  void clearError() {
    errorMessage = null;
  }

  void _safeNotify() {
    if (_disposed) return;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
