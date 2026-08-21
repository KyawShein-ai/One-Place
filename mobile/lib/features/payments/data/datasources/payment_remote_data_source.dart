import '../../../../core/network/api_client.dart';

class PaymentRemoteDataSource {
  PaymentRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> initialize({
    required String checkoutSessionId,
    required String method,
    required String idempotencyKey,
  }) {
    return _client.post(
      '/payments/initialize',
      body: {
        'checkoutSessionId': checkoutSessionId,
        'method': method,
        'idempotencyKey': idempotencyKey,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> process(
    String paymentId,
    Map<String, dynamic> body,
  ) {
    return _client.post(
      '/payments/$paymentId/process',
      body: body,
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> cancel(String paymentId) {
    return _client.post('/payments/$paymentId/cancel', authenticated: true);
  }

  Future<Map<String, dynamic>> getStatus(String paymentId) {
    return _client.get('/payments/$paymentId', authenticated: true);
  }

  Future<Map<String, dynamic>> getReceipt(String paymentId) {
    return _client.get('/payments/$paymentId/receipt', authenticated: true);
  }
}
