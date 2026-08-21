import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../../../core/utils/format_money.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../../../checkout/domain/entities/checkout_session.dart';
import '../controllers/payment_controller.dart';
import 'payment_result_screen.dart';

class PaymentCardScreen extends StatefulWidget {
  const PaymentCardScreen({
    super.key,
    required this.checkoutSession,
    required this.paymentController,
  });

  final CheckoutSession checkoutSession;
  final PaymentController paymentController;

  @override
  State<PaymentCardScreen> createState() => _PaymentCardScreenState();
}

class _PaymentCardScreenState extends State<PaymentCardScreen> {
  final _formKey = GlobalKey<FormState>();
  final _cardNumber = TextEditingController();
  final _expMonth = TextEditingController();
  final _expYear = TextEditingController();
  final _cvv = TextEditingController();
  final _holderName = TextEditingController();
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
    _cardNumber.dispose();
    _expMonth.dispose();
    _expYear.dispose();
    _cvv.dispose();
    _holderName.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _pay() async {
    if (!_formKey.currentState!.validate()) return;
    if (widget.paymentController.isProcessing) return;

    final result = await widget.paymentController.processCard(
      cardNumber: _cardNumber.text.replaceAll(' ', ''),
      expMonth: int.parse(_expMonth.text.trim()),
      expYear: int.parse(_expYear.text.trim()),
      cvv: _cvv.text.trim(),
      holderName: _holderName.text.trim(),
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
      appBar: AppBar(title: const Text('Card payment')),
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
              TextFormField(
                controller: _holderName,
                enabled: !busy,
                decoration: const InputDecoration(labelText: 'Cardholder name'),
                textCapitalization: TextCapitalization.words,
                validator: (v) {
                  if ((v ?? '').trim().length < 2) {
                    return 'Enter the name on the card.';
                  }
                  return null;
                },
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _cardNumber,
                enabled: !busy,
                decoration: const InputDecoration(labelText: 'Card number'),
                keyboardType: TextInputType.number,
                inputFormatters: [
                  FilteringTextInputFormatter.digitsOnly,
                  LengthLimitingTextInputFormatter(19),
                ],
                validator: (v) {
                  final digits = (v ?? '').replaceAll(' ', '');
                  if (digits.length < 12) return 'Enter a valid card number.';
                  return null;
                },
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _expMonth,
                      enabled: !busy,
                      decoration: const InputDecoration(labelText: 'MM'),
                      keyboardType: TextInputType.number,
                      inputFormatters: [
                        FilteringTextInputFormatter.digitsOnly,
                        LengthLimitingTextInputFormatter(2),
                      ],
                      validator: (v) {
                        final month = int.tryParse(v ?? '');
                        if (month == null || month < 1 || month > 12) {
                          return 'Invalid';
                        }
                        return null;
                      },
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextFormField(
                      controller: _expYear,
                      enabled: !busy,
                      decoration: const InputDecoration(labelText: 'YYYY'),
                      keyboardType: TextInputType.number,
                      inputFormatters: [
                        FilteringTextInputFormatter.digitsOnly,
                        LengthLimitingTextInputFormatter(4),
                      ],
                      validator: (v) {
                        final year = int.tryParse(v ?? '');
                        if (year == null || year < 2024) return 'Invalid';
                        return null;
                      },
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextFormField(
                      controller: _cvv,
                      enabled: !busy,
                      decoration: const InputDecoration(labelText: 'CVV'),
                      keyboardType: TextInputType.number,
                      obscureText: true,
                      inputFormatters: [
                        FilteringTextInputFormatter.digitsOnly,
                        LengthLimitingTextInputFormatter(4),
                      ],
                      validator: (v) {
                        final value = v ?? '';
                        if (value.length < 3) return 'Invalid';
                        return null;
                      },
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 24),
              LoadingButton(
                label: 'Pay now',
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
