import 'package:flutter_test/flutter_test.dart';

import 'package:one_place_mobile/features/market/data/market_payload.dart';

void main() {
  test('unwrapData and asMapList tolerate nested API envelopes', () {
    final payload = {
      'success': true,
      'data': {
        'items': [
          {'id': '1', 'name': 'Monthly'},
          {'id': '2'},
        ],
      },
    };
    final data = asStringKeyMap(unwrapData(payload));
    expect(asMapList(data?['items']).length, 2);
    expect(asStringKeyMap({'id': 1})?['id'], 1);
    expect(asMapList(null), isEmpty);
  });
}
