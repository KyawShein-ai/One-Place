import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../chat/presentation/screens/chat_thread_screen.dart';
import '../../../marketplace/domain/entities/product.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../controllers/seller_orders_controller.dart';

class SellerOrderDetailScreen extends StatefulWidget {
  const SellerOrderDetailScreen({
    super.key,
    required this.orderId,
    required this.sellerOrdersController,
  });

  final String orderId;
  final SellerOrdersController sellerOrdersController;

  @override
  State<SellerOrderDetailScreen> createState() =>
      _SellerOrderDetailScreenState();
}

class _SellerOrderDetailScreenState extends State<SellerOrderDetailScreen> {
  @override
  void initState() {
    super.initState();
    widget.sellerOrdersController.addListener(_onUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.sellerOrdersController.loadOrderDetail(widget.orderId);
    });
  }

  @override
  void dispose() {
    widget.sellerOrdersController.removeListener(_onUpdate);
    widget.sellerOrdersController.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    final error = widget.sellerOrdersController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.sellerOrdersController.clearError();
    }
    setState(() {});
  }

  Future<void> _updateStatus(String status) async {
    final success = await widget.sellerOrdersController.updateStatus(
      widget.orderId,
      status,
    );
    if (!mounted) return;
    if (success) {
      AppFeedback.showSuccess(context, 'Order updated to $status.');
    }
  }

  Future<void> _messageBuyer() async {
    final order = widget.sellerOrdersController.currentOrder;
    if (order == null) return;
    final conversation =
        await AppDependencies.conversationsController.open(orderId: order.id);
    if (!mounted) return;
    if (conversation == null) {
      AppFeedback.showError(
        context,
        AppDependencies.conversationsController.errorMessage ??
            'Unable to open chat.',
      );
      AppDependencies.conversationsController.clearError();
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ChatThreadScreen(conversationId: conversation.id),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.sellerOrdersController;
    final order = controller.currentOrder;
    final theme = Theme.of(context);
    final nextStatuses = order == null
        ? const <String>[]
        : SellerOrdersController.nextStatusesFor(order.status);

    return Scaffold(
      appBar: AppBar(title: const Text('Seller order')),
      body: controller.isLoadingDetail && order?.id != widget.orderId
          ? const Center(child: CircularProgressIndicator())
          : order == null
              ? Center(
                  child: OutlinedButton(
                    onPressed: () =>
                        controller.loadOrderDetail(widget.orderId),
                    child: const Text('Retry'),
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    Text(order.orderNumber,
                        style: theme.textTheme.headlineSmall),
                    const SizedBox(height: 4),
                    Text(
                      '${formatOrderStatus(order.status)} · ${formatMoney(order.total, order.currency)}',
                    ),
                    const SizedBox(height: 20),
                    Text('Items', style: theme.textTheme.titleMedium),
                    ...order.items.map(
                      (item) => ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: SizedBox(
                          width: 48,
                          height: 48,
                          child: ProductNetworkImage(
                            url: item.image,
                            borderRadius: BorderRadius.circular(8),
                          ),
                        ),
                        title: Text(item.title),
                        subtitle: Text(
                          [
                            if (item.selectedOptions.isNotEmpty)
                              formatSelectedOptions(item.selectedOptions),
                            'Qty ${item.quantity}',
                          ].join('\n'),
                        ),
                      ),
                    ),
                    const Divider(height: 32),
                    Text('Delivery', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 8),
                    Text(order.delivery.fullName),
                    Text(order.delivery.phone),
                    Text(order.delivery.address),
                    Text(order.delivery.city),
                    const SizedBox(height: 24),
                    if (nextStatuses.isNotEmpty) ...[
                      Text('Update status',
                          style: theme.textTheme.titleMedium),
                      const SizedBox(height: 12),
                      ...nextStatuses.map(
                        (status) => Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: LoadingButton(
                            label: 'Mark as ${formatOrderStatus(status)}',
                            isLoading: controller.isUpdating,
                            onPressed: controller.isUpdating
                                ? null
                                : () => _updateStatus(status),
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 8),
                    OutlinedButton(
                      onPressed: _messageBuyer,
                      child: const Text('Message buyer'),
                    ),
                  ],
                ),
    );
  }
}
