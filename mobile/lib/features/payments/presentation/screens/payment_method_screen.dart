import 'package:flutter/material.dart';

import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../checkout/domain/entities/checkout_session.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../controllers/payment_controller.dart';
import 'payment_card_screen.dart';
import 'payment_mobile_screen.dart';

class PaymentMethodScreen extends StatefulWidget {
  const PaymentMethodScreen({
    super.key,
    required this.checkoutSession,
    required this.paymentController,
  });

  final CheckoutSession checkoutSession;
  final PaymentController paymentController;

  @override
  State<PaymentMethodScreen> createState() => _PaymentMethodScreenState();
}

class _PaymentMethodScreenState extends State<PaymentMethodScreen> {
  String? _selected;
  bool _handedOff = false;

  @override
  void initState() {
    super.initState();
    widget.paymentController.addListener(_onUpdate);
  }

  @override
  void dispose() {
    widget.paymentController.removeListener(_onUpdate);
    if (!_handedOff) {
      widget.paymentController.dispose();
    }
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _continue() async {
    final method = _selected;
    if (method == null) {
      AppFeedback.showError(context, 'Choose a payment method.');
      return;
    }

    final payment = await widget.paymentController.initialize(
      checkoutSessionId: widget.checkoutSession.id,
      method: method,
      idempotencyKey: idempotencyKey('pay'),
    );

    if (!mounted) return;
    if (payment == null) {
      AppFeedback.showError(
        context,
        widget.paymentController.errorMessage ??
            'Unable to start payment.',
      );
      widget.paymentController.clearError();
      return;
    }

    final checkout =
        widget.paymentController.checkout ?? widget.checkoutSession;
    _handedOff = true;

    if (method == 'card') {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => PaymentCardScreen(
            checkoutSession: checkout,
            paymentController: widget.paymentController,
          ),
        ),
      );
    } else {
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(
          builder: (_) => PaymentMobileScreen(
            checkoutSession: checkout,
            paymentController: widget.paymentController,
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.checkoutSession;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Payment')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text('Order total', style: theme.textTheme.titleMedium),
          const SizedBox(height: 8),
          Text(
            formatMoney(session.total, session.currency),
            style: theme.textTheme.headlineSmall?.copyWith(
              color: theme.colorScheme.primary,
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 8),
          Text(
            '${session.items.length} item${session.items.length == 1 ? '' : 's'}',
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 16),
          ...session.items.map(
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
              title: Text(item.title, maxLines: 1, overflow: TextOverflow.ellipsis),
              subtitle: Text('Qty ${item.quantity}'),
              trailing: Text(formatMoney(item.lineTotal, session.currency)),
            ),
          ),
          const Divider(height: 32),
          Text('Choose payment method', style: theme.textTheme.titleMedium),
          const SizedBox(height: 12),
          _MethodTile(
            title: 'Card payment',
            subtitle: 'Pay with credit or debit card',
            icon: Icons.credit_card,
            selected: _selected == 'card',
            onTap: () => setState(() => _selected = 'card'),
          ),
          const SizedBox(height: 12),
          _MethodTile(
            title: 'Mobile wallet',
            subtitle: 'Pay with KBZPay, WavePay, or other wallets',
            icon: Icons.phone_android,
            selected: _selected == 'mobile',
            onTap: () => setState(() => _selected = 'mobile'),
          ),
          const SizedBox(height: 24),
          LoadingButton(
            label: 'Continue',
            isLoading: widget.paymentController.isInitializing,
            onPressed: _continue,
          ),
        ],
      ),
    );
  }
}

class _MethodTile extends StatelessWidget {
  const _MethodTile({
    required this.title,
    required this.subtitle,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  final String title;
  final String subtitle;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
          color: selected
              ? theme.colorScheme.primaryContainer.withValues(alpha: 0.45)
              : theme.colorScheme.surfaceContainerHighest
                  .withValues(alpha: 0.4),
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            children: [
              Icon(icon, color: theme.colorScheme.primary),
              const SizedBox(width: 16),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: theme.textTheme.titleSmall),
                    const SizedBox(height: 4),
                    Text(subtitle, style: theme.textTheme.bodySmall),
                  ],
                ),
              ),
              Icon(
                selected ? Icons.radio_button_checked : Icons.radio_button_off,
                color: theme.colorScheme.primary,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
