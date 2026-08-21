import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/utils/media_url.dart';

void main() {
  group('MediaUrl.resolve', () {
    test('rewrites localhost absolute URLs to API host', () {
      final resolved =
          MediaUrl.resolve('http://localhost:5000/uploads/2026-08/a.jpg');
      expect(resolved.contains('localhost'), isFalse);
      expect(resolved.contains('/uploads/2026-08/a.jpg'), isTrue);
      expect(resolved.startsWith('http://'), isTrue);
    });

    test('rewrites relative upload paths', () {
      final resolved = MediaUrl.resolve('/uploads/2026-08/a.jpg');
      expect(resolved.endsWith('/uploads/2026-08/a.jpg'), isTrue);
      expect(resolved.startsWith('http://'), isTrue);
    });

    test('returns empty for null/blank', () {
      expect(MediaUrl.resolve(null), '');
      expect(MediaUrl.resolve('  '), '');
    });
  });
}
