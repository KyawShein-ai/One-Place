import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/di/app_dependencies.dart';
import 'package:one_place_mobile/features/favorites/domain/repositories/favorite_repository.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_alternatives.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_page.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/compare_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/marketplace_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/product_compare_visibility.dart';
import 'package:one_place_mobile/features/marketplace/presentation/screens/compare_screen.dart';
import 'package:one_place_mobile/features/marketplace/presentation/screens/product_detail_screen.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/compare_tray.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/pdp_alternatives_section.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/product_card.dart';

import 'support/identity_fakes.dart';

const productA = '64b00000000000000000000a';
const similarId = '64b0000000000000000000b1';
const nearbyId = '64b0000000000000000000c1';
const extraId1 = '64b0000000000000000000d1';
const extraId2 = '64b0000000000000000000d2';
const extraId3 = '64b0000000000000000000d3';
const extraId4 = '64b0000000000000000000d4';
const sellerA = '64b000000000000000000001';
const sellerB = '64b000000000000000000002';

Product _item(
  String id, {
  String sellerId = sellerB,
  String title = 'Item',
  String? city,
  ProductFlashDrop? flashDrop,
}) {
  return identityProduct(id: id, sellerId: sellerId, title: title).copyWith(
    city: city,
    flashDrop: flashDrop,
  );
}

class _RecordingFavoriteRepository implements FavoriteRepository {
  final List<String> added = [];

  @override
  Future<void> addFavorite(String productId) async => added.add(productId);

  @override
  Future<void> removeFavorite(String productId) async {}

  @override
  Future<ProductPage> getFavorites({int page = 1, int limit = 20}) {
    throw UnimplementedError();
  }
}

({MarketplaceController controller, RecordingProductRepository repo}) _pdpDeps({
  required Product current,
  List<Product> similar = const [],
  List<Product> nearby = const [],
  FavoriteRepository? favoriteRepository,
}) {
  final repo = RecordingProductRepository(
    productById: {
      current.id: current,
      for (final product in [...similar, ...nearby]) product.id: product,
    },
    alternativesById: {
      current.id: ProductAlternatives(similar: similar, nearby: nearby),
    },
  );
  return (
    controller: MarketplaceController(
      repo,
      EmptyCategoryRepository(),
      favoriteRepository: favoriteRepository,
    ),
    repo: repo,
  );
}

