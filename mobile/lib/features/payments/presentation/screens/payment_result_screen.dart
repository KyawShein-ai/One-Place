import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../checkout/domain/entities/checkout_session.dart';
import '../../../orders/presentation/screens/order_detail_screen.dart';
import '../../../orders/presentation/screens/receipt_screen.dart';
import '../controllers/payment_controller.dart';

class PaymentResultScreen extends StatefulWidget {
  const PaymentResultScreen({
    super.key,
    required this.paymentController,
    required this.checkoutSession,
  });

  final PaymentController paymentController;
  final CheckoutSession checkoutSession;

  @override
  State<PaymentResultScreen> createState() => _PaymentResultScreenState();
}

class _PaymentResultScreenState extends State<PaymentResultScreen> {
  @override
  void dispose() {
    widget.paymentController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final payment = widget.paymentController.payment;
    final order = widget.paymentController.order;
    final theme = Theme.of(context);
    final succeeded = payment?.isSucceeded == true;
    final failed = payment?.isFailed == true;

    String title;
    String message;
    IconData icon;
    Color color;

    if (succeeded) {
      title = 'Payment successful';
      message = 'Your order has been confirmed.';
      icon = Icons.check_circle_outline;
      color = theme.colorScheme.primary;
    } else if (failed) {
      title = 'Payment unsuccessful';
      message = payment?.failureReason ??
          'Your payment could not be completed. Please try again.';
      icon = Icons.error_outline;
      color = theme.colorScheme.error;
    } else {
      title = 'Payment processing';
      message = 'We are confirming your payment. Please wait a moment.';
      icon = Icons.hourglass_top_outlined;
      color = theme.colorScheme.secondary;
    }

    return Scaffold(
      appBar: AppBar(
        title: const Text('Payment result'),
        automaticallyImplyLeading: false,
      ),
      body: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          children: [
            const Spacer(),
            Icon(icon, size: 72, color: color),
            const SizedBox(height: 16),
            Text(title, style: theme.textTheme.headlineSmall),
            const SizedBox(height: 8),
            Text(message, textAlign: TextAlign.center),
            if (payment != null) ...[
              const SizedBox(height: 20),
              Text(
                formatMoney(payment.amount, payment.currency),
                style: theme.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              if (order != null) ...[
                const SizedBox(height: 8),
                Text('Order ${order.orderNumber}'),
              ],
              if (payment.transactionId.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(
                  'Txn ${payment.transactionId}',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ],
            const Spacer(),
            if (succeeded && order != null) ...[
              LoadingButton(
                label: 'View order',
                isLoading: false,
                onPressed: () {
                  Navigator.of(context).pushReplacement(
                    MaterialPageRoute(
                      builder: (_) => OrderDetailScreen(
                        orderId: order.id,
                        ordersController:
                            AppDependencies.createOrdersController(),
                      ),
                    ),
                  );
                },
              ),
              const SizedBox(height: 12),
              OutlinedButton(
                onPressed: () {
                  final receipt = widget.paymentController.receipt;
                  Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => ReceiptScreen(
                        receipt: receipt,
                        orderNumber: order.orderNumber,
                        transactionId: payment?.transactionId,
                      ),
                    ),
                  );
                },
                child: const Text('View receipt'),
              ),
              const SizedBox(height: 12),
            ],
            OutlinedButton(
              onPressed: () {
                Navigator.of(context).popUntil((route) => route.isFirst);
              },
              child: const Text('Back to home'),
            ),
          ],
        ),
      ),
    );
  }
}
