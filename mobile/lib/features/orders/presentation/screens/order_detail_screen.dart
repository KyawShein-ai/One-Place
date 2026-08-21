import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../cart/presentation/controllers/cart_controller.dart';
import '../../../cart/presentation/screens/cart_screen.dart';
import '../../../chat/presentation/screens/chat_thread_screen.dart';
import '../../../marketplace/domain/entities/product.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../../domain/entities/order.dart';
import '../buy_again.dart';
import '../controllers/orders_controller.dart';
import 'receipt_screen.dart';

class OrderDetailScreen extends StatefulWidget {
  const OrderDetailScreen({
    super.key,
    required this.orderId,
    required this.ordersController,
    this.cartController,
  });

  final String orderId;
  final OrdersController ordersController;
  final CartController? cartController;

  @override
  State<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends State<OrderDetailScreen> {
  CartController get _cart =>
      widget.cartController ?? AppDependencies.cartController;

  @override
  void initState() {
    super.initState();
    widget.ordersController.addListener(_onUpdate);
    _cart.addListener(_onUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.ordersController.loadOrderDetail(widget.orderId);
    });
  }

  @override
  void dispose() {
    widget.ordersController.removeListener(_onUpdate);
    _cart.removeListener(_onUpdate);
    widget.ordersController.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    final error = widget.ordersController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.ordersController.clearError();
    }
    setState(() {});
  }

  Future<void> _messageSeller() async {
    final order = widget.ordersController.currentOrder;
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

  Future<void> _viewReceipt() async {
    final receipt =
        await widget.ordersController.loadReceipt(widget.orderId);
    if (!mounted) return;
    if (receipt == null) {
      AppFeedback.showError(
        context,
        widget.ordersController.errorMessage ??
            'Receipt is not available yet.',
      );
      widget.ordersController.clearError();
      return;
    }
    final order = widget.ordersController.currentOrder;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ReceiptScreen(
          receipt: receipt,
          orderNumber: order?.orderNumber,
          transactionId: order?.transactionId,
        ),
      ),
    );
  }

  Future<void> _buyAgain(OrderItem item) async {
    final input = buyAgainCartInput(item);
    final success = await _cart.addItem(
      productId: input.productId,
      quantity: input.quantity,
      selectedOptions: input.selectedOptions,
    );
    if (!mounted) return;
    if (!success) {
      AppFeedback.showError(
        context,
        _cart.errorMessage ?? 'Unable to add item to cart.',
      );
      _cart.clearError();
      return;
    }
    AppFeedback.showSuccess(context, 'Added to cart.');
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => CartScreen(cartController: _cart),
      ),
    );
  }

  Future<void> _cancelOrder() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Cancel order?'),
        content: const Text(
          'This cannot be undone. Eligible orders can be cancelled until delivery.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Keep order'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Cancel order'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    final ok = await widget.ordersController.cancelOrder(widget.orderId);
    if (!mounted) return;
    if (ok) {
      AppFeedback.showSuccess(context, 'Order cancelled.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.ordersController;
    final order = controller.currentOrder;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Order details')),
      body: controller.isLoadingDetail && order?.id != widget.orderId
          ? const Center(child: CircularProgressIndicator())
          : order == null
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Text('Unable to load this order.'),
                      const SizedBox(height: 12),
                      OutlinedButton(
                        onPressed: () =>
                            controller.loadOrderDetail(widget.orderId),
                        child: const Text('Retry'),
                      ),
                    ],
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
                      style: theme.textTheme.titleMedium?.copyWith(
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    const SizedBox(height: 20),
                    Text('Tracking', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 8),
                    ...order.tracking.map((step) {
                      return ListTile(
                        contentPadding: EdgeInsets.zero,
                        leading: Icon(
                          step.completed
                              ? Icons.check_circle
                              : Icons.radio_button_unchecked,
                          color: step.completed
                              ? theme.colorScheme.primary
                              : theme.colorScheme.onSurfaceVariant,
                        ),
                        title: Text(step.label),
                        subtitle: step.at != null
                            ? Text(step.at!.toLocal().toString())
                            : null,
                      );
                    }),
                    const Divider(height: 32),
                    Text('Items', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 8),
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
                            'Qty ${item.quantity} · ${formatMoney(item.lineTotal, order.currency)}',
                          ].join('\n'),
                        ),
                        isThreeLine: item.selectedOptions.isNotEmpty,
                        trailing: TextButton(
                          onPressed: _cart.isMutating
                              ? null
                              : () => _buyAgain(item),
                          child: const Text('Buy Again'),
                        ),
                      ),
                    ),
                    const Divider(height: 32),
                    Text('Delivery', style: theme.textTheme.titleMedium),
                    const SizedBox(height: 8),
                    Text(order.delivery.fullName),
                    Text(order.delivery.phone),
                    Text(order.delivery.address),
                    Text(
                      [
                        order.delivery.township,
                        order.delivery.city,
                      ].where((e) => e != null && e.isNotEmpty).join(', '),
                    ),
                    if (order.delivery.notes != null &&
                        order.delivery.notes!.isNotEmpty) ...[
                      const SizedBox(height: 8),
                      Text('Notes: ${order.delivery.notes}'),
                    ],
                    const SizedBox(height: 24),
                    if (order.canBuyerCancel) ...[
                      LoadingButton(
                        label: 'Cancel order',
                        isLoading: controller.isCancelling,
                        onPressed: _cancelOrder,
                      ),
                      const SizedBox(height: 12),
                    ],
                    if (order.receiptAvailable)
                      LoadingButton(
                        label: 'View receipt',
                        isLoading: false,
                        onPressed: _viewReceipt,
                      ),
                    if (order.receiptAvailable) const SizedBox(height: 12),
                    OutlinedButton(
                      onPressed: _messageSeller,
                      child: const Text('Message seller'),
                    ),
                  ],
                ),
    );
  }
}
