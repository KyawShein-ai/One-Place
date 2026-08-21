import '../../../../core/network/api_client.dart';

class ReportRemoteDataSource {
  ReportRemoteDataSource(this._client);

  final ApiClient _client;

  Future<void> reportProduct({
    required String productId,
    required String reason,
    String? details,
  }) async {
    final body = <String, dynamic>{
      'reason': reason,
    };
    final trimmed = details?.trim();
    if (trimmed != null && trimmed.isNotEmpty) {
      body['details'] = trimmed;
    }
    await _client.post(
      '/reports/products/$productId',
      body: body,
      authenticated: true,
    );
  }
}
