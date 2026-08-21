import '../../../../core/network/api_client.dart';
import '../../../../core/network/image_upload_client.dart';

class ProfileRemoteDataSource {
  ProfileRemoteDataSource(this._client, this._imageUploadClient);

  final ApiClient _client;
  final ImageUploadClient _imageUploadClient;

  Future<Map<String, dynamic>> fetchProfile() {
    return _client.get('/users/profile', authenticated: true);
  }

  Future<Map<String, dynamic>> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  }) {
    return _client.patch(
      '/users/profile',
      authenticated: true,
      body: {
        if (fullName != null) 'fullName': fullName,
        if (phone != null) 'phone': phone,
        if (profileImageUrl != null) 'profileImageUrl': profileImageUrl,
      },
    );
  }

  Future<String> uploadImage(String filePath) async {
    final result = await _imageUploadClient.uploadImage(filePath);
    return result.url;
  }
}
