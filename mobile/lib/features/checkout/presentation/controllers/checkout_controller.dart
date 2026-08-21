import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../checkout/domain/entities/checkout_session.dart';
import '../../../checkout/domain/repositories/checkout_repository.dart';
import '../../../marketplace/domain/entities/product.dart';

class CheckoutController extends ChangeNotifier {
  CheckoutController(this._checkoutRepository);

  final CheckoutRepository _checkoutRepository;

  bool _disposed = false;
  bool isSubmitting = false;
  String? errorMessage;
  CheckoutSession? session;

  Future<CheckoutSession?> createBuyNow({
    required String productId,
    required int quantity,
    required DeliveryInfo delivery,
    String? idempotencyKey,
    List<SelectedProductOption> selectedOptions = const [],
  }) async {
    if (isSubmitting) return null;
    isSubmitting = true;
    errorMessage = null;
    _safeNotify();

    try {
      session = await _checkoutRepository.buyNow(
        productId: productId,
        quantity: quantity,
        delivery: delivery,
        idempotencyKey: idempotencyKey,
        selectedOptions: selectedOptions,
      );
      return session;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to start checkout.',
      );
      return null;
    } finally {
      isSubmitting = false;
      _safeNotify();
    }
  }

  Future<CheckoutSession?> createFromCart({
    required DeliveryInfo delivery,
    String? idempotencyKey,
  }) async {
    if (isSubmitting) return null;
    isSubmitting = true;
    errorMessage = null;
    _safeNotify();

    try {
      session = await _checkoutRepository.fromCart(
        delivery: delivery,
        idempotencyKey: idempotencyKey,
      );
      return session;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to start checkout.',
      );
      return null;
    } finally {
      isSubmitting = false;
      _safeNotify();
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
