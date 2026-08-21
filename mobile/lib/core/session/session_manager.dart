import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import '../../features/auth/domain/entities/auth_user.dart';
import '../../features/auth/domain/entities/device_session.dart';
import '../../features/auth/domain/repositories/auth_repository.dart';
import 'device_metadata_resolver.dart';

enum SessionStatus {
  unknown,
  authenticated,
  unauthenticated,
}

class SessionManager extends ChangeNotifier {
  SessionManager({
    required AuthRepository authRepository,
    FlutterSecureStorage? secureStorage,
    DeviceMetadataResolver? deviceMetadataResolver,
    this.onSessionCleared,
  })  : _authRepository = authRepository,
        _secureStorage = secureStorage ?? const FlutterSecureStorage(),
        _deviceMetadataResolver =
            deviceMetadataResolver ?? DeviceMetadataResolver();

  static const String _refreshTokenKey = 'one_place_refresh_token';

  final AuthRepository _authRepository;
  final FlutterSecureStorage _secureStorage;
  final DeviceMetadataResolver _deviceMetadataResolver;

  /// Optional cleanup (e.g. unregister FCM token) when local session is cleared.
  Future<void> Function()? onSessionCleared;

  SessionStatus _status = SessionStatus.unknown;
  AuthUser? _currentUser;
  String? _accessToken;
  Completer<bool>? _refreshCompleter;
  Future<void>? _restoreFuture;

  SessionStatus get status => _status;
  AuthUser? get currentUser => _currentUser;
  String? get accessToken => _accessToken;
  bool get isAuthenticated =>
      _status == SessionStatus.authenticated && _accessToken != null;

  Future<void> restoreSession() async {
    final activeRestore = _restoreFuture;
    if (activeRestore != null) {
      await activeRestore;
      return;
    }

    final completer = Completer<void>();
    _restoreFuture = completer.future;

    try {
      final refreshToken = await _readRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        await _clearLocalSession(notify: true);
        return;
      }

      await refreshSession(storedRefreshToken: refreshToken);
    } finally {
      completer.complete();
      _restoreFuture = null;
    }
  }

  Future<void> login({required String email, required String password}) async {
    final deviceMetadata = await _deviceMetadataResolver.resolve();
    final authSession = await _authRepository.login(
      email: email,
      password: password,
      deviceMetadata: deviceMetadata,
    );
    await _applySession(authSession);
  }

  Future<bool> refreshSession({String? storedRefreshToken}) async {
    final activeRefresh = _refreshCompleter;
    if (activeRefresh != null) {
      return activeRefresh.future;
    }

    final completer = Completer<bool>();
    _refreshCompleter = completer;

    try {
      final refreshToken = storedRefreshToken ?? await _readRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        await _clearLocalSession(notify: true);
        completer.complete(false);
        return completer.future;
      }

      final deviceMetadata = await _deviceMetadataResolver.resolve();
      final authSession = await _authRepository.refreshSession(
        refreshToken: refreshToken,
        deviceMetadata: deviceMetadata,
      );
      await _applySession(authSession);
      completer.complete(true);
    } catch (_) {
      await _clearLocalSession(notify: true);
      completer.complete(false);
    } finally {
      if (identical(_refreshCompleter, completer)) {
        _refreshCompleter = null;
      }
    }

    return completer.future;
  }

  Future<void> logout() async {
    var cleanupRan = false;
    try {
      if (isAuthenticated) {
        await _runSessionCleanup();
        cleanupRan = true;
        await _authRepository.logout();
      }
    } finally {
      await _clearLocalSession(notify: true, runCleanup: !cleanupRan);
    }
  }

  Future<void> logoutAll() async {
    var cleanupRan = false;
    try {
      if (isAuthenticated) {
        await _runSessionCleanup();
        cleanupRan = true;
        await _authRepository.logoutAll();
      }
    } finally {
      await _clearLocalSession(notify: true, runCleanup: !cleanupRan);
    }
  }

  Future<List<DeviceSession>> listSessions() async {
    if (!isAuthenticated) {
      return const [];
    }
    return _authRepository.listSessions();
  }

  Future<void> _applySession(AuthSession authSession) async {
    await _writeRefreshToken(authSession.refreshToken);
    _accessToken = authSession.accessToken;
    _currentUser = authSession.user;
    _status = SessionStatus.authenticated;
    notifyListeners();
  }

  /// Updates in-memory display fields after a successful profile PATCH.
  /// Does not change identity, email, role, status, tokens, or JWT.
  void applyProfileDisplayFields({
    required String fullName,
    String? phone,
    String? profileImageUrl,
  }) {
    final user = _currentUser;
    if (user == null) {
      return;
    }

    _currentUser = user.copyWithDisplayFields(
      fullName: fullName,
      phone: phone,
      profileImageUrl: profileImageUrl,
    );
    notifyListeners();
  }

  /// Test-only session seed. Does not issue or mutate JWT/session documents.
  @visibleForTesting
  void debugSetSession({
    required AuthUser user,
    String accessToken = 'test-access-token',
  }) {
    _currentUser = user;
    _accessToken = accessToken;
    _status = SessionStatus.authenticated;
    notifyListeners();
  }

  Future<void> _clearLocalSession({
    required bool notify,
    bool runCleanup = true,
  }) async {
    if (runCleanup) {
      await _runSessionCleanup();
    }
    _accessToken = null;
    _currentUser = null;
    _status = SessionStatus.unauthenticated;
    await _deleteRefreshToken();
    if (notify) {
      notifyListeners();
    }
  }

  Future<void> _runSessionCleanup() async {
    try {
      await onSessionCleared?.call();
    } catch (error) {
      debugPrint('Session cleanup failed: $error');
    }
  }

  Future<String?> _readRefreshToken() async {
    try {
      return await _secureStorage.read(key: _refreshTokenKey);
    } catch (_) {
      return null;
    }
  }

  Future<void> _writeRefreshToken(String refreshToken) {
    return _secureStorage.write(key: _refreshTokenKey, value: refreshToken);
  }

  Future<void> _deleteRefreshToken() async {
    try {
      await _secureStorage.delete(key: _refreshTokenKey);
    } catch (_) {
      // Best-effort cleanup for unsupported platforms/tests.
    }
  }
}
