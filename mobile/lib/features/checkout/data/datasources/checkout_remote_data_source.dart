import '../../../../core/network/api_client.dart';
import '../../domain/entities/checkout_session.dart';

class CheckoutRemoteDataSource {
  CheckoutRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> buyNow({
    required String productId,
    required int quantity,
    required DeliveryInfo delivery,
    String? idempotencyKey,
    List<Map<String, dynamic>> selectedOptions = const [],
  }) {
    return _client.post(
      '/checkout/buy-now',
      body: {
        'productId': productId,
        'quantity': quantity,
        'delivery': delivery.toJson(),
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
        if (selectedOptions.isNotEmpty) 'selectedOptions': selectedOptions,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> fromCart({
    required DeliveryInfo delivery,
    String? idempotencyKey,
  }) {
    return _client.post(
      '/checkout/cart',
      body: {
        'delivery': delivery.toJson(),
        if (idempotencyKey != null) 'idempotencyKey': idempotencyKey,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> getCheckout(String checkoutId) {
    return _client.get('/checkout/$checkoutId', authenticated: true);
  }
}
