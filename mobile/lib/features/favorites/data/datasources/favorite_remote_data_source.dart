import '../../../../core/network/api_client.dart';

class FavoriteRemoteDataSource {
  FavoriteRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> getFavorites({
    int page = 1,
    int limit = 20,
  }) {
    return _client.get(
      '/favorites?page=$page&limit=$limit',
      authenticated: true,
    );
  }

  Future<void> addFavorite(String productId) async {
    await _client.post('/favorites/$productId', authenticated: true);
  }

  Future<void> removeFavorite(String productId) async {
    await _client.delete('/favorites/$productId', authenticated: true);
  }
}
