import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/flash_drop_promo.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/marketplace_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/screens/product_detail_screen.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/flash_drop_strip.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/recommended_for_you_section.dart';

import 'support/identity_fakes.dart';

FlashDropPromo _liveDrop({
  required String promoId,
  required String productId,
  required String title,
}) {
  return FlashDropPromo(
    id: promoId,
    productId: productId,
    status: 'active',
    productTitle: title,
    flashPrice: 900,
    originalPrice: 1000,
    discountPercent: 10,
    endsAt: DateTime.now().add(const Duration(hours: 1)),
  );
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const productA = '64b00000000000000000000a';
  const productB = '64b00000000000000000000b';
  const productC = '64b00000000000000000000c';

  testWidgets('Flash Drop tap opens Product Detail for that productId',
      (tester) async {
    String? openedId;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: FlashDropStrip(
            items: [
              _liveDrop(
                promoId: '64b0000000000000000000d1',
                productId: productA,
                title: 'Flash A',
              ),
              _liveDrop(
                promoId: '64b0000000000000000000d2',
                productId: productB,
                title: 'Flash B',
              ),
            ],
            onTap: (item) => openedId = item.productId,
          ),
        ),
      ),
    );

    await tester.tap(find.text('Flash B'));
    expect(openedId, productB);

    await tester.pumpWidget(const SizedBox.shrink());
  });

  testWidgets(
      'Recommended For You opens Product Detail for the tapped productId',
      (tester) async {
    final rec = _liveDrop(
      promoId: '64b0000000000000000000d3',
      productId: productC,
      title: 'Rec C',
    );
    final marketplace = MarketplaceController(
      RecordingProductRepository(
        flashDrops: [rec],
        productById: {
          productC: identityProduct(
            id: productC,
            sellerId: '64b000000000000000000001',
            title: 'Rec C',
          ),
        },
      ),
      EmptyCategoryRepository(),
    );

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: RecommendedForYouSection(
            marketplaceController: marketplace,
          ),
        ),
      ),
    );
    await tester.pump();

    expect(find.text('Rec C'), findsOneWidget);
    await tester.ensureVisible(find.text('Rec C'));
    await tester.tap(find.text('Rec C'));
    await tester.pump();
    await tester.pump();

    final detail =
        tester.widget<ProductDetailScreen>(find.byType(ProductDetailScreen));
    expect(detail.productId, productC);

    await tester.pumpWidget(const SizedBox.shrink());
    marketplace.dispose();
  });
}
