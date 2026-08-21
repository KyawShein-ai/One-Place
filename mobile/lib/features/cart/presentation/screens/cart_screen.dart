import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../checkout/presentation/screens/checkout_screen.dart';
import '../../../marketplace/domain/entities/product.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../controllers/cart_controller.dart';

class CartScreen extends StatefulWidget {
  const CartScreen({super.key, required this.cartController});

  final CartController cartController;

  @override
  State<CartScreen> createState() => _CartScreenState();
}

class _CartScreenState extends State<CartScreen> {
  @override
  void initState() {
    super.initState();
    widget.cartController.addListener(_onUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.cartController.loadCart();
    });
  }

  @override
  void dispose() {
    widget.cartController.removeListener(_onUpdate);
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    final error = widget.cartController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.cartController.clearError();
    }
    setState(() {});
  }

  Future<void> _clearCart() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Clear cart'),
        content: const Text('Remove all items from your cart?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Clear'),
          ),
        ],
      ),
    );
    if (confirmed == true) {
      await widget.cartController.clearCart();
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.cartController;
    final cart = controller.cart;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Cart'),
        actions: [
          if (cart.items.isNotEmpty)
            IconButton(
              tooltip: 'Clear cart',
              onPressed: controller.isMutating ? null : _clearCart,
              icon: const Icon(Icons.delete_outline),
            ),
        ],
      ),
      body: controller.isLoading && cart.items.isEmpty
          ? const Center(child: CircularProgressIndicator())
          : cart.items.isEmpty
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        Icons.shopping_cart_outlined,
                        size: 48,
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                      const SizedBox(height: 12),
                      const Text('Your cart is empty.'),
                      const SizedBox(height: 16),
                      OutlinedButton(
                        onPressed: () => Navigator.of(context).pop(),
                        child: const Text('Continue shopping'),
                      ),
                    ],
                  ),
                )
              : Column(
                  children: [
                    Expanded(
                      child: RefreshIndicator(
                        onRefresh: () => controller.loadCart(),
                        child: ListView.separated(
                          padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
                          itemCount: cart.items.length,
                          separatorBuilder: (_, __) => const SizedBox(height: 12),
                          itemBuilder: (context, index) {
                            final item = cart.items[index];
                            return Card(
                              child: Padding(
                                padding: const EdgeInsets.all(12),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    SizedBox(
                                      width: 72,
                                      height: 72,
                                      child: ProductNetworkImage(
                                        url: item.image,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            item.title ?? 'Product',
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                            style: theme.textTheme.titleSmall,
                                          ),
                                          const SizedBox(height: 4),
                                          if (item.selectedOptions.isNotEmpty)
                                            Text(
                                              formatSelectedOptions(item.selectedOptions),
                                              style: theme.textTheme.bodySmall,
                                            ),
                                          Text(
                                            item.available
                                                ? formatMoney(
                                                    item.unitPrice ?? 0,
                                                    cart.currency,
                                                  )
                                                : 'Unavailable',
                                            style: theme.textTheme.bodyMedium
                                                ?.copyWith(
                                              color: item.available
                                                  ? theme.colorScheme.primary
                                                  : theme.colorScheme.error,
                                            ),
                                          ),
                                          const SizedBox(height: 8),
                                          Row(
                                            children: [
                                              IconButton(
                                                visualDensity:
                                                    VisualDensity.compact,
                                                onPressed: controller
                                                            .isMutating ||
                                                        item.quantity <= 1
                                                    ? null
                                                    : () => controller
                                                        .updateQuantity(
                                                          item.productId,
                                                          item.quantity - 1,
                                                          variantKey: item.variantKey,
                                                        ),
                                                icon: const Icon(
                                                    Icons.remove_circle_outline),
                                              ),
                                              Text('${item.quantity}'),
                                              IconButton(
                                                visualDensity:
                                                    VisualDensity.compact,
                                                onPressed: controller
                                                            .isMutating ||
                                                        item.quantity >= 99
                                                    ? null
                                                    : () => controller
                                                        .updateQuantity(
                                                          item.productId,
                                                          item.quantity + 1,
                                                          variantKey: item.variantKey,
                                                        ),
                                                icon: const Icon(
                                                    Icons.add_circle_outline),
                                              ),
                                              const Spacer(),
                                              IconButton(
                                                onPressed: controller.isMutating
                                                    ? null
                                                    : () => controller
                                                        .removeItem(
                                                            item.productId,
                                                            variantKey: item.variantKey),
                                                icon: const Icon(
                                                    Icons.close),
                                              ),
                                            ],
                                          ),
                                          if (item.lineTotal != null)
                                            Text(
                                              'Line total: ${formatMoney(item.lineTotal!, cart.currency)}',
                                              style: theme.textTheme.bodySmall,
                                            ),
                                        ],
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      ),
                    ),
                    SafeArea(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  'Subtotal (${cart.itemCount} items)',
                                  style: theme.textTheme.titleMedium,
                                ),
                                Text(
                                  formatMoney(cart.subtotal, cart.currency),
                                  style: theme.textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 12),
                            LoadingButton(
                              label: 'Checkout',
                              isLoading: false,
                              onPressed: cart.items.any((i) => !i.available)
                                  ? () {
                                      AppFeedback.showError(
                                        context,
                                        'Remove unavailable items before checkout.',
                                      );
                                    }
                                  : () {
                                      Navigator.of(context).push(
                                        MaterialPageRoute(
                                          builder: (_) => CheckoutScreen(
                                            mode: CheckoutMode.cart,
                                            checkoutController:
                                                AppDependencies
                                                    .createCheckoutController(),
                                            cartController: controller,
                                          ),
                                        ),
                                      );
                                    },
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
