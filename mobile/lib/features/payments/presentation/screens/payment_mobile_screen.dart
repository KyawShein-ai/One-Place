import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/utils/format_money.dart';
import '../../../../core/validation/account_validators.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../../../checkout/domain/entities/checkout_session.dart';
import '../controllers/payment_controller.dart';
import 'payment_result_screen.dart';

class PaymentMobileScreen extends StatefulWidget {
  const PaymentMobileScreen({
    super.key,
    required this.checkoutSession,
    required this.paymentController,
  });

  final CheckoutSession checkoutSession;
  final PaymentController paymentController;

  @override
  State<PaymentMobileScreen> createState() => _PaymentMobileScreenState();
}

class _PaymentMobileScreenState extends State<PaymentMobileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _code = TextEditingController();
  String _wallet = 'kbz';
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
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _pay() async {
    if (!_formKey.currentState!.validate()) return;
    if (widget.paymentController.isProcessing) return;

    final result = await widget.paymentController.processMobile(
      wallet: _wallet,
      phone: _phone.text.trim(),
      confirmationCode: _code.text.trim(),
    );

    if (!mounted) return;
    if (result == null) {
      AppFeedback.showError(
        context,
        widget.paymentController.errorMessage ??
            'Payment could not be completed.',
      );
      widget.paymentController.clearError();
      return;
    }

    _handedOff = true;
    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(
        builder: (_) => PaymentResultScreen(
          paymentController: widget.paymentController,
          checkoutSession: widget.checkoutSession,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final session = widget.checkoutSession;
    final busy = widget.paymentController.isProcessing;

    return Scaffold(
      appBar: AppBar(title: const Text('Mobile wallet')),
      body: ResponsiveFormBody(
        child: Form(
          key: _formKey,
          autovalidateMode: AutovalidateMode.onUserInteraction,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Amount due: ${formatMoney(session.total, session.currency)}',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 20),
              DropdownButtonFormField<String>(
                key: ValueKey(_wallet),
                initialValue: _wallet,
                decoration: const InputDecoration(labelText: 'Wallet'),
                items: const [
                  DropdownMenuItem(value: 'kbz', child: Text('KBZPay')),
                  DropdownMenuItem(value: 'wave', child: Text('WavePay')),
                  DropdownMenuItem(value: 'other', child: Text('Other wallet')),
                ],
                onChanged: busy
                    ? null
                    : (value) {
                        if (value != null) setState(() => _wallet = value);
                      },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _phone,
                enabled: !busy,
                decoration: const InputDecoration(labelText: 'Wallet phone'),
                keyboardType: TextInputType.phone,
                validator: AccountValidators.validateMyanmarPhone,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _code,
                enabled: !busy,
                decoration:
                    const InputDecoration(labelText: 'Confirmation code'),
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(12),
                ],
                validator: (v) {
                  if ((v ?? '').trim().length < 4) {
                    return 'Enter the confirmation code from your wallet.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 24),
              LoadingButton(
                label: 'Confirm payment',
                isLoading: busy,
                onPressed: busy ? null : _pay,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
