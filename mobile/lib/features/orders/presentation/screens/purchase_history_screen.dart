import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../controllers/orders_controller.dart';
import 'order_detail_screen.dart';

class PurchaseHistoryScreen extends StatefulWidget {
  const PurchaseHistoryScreen({
    super.key,
    required this.ordersController,
  });

  final OrdersController ordersController;

  @override
  State<PurchaseHistoryScreen> createState() => _PurchaseHistoryScreenState();
}

class _PurchaseHistoryScreenState extends State<PurchaseHistoryScreen> {
  final _scrollController = ScrollController();

  static const _filters = <({String label, String? value})>[
    (label: 'All', value: null),
    (label: 'Active', value: 'active'),
    (label: 'Delivered', value: 'delivered_history'),
    (label: 'Cancelled', value: 'cancelled'),
    (label: 'Shipped', value: 'shipped'),
    (label: 'Processing', value: 'processing'),
  ];

  @override
  void initState() {
    super.initState();
    widget.ordersController.addListener(_onUpdate);
    _scrollController.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.ordersController.loadOrders(refresh: true);
    });
  }

  @override
  void dispose() {
    widget.ordersController.removeListener(_onUpdate);
    _scrollController.dispose();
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

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 200) {
      widget.ordersController.loadMore();
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.ordersController;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Manage orders')),
      body: Column(
        children: [
          SizedBox(
            height: 52,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
              itemCount: _filters.length,
              separatorBuilder: (_, __) => const SizedBox(width: 8),
              itemBuilder: (context, index) {
                final filter = _filters[index];
                final selected = controller.statusFilter == filter.value;
                return FilterChip(
                  label: Text(filter.label),
                  selected: selected,
                  onSelected: (_) {
                    controller.loadOrders(
                      refresh: true,
                      status: filter.value ?? '',
                    );
                  },
                );
              },
            ),
          ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () => controller.loadOrders(refresh: true),
              child: controller.isLoading && controller.orders.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : controller.orders.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: const [
                            SizedBox(height: 120),
                            Center(child: Text('No orders in this view.')),
                          ],
                        )
                      : ListView.separated(
                          controller: _scrollController,
                          padding: const EdgeInsets.all(16),
                          itemCount: controller.orders.length +
                              (controller.isLoadingMore ? 1 : 0),
                          separatorBuilder: (_, __) => const SizedBox(height: 8),
                          itemBuilder: (context, index) {
                            if (index >= controller.orders.length) {
                              return const Padding(
                                padding: EdgeInsets.all(16),
                                child: Center(child: CircularProgressIndicator()),
                              );
                            }
                            final order = controller.orders[index];
                            final first = order.items.isNotEmpty
                                ? order.items.first
                                : null;
                            return Card(
                              child: ListTile(
                                leading: SizedBox(
                                  width: 48,
                                  height: 48,
                                  child: ProductNetworkImage(
                                    url: first?.image,
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                ),
                                title: Text(order.orderNumber),
                                subtitle: Text(
                                  '${formatOrderStatus(order.status)} · ${formatMoney(order.total, order.currency)}',
                                ),
                                trailing: Icon(
                                  Icons.chevron_right,
                                  color: theme.colorScheme.onSurfaceVariant,
                                ),
                                onTap: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => OrderDetailScreen(
                                        orderId: order.id,
                                        ordersController: AppDependencies
                                            .createOrdersController(),
                                      ),
                                    ),
                                  );
                                },
                              ),
                            );
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }
}
