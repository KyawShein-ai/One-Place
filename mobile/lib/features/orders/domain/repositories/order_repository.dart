import '../entities/order.dart';
import '../../../payments/domain/entities/payment.dart';

abstract class OrderRepository {
  Future<OrderPage> listBuyerOrders({
    int page = 1,
    int limit = 20,
    String? status,
  });
  Future<Order> getBuyerOrder(String orderId);
  Future<PaymentReceipt> getBuyerReceipt(String orderId);
  Future<Order> cancelBuyerOrder(String orderId);
  Future<OrderPage> listSellerOrders({int page = 1, int limit = 20});
  Future<Order> getSellerOrder(String orderId);
  Future<Order> updateSellerStatus({
    required String orderId,
    required String status,
  });
}
