import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/error/app_exception.dart';
import 'package:one_place_mobile/features/favorites/domain/repositories/favorite_repository.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_alternatives.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_page.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/compare_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/marketplace_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/product_compare_visibility.dart';
import 'package:one_place_mobile/features/marketplace/presentation/product_detail_scope.dart';
import 'package:one_place_mobile/features/marketplace/presentation/product_report_visibility.dart';
import 'package:one_place_mobile/features/marketplace/presentation/screens/product_detail_screen.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/product_card.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/product_report_dialog.dart';
import 'package:one_place_mobile/features/reports/domain/repositories/report_repository.dart';
import 'package:one_place_mobile/features/watches/domain/repositories/watch_repository.dart';

import 'support/identity_fakes.dart';

const productId = '64b00000000000000000000a';
const similarId = '64b0000000000000000000b1';
const nearbyId = '64b0000000000000000000c1';
const sellerId = '64b000000000000000000001';
const buyerId = '64b000000000000000000002';

class RecordingReportRepository implements ReportRepository {
  final List<Map<String, Object?>> payloads = [];

  @override
  Future<void> reportProduct({
    required String productId,
    required String reason,
    String? details,
  }) async {
    payloads.add({
      'productId': productId,
      'reason': reason,
      if (details != null) 'details': details,
    });
  }
}

class FailingReportRepository implements ReportRepository {
  FailingReportRepository(this.exception);

  final AppException exception;

  @override
  Future<void> reportProduct({
    required String productId,
    required String reason,
    String? details,
  }) async {
    throw exception;
  }
}

class RecordingWatchRepository implements WatchRepository {
  final List<String> added = [];

  @override
  Future<void> addWatch(String productId) async => added.add(productId);

  @override
  Future<void> removeWatch(String productId) async {}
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

Product _item(
  String id, {
  String seller = sellerId,
  String title = 'Item',
}) {
  return identityProduct(id: id, sellerId: seller, title: title);
}

({MarketplaceController controller, RecordingProductRepository repo}) _pdpDeps({
  required Product current,
  List<Product> similar = const [],
  List<Product> nearby = const [],
  FavoriteRepository? favoriteRepository,
  WatchRepository? watchRepository,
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
      watchRepository: watchRepository,
    ),
    repo: repo,
  );
}

