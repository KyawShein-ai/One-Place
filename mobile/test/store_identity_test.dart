import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/store_discovery_controller.dart';

import 'support/identity_fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const sellerA = '64b000000000000000000001';
  const sellerB = '64b000000000000000000002';

  test('selected marker and View Products use Store.id as sellerId', () async {
    final storeA = identityStore(id: sellerA, name: 'Alpha');
    final storeB = identityStore(id: sellerB, name: 'Beta', longitude: 96.3);
    final controller = StoreDiscoveryController(
      RecordingProductRepository(stores: [storeA, storeB]),
    );

    await controller.refresh();
    expect(controller.selectedStore?.id, sellerA);

    controller.selectStore(sellerB);
    expect(controller.selectedStoreId, sellerB);
    expect(controller.selectedStore?.id, sellerB);
    expect(controller.selectedStore?.markerKey, 'store-marker-$sellerB');

    final viewProductsSellerId = controller.selectedStore!.id;
    expect(viewProductsSellerId, sellerB);
    expect(viewProductsSellerId, storeB.id);

    controller.dispose();
  });

  test('selectStore ignores ids that are invalid or not in the loaded list',
      () async {
    final controller = StoreDiscoveryController(
      RecordingProductRepository(stores: [identityStore(id: sellerA)]),
    );
    await controller.refresh();

    controller.selectStore('not-an-object-id');
    controller.selectStore(sellerB);
    expect(controller.selectedStoreId, sellerA);
    expect(controller.selectedStore?.id, sellerA);

    controller.dispose();
  });
}
