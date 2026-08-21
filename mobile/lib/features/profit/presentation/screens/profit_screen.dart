import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../orders/presentation/screens/seller_order_detail_screen.dart';
import '../controllers/profit_controller.dart';
import '../widgets/daily_sales_chart.dart';

class ProfitScreen extends StatefulWidget {
  const ProfitScreen({super.key, required this.profitController});

  final ProfitController profitController;

  @override
  State<ProfitScreen> createState() => _ProfitScreenState();
}

class _ProfitScreenState extends State<ProfitScreen> {
  @override
  void initState() {
    super.initState();
    widget.profitController.addListener(_onUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.profitController.load(force: true);
    });
  }

  @override
  void dispose() {
    widget.profitController.removeListener(_onUpdate);
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _selectRange(String range) {
    return widget.profitController.load(nextRange: range, force: true);
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.profitController;
    final summary = controller.summary;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Profit')),
      body: RefreshIndicator(
        onRefresh: controller.retry,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            Text(
              'Your sales performance for the selected period.',
              style: theme.textTheme.bodyMedium,
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                _rangeChip('Last 7 Days', profitRangeLast7Days, controller),
                _rangeChip('This Month', profitRangeThisMonth, controller),
                _rangeChip('Last 30 Days', profitRangeLast30Days, controller),
                _rangeChip('All Time', profitRangeAllTime, controller),
              ],
            ),
            const SizedBox(height: 16),
            if (controller.isLoading && summary == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 48),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (controller.errorMessage != null && summary == null)
              _ErrorState(
                message: controller.errorMessage!,
                isLoading: controller.isLoading,
                onRetry: controller.retry,
              )
            else if (summary != null) ...[
              if (controller.isLoading)
                const Padding(
                  padding: EdgeInsets.only(bottom: 12),
                  child: LinearProgressIndicator(),
                ),
              _MetricCard(
                label: 'Total Sales',
                value: formatMoney(summary.totalSales, summary.currency),
              ),
              const SizedBox(height: 8),
              _MetricCard(label: 'Orders', value: '${summary.orderCount}'),
              const SizedBox(height: 8),
              _MetricCard(label: 'Units Sold', value: '${summary.unitsSold}'),
              const SizedBox(height: 8),
              _MetricCard(
                label: 'Average Order Value',
                value: formatMoney(summary.averageOrderValue, summary.currency),
              ),
              if (!summary.hasRecognizedSales) ...[
                const SizedBox(height: 16),
                const Text('No paid sales in this period.'),
              ],
              const SizedBox(height: 16),
              Text('Cancelled Orders', style: theme.textTheme.titleMedium),
              const SizedBox(height: 4),
              Text(
                '${summary.cancelledOrderCount} cancelled · ${formatMoney(summary.cancelledAmount, summary.currency)}',
              ),
              const SizedBox(height: 20),
              Text('Daily Sales Chart', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              DailySalesChart(
                points: summary.dailySales,
                currency: summary.currency,
              ),
              const SizedBox(height: 20),
              Text('Product Sales', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              if (summary.productSales.isEmpty)
                const Text('No product sales in this period.')
              else
                ...summary.productSales.map(
                  (row) => Card(
                    child: ListTile(
                      title: Text(row.title),
                      subtitle: Text('${row.unitsSold} units'),
                      trailing: Text(
                        formatMoney(row.salesAmount, summary.currency),
                      ),
                    ),
                  ),
                ),
              const SizedBox(height: 20),
              Text('Recent Orders', style: theme.textTheme.titleMedium),
              const SizedBox(height: 8),
              if (summary.recentOrders.isEmpty)
                const Text('No paid orders in this period.')
              else
                ...summary.recentOrders.map(
                  (order) => Card(
                    child: ListTile(
                      title: Text(order.orderNumber),
                      subtitle: Text(formatOrderStatus(order.status)),
                      trailing: Text(
                        formatMoney(order.total, order.currency),
                      ),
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
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _rangeChip(String label, String value, ProfitController controller) {
    return FilterChip(
      label: Text(label),
      selected: controller.range == value,
      onSelected: controller.isLoading
          ? null
          : (_) {
              _selectRange(value);
            },
    );
  }
}

class _MetricCard extends StatelessWidget {
  const _MetricCard({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(label, style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 4),
            Text(value, style: Theme.of(context).textTheme.headlineSmall),
          ],
        ),
      ),
    );
  }
}

class _ErrorState extends StatelessWidget {
  const _ErrorState({
    required this.message,
    required this.isLoading,
    required this.onRetry,
  });

  final String message;
  final bool isLoading;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 32),
      child: Column(
        children: [
          Text(message, textAlign: TextAlign.center),
          const SizedBox(height: 16),
          LoadingButton(
            isLoading: isLoading,
            onPressed: () {
              onRetry();
            },
            label: 'Retry',
          ),
        ],
      ),
    );
  }
}
