import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../controllers/seller_orders_controller.dart';
import 'seller_order_detail_screen.dart';

class SellerOrdersScreen extends StatefulWidget {
  const SellerOrdersScreen({
    super.key,
    required this.sellerOrdersController,
  });

  final SellerOrdersController sellerOrdersController;

  @override
  State<SellerOrdersScreen> createState() => _SellerOrdersScreenState();
}

class _SellerOrdersScreenState extends State<SellerOrdersScreen> {
  final _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    widget.sellerOrdersController.addListener(_onUpdate);
    _scrollController.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.sellerOrdersController.loadOrders(refresh: true);
    });
  }

  @override
  void dispose() {
    widget.sellerOrdersController.removeListener(_onUpdate);
    _scrollController.dispose();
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

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 200) {
      widget.sellerOrdersController.loadMore();
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.sellerOrdersController;

    return Scaffold(
      appBar: AppBar(title: const Text('Manage orders')),
      body: RefreshIndicator(
        onRefresh: () => controller.loadOrders(refresh: true),
        child: controller.isLoading && controller.orders.isEmpty
            ? const Center(child: CircularProgressIndicator())
            : controller.orders.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    children: const [
                      SizedBox(height: 120),
                      Center(child: Text('No seller orders yet.')),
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
                      final first =
                          order.items.isNotEmpty ? order.items.first : null;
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
                          trailing: const Icon(Icons.chevron_right),
                          onTap: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => SellerOrderDetailScreen(
                                  orderId: order.id,
                                  sellerOrdersController: AppDependencies
                                      .createSellerOrdersController(),
                                ),
                              ),
                            );
                          },
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
