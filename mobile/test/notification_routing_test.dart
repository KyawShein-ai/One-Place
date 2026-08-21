import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/alerts/presentation/services/push_notification_service.dart';

void main() {
  group('notification route validation', () {
    test('accepts only ALERT_MATCH with a Mongo ObjectId product', () {
      expect(
        alertMatchProductId({
          'type': 'ALERT_MATCH',
          'productId': '64a000000000000000000001',
        }),
        '64a000000000000000000001',
      );
      expect(
        alertMatchProductId({
          'type': 'FCM_DIAGNOSTIC',
          'productId': '64a000000000000000000001',
        }),
        isNull,
      );
      expect(
        alertMatchProductId({
          'productId': '64a000000000000000000001',
        }),
        '64a000000000000000000001',
      );
      expect(
        alertMatchProductId({
          'type': 'ALERT_MATCH',
          'productId': '/admin/users',
        }),
        isNull,
      );
    });

    test('rejects missing, short, and non-hex identifiers', () {
      expect(validNotificationProductId(null), isNull);
      expect(validNotificationProductId('1234'), isNull);
      expect(validNotificationProductId('zzzzzzzzzzzzzzzzzzzzzzzz'), isNull);
    });

    test('accepts bare product payload used by local notification taps', () {
      expect(
        validNotificationProductId('6a77070a1c3ba76b318dc630'),
        '6a77070a1c3ba76b318dc630',
      );
    });

    test('parses product id from oneplace deep link fallback', () {
      expect(
        productIdFromLink('oneplace://product/6a770b63bdf4189390774fcf'),
        '6a770b63bdf4189390774fcf',
      );
      expect(
        alertMatchProductId({
          'type': 'ALERT_MATCH',
          'link': 'oneplace://product/6a770b63bdf4189390774fcf',
        }),
        '6a770b63bdf4189390774fcf',
      );
    });
  });
}
