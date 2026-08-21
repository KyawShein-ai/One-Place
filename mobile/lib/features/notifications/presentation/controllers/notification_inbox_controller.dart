import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../domain/entities/notification_receipt.dart';
import '../../domain/repositories/notification_repository.dart';

class NotificationInboxController extends ChangeNotifier {
  NotificationInboxController(this._repository);

  final NotificationRepository _repository;
  bool _disposed = false;
  int _loadGeneration = 0;

  bool isLoading = false;
  bool isLoadingMore = false;
  bool isMarkingAll = false;
  String? errorMessage;
  List<NotificationReceipt> items = const [];
  int unreadCount = 0;
  String? nextCursor;

  bool get hasMore => nextCursor != null && nextCursor!.isNotEmpty;

  Future<void> refresh() async {
    if (isLoading) return;
    isLoading = true;
    errorMessage = null;
    _safeNotify();

    final generation = ++_loadGeneration;
    try {
      final page = await _repository.listReceipts(limit: 30);
      if (generation != _loadGeneration) return;
      items = page.items;
      unreadCount = page.unreadCount;
      nextCursor = page.nextCursor;
    } catch (error) {
      if (generation != _loadGeneration) return;
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load notifications.',
      );
    } finally {
      if (generation == _loadGeneration) {
        isLoading = false;
        _safeNotify();
      }
    }
  }

  Future<void> loadMore() async {
    if (isLoading || isLoadingMore || !hasMore) return;
    isLoadingMore = true;
    _safeNotify();

    final generation = _loadGeneration;
    final cursor = nextCursor;
    try {
      final page = await _repository.listReceipts(limit: 30, cursor: cursor);
      if (generation != _loadGeneration) return;
      final seen = items.map((item) => item.id).toSet();
      items = [
        ...items,
        ...page.items.where((item) => !seen.contains(item.id)),
      ];
      unreadCount = page.unreadCount;
      nextCursor = page.nextCursor;
    } catch (error) {
      if (generation != _loadGeneration) return;
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load more notifications.',
      );
    } finally {
      if (generation == _loadGeneration) {
        isLoadingMore = false;
        _safeNotify();
      }
    }
  }

  Future<void> markRead(String id) async {
    NotificationReceipt? current;
    for (final item in items) {
      if (item.id == id) {
        current = item;
        break;
      }
    }
    if (current == null || current.read) return;

    final previous = items;
    final previousUnread = unreadCount;
    items = items
        .map(
          (item) => item.id == id
              ? item.copyWith(read: true, readAt: DateTime.now())
              : item,
        )
        .toList(growable: false);
    unreadCount = previousUnread > 0 ? previousUnread - 1 : 0;
    _safeNotify();

    try {
      final updated = await _repository.markRead(id);
      items = items
          .map((item) => item.id == id ? updated : item)
          .toList(growable: false);
      if (unreadCount < 0) unreadCount = 0;
      _safeNotify();
    } catch (error) {
      items = previous;
      unreadCount = previousUnread;
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to mark notification as read.',
      );
      _safeNotify();
    }
  }

  Future<void> markAllRead() async {
    if (isMarkingAll || unreadCount == 0) return;
    isMarkingAll = true;
    final previous = items;
    final previousUnread = unreadCount;
    final now = DateTime.now();
    items = items
        .map((item) => item.read ? item : item.copyWith(read: true, readAt: now))
        .toList(growable: false);
    unreadCount = 0;
    _safeNotify();

    try {
      await _repository.markAllRead();
    } catch (error) {
      items = previous;
      unreadCount = previousUnread;
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to mark notifications as read.',
      );
    } finally {
      isMarkingAll = false;
      _safeNotify();
    }
  }

  void clearError() {
    errorMessage = null;
  }

  void reset() {
    _loadGeneration++;
    isLoading = false;
    isLoadingMore = false;
    isMarkingAll = false;
    errorMessage = null;
    items = const [];
    unreadCount = 0;
    nextCursor = null;
    _safeNotify();
  }

  void _safeNotify() {
    if (_disposed) return;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
