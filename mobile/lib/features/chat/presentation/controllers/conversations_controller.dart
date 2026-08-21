import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../domain/entities/conversation.dart';
import '../../domain/repositories/chat_repository.dart';

class ConversationsController extends ChangeNotifier {
  ConversationsController(this._chatRepository);

  final ChatRepository _chatRepository;

  bool _disposed = false;
  bool isLoading = false;
  bool isLoadingMore = false;
  bool hasMore = true;
  String? errorMessage;
  List<Conversation> conversations = [];
  int _page = 1;
  static const int _limit = 20;

  Future<void> load({bool refresh = false}) async {
    if (isLoading) return;
    if (refresh) {
      _page = 1;
      hasMore = true;
    }
    isLoading = true;
    errorMessage = null;
    _safeNotify();

    try {
      final page = await _chatRepository.listConversations(
        page: _page,
        limit: _limit,
      );
      conversations = page.items;
      hasMore = page.hasNextPage;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load messages.',
      );
    } finally {
      isLoading = false;
      _safeNotify();
    }
  }

  Future<void> loadMore() async {
    if (isLoadingMore || !hasMore || isLoading) return;
    isLoadingMore = true;
    _safeNotify();
    try {
      _page += 1;
      final page = await _chatRepository.listConversations(
        page: _page,
        limit: _limit,
      );
      conversations = [...conversations, ...page.items];
      hasMore = page.hasNextPage;
    } catch (error) {
      _page -= 1;
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoadingMore = false;
      _safeNotify();
    }
  }

  Future<Conversation?> open({
    String? productId,
    String? sellerId,
    String? orderId,
  }) async {
    errorMessage = null;
    try {
      final conversation = await _chatRepository.openConversation(
        productId: productId,
        sellerId: sellerId,
        orderId: orderId,
      );
      final exists = conversations.any((c) => c.id == conversation.id);
      if (!exists) {
        conversations = [conversation, ...conversations];
        _safeNotify();
      }
      return conversation;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to open conversation.',
      );
      _safeNotify();
      return null;
    }
  }

  void clearError() {
    errorMessage = null;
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
