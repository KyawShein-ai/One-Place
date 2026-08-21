import '../../../../core/network/api_client.dart';

class CartRemoteDataSource {
  CartRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> getCart() {
    return _client.get('/cart', authenticated: true);
  }

  Future<Map<String, dynamic>> addItem({
    required String productId,
    required int quantity,
    List<Map<String, dynamic>> selectedOptions = const [],
  }) {
    return _client.post(
      '/cart/items',
      body: {
        'productId': productId,
        'quantity': quantity,
        if (selectedOptions.isNotEmpty) 'selectedOptions': selectedOptions,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> updateItem({
    required String productId,
    required int quantity,
    String variantKey = '',
  }) {
    return _client.patch(
      '/cart/items/$productId',
      body: {
        'quantity': quantity,
        if (variantKey.isNotEmpty) 'variantKey': variantKey,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> removeItem(String productId, {String variantKey = ''}) {
    final path = variantKey.isEmpty
        ? '/cart/items/$productId'
        : '/cart/items/$productId?variantKey=${Uri.encodeQueryComponent(variantKey)}';
    return _client.delete(path, authenticated: true);
  }

  Future<Map<String, dynamic>> clear() {
    return _client.delete('/cart', authenticated: true);
  }
}
