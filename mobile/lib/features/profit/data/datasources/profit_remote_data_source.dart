import '../../../../core/network/api_client.dart';

class ProfitRemoteDataSource {
  ProfitRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> fetchSummary({required String range}) {
    final encoded = Uri.encodeQueryComponent(range);
    return _client.get(
      '/seller/profits/summary?range=$encoded',
      authenticated: true,
    );
  }
}
