import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/session/session_manager.dart';
import '../../domain/entities/user_profile.dart';
import '../../domain/repositories/profile_repository.dart';

class ProfileController extends ChangeNotifier {
  ProfileController(
    this._profileRepository, {
    SessionManager? sessionManager,
  }) : _sessionManager = sessionManager;

  final ProfileRepository _profileRepository;
  final SessionManager? _sessionManager;

  bool _disposed = false;
  bool isLoading = false;
  bool isUploadingAvatar = false;
  String? errorMessage;
  UserProfile? profile;

  Future<UserProfile?> fetchProfile() async {
    final ok = await _run(() async {
      profile = await _profileRepository.fetchProfile();
    });
    return ok ? profile : null;
  }

  Future<UserProfile?> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  }) async {
    final ok = await _run(() async {
      profile = await _profileRepository.updateProfile(
        fullName: fullName,
        phone: phone,
        profileImageUrl: profileImageUrl,
      );
    });
    if (!ok || profile == null) {
      return null;
    }

    _applySessionDisplayFields();
    return profile;
  }

  Future<UserProfile?> updateAvatar(String filePath) async {
    if (isUploadingAvatar || isLoading || filePath.trim().isEmpty) {
      return null;
    }

    isUploadingAvatar = true;
    errorMessage = null;
    _safeNotifyListeners();

    try {
      final url = await _profileRepository.uploadImage(filePath);
      profile = await _profileRepository.updateProfile(profileImageUrl: url);
      _applySessionDisplayFields();
      return profile;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Image upload failed. Please try again.',
      );
      return null;
    } finally {
      isUploadingAvatar = false;
      _safeNotifyListeners();
    }
  }

  void clear() {
    profile = null;
    errorMessage = null;
    isLoading = false;
    isUploadingAvatar = false;
    _safeNotifyListeners();
  }

  void clearError() {
    errorMessage = null;
  }

  void _applySessionDisplayFields() {
    final current = profile;
    if (current == null) {
      return;
    }
    _sessionManager?.applyProfileDisplayFields(
      fullName: current.fullName,
      phone: current.phone,
      profileImageUrl: current.profileImageUrl,
    );
  }

  Future<bool> _run(Future<void> Function() callback) async {
    isLoading = true;
    errorMessage = null;
    _safeNotifyListeners();

    try {
      await callback();
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
      return false;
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
