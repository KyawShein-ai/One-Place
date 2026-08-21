import '../../../../core/network/api_client.dart';

class OrderRemoteDataSource {
  OrderRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> listBuyerOrders({
    int page = 1,
    int limit = 20,
    String? status,
  }) {
    final params = <String, String>{
      'page': '$page',
      'limit': '$limit',
      if (status != null && status.isNotEmpty) 'status': status,
    };
    final query = params.entries
        .map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}')
        .join('&');
    return _client.get('/orders?$query', authenticated: true);
  }

  Future<Map<String, dynamic>> getBuyerOrder(String orderId) {
    return _client.get('/orders/$orderId', authenticated: true);
  }

  Future<Map<String, dynamic>> getBuyerReceipt(String orderId) {
    return _client.get('/orders/$orderId/receipt', authenticated: true);
  }

  Future<Map<String, dynamic>> cancelBuyerOrder(String orderId) {
    return _client.post('/orders/$orderId/cancel', authenticated: true);
  }

  Future<Map<String, dynamic>> listSellerOrders({
    int page = 1,
    int limit = 20,
  }) {
    return _client.get(
      '/orders/seller?page=$page&limit=$limit',
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> getSellerOrder(String orderId) {
    return _client.get('/orders/seller/$orderId', authenticated: true);
  }

  Future<Map<String, dynamic>> updateSellerStatus({
    required String orderId,
    required String status,
  }) {
    return _client.patch(
      '/orders/seller/$orderId/status',
      body: {'status': status},
      authenticated: true,
    );
  }
}
