import '../../../../core/network/api_client.dart';

class ChatRemoteDataSource {
  ChatRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> openConversation({
    String? productId,
    String? sellerId,
    String? orderId,
  }) {
    return _client.post(
      '/chat/conversations',
      body: {
        if (productId != null) 'productId': productId,
        if (sellerId != null) 'sellerId': sellerId,
        if (orderId != null) 'orderId': orderId,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> listConversations({
    int page = 1,
    int limit = 20,
  }) {
    return _client.get(
      '/chat/conversations?page=$page&limit=$limit',
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> getConversation(String conversationId) {
    return _client.get(
      '/chat/conversations/$conversationId',
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> listMessages({
    required String conversationId,
    String? before,
    int limit = 40,
  }) {
    final params = <String, String>{'limit': '$limit'};
    if (before != null && before.isNotEmpty) {
      params['before'] = before;
    }
    final query = params.entries
        .map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}')
        .join('&');
    return _client.get(
      '/chat/conversations/$conversationId/messages?$query',
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> sendText({
    required String conversationId,
    required String text,
    String? clientMessageId,
  }) {
    return _client.post(
      '/chat/conversations/$conversationId/messages',
      body: {
        'text': text,
        if (clientMessageId != null) 'clientMessageId': clientMessageId,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> sendImage({
    required String conversationId,
    required String imagePath,
    String? caption,
    String? clientMessageId,
  }) {
    return _client.post(
      '/chat/conversations/$conversationId/messages/image',
      body: {
        'imagePath': imagePath,
        if (caption != null && caption.isNotEmpty) 'caption': caption,
        if (clientMessageId != null) 'clientMessageId': clientMessageId,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> sendMedia({
    required String conversationId,
    required List<String> imagePaths,
    String? text,
    String? clientMessageId,
  }) {
    return _client.post(
      '/chat/conversations/$conversationId/messages/media',
      body: {
        'imagePaths': imagePaths,
        if (text != null && text.isNotEmpty) 'text': text,
        if (clientMessageId != null) 'clientMessageId': clientMessageId,
      },
      authenticated: true,
    );
  }
}
