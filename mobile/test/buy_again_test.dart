import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/error/app_exception.dart';
import 'package:one_place_mobile/features/cart/domain/entities/cart.dart';
import 'package:one_place_mobile/features/cart/domain/repositories/cart_repository.dart';
import 'package:one_place_mobile/features/cart/presentation/controllers/cart_controller.dart';
import 'package:one_place_mobile/features/cart/presentation/screens/cart_screen.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';
import 'package:one_place_mobile/features/orders/domain/entities/order.dart';
import 'package:one_place_mobile/features/orders/domain/repositories/order_repository.dart';
import 'package:one_place_mobile/features/orders/presentation/buy_again.dart';
import 'package:one_place_mobile/features/orders/presentation/controllers/orders_controller.dart';
import 'package:one_place_mobile/features/orders/presentation/controllers/seller_orders_controller.dart';
import 'package:one_place_mobile/features/orders/presentation/screens/order_detail_screen.dart';
import 'package:one_place_mobile/features/orders/presentation/screens/seller_order_detail_screen.dart';
import 'package:one_place_mobile/features/payments/domain/entities/payment.dart';

const productId = '64b00000000000000000000a';
const orderId = '64c00000000000000000000a';
const sellerId = '64b000000000000000000001';
const buyerId = '64b000000000000000000002';

OrderItem _orderItem({
  double unitPrice = 100000,
  int quantity = 5,
  List<SelectedProductOption> selectedOptions = const [
    SelectedProductOption(name: 'Color', value: 'Red'),
  ],
}) {
  return OrderItem(
    productId: productId,
    sellerId: sellerId,
    title: 'Used Phone',
    unitPrice: unitPrice,
    quantity: quantity,
    lineTotal: unitPrice * quantity,
    variantKey: 'historical-variant-key',
    selectedOptions: selectedOptions,
  );
}

Order _order({String status = 'delivered'}) {
  final item = _orderItem();
  return Order(
    id: orderId,
    orderNumber: 'ORD-1001',
    buyerId: buyerId,
    sellerId: sellerId,
    items: [item],
    delivery: const OrderDelivery(
      fullName: 'Buyer',
      phone: '0911111111',
      address: '1 Test St',
      city: 'Yangon',
    ),
    subtotal: item.lineTotal,
    total: item.lineTotal,
    currency: 'MMK',
    paymentMethod: 'card',
    paymentStatus: 'succeeded',
    paymentId: '64d000000000000000000001',
    transactionId: 'txn-1',
    status: status,
    statusHistory: const [],
    tracking: const [],
    receiptAvailable: true,
    canBuyerCancel: false,
    createdAt: DateTime.utc(2026, 1, 1),
    updatedAt: DateTime.utc(2026, 1, 1),
  );
}

class _FakeOrderRepository implements OrderRepository {
  _FakeOrderRepository(this.order);

  final Order order;

  @override
  Future<Order> getBuyerOrder(String id) async => order;

  @override
  Future<Order> getSellerOrder(String id) async => order;

