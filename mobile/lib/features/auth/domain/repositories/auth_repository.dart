import '../../../../core/session/device_metadata_resolver.dart';
import '../entities/auth_user.dart';
import '../entities/device_session.dart';

class AuthSession {
  const AuthSession({
    required this.user,
    required this.accessToken,
    required this.refreshToken,
  });

  final AuthUser user;
  final String accessToken;
  final String refreshToken;
}

abstract class AuthRepository {
  Future<AuthSession> login({
    required String email,
    required String password,
    required SessionDeviceMetadata deviceMetadata,
  });

  Future<AuthSession> refreshSession({
    required String refreshToken,
    required SessionDeviceMetadata deviceMetadata,
  });

  Future<void> logout();

  Future<void> logoutAll();

  Future<List<DeviceSession>> listSessions();

  Future<void> register({
    required String fullName,
    required String phone,
    required String email,
    required String password,
    required bool acceptedTerms,
    required bool acceptedPrivacyPolicy,
  });

  Future<void> resendRegistrationOtp({required String email});

  Future<void> verifyRegistrationOtp({
    required String email,
    required String otp,
  });

  Future<void> requestPasswordResetOtp({required String email});

  Future<void> resendPasswordResetOtp({required String email});

  Future<String> verifyPasswordResetOtp({
    required String email,
    required String otp,
  });

  Future<void> resetPassword({
    required String email,
    required String resetToken,
    required String password,
  });
}
