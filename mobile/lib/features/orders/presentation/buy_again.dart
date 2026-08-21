import '../../marketplace/domain/entities/product.dart';
import '../domain/entities/order.dart';

/// Cart payload for Buy Again. Never copies historical price or variantKey.
class BuyAgainCartInput {
  const BuyAgainCartInput({
    required this.productId,
    required this.selectedOptions,
    this.quantity = 1,
  });

  final String productId;
  final List<SelectedProductOption> selectedOptions;
  final int quantity;
}

BuyAgainCartInput buyAgainCartInput(OrderItem item) {
  return BuyAgainCartInput(
    productId: item.productId,
    selectedOptions: item.selectedOptions,
    quantity: 1,
  );
}
