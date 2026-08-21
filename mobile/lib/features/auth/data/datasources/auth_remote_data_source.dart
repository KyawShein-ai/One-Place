import '../../../../core/network/api_client.dart';
import '../../../../core/session/device_metadata_resolver.dart';

class AuthRemoteDataSource {
  AuthRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> login({
    required String email,
    required String password,
    required SessionDeviceMetadata deviceMetadata,
  }) async {
    return _client.post('/auth/login', body: {
      'email': email,
      'password': password,
      ...deviceMetadata.toJson(),
    });
  }

  Future<Map<String, dynamic>> refreshSession({
    required String refreshToken,
    required SessionDeviceMetadata deviceMetadata,
  }) {
    return _client.post('/auth/refresh', body: {
      'refreshToken': refreshToken,
      ...deviceMetadata.toJson(),
    });
  }

  Future<void> logout() async {
    await _client.post('/auth/logout', authenticated: true);
  }

  Future<void> logoutAll() async {
    await _client.post('/auth/logout-all', authenticated: true);
  }

  Future<Map<String, dynamic>> listSessions() {
    return _client.get('/auth/sessions', authenticated: true);
  }

  Future<void> register({
    required String fullName,
    required String phone,
    required String email,
    required String password,
    required bool acceptedTerms,
    required bool acceptedPrivacyPolicy,
  }) async {
    await _client.post('/auth/register', body: {
      'fullName': fullName,
      'phone': phone,
      'email': email,
      'password': password,
      'acceptedTerms': acceptedTerms,
      'acceptedPrivacyPolicy': acceptedPrivacyPolicy,
    });
  }

  Future<void> resendRegistrationOtp({required String email}) async {
    await _client.post('/auth/register/resend-otp', body: {'email': email});
  }

  Future<void> verifyRegistrationOtp({
    required String email,
    required String otp,
  }) async {
    await _client.post('/auth/register/verify-otp', body: {
      'email': email,
      'otp': otp,
    });
  }

  Future<void> requestPasswordResetOtp({required String email}) async {
    await _client
        .post('/auth/forgot-password/request-otp', body: {'email': email});
  }

  Future<void> resendPasswordResetOtp({required String email}) async {
    await _client
        .post('/auth/forgot-password/resend-otp', body: {'email': email});
  }

  Future<Map<String, dynamic>> verifyPasswordResetOtp({
    required String email,
    required String otp,
  }) {
    return _client.post('/auth/forgot-password/verify-otp', body: {
      'email': email,
      'otp': otp,
    });
  }

  Future<void> resetPassword({
    required String email,
    required String resetToken,
    required String password,
  }) async {
    await _client.post('/auth/reset-password', body: {
      'email': email,
      'resetToken': resetToken,
      'password': password,
    });
  }
}
