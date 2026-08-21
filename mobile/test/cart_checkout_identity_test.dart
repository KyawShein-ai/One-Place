import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/cart/domain/entities/cart.dart';
import 'package:one_place_mobile/features/cart/domain/repositories/cart_repository.dart';
import 'package:one_place_mobile/features/cart/presentation/controllers/cart_controller.dart';
import 'package:one_place_mobile/features/checkout/domain/entities/checkout_session.dart';
import 'package:one_place_mobile/features/checkout/domain/repositories/checkout_repository.dart';
import 'package:one_place_mobile/features/checkout/presentation/controllers/checkout_controller.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';

class _RecordingCartRepository implements CartRepository {
  String? addedProductId;
  List<SelectedProductOption> addedOptions = const [];
  String? updatedProductId;
  String? updatedVariantKey;
  String? removedProductId;
  String? removedVariantKey;

  Cart _cartWith({
    required String productId,
    required String variantKey,
    List<SelectedProductOption> selectedOptions = const [],
  }) {
    return Cart(
      id: 'cart-1',
      items: [
        CartItem(
          productId: productId,
          quantity: 1,
          available: true,
          sellerId: '64b000000000000000000001',
          variantKey: variantKey,
          selectedOptions: selectedOptions,
          addedAt: DateTime.utc(2026, 1, 1),
        ),
      ],
      itemCount: 1,
      subtotal: 1000,
      currency: 'MMK',
      updatedAt: DateTime.utc(2026, 1, 1),
    );
  }

  @override
  Future<Cart> getCart() async => Cart.empty();

  @override
  Future<Cart> addItem({
    required String productId,
    required int quantity,
    List<SelectedProductOption> selectedOptions = const [],
  }) async {
    addedProductId = productId;
    addedOptions = selectedOptions;
    return _cartWith(
      productId: productId,
      variantKey: selectedOptions.isEmpty
          ? ''
          : '${selectedOptions.first.name}:${selectedOptions.first.value}',
      selectedOptions: selectedOptions,
    );
  }

  @override
  Future<Cart> updateItem({
    required String productId,
    required int quantity,
    String variantKey = '',
  }) async {
    updatedProductId = productId;
    updatedVariantKey = variantKey;
    return _cartWith(productId: productId, variantKey: variantKey);
  }

  @override
  Future<Cart> removeItem(String productId, {String variantKey = ''}) async {
    removedProductId = productId;
    removedVariantKey = variantKey;
    return Cart.empty();
  }

  @override
  Future<Cart> clear() async => Cart.empty();
}

class _RecordingCheckoutRepository implements CheckoutRepository {
  String? buyNowProductId;
  List<SelectedProductOption> buyNowOptions = const [];

  @override
  Future<CheckoutSession> buyNow({
    required String productId,
    required int quantity,
    required DeliveryInfo delivery,
    String? idempotencyKey,
    List<SelectedProductOption> selectedOptions = const [],
  }) async {
    buyNowProductId = productId;
    buyNowOptions = selectedOptions;
    return CheckoutSession(
      id: 'chk-1',
      source: 'buy_now',
      status: 'open',
      sellerId: '64b000000000000000000001',
      items: [
        CheckoutLineItem(
          productId: productId,
          sellerId: '64b000000000000000000001',
          title: 'Phone',
          unitPrice: 1000,
          quantity: quantity,
          lineTotal: 1000,
          variantKey: selectedOptions.isEmpty
              ? ''
              : '${selectedOptions.first.name}:${selectedOptions.first.value}',
          selectedOptions: selectedOptions,
        ),
      ],
      delivery: delivery,
      subtotal: 1000,
      total: 1000,
      currency: 'MMK',
      expiresAt: DateTime.utc(2026, 1, 2),
      createdAt: DateTime.utc(2026, 1, 1),
    );
  }

  @override
  Future<CheckoutSession> fromCart({
    required DeliveryInfo delivery,
    String? idempotencyKey,
  }) async {
    return CheckoutSession.fromJson({
      'id': 'chk-cart',
      'source': 'cart',
      'status': 'open',
      'sellerId': '64b000000000000000000001',
      'items': [
        {
          'productId': '64b00000000000000000000a',
          'sellerId': '64b000000000000000000001',
          'title': 'Phone',
          'unitPrice': 1000,
          'quantity': 1,
          'lineTotal': 1000,
          'variantKey': 'Color:Red',
          'selectedOptions': [
            {'name': 'Color', 'value': 'Red'},
          ],
        },
      ],
      'delivery': delivery.toJson(),
      'subtotal': 1000,
      'total': 1000,
      'currency': 'MMK',
      'expiresAt': '2026-01-02T00:00:00.000Z',
      'createdAt': '2026-01-01T00:00:00.000Z',
    });
  }

  @override
  Future<CheckoutSession> getCheckout(String checkoutId) {
    throw UnimplementedError();
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const productId = '64b00000000000000000000a';
  const variantKey = 'Color:Red';
  const delivery = DeliveryInfo(
    fullName: 'Buyer',
    phone: '0911111111',
    address: '1 Test St',
    city: 'Yangon',
  );

  test('cart add/update/remove keep productId + variantKey', () async {
    final repository = _RecordingCartRepository();
    final controller = CartController(repository);
    const options = [
      SelectedProductOption(name: 'Color', value: 'Red'),
    ];

    final added = await controller.addItem(
      productId: productId,
      selectedOptions: options,
    );
    expect(added, isTrue);
    expect(repository.addedProductId, productId);
    expect(controller.cart.items.single.productId, productId);
    expect(controller.cart.items.single.variantKey, variantKey);

    await controller.updateQuantity(productId, 2, variantKey: variantKey);
    expect(repository.updatedProductId, productId);
    expect(repository.updatedVariantKey, variantKey);

    await controller.removeItem(productId, variantKey: variantKey);
    expect(repository.removedProductId, productId);
    expect(repository.removedVariantKey, variantKey);

    controller.dispose();
  });

  test('CartItem JSON preserves productId + variantKey identity', () {
    final item = CartItem.fromJson({
      'productId': productId,
      'quantity': 1,
      'available': true,
      'sellerId': '64b000000000000000000001',
      'variantKey': variantKey,
      'selectedOptions': [
        {'name': 'Color', 'value': 'Red'},
      ],
      'addedAt': '2026-01-01T00:00:00.000Z',
    });
    expect(item.productId, productId);
    expect(item.variantKey, variantKey);
    expect(item.sellerId, '64b000000000000000000001');
  });

  test('buy-now checkout receives the Product Detail productId and variant',
      () async {
    final repository = _RecordingCheckoutRepository();
    final controller = CheckoutController(repository);
    const options = [
      SelectedProductOption(name: 'Color', value: 'Red'),
    ];

    final session = await controller.createBuyNow(
      productId: productId,
      quantity: 1,
      delivery: delivery,
      selectedOptions: options,
    );

    expect(repository.buyNowProductId, productId);
    expect(session!.items.single.productId, productId);
    expect(session.items.single.variantKey, variantKey);
    expect(session.sellerId, '64b000000000000000000001');

    controller.dispose();
  });

  test('cart checkout session keeps productId + variantKey from cart lines',
      () async {
    final controller = CheckoutController(_RecordingCheckoutRepository());
    final session = await controller.createFromCart(delivery: delivery);

    expect(session!.source, 'cart');
    expect(session.items.single.productId, productId);
    expect(session.items.single.variantKey, variantKey);

    controller.dispose();
  });
}