Future<void> _pumpPdp(
  WidgetTester tester, {
  required MarketplaceController marketplace,
  String productId = productA,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      home: ProductDetailScreen(
        productId: productId,
        marketplaceController: marketplace,
      ),
    ),
  );
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 50));
  await tester.pump(const Duration(milliseconds: 50));
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(AppDependencies.compareController.clear);
  tearDown(AppDependencies.compareController.clear);

  test('owner cannot Add to Compare and a buyer can', () {
    expect(showProductCompareControl(isListingOwner: true), isFalse);
    expect(showProductCompareControl(isListingOwner: false), isTrue);
  });

  test('Compare can add, remove, and rejects a 4th product', () {
    final compare = CompareController();
    expect(compare.add(_item(extraId1, title: 'One')), CompareAddResult.added);
    expect(compare.add(_item(extraId2, title: 'Two')), CompareAddResult.added);
    expect(compare.add(_item(extraId3, title: 'Three')), CompareAddResult.added);
    expect(compare.count, 3);
    expect(compare.canCompare, isTrue);
    expect(
      compare.add(_item(extraId4, title: 'Four')),
      CompareAddResult.limitReached,
    );
    expect(compare.count, 3);
    expect(compare.contains(extraId4), isFalse);
    compare.remove(extraId2);
    expect(compare.count, 2);
    expect(compare.contains(extraId2), isFalse);
    compare.clear();
    expect(compare.count, 0);
  });

  test('getAlternatives is isolated from MarketplaceController nearby state',
      () async {
    final deps = _pdpDeps(
      current: _item(productA, sellerId: sellerA, title: 'Current A'),
      similar: [_item(similarId, title: 'Similar One')],
      nearby: [_item(nearbyId, title: 'Nearby One')],
    );
    deps.controller.nearbyProducts = [_item(extraId1, title: 'Tab nearby')];
    final result = await deps.controller.getAlternatives(productA);
    expect(result.similar.single.id, similarId);
    expect(result.nearby.single.id, nearbyId);
    expect(deps.controller.nearbyProducts.single.title, 'Tab nearby');
    deps.controller.dispose();
  });

  testWidgets('Similar section renders returned products and is hidden when empty',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PdpAlternativesSection(
            key: const Key('pdp-similar-section'),
            title: 'Similar products',
            products: [_item(similarId, title: 'Similar One')],
            onOpenProduct: (_) {},
          ),
        ),
      ),
    );
    expect(find.byKey(const Key('pdp-similar-section')), findsOneWidget);
    expect(find.text('Similar One'), findsOneWidget);

    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: PdpAlternativesSection(
            key: Key('pdp-similar-section'),
            title: 'Similar products',
            products: [],
            onOpenProduct: _noopOpen,
          ),
        ),
      ),
    );
    expect(find.text('Similar products'), findsNothing);
    expect(find.text('Similar One'), findsNothing);
  });

  testWidgets('Nearby section renders returned products and is hidden when empty',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PdpAlternativesSection(
            key: const Key('pdp-nearby-section'),
            title: 'Nearby products',
            products: [_item(nearbyId, title: 'Nearby One')],
            onOpenProduct: (_) {},
          ),
        ),
      ),
    );
    expect(find.byKey(const Key('pdp-nearby-section')), findsOneWidget);
    expect(find.text('Nearby One'), findsOneWidget);

    await tester.pumpWidget(
      const MaterialApp(
        home: Scaffold(
          body: PdpAlternativesSection(
            key: Key('pdp-nearby-section'),
            title: 'Nearby products',
            products: [],
            onOpenProduct: _noopOpen,
          ),
        ),
      ),
    );
    expect(find.text('Nearby products'), findsNothing);
  });

  testWidgets('Similar product card opens the correct productId', (tester) async {
    String? opened;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PdpAlternativesSection(
            title: 'Similar products',
            products: [_item(similarId, title: 'Similar One')],
            onOpenProduct: (id) => opened = id,
          ),
        ),
      ),
    );
    await tester.tap(find.widgetWithText(ProductCard, 'Similar One'));
    expect(opened, similarId);
  });

  testWidgets('PDP loads Similar and Nearby without touching the Nearby tab',
      (tester) async {
    final deps = _pdpDeps(
      current: _item(productA, sellerId: sellerA, title: 'Current A'),
      similar: [_item(similarId, title: 'Similar One')],
      nearby: [_item(nearbyId, title: 'Nearby One')],
    );
    deps.controller.nearbyProducts = [_item(extraId1, title: 'Tab nearby')];
    await _pumpPdp(tester, marketplace: deps.controller);
    expect(deps.repo.alternativeRequests, [productA]);
    expect(find.text('Similar One'), findsOneWidget);
    expect(find.text('Nearby One'), findsOneWidget);
    expect(deps.controller.nearbyProducts.single.title, 'Tab nearby');
    deps.controller.dispose();
  });

  testWidgets('buyer can Add to Compare from PDP', (tester) async {
    final deps = _pdpDeps(
      current: _item(productA, sellerId: sellerA, title: 'Current A'),
    );
    await _pumpPdp(tester, marketplace: deps.controller);
    expect(find.byKey(const Key('pdp-add-to-compare')), findsOneWidget);
    await tester.tap(find.byKey(const Key('pdp-add-to-compare')));
    await tester.pump();
    expect(AppDependencies.compareController.contains(productA), isTrue);
    expect(find.byKey(const Key('compare-tray')), findsOneWidget);
    deps.controller.dispose();
  });

  testWidgets('Compare tray lays out under the full-width FilledButton theme',
      (tester) async {
    final compare = CompareController()
      ..add(_item(extraId1, title: 'One'))
      ..add(_item(extraId2, title: 'Two'));
    await tester.pumpWidget(
      MaterialApp(
        theme: ThemeData(
          filledButtonTheme: FilledButtonThemeData(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(48),
            ),
          ),
        ),
        home: Scaffold(
          bottomNavigationBar: CompareTray(
            controller: compare,
            onOpenCompare: () {},
          ),
        ),
      ),
    );
    await tester.pump();
    expect(tester.takeException(), isNull);
    expect(find.byKey(const Key('compare-tray')), findsOneWidget);
    expect(find.byKey(const Key('compare-open-button')), findsOneWidget);
    expect(find.text('Compare (2)'), findsOneWidget);
  });

  testWidgets('the 4th compared product is rejected', (tester) async {
    AppDependencies.compareController
      ..add(_item(extraId1, title: 'One'))
      ..add(_item(extraId2, title: 'Two'))
      ..add(_item(extraId3, title: 'Three'));
    final deps = _pdpDeps(
      current: _item(productA, sellerId: sellerA, title: 'Current A'),
    );
    await _pumpPdp(tester, marketplace: deps.controller);
    await tester.tap(find.byKey(const Key('pdp-add-to-compare')));
    await tester.pump();
    expect(AppDependencies.compareController.count, 3);
    expect(AppDependencies.compareController.contains(productA), isFalse);
    expect(find.text('You can compare up to 3 products.'), findsOneWidget);
    deps.controller.dispose();
  });

  testWidgets('Compare screen supports 2 products and opens the tapped PDP',
      (tester) async {
    final compare = CompareController()
      ..add(_item(extraId1, title: 'Phone One'))
      ..add(_item(extraId2, title: 'Phone Two'));
    final deps = _pdpDeps(current: _item(extraId1, title: 'Phone One'));
    await tester.pumpWidget(
      MaterialApp(
        home: CompareScreen(
          compareController: compare,
          marketplaceController: deps.controller,
        ),
      ),
    );
    expect(find.text('Phone One'), findsOneWidget);
    expect(find.text('Phone Two'), findsOneWidget);
    expect(find.text('Price'), findsOneWidget);
    expect(find.text('Category'), findsOneWidget);

    await tester.tap(find.byKey(const Key('compare-product-$extraId2')));
    await tester.pump();
    await tester.pump();
    final details = tester.widgetList<ProductDetailScreen>(
      find.byType(ProductDetailScreen),
    );
    expect(details.single.productId, extraId2);
    deps.controller.dispose();
  });

  testWidgets('Compare screen supports 3 products', (tester) async {
    final compare = CompareController()
      ..add(_item(extraId1, title: 'Phone One', city: 'Yangon'))
      ..add(_item(extraId2, title: 'Phone Two', city: 'Mandalay'))
      ..add(
        _item(
          extraId3,
          title: 'Phone Three',
          flashDrop: ProductFlashDrop(
            id: '64b0000000000000000000f1',
            discountPercent: 10,
            discountAmount: 100,
            flashPrice: 900,
            originalPrice: 1000,
            startsAt: DateTime.now().subtract(const Duration(minutes: 1)),
            endsAt: DateTime.now().add(const Duration(hours: 1)),
          ),
        ),
      );
    await tester.pumpWidget(
      MaterialApp(
        home: CompareScreen(
          compareController: compare,
          marketplaceController: _pdpDeps(
            current: _item(extraId1, title: 'Phone One'),
          ).controller,
        ),
      ),
    );
    expect(find.text('Phone One'), findsOneWidget);
    expect(find.text('Phone Two'), findsOneWidget);
    expect(find.text('Phone Three'), findsOneWidget);
    expect(find.text('Yangon'), findsOneWidget);
    expect(find.text('Mandalay'), findsOneWidget);
    expect(find.textContaining('%'), findsWidgets);
  });

  testWidgets('Favorite still works on Product Detail', (tester) async {
    final favorites = _RecordingFavoriteRepository();
    final deps = _pdpDeps(
      current: _item(productA, sellerId: sellerA, title: 'Current A'),
      favoriteRepository: favorites,
    );
    await _pumpPdp(tester, marketplace: deps.controller);
    await tester.tap(find.byIcon(Icons.favorite_border));
    await tester.pump();
    expect(favorites.added, [productA]);
    deps.controller.dispose();
  });
}

void _noopOpen(String _) {}
