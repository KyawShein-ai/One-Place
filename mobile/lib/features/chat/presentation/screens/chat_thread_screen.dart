import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_chat_timestamp.dart';
import '../../../../core/utils/media_url.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../controllers/chat_thread_controller.dart';
import 'chat_media_composer_screen.dart';

class ChatThreadScreen extends StatefulWidget {
  const ChatThreadScreen({
    super.key,
    required this.conversationId,
  });

  final String conversationId;

  @override
  State<ChatThreadScreen> createState() => _ChatThreadScreenState();
}

class _ChatThreadScreenState extends State<ChatThreadScreen> {
  late final ChatThreadController _controller;
  final _textController = TextEditingController();
  final _scrollController = ScrollController();
  final _picker = ImagePicker();

  @override
  void initState() {
    super.initState();
    _controller = AppDependencies.createChatThreadController(
      widget.conversationId,
    );
    _controller.addListener(_onUpdate);
    _scrollController.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _controller.start();
    });
  }

  @override
  void dispose() {
    _controller.removeListener(_onUpdate);
    _scrollController.dispose();
    _textController.dispose();
    _controller.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    final error = _controller.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      _controller.clearError();
    }
    setState(() {});
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scrollController.hasClients) return;
      if (_scrollController.position.pixels >
          _scrollController.position.maxScrollExtent - 120) {
        _scrollController.jumpTo(_scrollController.position.maxScrollExtent);
      }
    });
  }

  void _onScroll() {
    if (_scrollController.position.pixels <= 40) {
      _controller.loadOlder();
    }
  }

  Future<void> _sendText() async {
    final text = _textController.text;
    final sent = await _controller.sendText(text);
    if (sent) {
      _textController.clear();
    }
  }

  Future<void> _pickImages() async {
    final picked = await _picker.pickMultiImage(imageQuality: 85);
    if (!mounted || picked.isEmpty) return;
    var paths = picked.map((e) => e.path).toList();
    if (paths.length > ChatMediaComposerScreen.maxImages) {
      AppFeedback.showError(context, 'You can send up to 3 images.');
      paths = paths.take(ChatMediaComposerScreen.maxImages).toList();
    }
    final result = await Navigator.of(context).push<ChatMediaComposerResult>(
      MaterialPageRoute(
        builder: (_) => ChatMediaComposerScreen(initialPaths: paths),
      ),
    );
    if (!mounted || result == null || result.paths.isEmpty) return;
    await _controller.sendMedia(result.paths, text: result.text);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final userId = AppDependencies.sessionManager.currentUser?.id ?? '';
    final other = _controller.conversation?.otherParticipant(userId);
    final product = _controller.conversation?.product;
    final title = other?.fullName.isNotEmpty == true
        ? other!.fullName
        : 'Chat';
    final hasAvatar = other?.profileImageUrl != null &&
        other!.profileImageUrl!.isNotEmpty;
    final avatarUrl =
        hasAvatar ? MediaUrl.resolve(other.profileImageUrl) : null;
    final initial =
        title.isNotEmpty ? title.characters.first.toUpperCase() : '?';

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(
          children: [
            CircleAvatar(
              radius: 18,
              backgroundColor: theme.colorScheme.primaryContainer,
              backgroundImage:
                  avatarUrl != null ? NetworkImage(avatarUrl) : null,
              child: avatarUrl == null
                  ? Text(
                      initial,
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: theme.colorScheme.onPrimaryContainer,
                      ),
                    )
                  : null,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleMedium,
                  ),
                  if (product != null)
                    Text(
                      product.title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
      body: Column(
        children: [
          if (product != null)
            Material(
              color: theme.colorScheme.surfaceContainerHighest,
              child: ListTile(
                dense: true,
                leading: SizedBox(
                  width: 40,
                  height: 40,
                  child: ProductNetworkImage(
                    url: product.image,
                    borderRadius: BorderRadius.circular(8),
                  ),
                ),
                title: Text(
                  product.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                subtitle: const Text('Product conversation'),
              ),
            ),
          Expanded(
            child: _controller.isLoading && _controller.messages.isEmpty
                ? const Center(child: CircularProgressIndicator())
                : _controller.messages.isEmpty
                    ? const Center(child: Text('Say hello to start the chat.'))
                    : ListView.builder(
                        controller: _scrollController,
                        padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
                        itemCount: _controller.messages.length +
                            (_controller.isLoadingMore ? 1 : 0),
                        itemBuilder: (context, index) {
                          if (_controller.isLoadingMore && index == 0) {
                            return const Padding(
                              padding: EdgeInsets.all(8),
                              child: Center(
                                child: SizedBox(
                                  width: 20,
                                  height: 20,
                                  child:
                                      CircularProgressIndicator(strokeWidth: 2),
                                ),
                              ),
                            );
                          }
                          final messageIndex =
                              _controller.isLoadingMore ? index - 1 : index;
                          final message = _controller.messages[messageIndex];
                          final mine = message.senderId == userId;
                          final images = message.resolvedImagePaths;
                          return Align(
                            alignment: mine
                                ? Alignment.centerRight
                                : Alignment.centerLeft,
                            child: Container(
                              constraints: BoxConstraints(
                                maxWidth:
                                    MediaQuery.sizeOf(context).width * 0.75,
                              ),
                              margin: const EdgeInsets.symmetric(vertical: 4),
                              padding: const EdgeInsets.all(10),
                              decoration: BoxDecoration(
                                color: mine
                                    ? theme.colorScheme.primaryContainer
                                    : theme.colorScheme.surfaceContainerHighest,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  if (images.isNotEmpty)
                                    Wrap(
                                      spacing: 6,
                                      runSpacing: 6,
                                      children: images
                                          .map(
                                            (path) => ClipRRect(
                                              borderRadius:
                                                  BorderRadius.circular(8),
                                              child: SizedBox(
                                                width: images.length == 1
                                                    ? 200
                                                    : 96,
                                                height: images.length == 1
                                                    ? 200
                                                    : 96,
                                                child: ProductNetworkImage(
                                                  url: MediaUrl.resolve(path),
                                                ),
                                              ),
                                            ),
                                          )
                                          .toList(),
                                    ),
                                  if (message.text != null &&
                                      message.text!.isNotEmpty) ...[
                                    if (images.isNotEmpty)
                                      const SizedBox(height: 6),
                                    Text(message.text!),
                                  ],
                                  const SizedBox(height: 4),
                                  Text(
                                    formatChatTimestamp(message.createdAt),
                                    style: theme.textTheme.labelSmall?.copyWith(
                                      color: theme.colorScheme.onSurfaceVariant,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(8, 4, 8, 8),
              child: Row(
                children: [
                  IconButton(
                    onPressed: _controller.isSending ? null : _pickImages,
                    icon: const Icon(Icons.image_outlined),
                  ),
                  Expanded(
                    child: TextField(
                      controller: _textController,
                      enabled: !_controller.isSending,
                      minLines: 1,
                      maxLines: 4,
                      decoration: const InputDecoration(
                        hintText: 'Type a message',
                        isDense: true,
                      ),
                      textInputAction: TextInputAction.send,
                      onSubmitted: (_) => _sendText(),
                    ),
                  ),
                  IconButton(
                    onPressed: _controller.isSending ? null : _sendText,
                    icon: _controller.isSending
                        ? const SizedBox(
                            width: 20,
                            height: 20,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          )
                        : const Icon(Icons.send),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
