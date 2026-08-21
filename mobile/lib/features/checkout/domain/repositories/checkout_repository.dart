import '../../../marketplace/domain/entities/product.dart';
import '../entities/checkout_session.dart';

abstract class CheckoutRepository {
  Future<CheckoutSession> buyNow({
    required String productId,
    required int quantity,
    required DeliveryInfo delivery,
    String? idempotencyKey,
    List<SelectedProductOption> selectedOptions,
  });

  Future<CheckoutSession> fromCart({
    required DeliveryInfo delivery,
    String? idempotencyKey,
  });

  Future<CheckoutSession> getCheckout(String checkoutId);
}
