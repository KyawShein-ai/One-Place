import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/marketplace_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/listing_watch_visibility.dart';
import 'package:one_place_mobile/features/marketplace/presentation/product_detail_scope.dart';
import 'package:one_place_mobile/features/marketplace/presentation/widgets/product_detail_watch_button.dart';
import 'package:one_place_mobile/features/notifications/domain/entities/notification_receipt.dart';
import 'package:one_place_mobile/features/notifications/domain/repositories/notification_repository.dart';
import 'package:one_place_mobile/features/notifications/presentation/controllers/notification_inbox_controller.dart';
import 'package:one_place_mobile/features/notifications/presentation/screens/notification_inbox_screen.dart';
import 'package:one_place_mobile/features/watches/domain/repositories/watch_repository.dart';

import 'support/identity_fakes.dart';

class RecordingWatchRepository implements WatchRepository {
  final List<String> added = [];
  final List<String> removed = [];
  final List<Map<String, Object?>> payloads = [];

  @override
  Future<void> addWatch(String productId) async {
    added.add(productId);
    payloads.add({'productId': productId});
  }

  @override
  Future<void> removeWatch(String productId) async {
    removed.add(productId);
    payloads.add({'productId': productId});
  }
}

class _InboxRepo implements NotificationRepository {
  _InboxRepo(this.page);
  final NotificationInboxPage page;

  @override
  Future<NotificationInboxPage> listReceipts({int limit = 30, String? cursor}) async =>
      page;

  @override
  Future<NotificationReceipt> markRead(String id) async {
    return page.items.first.copyWith(read: true, readAt: DateTime.utc(2026, 8, 19));
  }

  @override
  Future<int> markAllRead() async => page.unreadCount;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const productId = '64b00000000000000000000a';
  const sellerId = '64b000000000000000000001';
  const buyerId = '64b000000000000000000002';

  test('Watch is visible to a non-owner buyer and hidden from the seller', () {
    expect(
      showListingWatchControl(isAuthenticated: true, isListingOwner: false),
      isTrue,
    );
    expect(
      showListingWatchControl(isAuthenticated: true, isListingOwner: true),
      isFalse,
    );
    expect(
      showListingWatchControl(isAuthenticated: false, isListingOwner: false),
      isFalse,
    );
  });

  testWidgets('Watch toggle control renders watched and unwatched states',
      (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ProductDetailWatchButton(
            isWatched: false,
            onPressed: () {},
          ),
        ),
      ),
    );
    expect(find.byKey(const Key('listing-watch-toggle')), findsOneWidget);
    expect(find.byTooltip('Watch listing'), findsOneWidget);

    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: ProductDetailWatchButton(
            isWatched: true,
            onPressed: () {},
          ),
        ),
      ),
    );
    expect(find.byTooltip('Unwatch listing'), findsOneWidget);
  });

  test('POST and DELETE toggles send productId only with no client price',
      () async {
    final repo = RecordingWatchRepository();
    final controller = MarketplaceController(
      RecordingProductRepository(
        productById: {
          productId: identityProduct(id: productId, sellerId: sellerId)
              .copyWith(isWatched: false),
        },
      ),
      EmptyCategoryRepository(),
      watchRepository: repo,
    );
    controller.currentDetail =
        identityProduct(id: productId, sellerId: sellerId)
            .copyWith(isWatched: false);

    expect(await controller.toggleWatch(productId, currentlyWatched: false), isTrue);
    expect(repo.added, [productId]);
    expect(repo.payloads.single.keys, ['productId']);
    expect(repo.payloads.single.containsKey('price'), isFalse);
    expect(controller.currentDetail?.isWatched, isTrue);

    expect(await controller.toggleWatch(productId, currentlyWatched: true), isTrue);
    expect(repo.removed, [productId]);
    expect(repo.payloads.last.keys, ['productId']);
    expect(repo.payloads.last.containsKey('price'), isFalse);
    expect(controller.currentDetail?.isWatched, isFalse);
    controller.dispose();
  });

  test('isWatched reflects the server product payload', () {
    final product = Product.fromJson({
      'id': productId,
      'title': 'Phone',
      'description': 'desc',
      'price': 1000,
      'category': 'electronics',
      'condition': 'used',
      'images': const [],
      'seller': {
        'id': sellerId,
        'fullName': 'Seller',
        'isVerifiedSeller': true,
      },
      'status': 'active',
      'viewCount': 0,
      'favoritesCount': 0,
      'tags': const [],
      'isWatched': true,
      'createdAt': '2026-01-01T00:00:00.000Z',
      'updatedAt': '2026-01-01T00:00:00.000Z',
    });
    expect(product.isWatched, isTrue);
    expect(product.copyWith(isWatched: false).isWatched, isFalse);
  });

  testWidgets('inbox watch receipt with null alertId opens the product',
      (tester) async {
    final receipt = NotificationReceipt.fromJson({
      'id': '64a0000000000000000000n1',
      'alertId': null,
      'productId': productId,
      'title': 'Price dropped',
      'body': 'Now cheaper',
      'status': 'sent',
      'createdAt': '2026-08-19T00:00:00.000Z',
      'read': false,
    });
    expect(receipt.alertId, '');

    final controller = NotificationInboxController(
      _InboxRepo(
        NotificationInboxPage(items: [receipt], unreadCount: 1),
      ),
    );
    await controller.refresh();
    String? opened;
    await tester.pumpWidget(
      MaterialApp(
        home: NotificationInboxScreen(
          inboxController: controller,
          marketplaceController: MarketplaceController(
            RecordingProductRepository(),
            EmptyCategoryRepository(),
          ),
          alertsScreenBuilder: (_) => const Scaffold(body: Text('Buyer alerts')),
          onOpenProduct: (id) async => opened = id,
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
    await tester.tap(find.text('Price dropped'));
    await tester.pumpAndSettle();
    expect(opened, productId);
    controller.dispose();
  });

  testWidgets('existing alert inbox still opens the matched product',
      (tester) async {
    final receipt = NotificationReceipt(
      id: '64a0000000000000000000n2',
      alertId: '64a0000000000000000000a1',
      productId: productId,
      title: 'Match found',
      body: 'A listing matches your alert',
      status: 'sent',
      createdAt: DateTime.utc(2026, 8, 18),
      read: false,
    );
    final controller = NotificationInboxController(
      _InboxRepo(
        NotificationInboxPage(items: [receipt], unreadCount: 1),
      ),
    );
    await controller.refresh();
    String? opened;
    await tester.pumpWidget(
      MaterialApp(
        home: NotificationInboxScreen(
          inboxController: controller,
          marketplaceController: MarketplaceController(
            RecordingProductRepository(),
            EmptyCategoryRepository(),
          ),
          alertsScreenBuilder: (_) => const Scaffold(body: Text('Buyer alerts')),
          onOpenProduct: (id) async => opened = id,
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
    await tester.tap(find.text('Match found'));
    await tester.pumpAndSettle();
    expect(opened, productId);
    expect(receipt.alertId, isNotEmpty);
    controller.dispose();
  });

  test('scoped PDP identity remains intact for watch screens', () {
    final a = identityProduct(id: productId, sellerId: sellerId);
    final b = identityProduct(id: '64b00000000000000000000b', sellerId: buyerId);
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
