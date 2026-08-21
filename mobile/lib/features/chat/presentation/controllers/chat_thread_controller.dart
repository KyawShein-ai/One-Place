import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../marketplace/domain/repositories/product_repository.dart';
import '../../data/datasources/chat_socket_service.dart';
import '../../domain/entities/conversation.dart';
import '../../domain/repositories/chat_repository.dart';

class ChatThreadController extends ChangeNotifier {
  ChatThreadController({
    required ChatRepository chatRepository,
    required ProductRepository productRepository,
    required ChatSocketService socketService,
    required this.conversationId,
  })  : _chatRepository = chatRepository,
        _productRepository = productRepository,
        _socketService = socketService;

  final ChatRepository _chatRepository;
  final ProductRepository _productRepository;
  final ChatSocketService _socketService;
  final String conversationId;

  bool _disposed = false;
  bool isLoading = false;
  bool isLoadingMore = false;
  bool isSending = false;
  bool hasMore = true;
  String? errorMessage;
  List<ChatMessage> messages = [];
  Conversation? conversation;

  void start() {
    _socketService.setHandler(conversationId, _onSocketMessage);
    _socketService.joinConversation(conversationId);
    loadConversation();
    loadMessages();
  }

  Future<void> loadConversation() async {
    try {
      conversation = await _chatRepository.getConversation(conversationId);
      _safeNotify();
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load conversation.',
      );
      _safeNotify();
    }
  }

  Future<void> loadMessages({bool refresh = false}) async {
    if (isLoading) return;
    isLoading = true;
    if (refresh) {
      hasMore = true;
      errorMessage = null;
    }
    _safeNotify();

    try {
      final items = await _chatRepository.listMessages(
        conversationId: conversationId,
        limit: 40,
      );
      messages = items;
      hasMore = items.length >= 40;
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

  Future<void> loadOlder() async {
    if (isLoadingMore || !hasMore || messages.isEmpty) return;
    isLoadingMore = true;
    _safeNotify();
    try {
      final before = messages.first.createdAt.toUtc().toIso8601String();
      final older = await _chatRepository.listMessages(
        conversationId: conversationId,
        before: before,
        limit: 40,
      );
      if (older.isEmpty) {
        hasMore = false;
      } else {
        messages = [...older, ...messages];
        hasMore = older.length >= 40;
      }
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoadingMore = false;
      _safeNotify();
    }
  }

  Future<bool> sendText(String text) async {
    final trimmed = text.trim();
    if (trimmed.isEmpty || isSending) return false;
    isSending = true;
    errorMessage = null;
    _safeNotify();

    final clientMessageId =
        'c_${DateTime.now().millisecondsSinceEpoch}_${trimmed.hashCode}';

    try {
      final message = await _chatRepository.sendText(
        conversationId: conversationId,
        text: trimmed,
        clientMessageId: clientMessageId,
      );
      _upsertMessage(message);
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to send message.',
      );
      return false;
    } finally {
      isSending = false;
      _safeNotify();
    }
  }

  Future<bool> sendMedia(
    List<String> localFilePaths, {
    String? text,
  }) async {
    if (isSending) return false;
    final paths = localFilePaths.take(3).toList();
    if (paths.isEmpty) return false;

    isSending = true;
    errorMessage = null;
    _safeNotify();

    final clientMessageId =
        'm_${DateTime.now().millisecondsSinceEpoch}_${paths.length}';

    try {
      final uploaded = <String>[];
      for (final path in paths) {
        final imagePath = await _productRepository.uploadImage(path);
        uploaded.add(imagePath);
      }
      final message = await _chatRepository.sendMedia(
        conversationId: conversationId,
        imagePaths: uploaded,
        text: text?.trim().isEmpty == true ? null : text?.trim(),
        clientMessageId: clientMessageId,
      );
      _upsertMessage(message);
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to send images.',
      );
      return false;
    } finally {
      isSending = false;
      _safeNotify();
    }
  }

  void _onSocketMessage(ChatMessage message) {
    if (message.conversationId != conversationId) return;
    _upsertMessage(message);
    _safeNotify();
  }

  void _upsertMessage(ChatMessage message) {
    final byId = messages.indexWhere((m) => m.id == message.id);
    if (byId >= 0) {
      messages = [...messages]..[byId] = message;
      return;
    }
    if (message.clientMessageId != null) {
      final byClient = messages.indexWhere(
        (m) => m.clientMessageId == message.clientMessageId,
      );
      if (byClient >= 0) {
        messages = [...messages]..[byClient] = message;
        return;
      }
    }
    messages = [...messages, message];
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
    _socketService.clearHandler(conversationId);
    _socketService.leaveConversation(conversationId);
    super.dispose();
  }
}
