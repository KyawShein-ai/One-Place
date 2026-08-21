import '../../../marketplace/domain/entities/product.dart';
import '../../domain/entities/checkout_session.dart';
import '../../domain/repositories/checkout_repository.dart';
import '../datasources/checkout_remote_data_source.dart';

class CheckoutRepositoryImpl implements CheckoutRepository {
  CheckoutRepositoryImpl(this._remote);

  final CheckoutRemoteDataSource _remote;

  CheckoutSession _parse(Map<String, dynamic> response) {
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return CheckoutSession.fromJson(data);
  }

  @override
  Future<CheckoutSession> buyNow({
    required String productId,
    required int quantity,
    required DeliveryInfo delivery,
    String? idempotencyKey,
    List<SelectedProductOption> selectedOptions = const [],
  }) async {
    return _parse(
      await _remote.buyNow(
        productId: productId,
        quantity: quantity,
        delivery: delivery,
        idempotencyKey: idempotencyKey,
        selectedOptions: selectedOptions.map((item) => item.toJson()).toList(),
      ),
    );
  }

  @override
  Future<CheckoutSession> fromCart({
    required DeliveryInfo delivery,
    String? idempotencyKey,
  }) async {
    return _parse(
      await _remote.fromCart(
        delivery: delivery,
        idempotencyKey: idempotencyKey,
      ),
    );
  }

  @override
  Future<CheckoutSession> getCheckout(String checkoutId) async {
    return _parse(await _remote.getCheckout(checkoutId));
  }
}
