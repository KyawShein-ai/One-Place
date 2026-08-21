import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/marketplace/presentation/controllers/marketplace_controller.dart';
import 'package:one_place_mobile/features/notifications/domain/entities/notification_receipt.dart';
import 'package:one_place_mobile/features/notifications/domain/repositories/notification_repository.dart';
import 'package:one_place_mobile/features/notifications/presentation/controllers/notification_inbox_controller.dart';
import 'package:one_place_mobile/features/notifications/presentation/notification_inbox_grouping.dart';
import 'package:one_place_mobile/features/notifications/presentation/screens/notification_inbox_screen.dart';
import 'package:one_place_mobile/features/notifications/presentation/widgets/notification_bell_button.dart';

import 'support/identity_fakes.dart';

NotificationReceipt _receipt({
  required String id,
  required String productId,
  required DateTime createdAt,
  String title = 'Match found',
  String body = 'A listing matches your alert',
  String status = 'sent',
  bool read = false,
}) {
  return NotificationReceipt(
    id: id,
    alertId: '64a0000000000000000000a1',
    productId: productId,
    title: title,
    body: body,
    status: status,
    createdAt: createdAt,
    read: read,
    readAt: read ? createdAt : null,
  );
}

class FakeNotificationRepository implements NotificationRepository {
  FakeNotificationRepository(this.pages);

  final Map<String?, NotificationInboxPage> pages;
  final List<String> markReadIds = [];
  int markAllCalls = 0;

  @override
  Future<NotificationInboxPage> listReceipts({
    int limit = 30,
    String? cursor,
  }) async {
    return pages[cursor] ??
        const NotificationInboxPage(items: [], unreadCount: 0);
  }

  @override
  Future<NotificationReceipt> markRead(String id) async {
    markReadIds.add(id);
    final first = pages[null]?.items.firstWhere((item) => item.id == id);
    return (first ??
            _receipt(
              id: id,
              productId: '64a000000000000000000001',
              createdAt: DateTime.utc(2026, 8, 18),
            ))
        .copyWith(read: true, readAt: DateTime.utc(2026, 8, 18, 12));
  }

  @override
  Future<int> markAllRead() async {
    markAllCalls += 1;
    return pages[null]?.unreadCount ?? 0;
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  final now = DateTime(2026, 8, 18, 15, 0);

  test('groups receipts by local calendar day without merging items', () {
    final today = DateTime(2026, 8, 18, 9);
    final yesterday = DateTime(2026, 8, 17, 22);
    final earlier = DateTime(2026, 8, 16, 8);
    final groups = groupNotificationsByLocalDay(
      [
        _receipt(id: '1', productId: '64a000000000000000000001', createdAt: today),
        _receipt(id: '2', productId: '64a000000000000000000002', createdAt: yesterday),
        _receipt(id: '3', productId: '64a000000000000000000003', createdAt: earlier),
      ],
      now: now,
    );

    expect(groups.map((group) => group.label).toList(),
        ['Today', 'Yesterday', '2026-08-16']);
    expect(groups.first.items, hasLength(1));
    expect(groups[1].items.single.id, '2');
  });

  test('inbox controller tracks unread, mark-one, and mark-all', () async {
    final repo = FakeNotificationRepository({
      null: NotificationInboxPage(
        items: [
          _receipt(
            id: 'n1',
            productId: '64a000000000000000000001',
            createdAt: DateTime.utc(2026, 8, 18),
            title: 'Unread one',
          ),
          _receipt(
            id: 'n2',
            productId: '64a000000000000000000002',
            createdAt: DateTime.utc(2026, 8, 17),
            title: 'Unread two',
          ),
        ],
        unreadCount: 2,
        nextCursor: 'cursor-2',
      ),
      'cursor-2': NotificationInboxPage(
        items: [
          _receipt(
            id: 'n3',
            productId: '64a000000000000000000003',
            createdAt: DateTime.utc(2026, 8, 16),
            title: 'Older',
            read: true,
          ),
        ],
        unreadCount: 2,
      ),
    });
    final controller = NotificationInboxController(repo);

    await controller.refresh();
    expect(controller.items, hasLength(2));
    expect(controller.unreadCount, 2);
    expect(controller.hasMore, isTrue);

    await controller.loadMore();
    expect(controller.items.map((item) => item.id).toList(), ['n1', 'n2', 'n3']);
    expect(controller.hasMore, isFalse);

    await controller.markRead('n1');
    expect(controller.unreadCount, 1);
    expect(controller.items.first.read, isTrue);
    expect(repo.markReadIds, ['n1']);

    await controller.markRead('n1');
    expect(repo.markReadIds, ['n1']);

    await controller.markAllRead();
    expect(controller.unreadCount, 0);
    expect(controller.items.every((item) => item.read), isTrue);
    expect(repo.markAllCalls, 1);

    controller.dispose();
  });

  testWidgets('bell badge shows unread notifications', (tester) async {
    var opened = false;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          appBar: AppBar(
            actions: [
              NotificationBellButton(
                unreadCount: 3,
                onPressed: () => opened = true,
              ),
            ],
          ),
        ),
      ),
    );

    expect(find.text('3'), findsOneWidget);
    await tester.tap(find.byTooltip('Notifications'));
    expect(opened, isTrue);
  });

  testWidgets('inbox renders day groups, manage alerts, and product navigation',
      (tester) async {
    final repo = FakeNotificationRepository({
      null: NotificationInboxPage(
        items: [
          _receipt(
            id: 'n1',
            productId: '64a0000000000000000000aa',
            createdAt: DateTime(2026, 8, 18, 10),
            title: 'Today match',
            status: 'queued',
          ),
          _receipt(
            id: 'n2',
            productId: 'not-a-product-id',
            createdAt: DateTime(2026, 8, 17, 10),
            title: 'Yesterday match',
            status: 'failed',
          ),
        ],
        unreadCount: 2,
      ),
    });
    final controller = NotificationInboxController(repo);
    await controller.refresh();

    String? openedProductId;
    await tester.pumpWidget(
      MaterialApp(
        home: NotificationInboxScreen(
          inboxController: controller,
          marketplaceController: MarketplaceController(
            RecordingProductRepository(),
            EmptyCategoryRepository(),
          ),
          alertsScreenBuilder: (_) => const Scaffold(
            body: Text('Buyer alerts'),
          ),
          onOpenProduct: (productId) async {
            openedProductId = productId;
          },
        ),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Notifications'), findsOneWidget);
    expect(find.text('Manage alerts'), findsWidgets);
    expect(find.text('Today match'), findsOneWidget);
    expect(find.textContaining('Queued'), findsOneWidget);
    expect(find.textContaining('Failed'), findsOneWidget);

    await tester.tap(find.text('Manage alerts').first);
    await tester.pumpAndSettle();
    expect(find.text('Buyer alerts'), findsOneWidget);
    Navigator.of(tester.element(find.text('Buyer alerts'))).pop();
    await tester.pumpAndSettle();

    await tester.tap(find.text('Today match'));
    await tester.pumpAndSettle();
    expect(openedProductId, '64a0000000000000000000aa');
    expect(controller.items.first.read, isTrue);

    openedProductId = 'unchanged';
    await tester.tap(find.text('Yesterday match'));
    await tester.pumpAndSettle();
    expect(openedProductId, 'unchanged');
    expect(find.text('This listing is no longer available.'), findsOneWidget);

    controller.dispose();
  });
}
