import '../../../../core/network/api_client.dart';

class WatchRemoteDataSource {
  WatchRemoteDataSource(this._client);

  final ApiClient _client;

  Future<void> addWatch(String productId) async {
    await _client.post('/watches/$productId', authenticated: true);
  }

  Future<void> removeWatch(String productId) async {
    await _client.delete('/watches/$productId', authenticated: true);
  }
}
