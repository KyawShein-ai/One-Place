import '../../../../core/network/api_client.dart';

class CategoryRemoteDataSource {
  CategoryRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> listCategories() {
    return _client.get('/categories');
  }
}