  @override
  Future<OrderPage> listBuyerOrders({
    int page = 1,
    int limit = 20,
    String? status,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<OrderPage> listSellerOrders({int page = 1, int limit = 20}) {
    throw UnimplementedError();
  }

  @override
  Future<PaymentReceipt> getBuyerReceipt(String orderId) {
    throw UnimplementedError();
  }

  @override
  Future<Order> cancelBuyerOrder(String orderId) {
    throw UnimplementedError();
  }

  @override
  Future<Order> updateSellerStatus({
    required String orderId,
    required String status,
  }) {
    throw UnimplementedError();
  }
}

class _RecordingCartRepository implements CartRepository {
  String? addedProductId;
  int? addedQuantity;
  List<SelectedProductOption> addedOptions = const [];
  bool fail = false;
  String failMessage = 'This option is no longer available.';
  Cart last = Cart.empty();

  @override
  Future<Cart> getCart() async => last;

  @override
  Future<Cart> addItem({
    required String productId,
    required int quantity,
    List<SelectedProductOption> selectedOptions = const [],
  }) async {
    addedProductId = productId;
    addedQuantity = quantity;
    addedOptions = selectedOptions;
    if (fail) {
      throw AppException(failMessage, code: 'VARIANT_RETIRED');
    }
    last = Cart(
      id: 'cart-1',
      items: [
        CartItem(
          productId: productId,
          quantity: quantity,
          available: true,
          unitPrice: 120000,
          lineTotal: 120000,
          sellerId: sellerId,
          variantKey: 'server-built-key',
          selectedOptions: selectedOptions,
          addedAt: DateTime.utc(2026, 1, 2),
        ),
      ],
      itemCount: quantity,
      subtotal: 120000,
      currency: 'MMK',
      updatedAt: DateTime.utc(2026, 1, 2),
    );
    return last;
  }

  @override
  Future<Cart> updateItem({
    required String productId,
    required int quantity,
    String variantKey = '',
  }) async =>
      last;

  @override
  Future<Cart> removeItem(String productId, {String variantKey = ''}) async =>
      last;

  @override
  Future<Cart> clear() async => Cart.empty();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('mapper sends productId, selectedOptions, quantity 1 and never copies price',
      () {
    final item = _orderItem(unitPrice: 100000, quantity: 5);
    final input = buyAgainCartInput(item);

    expect(input.productId, productId);
    expect(input.quantity, 1);
    expect(input.quantity, isNot(item.quantity));
    expect(input.selectedOptions, item.selectedOptions);

    final encoded = {
      'productId': input.productId,
      'quantity': input.quantity,
      'selectedOptions': input.selectedOptions
          .map((option) => option.toJson())
          .toList(),
    };
    expect(encoded.containsKey('unitPrice'), isFalse);
    expect(encoded.containsKey('lineTotal'), isFalse);
    expect(encoded.containsKey('variantKey'), isFalse);
    expect(encoded.containsKey('price'), isFalse);
    expect(item.unitPrice, 100000);
  });

  testWidgets('buyer order detail shows Buy Again and opens the same cart',
      (tester) async {
    final orders = OrdersController(_FakeOrderRepository(_order()));
    final cartRepo = _RecordingCartRepository();
    final cart = CartController(cartRepo);

    await tester.pumpWidget(
      MaterialApp(
        home: OrderDetailScreen(
          orderId: orderId,
          ordersController: orders,
          cartController: cart,
        ),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Buy Again'), findsOneWidget);

    await tester.tap(find.text('Buy Again'));
    await tester.pumpAndSettle();

    expect(cartRepo.addedProductId, productId);
    expect(cartRepo.addedQuantity, 1);
    expect(cartRepo.addedOptions.single.name, 'Color');
    expect(cartRepo.addedOptions.single.value, 'Red');
    expect(find.text('Cart'), findsOneWidget);
    expect(find.text('Added to cart.'), findsOneWidget);
    final cartScreen = tester.widget<CartScreen>(find.byType(CartScreen));
    expect(identical(cartScreen.cartController, cart), isTrue);

    await tester.pumpWidget(const SizedBox.shrink());
    cart.dispose();
  });

  testWidgets('failed Buy Again shows existing cart error and stays on order',
      (tester) async {
    final orders = OrdersController(_FakeOrderRepository(_order()));
    final cartRepo = _RecordingCartRepository()..fail = true;
    final cart = CartController(cartRepo);

    await tester.pumpWidget(
      MaterialApp(
        home: OrderDetailScreen(
          orderId: orderId,
          ordersController: orders,
          cartController: cart,
        ),
      ),
    );
    await tester.pump();
    await tester.pump();

    await tester.tap(find.text('Buy Again'));
    await tester.pumpAndSettle();

    expect(find.text('This option is no longer available.'), findsOneWidget);
    expect(find.text('Cart'), findsNothing);
    expect(find.text('Order details'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    cart.dispose();
  });

  testWidgets('seller order detail does not show Buy Again', (tester) async {
    final sellerOrders =
        SellerOrdersController(_FakeOrderRepository(_order(status: 'confirmed')));

    await tester.pumpWidget(
      MaterialApp(
        home: SellerOrderDetailScreen(
          orderId: orderId,
          sellerOrdersController: sellerOrders,
        ),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(find.text('Buy Again'), findsNothing);
    expect(find.text('Seller order'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
  });
}
