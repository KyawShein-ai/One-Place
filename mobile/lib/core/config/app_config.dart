import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/foundation.dart';

/// Network configuration for API + Socket.IO.
///
/// **Authoritative source:** every HTTP/Socket client must use [baseUrl] /
/// [socketUrl] (or [ApiClient], which reads [baseUrl]). Do not hardcode hosts.
///
/// Debug / local development (no dart-define):
/// - Chrome / desktop / iOS simulator → `http://127.0.0.1:5000/api/v1`
/// - Android emulator → `http://10.0.2.2:5000/api/v1`
/// - Physical phone → `http://<PC LAN IPv4>:5000/api/v1`
///
/// Overrides:
/// 1. `--dart-define=ONE_PLACE_API_BASE_URL=...` (forces every device / mode)
/// 2. `--dart-define=ONE_PLACE_DEV_LAN_HOST=x.x.x.x` (debug physical phone only)
///
/// Release / profile builds **require** `ONE_PLACE_API_BASE_URL` with an
/// `https://` origin (e.g. future Railway). No Railway URL is baked into the
/// binary — supply it at build/run time.
class AppConfig {
  const AppConfig._();

  static const String apiBaseUrlDefineKey = 'ONE_PLACE_API_BASE_URL';
  static const String devLanHostDefineKey = 'ONE_PLACE_DEV_LAN_HOST';

  static const String _envBaseUrl = String.fromEnvironment(apiBaseUrlDefineKey);

  /// PC Wi-Fi / LAN IPv4 for debug physical-device development only.
  static const String devLanHost = String.fromEnvironment(
    devLanHostDefineKey,
    defaultValue: '192.168.26.137',
  );

  static const int devPort = 5000;

  static String _baseUrl = _bootstrapBaseUrl();
  static bool _configured = false;

  static String get baseUrl {
    assert(
      _configured || _envBaseUrl.isNotEmpty || kDebugMode,
      'AppConfig.configure() must run before reading baseUrl in release/profile.',
    );
    return _baseUrl;
  }

  /// Socket.IO origin (same host as API, without `/api/v1`).
  static String get socketUrl {
    final api = Uri.parse(baseUrl);
    return Uri(
      scheme: api.scheme,
      host: api.host,
      port: api.hasPort ? api.port : null,
    ).toString();
  }

  static String get localhostBaseUrl => 'http://127.0.0.1:$devPort/api/v1';

  static String get emulatorBaseUrl => 'http://10.0.2.2:$devPort/api/v1';

  static String get physicalDeviceBaseUrl =>
      'http://$devLanHost:$devPort/api/v1';

  /// True when this binary is release or profile (not a debug session).
  static bool get requiresProductionApiBaseUrl => !kDebugMode;

  static String _bootstrapBaseUrl() {
    if (_envBaseUrl.isNotEmpty) {
      return normalizeApiBaseUrl(
        _envBaseUrl,
        requireHttps: requiresProductionApiBaseUrl,
      );
    }
    if (kDebugMode) {
      if (kIsWeb) return localhostBaseUrl;
      return physicalDeviceBaseUrl;
    }
    // Release/profile without define: placeholder until [configure] throws.
    return '';
  }

  /// Normalize and validate an API base URL ending at `/api/v1`.
  ///
  /// [requireHttps] must be true for release/profile builds.
  @visibleForTesting
  static String normalizeApiBaseUrl(
    String raw, {
    required bool requireHttps,
  }) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) {
      throw StateError(
        '$apiBaseUrlDefineKey is empty. '
        'Example: --dart-define=$apiBaseUrlDefineKey=https://api.example.com/api/v1',
      );
    }

    final parsed = Uri.tryParse(trimmed);
    if (parsed == null || !parsed.hasScheme || parsed.host.isEmpty) {
      throw StateError(
        '$apiBaseUrlDefineKey must be an absolute URL with a host. '
        'Got: "$trimmed"',
      );
    }

    final scheme = parsed.scheme.toLowerCase();
    if (requireHttps) {
      if (scheme != 'https') {
        throw StateError(
          '$apiBaseUrlDefineKey must use https:// for release/profile builds. '
          'Got: "$trimmed"',
        );
      }
    } else if (scheme != 'http' && scheme != 'https') {
      throw StateError(
        '$apiBaseUrlDefineKey must use http:// or https://. Got: "$trimmed"',
      );
    }

    var path = parsed.path;
    while (path.endsWith('/') && path.length > 1) {
      path = path.substring(0, path.length - 1);
    }
    if (path.isEmpty || path == '/') {
      path = '/api/v1';
    }

    return Uri(
      scheme: scheme,
      host: parsed.host,
      port: parsed.hasPort ? parsed.port : null,
      path: path,
    ).toString();
  }

  /// Resolve the best local API host for the current device.
  /// Call once before [AppDependencies] is first used.
  static Future<void> configure() async {
    if (_configured && _envBaseUrl.isNotEmpty) {
      return;
    }

    if (_envBaseUrl.isNotEmpty) {
      _baseUrl = normalizeApiBaseUrl(
        _envBaseUrl,
        requireHttps: requiresProductionApiBaseUrl,
      );
      _configured = true;
      if (kDebugMode) {
        debugPrint('[AppConfig] API baseUrl (dart-define)=$_baseUrl');
      }
      return;
    }

    if (requiresProductionApiBaseUrl) {
      throw StateError(
        '$apiBaseUrlDefineKey is required for release/profile builds. '
        'Pass your HTTPS API root (include /api/v1), for example:\n'
        '  flutter build apk '
        '--dart-define=$apiBaseUrlDefineKey=https://YOUR-RAILWAY-HOST/api/v1\n'
        'Do not bake a guessed Railway URL into source.',
      );
    }

    if (kIsWeb) {
      _baseUrl = localhostBaseUrl;
    } else if (defaultTargetPlatform == TargetPlatform.android) {
      try {
        final android = await DeviceInfoPlugin().androidInfo;
        _baseUrl =
            android.isPhysicalDevice ? physicalDeviceBaseUrl : emulatorBaseUrl;
      } catch (_) {
        _baseUrl = physicalDeviceBaseUrl;
      }
    } else {
      _baseUrl = localhostBaseUrl;
    }

    _configured = true;
    if (kDebugMode) {
      debugPrint('[AppConfig] API baseUrl=$_baseUrl socketUrl=$socketUrl');
    }
  }

  /// Test-only helper to force a base URL without dart-defines.
  @visibleForTesting
  static void debugSetBaseUrl(String url) {
    _baseUrl = url;
    _configured = true;
  }

  /// Test-only reset so unit tests can re-enter [configure] paths.
  @visibleForTesting
  static void debugResetForTest({String? baseUrl}) {
    _configured = false;
    if (baseUrl != null) {
      _baseUrl = baseUrl;
      _configured = true;
    } else if (_envBaseUrl.isNotEmpty) {
      _baseUrl = normalizeApiBaseUrl(
        _envBaseUrl,
        requireHttps: requiresProductionApiBaseUrl,
      );
    } else if (kDebugMode) {
      _baseUrl = kIsWeb ? localhostBaseUrl : physicalDeviceBaseUrl;
    } else {
      _baseUrl = '';
    }
  }
}
