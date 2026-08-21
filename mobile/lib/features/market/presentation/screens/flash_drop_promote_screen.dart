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

class FlashDropPromoteScreen extends StatefulWidget {
  const FlashDropPromoteScreen({
    super.key,
    required this.productId,
    required this.productTitle,
    required this.originalPrice,
  });

  final String productId;
  final String productTitle;
  final double originalPrice;

  @override
  State<FlashDropPromoteScreen> createState() => _FlashDropPromoteScreenState();
}

class _FlashDropPromoteScreenState extends State<FlashDropPromoteScreen> {
  late final MarketRemoteDataSource _remote;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _packages = [];

  @override
  void initState() {
    super.initState();
    _remote = MarketRemoteDataSource(
      AppDependencies.apiClient,
      AppDependencies.sessionManager,
    );
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = await _remote.listFlashPackages();
      final items = asMapList(unwrapData(response));
      if (!mounted) return;
      setState(() {
        _packages = items;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = resolveErrorMessage(
          error,
          fallback: 'Unable to load Flash Drop packages.',
        );
      });
    }
  }

  Future<void> _selectPackage(Map<String, dynamic> package) async {
    final packageId = package['id']?.toString();
    if (packageId == null || packageId.isEmpty) {
      AppFeedback.showError(context, 'This package is unavailable.');
      return;
    }
    final configured = await Navigator.of(context).push<Map<String, dynamic>>(
      MaterialPageRoute(
        builder: (_) => FlashDropDiscountScreen(
          productTitle: widget.productTitle,
          originalPrice: widget.originalPrice,
          package: package,
        ),
      ),
    );
    if (configured == null || !mounted) return;
    final discountPercent = configured['discountPercent'] as int?;
    if (discountPercent == null) return;
    try {
      final created = await _remote.createFlashDrop(
        productId: widget.productId,
        packageId: packageId,
        discountPercent: discountPercent,
      );
      final flashDrop = asStringKeyMap(unwrapData(created)) ?? {};
      if (flashDrop['id'] == null) {
        throw AppException('Unable to start Flash Drop.');
      }
      if (!mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => FlashDropPaymentScreen(
            flashDrop: flashDrop,
            package: package,
            productTitle: widget.productTitle,
          ),
        ),
      );
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(
          error,
          fallback: 'Unable to start Flash Drop. Confirm you own this listing.',
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Flash Drop')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Text(_error!),
                      const SizedBox(height: 12),
                      FilledButton(onPressed: _load, child: const Text('Retry')),
                    ],
                  ),
                )
              : ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    Text(
                      'Promote “${widget.productTitle}” to nearby buyers.',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Choose a duration, then set the product discount. Payment is required before activation. The original product price is not overwritten.',
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                    const SizedBox(height: 20),
                    if (_packages.isEmpty)
                      const Text('No Flash Drop packages are available.'),
                    ..._packages.map((pkg) {
                      final price = (pkg['price'] as num?)?.toDouble() ?? 0;
                      final currency = pkg['currency']?.toString() ?? 'MMK';
                      final hours = pkg['durationHours']?.toString() ?? '—';
                      return Card(
                        margin: const EdgeInsets.only(bottom: 12),
                        child: ListTile(
                          title: Text(pkg['name']?.toString() ?? 'Package'),
                          subtitle: Text('$hours hours · Priority boost'),
                          trailing: Text(formatMoney(price, currency)),
                          onTap: () => _selectPackage(pkg),
                        ),
                      );
                    }),
                  ],
                ),
    );
  }
}

class FlashDropDiscountScreen extends StatefulWidget {
  const FlashDropDiscountScreen({
    super.key,
    required this.productTitle,
    required this.originalPrice,
    required this.package,
  });

  final String productTitle;
  final double originalPrice;
  final Map<String, dynamic> package;

  @override
  State<FlashDropDiscountScreen> createState() => _FlashDropDiscountScreenState();
}

class _FlashDropDiscountScreenState extends State<FlashDropDiscountScreen> {
  final _discount = TextEditingController(text: '20');

  @override
  void dispose() {
    _discount.dispose();
    super.dispose();
  }

  int get _percent {
    return int.tryParse(_discount.text.trim()) ?? 0;
  }

  int get _discountAmount =>
      ((widget.originalPrice.round() * _percent) / 100).round();

  int get _flashPrice => widget.originalPrice.round() - _discountAmount;

  bool get _valid => _percent >= 1 && _percent <= 99 && _flashPrice >= 0;

