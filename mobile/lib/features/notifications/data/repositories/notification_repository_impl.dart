import '../../domain/entities/notification_receipt.dart';
import '../../domain/repositories/notification_repository.dart';
import '../datasources/notification_remote_data_source.dart';

class NotificationRepositoryImpl implements NotificationRepository {
  NotificationRepositoryImpl(this._remote);

  final NotificationRemoteDataSource _remote;

  @override
  Future<NotificationInboxPage> listReceipts({
    int limit = 30,
    String? cursor,
  }) async {
    final payload = await _remote.listReceipts(limit: limit, cursor: cursor);
    final data = payload['data'];
    if (data is Map<String, dynamic>) {
      return NotificationInboxPage.fromJson(data);
    }
    return const NotificationInboxPage(items: [], unreadCount: 0);
  }

  @override
  Future<NotificationReceipt> markRead(String id) async {
    final payload = await _remote.markRead(id);
    return NotificationReceipt.fromJson(
      payload['data'] as Map<String, dynamic>,
    );
  }

  @override
  Future<int> markAllRead() async {
    final payload = await _remote.markAllRead();
    final data = payload['data'];
    if (data is Map<String, dynamic>) {
      return (data['markedCount'] as num?)?.toInt() ?? 0;
    }
    return 0;
  }
}
