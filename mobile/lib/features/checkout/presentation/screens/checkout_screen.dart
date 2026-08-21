import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/format_money.dart';
import '../../../../core/validation/account_validators.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../../../cart/presentation/controllers/cart_controller.dart';
import '../../../marketplace/domain/entities/product.dart';
import '../../../marketplace/presentation/widgets/product_network_image.dart';
import '../../../payments/presentation/screens/payment_method_screen.dart';
import '../../domain/entities/checkout_session.dart';
import '../controllers/checkout_controller.dart';

enum CheckoutMode { buyNow, cart }

class CheckoutScreen extends StatefulWidget {
  const CheckoutScreen({
    super.key,
    required this.mode,
    required this.checkoutController,
    this.cartController,
    this.productId,
    this.quantity = 1,
    this.productTitle,
    this.productImage,
    this.unitPrice,
    this.maxQuantity = 99,
    this.selectedOptions = const [],
  });

  final CheckoutMode mode;
  final CheckoutController checkoutController;
  final CartController? cartController;
  final String? productId;
  final int quantity;
  final String? productTitle;
  final String? productImage;
  final double? unitPrice;
  final int maxQuantity;
  final List<SelectedProductOption> selectedOptions;

  @override
  State<CheckoutScreen> createState() => _CheckoutScreenState();
}

class _CheckoutScreenState extends State<CheckoutScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _fullName;
  late final TextEditingController _phone;
  late final TextEditingController _address;
  late final TextEditingController _city;
  late final TextEditingController _township;
  late final TextEditingController _notes;
  int _quantity = 1;

  @override
  void initState() {
    super.initState();
    _quantity = widget.quantity;
    final user = AppDependencies.sessionManager.currentUser;
    _fullName = TextEditingController(text: user?.fullName ?? '');
    _phone = TextEditingController(text: user?.phone ?? '');
    _address = TextEditingController();
    _city = TextEditingController();
    _township = TextEditingController();
    _notes = TextEditingController();
    widget.checkoutController.addListener(_onUpdate);
  }

  @override
  void dispose() {
    widget.checkoutController.removeListener(_onUpdate);
    widget.checkoutController.dispose();
    _fullName.dispose();
    _phone.dispose();
    _address.dispose();
    _city.dispose();
    _township.dispose();
    _notes.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  DeliveryInfo _delivery() {
    return DeliveryInfo(
      fullName: _fullName.text.trim(),
      phone: _phone.text.trim(),
      address: _address.text.trim(),
      city: _city.text.trim(),
      township: _township.text.trim().isEmpty ? null : _township.text.trim(),
      notes: _notes.text.trim().isEmpty ? null : _notes.text.trim(),
    );
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    final key = idempotencyKey('checkout');
    CheckoutSession? session;
    if (widget.mode == CheckoutMode.buyNow) {
      final productId = widget.productId;
      if (productId == null) return;
      session = await widget.checkoutController.createBuyNow(
        productId: productId,
        quantity: _quantity,
        delivery: _delivery(),
        idempotencyKey: key,
        selectedOptions: widget.selectedOptions,
      );
    } else {
      session = await widget.checkoutController.createFromCart(
        delivery: _delivery(),
        idempotencyKey: key,
      );
    }

    if (!mounted) return;
    if (session == null) {
      AppFeedback.showError(
        context,
        widget.checkoutController.errorMessage ??
            'Unable to start checkout.',
      );
      widget.checkoutController.clearError();
      return;
    }

    if (widget.mode == CheckoutMode.cart) {
      await widget.cartController?.loadCart(silent: true);
    }

    if (!mounted) return;
    Navigator.of(context).pushReplacement(
      MaterialPageRoute(
        builder: (_) => PaymentMethodScreen(
          checkoutSession: session!,
          paymentController: AppDependencies.createPaymentController(),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isBuyNow = widget.mode == CheckoutMode.buyNow;
    final estimated = isBuyNow && widget.unitPrice != null
        ? widget.unitPrice! * _quantity
        : widget.cartController?.cart.subtotal;

    return Scaffold(
      appBar: AppBar(title: const Text('Checkout')),
      body: ResponsiveFormBody(
        child: Form(
          key: _formKey,
          autovalidateMode: AutovalidateMode.onUserInteraction,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Order summary', style: theme.textTheme.titleMedium),
              const SizedBox(height: 12),
              if (isBuyNow)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: SizedBox(
                    width: 56,
                    height: 56,
                    child: ProductNetworkImage(
                      url: widget.productImage,
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ),
                  title: Text(widget.productTitle ?? 'Product'),
                  subtitle: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (widget.selectedOptions.isNotEmpty)
                        Text(formatSelectedOptions(widget.selectedOptions)),
                      if (widget.unitPrice != null)
                        Text(formatMoney(widget.unitPrice!)),
                      Row(
                        children: [
                          const Text('Qty'),
                          IconButton(
                            onPressed: _quantity <= 1
                                ? null
                                : () => setState(() => _quantity--),
                            icon: const Icon(Icons.remove_circle_outline),
                          ),
                          Text('$_quantity'),
                          IconButton(
                            onPressed: _quantity >= widget.maxQuantity ||
                                    _quantity >= 99
                                ? null
                                : () => setState(() => _quantity++),
                            icon: const Icon(Icons.add_circle_outline),
                          ),
                        ],
                      ),
                    ],
                  ),
                )
              else ...[
                Text(
                  '${widget.cartController?.cart.itemCount ?? 0} items in cart',
                ),
                const SizedBox(height: 8),
                ...(widget.cartController?.cart.items ?? []).map(
                  (item) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Text(
                      [
                        item.title ?? 'Product',
                        if (item.selectedOptions.isNotEmpty)
                          formatSelectedOptions(item.selectedOptions),
                        'Qty ${item.quantity}',
                      ].join(' · '),
                    ),
                  ),
                ),
              ],
              if (estimated != null) ...[
                const SizedBox(height: 8),
                Text(
                  'Estimated total: ${formatMoney(estimated)}',
                  style: theme.textTheme.bodyMedium,
                ),
                Text(
                  'Final total is confirmed after checkout.',
                  style: theme.textTheme.bodySmall,
                ),
              ],
              const SizedBox(height: 24),
              Text('Delivery details', style: theme.textTheme.titleMedium),
              const SizedBox(height: 12),
              TextFormField(
                controller: _fullName,
                decoration: const InputDecoration(labelText: 'Full name'),
                validator: AccountValidators.validateFullName,
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _phone,
                decoration: const InputDecoration(labelText: 'Phone'),
                keyboardType: TextInputType.phone,
                validator: AccountValidators.validateMyanmarPhone,
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _address,
                decoration: const InputDecoration(labelText: 'Address'),
                validator: (v) {
                  final value = v?.trim() ?? '';
                  if (value.length < 5) return 'Enter a valid address.';
                  return null;
                },
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _city,
                decoration: const InputDecoration(labelText: 'City'),
                validator: (v) {
                  final value = v?.trim() ?? '';
                  if (value.length < 2) return 'Enter a city.';
                  return null;
                },
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _township,
                decoration:
                    const InputDecoration(labelText: 'Township (optional)'),
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _notes,
                decoration:
                    const InputDecoration(labelText: 'Delivery notes (optional)'),
                maxLines: 2,
                textInputAction: TextInputAction.done,
              ),
              const SizedBox(height: 24),
              LoadingButton(
                label: 'Continue to payment',
                isLoading: widget.checkoutController.isSubmitting,
                onPressed: _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
