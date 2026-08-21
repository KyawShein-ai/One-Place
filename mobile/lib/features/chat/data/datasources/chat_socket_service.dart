import 'package:socket_io_client/socket_io_client.dart' as io;

import '../../../../core/config/app_config.dart';
import '../../../../core/session/session_manager.dart';
import '../../domain/entities/conversation.dart';

typedef ChatMessageHandler = void Function(ChatMessage message);

class ChatSocketService {
  ChatSocketService(this._sessionManager);

  final SessionManager _sessionManager;

  io.Socket? _socket;
  String? _joinedConversationId;
  final Map<String, ChatMessageHandler> _handlers = {};

  bool get isConnected => _socket?.connected ?? false;

  /// Backward-compatible single-handler setter used by thread screens.
  set onMessage(ChatMessageHandler? handler) {
    if (handler == null) {
      final conversationId = _joinedConversationId;
      if (conversationId != null) {
        _handlers.remove(conversationId);
      }
      return;
    }
    final conversationId = _joinedConversationId;
    if (conversationId != null) {
      _handlers[conversationId] = handler;
    }
  }

  void setHandler(String conversationId, ChatMessageHandler handler) {
    _handlers[conversationId] = handler;
  }

  void clearHandler(String conversationId) {
    _handlers.remove(conversationId);
  }

  void connect() {
    final token = _sessionManager.accessToken;
    if (token == null || token.isEmpty) return;
    if (_socket != null) {
      if (!_socket!.connected) {
        _socket!.connect();
      }
      return;
    }

    _socket = io.io(
      AppConfig.socketUrl,
      io.OptionBuilder()
          .setTransports(['websocket'])
          .setPath('/socket.io')
          .setAuth({'token': token})
          .enableAutoConnect()
          .enableReconnection()
          .build(),
    );

    _socket!.onConnect((_) {
      final conversationId = _joinedConversationId;
      if (conversationId != null) {
        _emitJoin(conversationId);
      }
    });

    _socket!.on('message:new', (data) {
      if (data is! Map) return;
      try {
        final message = ChatMessage.fromJson(
          Map<String, dynamic>.from(data),
        );
        final handler = _handlers[message.conversationId];
        handler?.call(message);
      } catch (_) {
        // Ignore malformed realtime payloads — never crash the app.
      }
    });
  }

  void joinConversation(String conversationId) {
    _joinedConversationId = conversationId;
    connect();
    if (_socket?.connected == true) {
      _emitJoin(conversationId);
    }
  }

  void leaveConversation(String conversationId) {
    _socket?.emit('conversation:leave', {'conversationId': conversationId});
    _handlers.remove(conversationId);
    if (_joinedConversationId == conversationId) {
      _joinedConversationId = null;
    }
  }

  void _emitJoin(String conversationId) {
    _socket?.emit('conversation:join', {'conversationId': conversationId});
  }

  void disconnect() {
    final conversationId = _joinedConversationId;
    if (conversationId != null) {
      leaveConversation(conversationId);
    }
    _handlers.clear();
    _socket?.dispose();
    _socket = null;
  }
}
