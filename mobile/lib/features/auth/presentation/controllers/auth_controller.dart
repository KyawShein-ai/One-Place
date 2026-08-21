import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/session/session_manager.dart';
import '../../domain/repositories/auth_repository.dart';

class AuthController extends ChangeNotifier {
  AuthController(this._authRepository, {required SessionManager sessionManager})
      : _sessionManager = sessionManager;

  final AuthRepository _authRepository;
  final SessionManager _sessionManager;

  bool _disposed = false;
  bool isLoading = false;
  String? errorMessage;

  Future<bool> login({required String email, required String password}) async {
    var success = false;
    await _run(() async {
      await _sessionManager.login(email: email, password: password);
      success = true;
    });
    return success;
  }

  Future<void> register({
    required String fullName,
    required String phone,
    required String email,
    required String password,
    required bool acceptedTerms,
    required bool acceptedPrivacyPolicy,
  }) async {
    await _run(() => _authRepository.register(
          fullName: fullName,
          phone: phone,
          email: email,
          password: password,
          acceptedTerms: acceptedTerms,
          acceptedPrivacyPolicy: acceptedPrivacyPolicy,
        ));
  }

  Future<void> resendRegistrationOtp({required String email}) async {
    await _run(() => _authRepository.resendRegistrationOtp(email: email));
  }

  Future<void> verifyRegistrationOtp({
    required String email,
    required String otp,
  }) async {
    await _run(
        () => _authRepository.verifyRegistrationOtp(email: email, otp: otp));
  }

  Future<void> requestPasswordResetOtp({required String email}) async {
    await _run(() => _authRepository.requestPasswordResetOtp(email: email));
  }

  Future<void> resendPasswordResetOtp({required String email}) async {
    await _run(() => _authRepository.resendPasswordResetOtp(email: email));
  }

  Future<String?> verifyPasswordResetOtp({
    required String email,
    required String otp,
  }) async {
    String? resetToken;
    await _run(() async {
      resetToken =
          await _authRepository.verifyPasswordResetOtp(email: email, otp: otp);
    });
    return resetToken;
  }

  Future<void> resetPassword({
    required String email,
    required String resetToken,
    required String password,
  }) async {
    await _run(() => _authRepository.resetPassword(
          email: email,
          resetToken: resetToken,
          password: password,
        ));
  }

  void clearError() {
    errorMessage = null;
  }

  Future<void> _run(Future<void> Function() callback) async {
    isLoading = true;
    errorMessage = null;
    _safeNotifyListeners();

    try {
      await callback();
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoading = false;
      _safeNotifyListeners();
    }
  }

  void _safeNotifyListeners() {
    if (_disposed) {
      return;
    }
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
