import '../../../../core/session/device_metadata_resolver.dart';
import '../../domain/entities/auth_user.dart';
import '../../domain/entities/device_session.dart';
import '../../domain/repositories/auth_repository.dart';
import '../datasources/auth_remote_data_source.dart';

class AuthRepositoryImpl implements AuthRepository {
  AuthRepositoryImpl(this._remoteDataSource);

  final AuthRemoteDataSource _remoteDataSource;

  @override
  Future<AuthSession> login({
    required String email,
    required String password,
    required SessionDeviceMetadata deviceMetadata,
  }) async {
    final response = await _remoteDataSource.login(
      email: email,
      password: password,
      deviceMetadata: deviceMetadata,
    );
    return _mapSession(response);
  }

  @override
  Future<AuthSession> refreshSession({
    required String refreshToken,
    required SessionDeviceMetadata deviceMetadata,
  }) async {
    final response = await _remoteDataSource.refreshSession(
      refreshToken: refreshToken,
      deviceMetadata: deviceMetadata,
    );
    return _mapSession(response);
  }

  @override
  Future<void> logout() {
    return _remoteDataSource.logout();
  }

  @override
  Future<void> logoutAll() {
    return _remoteDataSource.logoutAll();
  }

  @override
  Future<List<DeviceSession>> listSessions() async {
    final response = await _remoteDataSource.listSessions();
    final data = response['data'] as List<dynamic>;
    return data.map((item) {
      final session = item as Map<String, dynamic>;
      return DeviceSession(
        id: session['id'] as String,
        deviceId: session['deviceId'] as String,
        deviceName: session['deviceName'] as String,
        platform: session['platform'] as String,
        ipAddress: session['ipAddress'] as String,
        createdAt: DateTime.parse(session['createdAt'] as String),
        lastActiveAt: DateTime.parse(session['lastActiveAt'] as String),
        isCurrent: session['isCurrent'] as bool? ?? false,
      );
    }).toList(growable: false);
  }

  @override
  Future<void> register({
    required String fullName,
    required String phone,
    required String email,
    required String password,
    required bool acceptedTerms,
    required bool acceptedPrivacyPolicy,
  }) {
    return _remoteDataSource.register(
      fullName: fullName,
      phone: phone,
      email: email,
      password: password,
      acceptedTerms: acceptedTerms,
      acceptedPrivacyPolicy: acceptedPrivacyPolicy,
    );
  }

  @override
  Future<void> resendRegistrationOtp({required String email}) {
    return _remoteDataSource.resendRegistrationOtp(email: email);
  }

  @override
  Future<void> verifyRegistrationOtp(
      {required String email, required String otp}) {
    return _remoteDataSource.verifyRegistrationOtp(email: email, otp: otp);
  }

  @override
  Future<void> requestPasswordResetOtp({required String email}) {
    return _remoteDataSource.requestPasswordResetOtp(email: email);
  }

  @override
  Future<void> resendPasswordResetOtp({required String email}) {
    return _remoteDataSource.resendPasswordResetOtp(email: email);
  }

  @override
  Future<String> verifyPasswordResetOtp({
    required String email,
    required String otp,
  }) async {
    final response =
        await _remoteDataSource.verifyPasswordResetOtp(email: email, otp: otp);
    final data = response['data'] as Map<String, dynamic>;
    return data['resetToken'] as String;
  }

  @override
  Future<void> resetPassword({
    required String email,
    required String resetToken,
    required String password,
  }) {
    return _remoteDataSource.resetPassword(
      email: email,
      resetToken: resetToken,
      password: password,
    );
  }

  AuthSession _mapSession(Map<String, dynamic> response) {
    final data = response['data'] as Map<String, dynamic>;
    final user = data['user'] as Map<String, dynamic>;

    return AuthSession(
      accessToken: data['accessToken'] as String,
      refreshToken: data['refreshToken'] as String,
      user: AuthUser(
        id: user['id'] as String,
        fullName: user['fullName'] as String,
        email: user['email'] as String,
        role: user['role'] as String,
        status: user['status'] as String? ?? 'ACTIVE',
        verifiedEmail: user['verifiedEmail'] as bool? ?? false,
        nrcStatus: (user['nrcVerification'] as Map<String, dynamic>)['status']
            as String,
        sellerStatus: (user['sellerVerification']
            as Map<String, dynamic>)['status'] as String,
        phone: user['phone'] as String?,
        profileImageUrl: user['profileImageUrl'] as String?,
      ),
    );
  }
}
