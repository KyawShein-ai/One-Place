import '../../../../core/network/api_client.dart';
import '../../domain/entities/nrc_ocr_result.dart';

class VerificationRemoteDataSource {
  VerificationRemoteDataSource(this._client);

  final ApiClient _client;

  Future<NrcOcrResult> submitNrc({
    String? imageBase64,
    String? nrcImagePath,
  }) async {
    final payload = await _client.post(
      '/verification/nrc/submit',
      authenticated: true,
      body: {
        if (nrcImagePath != null) 'nrcImagePath': nrcImagePath,
      },
    );
    final data = payload['data'];
    return NrcOcrResult.fromJson(
      data is Map<String, dynamic> ? data : const <String, dynamic>{},
    );
  }

  Future<Map<String, dynamic>> requestSellerVerification({
    String? faceImagePath,
    String? nrcImagePath,
    double? longitude,
    double? latitude,
  }) {
    return _client.post(
      '/verification/seller/request',
      authenticated: true,
      body: {
        if (faceImagePath != null) 'faceImagePath': faceImagePath,
        if (nrcImagePath != null) 'nrcImagePath': nrcImagePath,
        if (longitude != null) 'longitude': longitude,
        if (latitude != null) 'latitude': latitude,
      },
    );
  }
}
