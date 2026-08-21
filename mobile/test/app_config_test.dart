import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/config/app_config.dart';

void main() {
  group('AppConfig.normalizeApiBaseUrl', () {
    test('accepts https production URL and strips trailing slash', () {
      final url = AppConfig.normalizeApiBaseUrl(
        'https://api.example.com/api/v1/',
        requireHttps: true,
      );
      expect(url, 'https://api.example.com/api/v1');
    });

    test('appends /api/v1 when path is missing', () {
      final url = AppConfig.normalizeApiBaseUrl(
        'https://api.example.com',
        requireHttps: true,
      );
      expect(url, 'https://api.example.com/api/v1');
    });

    test('rejects http when https is required', () {
      expect(
        () => AppConfig.normalizeApiBaseUrl(
          'http://192.168.26.137:5000/api/v1',
          requireHttps: true,
        ),
        throwsA(isA<StateError>()),
      );
    });

    test('allows http for local debug overrides', () {
      final url = AppConfig.normalizeApiBaseUrl(
        'http://10.0.2.2:5000/api/v1',
        requireHttps: false,
      );
      expect(url, 'http://10.0.2.2:5000/api/v1');
    });

    test('rejects empty and non-absolute values', () {
      expect(
        () => AppConfig.normalizeApiBaseUrl('  ', requireHttps: true),
        throwsA(isA<StateError>()),
      );
      expect(
        () => AppConfig.normalizeApiBaseUrl('/api/v1', requireHttps: true),
        throwsA(isA<StateError>()),
      );
    });
  });

  group('AppConfig debug resolution helpers', () {
    test('localhost / emulator / physical templates use port 5000', () {
      expect(AppConfig.localhostBaseUrl, 'http://127.0.0.1:5000/api/v1');
      expect(AppConfig.emulatorBaseUrl, 'http://10.0.2.2:5000/api/v1');
      expect(
        AppConfig.physicalDeviceBaseUrl,
        contains('http://${AppConfig.devLanHost}:5000/api/v1'),
      );
    });

    test('debugSetBaseUrl is the single override used by ApiClient consumers', () {
      AppConfig.debugSetBaseUrl('https://api.oneplace.test/api/v1');
      expect(AppConfig.baseUrl, 'https://api.oneplace.test/api/v1');
      expect(AppConfig.socketUrl, 'https://api.oneplace.test');
      AppConfig.debugResetForTest();
    });
  });
}