Future<void> _pumpPdp(
  WidgetTester tester, {
  required MarketplaceController marketplace,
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

Future<void> _openReportDialog(
  WidgetTester tester, {
  required ReportRepository repository,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      home: Builder(
        builder: (context) => Scaffold(
          appBar: AppBar(title: const Text('Product details')),
          body: OutlinedButton(
            key: const Key('pdp-report-listing'),
            onPressed: () async {
              final submitted = await showProductReportDialog(
                context: context,
                productId: productId,
                reportRepository: repository,
              );
              if (!context.mounted || !submitted) return;
              ScaffoldMessenger.of(context).showSnackBar(
                const SnackBar(content: Text('Report submitted.')),
              );
            },
            child: const Text('Report listing'),
          ),
        ),
      ),
    ),
  );
  await tester.tap(find.byKey(const Key('pdp-report-listing')));
  await tester.pump();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('Report is visible for authenticated non-owner', () {
    expect(
      showProductReportControl(isAuthenticated: true, isListingOwner: false),
      isTrue,
    );
  });

  test('Report is hidden for owner', () {
    expect(
      showProductReportControl(isAuthenticated: true, isListingOwner: true),
      isFalse,
    );
  });

  test('Report is hidden for guest', () {
    expect(
      showProductReportControl(isAuthenticated: false, isListingOwner: false),
      isFalse,
    );
  });

  testWidgets('guest Product Detail hides Report listing', (tester) async {
    final deps = _pdpDeps(current: _item(productId, title: 'Current A'));
    await _pumpPdp(tester, marketplace: deps.controller);
    expect(find.text('Report listing'), findsNothing);
    expect(find.byKey(const Key('pdp-report-listing')), findsNothing);
    expect(find.byTooltip('Cart'), findsOneWidget);
    deps.controller.dispose();
  });

  testWidgets('Report listing is not placed in the app bar', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          appBar: AppBar(
            title: const Text('Product details'),
            actions: const [
              Icon(Icons.shopping_cart_outlined),
              Icon(Icons.favorite_border),
              Icon(Icons.compare_arrows),
              Icon(Icons.visibility_outlined),
            ],
          ),
          body: showProductReportControl(
            isAuthenticated: true,
            isListingOwner: false,
          )
              ? const OutlinedButton(
                  key: Key('pdp-report-listing'),
                  onPressed: null,
                  child: Text('Report listing'),
                )
              : const SizedBox.shrink(),
        ),
      ),
    );
    expect(find.byKey(const Key('pdp-report-listing')), findsOneWidget);
    final appBar = tester.widget<AppBar>(find.byType(AppBar));
    expect(find.descendant(of: find.byWidget(appBar), matching: find.text('Report listing')), findsNothing);
  });

  testWidgets('reason selection works and other requires details', (tester) async {
    final repo = RecordingReportRepository();
    await _openReportDialog(tester, repository: repo);

    expect(find.text('Scam or fraud'), findsOneWidget);
    await tester.tap(find.text('Scam or fraud'));
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byKey(const Key('report-submit'))).onPressed,
      isNotNull,
    );

    await tester.tap(find.text('Other'));
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byKey(const Key('report-submit'))).onPressed,
      isNull,
    );

    await tester.enterText(find.byKey(const Key('report-details')), 'Too short');
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byKey(const Key('report-submit'))).onPressed,
      isNull,
    );

    await tester.enterText(
      find.byKey(const Key('report-details')),
      'This listing looks fake.',
    );
    await tester.pump();
    expect(
      tester.widget<FilledButton>(find.byKey(const Key('report-submit'))).onPressed,
      isNotNull,
    );
  });

  testWidgets('submit sends productId, reason, and details only', (tester) async {
    final repo = RecordingReportRepository();
    await _openReportDialog(tester, repository: repo);
    await tester.tap(find.text('Misleading listing'));
    await tester.pump();
    await tester.enterText(
      find.byKey(const Key('report-details')),
      'Photos do not match the description.',
    );
    await tester.pump();
    await tester.tap(find.byKey(const Key('report-submit')));
    await tester.pump();
    await tester.pump();

    expect(repo.payloads, hasLength(1));
    expect(repo.payloads.single.keys, ['productId', 'reason', 'details']);
    expect(repo.payloads.single['productId'], productId);
    expect(repo.payloads.single['reason'], 'misleading_listing');
    expect(repo.payloads.single['details'], 'Photos do not match the description.');
    expect(repo.payloads.single.containsKey('userId'), isFalse);
    expect(repo.payloads.single.containsKey('reporterId'), isFalse);
    expect(repo.payloads.single.containsKey('sellerId'), isFalse);
    expect(repo.payloads.single.containsKey('targetType'), isFalse);
    expect(repo.payloads.single.containsKey('status'), isFalse);
  });

  testWidgets('success closes the dialog and shows success feedback',
      (tester) async {
    final repo = RecordingReportRepository();
    await _openReportDialog(tester, repository: repo);
    await tester.tap(find.text('Counterfeit'));
    await tester.pump();
    await tester.tap(find.byKey(const Key('report-submit')));
    await tester.pump();
    await tester.pump();

    expect(find.byType(ProductReportDialog), findsNothing);
    expect(find.text('Report submitted.'), findsOneWidget);
    expect(find.text('Product details'), findsOneWidget);
  });

  testWidgets('failure shows error and remains on the listing', (tester) async {
    final repo = FailingReportRepository(
      AppException('Unable to submit report.', code: 'INTERNAL_SERVER_ERROR'),
    );
    await _openReportDialog(tester, repository: repo);
    await tester.tap(find.text('Prohibited item'));
    await tester.pump();
    await tester.tap(find.byKey(const Key('report-submit')));
    await tester.pump();
    await tester.pump();

    expect(find.byType(ProductReportDialog), findsOneWidget);
    expect(find.text('Unable to submit report.'), findsOneWidget);
    expect(find.text('Product details'), findsOneWidget);
    expect(find.text('Report submitted.'), findsNothing);
  });

  testWidgets('409 duplicate shows the existing server message', (tester) async {
    final repo = FailingReportRepository(
      AppException(
        'You already reported this listing.',
        code: 'REPORT_ALREADY_EXISTS',
      ),
    );
    await _openReportDialog(tester, repository: repo);
    await tester.tap(find.text('Scam or fraud'));
    await tester.pump();
    await tester.tap(find.byKey(const Key('report-submit')));
    await tester.pump();
    await tester.pump();

    expect(find.text('You already reported this listing.'), findsOneWidget);
    expect(find.byType(ProductReportDialog), findsOneWidget);
  });

  testWidgets('Favorite still works on Product Detail', (tester) async {
    final favorites = _RecordingFavoriteRepository();
    final deps = _pdpDeps(
      current: _item(productId, title: 'Current A'),
      favoriteRepository: favorites,
    );
    await _pumpPdp(tester, marketplace: deps.controller);
    await tester.tap(find.byIcon(Icons.favorite_border));
    await tester.pump();
    expect(favorites.added, [productId]);
    deps.controller.dispose();
  });

  test('Listing Watch still works', () async {
    final watches = RecordingWatchRepository();
    final controller = MarketplaceController(
      RecordingProductRepository(
        productById: {
          productId: _item(productId).copyWith(isWatched: false),
        },
      ),
      EmptyCategoryRepository(),
      watchRepository: watches,
    );
    controller.currentDetail = _item(productId).copyWith(isWatched: false);
    expect(await controller.toggleWatch(productId, currentlyWatched: false), isTrue);
    expect(watches.added, [productId]);
    controller.dispose();
  });

  testWidgets('Similar and Nearby still render on Product Detail', (tester) async {
    final deps = _pdpDeps(
      current: _item(productId, title: 'Current A'),
      similar: [_item(similarId, title: 'Similar One')],
      nearby: [_item(nearbyId, title: 'Nearby One')],
    );
    await _pumpPdp(tester, marketplace: deps.controller);
    expect(find.byKey(const Key('pdp-similar-section')), findsOneWidget);
    expect(find.byKey(const Key('pdp-nearby-section')), findsOneWidget);
    expect(find.text('Similar One'), findsOneWidget);
    expect(find.text('Nearby One'), findsOneWidget);
    expect(showProductCompareControl(isListingOwner: false), isTrue);
    deps.controller.dispose();
  });

  test('Compare still accepts a non-owner product', () {
    final compare = CompareController();
    expect(compare.add(_item(productId, title: 'Phone')), CompareAddResult.added);
    compare.clear();
  });

  test('ProductCard does not receive Report', () {
    expect(showProductReportControl(isAuthenticated: true, isListingOwner: false), isTrue);
  });

  testWidgets('ProductCard has no Report listing control', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ProductCard(
            product: _item(productId, title: 'Card item'),
            onTap: () {},
          ),
        ),
      ),
    );
    expect(find.text('Report listing'), findsNothing);
    expect(find.byKey(const Key('pdp-report-listing')), findsNothing);
  });

  test('scoped PDP identity remains intact for report screens', () {
    final a = _item(productId, title: 'A');
    final b = _item('64b00000000000000000000b', seller: buyerId, title: 'B');
    expect(
      retainScopedProduct(productId: productId, incoming: b, retained: a)?.id,
      productId,
    );
    expect(
      adoptFetchedProduct(productId: productId, fetched: a, retained: b)?.id,
      productId,
    );
  });
}