  @override
  Widget build(BuildContext context) {
    final hours = widget.package['durationHours']?.toString() ?? '—';
    return Scaffold(
      appBar: AppBar(title: const Text('Set discount')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(widget.productTitle, style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 8),
          Text('Duration: $hours hours'),
          const SizedBox(height: 16),
          TextField(
            controller: _discount,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Discount %',
              helperText: 'Enter 1–99. The backend recalculates the sale price.',
            ),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: 20),
          Text('Original price: ${formatMoney(widget.originalPrice, 'MMK')}'),
          Text('Discount: $_percent%'),
          Text('Discount amount: ${formatMoney(_discountAmount.toDouble(), 'MMK')}'),
          Text('Flash Drop price: ${formatMoney(_flashPrice.toDouble(), 'MMK')}'),
          const SizedBox(height: 24),
          LoadingButton(
            label: 'Continue to payment',
            isLoading: false,
            onPressed: _valid
                ? () => Navigator.pop(context, {'discountPercent': _percent})
                : () {
                    AppFeedback.showError(
                      context,
                      'Enter a discount between 1% and 99%.',
                    );
                  },
          ),
        ],
      ),
    );
  }
}

class FlashDropPaymentScreen extends StatefulWidget {
  const FlashDropPaymentScreen({
    super.key,
    required this.flashDrop,
    required this.package,
    required this.productTitle,
  });

  final Map<String, dynamic> flashDrop;
  final Map<String, dynamic> package;
  final String productTitle;

  @override
  State<FlashDropPaymentScreen> createState() => _FlashDropPaymentScreenState();
}

class _FlashDropPaymentScreenState extends State<FlashDropPaymentScreen> {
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

  Future<void> _openReceipt(String flashDropId) async {
    try {
      final response = await _remote.getFlashDropReceipt(flashDropId);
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
        'Payment successful. Flash Drop is now active.',
      );
    }
  }

  Future<void> _pay() async {
    if (_processing) return;
    final flashDropId = widget.flashDrop['id']?.toString();
    if (flashDropId == null || flashDropId.isEmpty) {
      AppFeedback.showError(context, 'This Flash Drop session is unavailable.');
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
      final init = await _remote.initFlashPayment(
        flashDropId: flashDropId,
        method: _method,
        idempotencyKey: idempotencyKey('fd_$flashDropId'),
      );
      final payment =
          asStringKeyMap(asStringKeyMap(unwrapData(init))?['payment']);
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

      final processed = await _remote.processFlashPayment(body);
      final status =
          asStringKeyMap(unwrapData(processed))?['status']?.toString();
      if (!mounted) return;
      if (status == 'succeeded') {
        AppFeedback.showSuccess(
          context,
          'Payment successful. Flash Drop is now active.',
        );
        await _openReceipt(flashDropId);
        if (!mounted) return;
        Navigator.of(context).popUntil((route) => route.isFirst);
      } else {
        AppFeedback.showError(
          context,
          'Payment ${status ?? 'failed'}. Promotion was not activated.',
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
    final amount = (widget.flashDrop['amount'] as num?)?.toDouble() ??
        (widget.package['price'] as num?)?.toDouble() ??
        0;
    final currency = widget.flashDrop['currency']?.toString() ??
        widget.package['currency']?.toString() ??
        'MMK';

    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: ListView(
        padding: const EdgeInsets.all(20),
        children: [
          Text(
            widget.productTitle,
            style: Theme.of(context).textTheme.titleLarge,
          ),
          const SizedBox(height: 8),
          Text(
            '${widget.package['name'] ?? 'Flash Drop'} · ${formatMoney(amount, currency)}',
          ),
          if (widget.flashDrop['discountPercent'] != null) ...[
            const SizedBox(height: 8),
            Text(
              'Original: ${formatMoney((widget.flashDrop['originalPrice'] as num?)?.toDouble() ?? 0, currency)}',
            ),
            Text('Discount: ${widget.flashDrop['discountPercent']}%'),
            Text(
              'Sale price: ${formatMoney((widget.flashDrop['flashPrice'] as num?)?.toDouble() ?? 0, currency)}',
            ),
          ],
          const SizedBox(height: 20),
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'card', label: Text('Card')),
              ButtonSegment(value: 'mobile', label: Text('Mobile')),
            ],
            selected: {_method},
            onSelectionChanged: (v) => setState(() => _method = v.first),
          ),
          const SizedBox(height: 16),
          if (_method == 'card') ...[
            TextField(
              controller: _holder,
              decoration: const InputDecoration(labelText: 'Name on card'),
            ),
            TextField(
              controller: _cardNumber,
              decoration: const InputDecoration(labelText: 'Card number'),
              keyboardType: TextInputType.number,
            ),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _expMonth,
                    decoration: const InputDecoration(labelText: 'MM'),
                    keyboardType: TextInputType.number,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _expYear,
                    decoration: const InputDecoration(labelText: 'YYYY'),
                    keyboardType: TextInputType.number,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    controller: _cvv,
                    decoration: const InputDecoration(labelText: 'CVV'),
                    keyboardType: TextInputType.number,
                    obscureText: true,
                  ),
                ),
              ],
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
          const SizedBox(height: 24),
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
