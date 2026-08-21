import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_filter.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/marketplace_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/screens/product_detail_screen.dart';
import 'package:one_place_mobile/features/marketplace/presentation/screens/seller_store_screen.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/product_card.dart';

import 'support/identity_fakes.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const sellerA = '64b000000000000000000001';
  const sellerB = '64b000000000000000000002';
  const productA = '64b00000000000000000000a';
  const productB = '64b00000000000000000000b';

  test('seller Store filter is seller-scoped and is not a global catalog query',
      () {
    final scoped = ProductFilter.sellerStore(sellerId: sellerA);
    final browse = const ProductFilter();
    expect(scoped.toQueryParams()['sellerId'], sellerA);
    expect(scoped.toQueryParams()['sortBy'], 'popularity');
    expect(browse.toQueryParams().containsKey('sellerId'), isFalse);
  });

  testWidgets('invalid sellerId fails closed and never lists products',
      (tester) async {
    final repository = RecordingProductRepository(
      products: [
        identityProduct(id: productA, sellerId: sellerA, title: 'Alpha Phone'),
      ],
    );
    final marketplace = MarketplaceController(
      repository,
      EmptyCategoryRepository(),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: SellerStoreScreen(
          sellerId: 'not-a-seller-id',
          storeName: 'Ghost Store',
          marketplaceController: marketplace,
          productRepository: repository,
        ),
      ),
    );
    await tester.pump();

    expect(repository.listProductFilters, isEmpty);
    expect(find.text('This store is unavailable.'), findsOneWidget);
    expect(find.text('Alpha Phone'), findsNothing);

    marketplace.dispose();
  });

  testWidgets(
      'valid sellerId requests only that seller and opens that product detail',
      (tester) async {
    final repository = RecordingProductRepository(
      products: [
        identityProduct(id: productA, sellerId: sellerA, title: 'Alpha Phone'),
        identityProduct(id: productB, sellerId: sellerB, title: 'Beta Phone'),
      ],
    );
    final marketplace = MarketplaceController(
      repository,
      EmptyCategoryRepository(),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: SellerStoreScreen(
          sellerId: sellerA,
          storeName: 'Alpha Store',
          marketplaceController: marketplace,
          productRepository: repository,
        ),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(repository.listProductFilters, hasLength(1));
    final filter = repository.listProductFilters.single;
    expect(filter.sellerId, sellerA);
    expect(filter.toQueryParams()['sellerId'], sellerA);
    expect(find.text('Alpha Phone'), findsOneWidget);
    expect(find.text('Beta Phone'), findsNothing);

    await tester.ensureVisible(find.byType(ProductCard));
    await tester.tap(find.byType(ProductCard));
    await tester.pump();
    await tester.pump();

    final detail =
        tester.widget<ProductDetailScreen>(find.byType(ProductDetailScreen));
    expect(detail.productId, productA);

    await tester.pumpWidget(const SizedBox.shrink());
    marketplace.dispose();
  });
}
