import '../entities/conversation.dart';

abstract class ChatRepository {
  Future<Conversation> openConversation({
    String? productId,
    String? sellerId,
    String? orderId,
  });

  Future<ConversationPage> listConversations({int page = 1, int limit = 20});

  Future<Conversation> getConversation(String conversationId);

  Future<List<ChatMessage>> listMessages({
    required String conversationId,
    String? before,
    int limit = 40,
  });

  Future<ChatMessage> sendText({
    required String conversationId,
    required String text,
    String? clientMessageId,
  });

  Future<ChatMessage> sendImage({
    required String conversationId,
    required String imagePath,
    String? caption,
    String? clientMessageId,
  });

  Future<ChatMessage> sendMedia({
    required String conversationId,
    required List<String> imagePaths,
    String? text,
    String? clientMessageId,
  });
}
