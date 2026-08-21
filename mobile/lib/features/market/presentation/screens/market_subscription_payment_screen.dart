import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/app_exception.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../orders/presentation/screens/receipt_screen.dart';
import '../../../payments/domain/entities/payment.dart';
import '../../data/market_payload.dart';
import '../../data/market_remote_data_source.dart';

class MarketSubscriptionPaymentScreen extends StatefulWidget {
  const MarketSubscriptionPaymentScreen({
    super.key,
    required this.subscription,
    required this.plan,
  });

  final Map<String, dynamic> subscription;
  final Map<String, dynamic> plan;

  @override
  State<MarketSubscriptionPaymentScreen> createState() =>
      _MarketSubscriptionPaymentScreenState();
}

class _MarketSubscriptionPaymentScreenState
    extends State<MarketSubscriptionPaymentScreen> {
  late final MarketRemoteDataSource _remote;
  final _cardNumber = TextEditingController(text: '4111111111111111');
  final _expMonth = TextEditingController(text: '12');
  final _expYear = TextEditingController(text: '2030');
  final _cvv = TextEditingController();
  final _holder = TextEditingController();
  final _walletPhone = TextEditingController();
  final _confirmCode = TextEditingController();
  bool _processing = false;
  String _method = 'card';

  @override
  void initState() {
    super.initState();
    _remote = MarketRemoteDataSource(
      AppDependencies.apiClient,
      AppDependencies.sessionManager,
    );
    final user = AppDependencies.sessionManager.currentUser;
    _holder.text = user?.fullName ?? '';
    _walletPhone.text = user?.phone ?? '';
  }

  @override
  void dispose() {
    _cardNumber.dispose();
    _expMonth.dispose();
    _expYear.dispose();
    _cvv.dispose();
    _holder.dispose();
    _walletPhone.dispose();
    _confirmCode.dispose();
    super.dispose();
  }

  Future<void> _openReceipt(String subscriptionId) async {
    try {
      final response = await _remote.getSubscriptionReceipt(subscriptionId);
      final data = asStringKeyMap(unwrapData(response));
      if (!mounted || data == null) return;
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ReceiptScreen(
            receipt: PaymentReceipt.fromJson(data),
            transactionId: data['transactionId']?.toString(),
            orderNumber: data['orderNumber']?.toString(),
          ),
        ),
      );
    } catch (_) {
      if (!mounted) return;
      AppFeedback.showSuccess(
        context,
        'Payment successful. Subscription is active.',
      );
    }
  }

  Future<void> _pay() async {
    if (_processing) return;
    final subscriptionId = widget.subscription['id']?.toString();
    if (subscriptionId == null || subscriptionId.isEmpty) {
      AppFeedback.showError(context, 'This checkout session is unavailable.');
      return;
    }
    if (_method == 'card') {
      if (_cardNumber.text.trim().length < 12 ||
          _cvv.text.trim().length < 3 ||
          _holder.text.trim().length < 2) {
        AppFeedback.showError(context, 'Enter complete card details.');
        return;
      }
    } else if (_confirmCode.text.trim().length < 4) {
      AppFeedback.showError(context, 'Enter your wallet confirmation code.');
      return;
    }

    setState(() => _processing = true);
    try {
      final init = await _remote.initSubscriptionPayment(
        subscriptionId: subscriptionId,
        method: _method,
        idempotencyKey: idempotencyKey('sub_$subscriptionId'),
      );
      final initData = asStringKeyMap(unwrapData(init));
      final payment = asStringKeyMap(initData?['payment']);
      final paymentId = payment?['id']?.toString();
      if (paymentId == null) {
        throw AppException('Unable to start payment.');
      }

      final Map<String, dynamic> body;
      if (_method == 'card') {
        body = {
          'paymentId': paymentId,
          'method': 'card',
          'cardNumber': _cardNumber.text.trim(),
          'expMonth': int.tryParse(_expMonth.text.trim()) ?? 0,
          'expYear': int.tryParse(_expYear.text.trim()) ?? 0,
          'cvv': _cvv.text.trim(),
          'holderName': _holder.text.trim(),
        };
      } else {
        body = {
          'paymentId': paymentId,
          'method': 'mobile',
          'wallet': 'kbz',
          'phone': _walletPhone.text.trim().isEmpty
              ? '0912345678'
              : _walletPhone.text.trim(),
          'confirmationCode': _confirmCode.text.trim(),
        };
      }

      final processed = await _remote.processSubscriptionPayment(body);
      final status =
          asStringKeyMap(unwrapData(processed))?['status']?.toString();
      if (!mounted) return;
      if (status == 'succeeded') {
        AppFeedback.showSuccess(
          context,
          'Payment successful. Subscription is active.',
        );
        await _openReceipt(subscriptionId);
        if (!mounted) return;
        Navigator.of(context).popUntil((route) => route.isFirst);
      } else {
        AppFeedback.showError(
          context,
          'Payment ${status ?? 'failed'}. Subscription was not activated.',
        );
      }
    } on AppException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to complete payment.'),
      );
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to complete payment.'),
      );
    } finally {
      if (mounted) setState(() => _processing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final amount = (widget.subscription['amount'] as num?)?.toDouble() ??
        (widget.plan['price'] as num?)?.toDouble() ??
        0;
    final currency = widget.subscription['currency']?.toString() ??
        widget.plan['currency']?.toString() ??
        'MMK';

    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            widget.plan['name']?.toString() ?? 'Subscription',
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 4),
          Text(formatMoney(amount, currency)),
          const SizedBox(height: 16),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'card', label: Text('Card')),
              ButtonSegment(value: 'mobile', label: Text('Mobile')),
            ],
            selected: {_method},
            onSelectionChanged: (value) {
              setState(() => _method = value.first);
            },
          ),
          const SizedBox(height: 16),
          if (_method == 'card') ...[
            TextField(
              controller: _cardNumber,
              decoration: const InputDecoration(labelText: 'Card number'),
              keyboardType: TextInputType.number,
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _expMonth,
                    decoration: const InputDecoration(labelText: 'MM'),
                    keyboardType: TextInputType.number,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _expYear,
                    decoration: const InputDecoration(labelText: 'YYYY'),
                    keyboardType: TextInputType.number,
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _cvv,
                    decoration: const InputDecoration(labelText: 'CVV'),
                    obscureText: true,
                    keyboardType: TextInputType.number,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _holder,
              decoration: const InputDecoration(labelText: 'Name on card'),
            ),
          ] else ...[
            TextField(
              controller: _walletPhone,
              decoration: const InputDecoration(labelText: 'Wallet phone'),
              keyboardType: TextInputType.phone,
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _confirmCode,
              decoration:
                  const InputDecoration(labelText: 'Confirmation code'),
              keyboardType: TextInputType.number,
              obscureText: true,
            ),
          ],
          const SizedBox(height: 20),
          LoadingButton(
            label: 'Pay ${formatMoney(amount, currency)}',
            isLoading: _processing,
            onPressed: _pay,
          ),
        ],
      ),
    );
  }
}
