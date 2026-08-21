import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/media_url.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../controllers/conversations_controller.dart';
import 'chat_thread_screen.dart';

class ConversationsScreen extends StatefulWidget {
  const ConversationsScreen({
    super.key,
    required this.conversationsController,
  });

  final ConversationsController conversationsController;

  @override
  State<ConversationsScreen> createState() => _ConversationsScreenState();
}

class _ConversationsScreenState extends State<ConversationsScreen> {
  final _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    widget.conversationsController.addListener(_onUpdate);
    _scrollController.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.conversationsController.load(refresh: true);
    });
  }

  @override
  void dispose() {
    widget.conversationsController.removeListener(_onUpdate);
    _scrollController.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    final error = widget.conversationsController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.conversationsController.clearError();
    }
    setState(() {});
  }

  void _onScroll() {
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 200) {
      widget.conversationsController.loadMore();
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.conversationsController;
    final theme = Theme.of(context);
    final userId = AppDependencies.sessionManager.currentUser?.id;

    return Scaffold(
      appBar: AppBar(title: const Text('Messages')),
      body: RefreshIndicator(
        onRefresh: () => controller.load(refresh: true),
        child: controller.isLoading && controller.conversations.isEmpty
            ? const Center(child: CircularProgressIndicator())
            : controller.conversations.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: const [
                      SizedBox(height: 120),
                      Center(child: Text('No conversations yet.')),
                    ],
                  )
                : ListView.separated(
                    controller: _scrollController,
                    itemCount: controller.conversations.length +
                        (controller.isLoadingMore ? 1 : 0),
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, index) {
                      if (index >= controller.conversations.length) {
                        return const Padding(
                          padding: EdgeInsets.all(16),
                          child: Center(child: CircularProgressIndicator()),
                        );
                      }
                      final conversation = controller.conversations[index];
                      final other = conversation.otherParticipant(userId ?? '');
                      final title = other?.fullName.isNotEmpty == true
                          ? other!.fullName
                          : (conversation.buyerId == userId
                              ? 'Seller'
                              : 'Buyer');
                      final avatar = MediaUrl.resolve(other?.profileImageUrl);
                      final hasAvatar =
                          other?.profileImageUrl != null &&
                          other!.profileImageUrl!.isNotEmpty;
                      final initial = title.isNotEmpty
                          ? title.characters.first.toUpperCase()
                          : '?';
                      final productTitle = conversation.product?.title;
                      return ListTile(
                        leading: CircleAvatar(
                          backgroundColor: theme.colorScheme.primaryContainer,
                          backgroundImage:
                              hasAvatar ? NetworkImage(avatar) : null,
                          child: hasAvatar
                              ? null
                              : Text(
                                  initial,
                                  style: TextStyle(
                                    color: theme.colorScheme.onPrimaryContainer,
                                  ),
                                ),
                        ),
                        title: Text(title),
                        subtitle: Text(
                          [
                            if (productTitle != null && productTitle.isNotEmpty)
                              productTitle,
                            conversation.lastMessagePreview ?? 'No messages yet',
                          ].join(' · '),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        trailing: conversation.lastMessageAt == null
                            ? null
                            : Text(
                                _shortTime(conversation.lastMessageAt!),
                                style: theme.textTheme.bodySmall,
                              ),
                        onTap: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => ChatThreadScreen(
                                conversationId: conversation.id,
                              ),
                            ),
                          );
                        },
                      );
                    },
                  ),
      ),
    );
  }

  String _shortTime(DateTime value) {
    final local = value.toLocal();
    final now = DateTime.now();
    if (local.year == now.year &&
        local.month == now.month &&
        local.day == now.day) {
      final hour = local.hour.toString().padLeft(2, '0');
      final minute = local.minute.toString().padLeft(2, '0');
      return '$hour:$minute';
    }
    return '${local.day}/${local.month}';
  }
}
