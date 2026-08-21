import '../../../../core/network/api_client.dart';

class NotificationRemoteDataSource {
  NotificationRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> listReceipts({
    int limit = 30,
    String? cursor,
  }) {
    final params = <String, String>{
      'limit': '$limit',
      if (cursor != null && cursor.isNotEmpty) 'cursor': cursor,
    };
    final query = params.entries
        .map((entry) =>
            '${Uri.encodeQueryComponent(entry.key)}=${Uri.encodeQueryComponent(entry.value)}')
        .join('&');
    return _client.get('/notifications/receipts?$query', authenticated: true);
  }

  Future<Map<String, dynamic>> markRead(String id) {
    return _client.patch(
      '/notifications/receipts/$id/read',
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> markAllRead() {
    return _client.post(
      '/notifications/receipts/read-all',
      authenticated: true,
    );
  }
}
