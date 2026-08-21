import '../entities/notification_receipt.dart';

abstract class NotificationRepository {
  Future<NotificationInboxPage> listReceipts({
    int limit = 30,
    String? cursor,
  });

  Future<NotificationReceipt> markRead(String id);

  Future<int> markAllRead();
}
