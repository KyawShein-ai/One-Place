import '../../domain/entities/conversation.dart';
import '../../domain/repositories/chat_repository.dart';
import '../datasources/chat_remote_data_source.dart';

class ChatRepositoryImpl implements ChatRepository {
  ChatRepositoryImpl(this._remote);

  final ChatRemoteDataSource _remote;

  @override
  Future<Conversation> openConversation({
    String? productId,
    String? sellerId,
    String? orderId,
  }) async {
    final response = await _remote.openConversation(
      productId: productId,
      sellerId: sellerId,
      orderId: orderId,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Conversation.fromJson(data);
  }

  @override
  Future<ConversationPage> listConversations({
    int page = 1,
    int limit = 20,
  }) async {
    final response =
        await _remote.listConversations(page: page, limit: limit);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return ConversationPage.fromJson(data);
  }

  @override
  Future<Conversation> getConversation(String conversationId) async {
    final response = await _remote.getConversation(conversationId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Conversation.fromJson(data);
  }

  @override
  Future<List<ChatMessage>> listMessages({
    required String conversationId,
    String? before,
    int limit = 40,
  }) async {
    final response = await _remote.listMessages(
      conversationId: conversationId,
      before: before,
      limit: limit,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    final items = data['items'] as List<dynamic>? ?? [];
    return items
        .whereType<Map<String, dynamic>>()
        .map(ChatMessage.fromJson)
        .toList();
  }

  @override
  Future<ChatMessage> sendText({
    required String conversationId,
    required String text,
    String? clientMessageId,
  }) async {
    final response = await _remote.sendText(
      conversationId: conversationId,
      text: text,
      clientMessageId: clientMessageId,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return ChatMessage.fromJson(data);
  }

  @override
  Future<ChatMessage> sendImage({
    required String conversationId,
    required String imagePath,
    String? caption,
    String? clientMessageId,
  }) async {
    final response = await _remote.sendImage(
      conversationId: conversationId,
      imagePath: imagePath,
      caption: caption,
      clientMessageId: clientMessageId,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return ChatMessage.fromJson(data);
  }

  @override
  Future<ChatMessage> sendMedia({
    required String conversationId,
    required List<String> imagePaths,
    String? text,
    String? clientMessageId,
  }) async {
    final response = await _remote.sendMedia(
      conversationId: conversationId,
      imagePaths: imagePaths,
      text: text,
      clientMessageId: clientMessageId,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return ChatMessage.fromJson(data);
  }
}
