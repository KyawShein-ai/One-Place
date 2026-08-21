import 'package:flutter/material.dart';

import '../../../../core/widgets/app_feedback.dart';
import '../../../alerts/presentation/services/push_notification_service.dart';
import '../../../marketplace/presentation/controllers/marketplace_controller.dart';
import '../../../marketplace/presentation/screens/product_detail_screen.dart';
import '../../domain/entities/notification_receipt.dart';
import '../controllers/notification_inbox_controller.dart';
import '../notification_inbox_grouping.dart';

class NotificationInboxScreen extends StatefulWidget {
  const NotificationInboxScreen({
    super.key,
    required this.inboxController,
    required this.marketplaceController,
    required this.alertsScreenBuilder,
    this.onOpenProduct,
  });

  final NotificationInboxController inboxController;
  final MarketplaceController marketplaceController;
  final WidgetBuilder alertsScreenBuilder;
  final Future<void> Function(String productId)? onOpenProduct;

  @override
  State<NotificationInboxScreen> createState() =>
      _NotificationInboxScreenState();
}

class _NotificationInboxScreenState extends State<NotificationInboxScreen> {
  final _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    widget.inboxController.addListener(_onUpdate);
    _scrollController.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.inboxController.refresh();
    });
  }

  @override
  void dispose() {
    widget.inboxController.removeListener(_onUpdate);
    _scrollController.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
    final error = widget.inboxController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.inboxController.clearError();
    }
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 240) {
      widget.inboxController.loadMore();
    }
  }

  Future<void> _openProduct(NotificationReceipt receipt) async {
    await widget.inboxController.markRead(receipt.id);
    if (!mounted) return;
    final productId = validNotificationProductId(receipt.productId);
    if (productId == null) {
      AppFeedback.showError(
        context,
        'This listing is no longer available.',
      );
      return;
    }
    final customOpen = widget.onOpenProduct;
    if (customOpen != null) {
      await customOpen(productId);
      return;
    }
    await Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ProductDetailScreen(
          productId: productId,
          marketplaceController: widget.marketplaceController,
        ),
      ),
    );
  }

  void _openManageAlerts() {
    Navigator.of(context).push(
      MaterialPageRoute(builder: widget.alertsScreenBuilder),
    );
  }

  String _statusLabel(String status) {
    switch (status) {
      case 'queued':
        return 'Queued';
      case 'failed':
        return 'Failed';
      case 'sent':
        return 'Sent';
      default:
        return status;
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.inboxController;
    final groups = groupNotificationsByLocalDay(controller.items);
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          TextButton(
            onPressed: _openManageAlerts,
            child: const Text('Manage alerts'),
          ),
          if (controller.unreadCount > 0)
            IconButton(
              tooltip: 'Mark all as read',
              onPressed: controller.isMarkingAll
                  ? null
                  : () => controller.markAllRead(),
              icon: const Icon(Icons.done_all),
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: controller.refresh,
        child: controller.isLoading && controller.items.isEmpty
            ? ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: const [
                  SizedBox(height: 160),
                  Center(child: CircularProgressIndicator()),
                ],
              )
            : controller.items.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(24, 72, 24, 24),
                    children: [
                      Icon(
                        Icons.notifications_none,
                        size: 56,
                        color: theme.colorScheme.primary,
                      ),
                      const SizedBox(height: 16),
                      Text(
                        'No notifications yet',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.titleLarge,
                      ),
                      const SizedBox(height: 8),
                      const Text(
                        'Matches for your buyer alerts will appear here.',
                        textAlign: TextAlign.center,
                      ),
                      const SizedBox(height: 20),
                      Center(
                        child: OutlinedButton(
                          onPressed: _openManageAlerts,
                          child: const Text('Manage alerts'),
                        ),
                      ),
                    ],
                  )
                : ListView.builder(
                    controller: _scrollController,
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(0, 8, 0, 24),
                    itemCount: groups.length + (controller.isLoadingMore ? 1 : 0),
                    itemBuilder: (context, index) {
                      if (index >= groups.length) {
                        return const Padding(
                          padding: EdgeInsets.symmetric(vertical: 16),
                          child: Center(child: CircularProgressIndicator()),
                        );
                      }
                      final group = groups[index];
                      return Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Padding(
                            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
                            child: Text(
                              group.label,
                              style: theme.textTheme.titleSmall,
                            ),
                          ),
                          ...group.items.map((receipt) {
                            final unread = receipt.isUnread;
                            return ListTile(
                              leading: Icon(
                                unread
                                    ? Icons.notifications_active_outlined
                                    : Icons.notifications_none,
                                color: unread
                                    ? theme.colorScheme.primary
                                    : theme.colorScheme.outline,
                              ),
                              title: Text(
                                receipt.title,
                                style: unread
                                    ? const TextStyle(fontWeight: FontWeight.w600)
                                    : null,
                              ),
                              subtitle: Text(
                                [
                                  receipt.body,
                                  _statusLabel(receipt.status),
                                ].join('\n'),
                              ),
                              isThreeLine: true,
                              onTap: () => _openProduct(receipt),
                            );
                          }),
                        ],
                      );
                    },
                  ),
      ),
    );
  }
}
