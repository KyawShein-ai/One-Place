import '../../../marketplace/domain/entities/product.dart';
import '../entities/cart.dart';

abstract class CartRepository {
  Future<Cart> getCart();
  Future<Cart> addItem({
    required String productId,
    required int quantity,
    List<SelectedProductOption> selectedOptions,
  });
  Future<Cart> updateItem({
    required String productId,
    required int quantity,
    String variantKey,
  });
  Future<Cart> removeItem(String productId, {String variantKey = ''});
  Future<Cart> clear();
}
