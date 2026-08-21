import '../../../payments/domain/entities/payment.dart';
import '../../domain/entities/order.dart';
import '../../domain/repositories/order_repository.dart';
import '../datasources/order_remote_data_source.dart';

class OrderRepositoryImpl implements OrderRepository {
  OrderRepositoryImpl(this._remote);

  final OrderRemoteDataSource _remote;

  @override
  Future<OrderPage> listBuyerOrders({
    int page = 1,
    int limit = 20,
    String? status,
  }) async {
    final response = await _remote.listBuyerOrders(
      page: page,
      limit: limit,
      status: status,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return OrderPage.fromJson(data);
  }

  @override
  Future<Order> getBuyerOrder(String orderId) async {
    final response = await _remote.getBuyerOrder(orderId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Order.fromJson(data);
  }

  @override
  Future<PaymentReceipt> getBuyerReceipt(String orderId) async {
    final response = await _remote.getBuyerReceipt(orderId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return PaymentReceipt.fromJson(data);
  }

  @override
  Future<Order> cancelBuyerOrder(String orderId) async {
    final response = await _remote.cancelBuyerOrder(orderId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Order.fromJson(data);
  }

  @override
  Future<OrderPage> listSellerOrders({int page = 1, int limit = 20}) async {
    final response =
        await _remote.listSellerOrders(page: page, limit: limit);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return OrderPage.fromJson(data);
  }

  @override
  Future<Order> getSellerOrder(String orderId) async {
    final response = await _remote.getSellerOrder(orderId);
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Order.fromJson(data);
  }

  @override
  Future<Order> updateSellerStatus({
    required String orderId,
    required String status,
  }) async {
    final response = await _remote.updateSellerStatus(
      orderId: orderId,
      status: status,
    );
    final data = response['data'] as Map<String, dynamic>? ?? {};
    return Order.fromJson(data);
  }
}
