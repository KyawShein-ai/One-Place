import '../../../marketplace/domain/entities/product.dart';
import '../../domain/entities/cart.dart';
import '../../domain/repositories/cart_repository.dart';
import '../datasources/cart_remote_data_source.dart';

class CartRepositoryImpl implements CartRepository {
  CartRepositoryImpl(this._remote);

  final CartRemoteDataSource _remote;

  Cart _parse(Map<String, dynamic> response) {
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Cart.fromJson(data);
  }

  @override
  Future<Cart> getCart() async => _parse(await _remote.getCart());

  @override
  Future<Cart> addItem({
    required String productId,
    required int quantity,
    List<SelectedProductOption> selectedOptions = const [],
  }) async {
    return _parse(
      await _remote.addItem(
        productId: productId,
        quantity: quantity,
        selectedOptions: selectedOptions.map((item) => item.toJson()).toList(),
      ),
    );
  }

  @override
  Future<Cart> updateItem({
    required String productId,
    required int quantity,
    String variantKey = '',
  }) async {
    return _parse(
      await _remote.updateItem(
        productId: productId,
        quantity: quantity,
        variantKey: variantKey,
      ),
    );
  }

  @override
  Future<Cart> removeItem(String productId, {String variantKey = ''}) async {
    return _parse(await _remote.removeItem(productId, variantKey: variantKey));
  }

  @override
  Future<Cart> clear() async => _parse(await _remote.clear());
}
