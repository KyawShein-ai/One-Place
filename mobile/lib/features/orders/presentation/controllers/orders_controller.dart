import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../payments/domain/entities/payment.dart';
import '../../domain/entities/order.dart';
import '../../domain/repositories/order_repository.dart';

class OrdersController extends ChangeNotifier {
  OrdersController(this._orderRepository);

  final OrderRepository _orderRepository;

  bool _disposed = false;
  bool isLoading = false;
  bool isLoadingMore = false;
  bool hasMore = true;
  bool isCancelling = false;
  String? errorMessage;
  String? statusFilter;
  List<Order> orders = [];
  Order? currentOrder;
  PaymentReceipt? receipt;
  bool isLoadingDetail = false;
  int _page = 1;
  static const int _limit = 20;

  Future<void> loadOrders({bool refresh = false, String? status}) async {
    if (isLoading) return;
    if (status != null) {
      statusFilter = status.isEmpty ? null : status;
    }
    if (refresh) {
      _page = 1;
      hasMore = true;
    }
    isLoading = true;
    errorMessage = null;
    _safeNotify();

    try {
      final page = await _orderRepository.listBuyerOrders(
        page: _page,
        limit: _limit,
        status: statusFilter,
      );
      orders = page.items;
      hasMore = page.hasNextPage;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load purchase history.',
      );
    } finally {
      isLoading = false;
      _safeNotify();
    }
  }

  Future<void> loadMore() async {
    if (isLoadingMore || !hasMore || isLoading) return;
    isLoadingMore = true;
    _safeNotify();
    try {
      _page += 1;
      final page = await _orderRepository.listBuyerOrders(
        page: _page,
        limit: _limit,
        status: statusFilter,
      );
      orders = [...orders, ...page.items];
      hasMore = page.hasNextPage;
    } catch (error) {
      _page -= 1;
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoadingMore = false;
      _safeNotify();
    }
  }

  Future<void> loadOrderDetail(String orderId) async {
    isLoadingDetail = true;
    errorMessage = null;
    _safeNotify();
    try {
      currentOrder = await _orderRepository.getBuyerOrder(orderId);
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load order details.',
      );
    } finally {
      isLoadingDetail = false;
      _safeNotify();
    }
  }

  Future<PaymentReceipt?> loadReceipt(String orderId) async {
    try {
      receipt = await _orderRepository.getBuyerReceipt(orderId);
      _safeNotify();
      return receipt;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Receipt is not available.',
      );
      _safeNotify();
      return null;
    }
  }

  Future<bool> cancelOrder(String orderId) async {
    if (isCancelling) return false;
    isCancelling = true;
    errorMessage = null;
    _safeNotify();
    try {
      currentOrder = await _orderRepository.cancelBuyerOrder(orderId);
      final index = orders.indexWhere((o) => o.id == orderId);
      if (index >= 0) {
        orders = [...orders]..[index] = currentOrder!;
      }
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to cancel this order.',
      );
      return false;
    } finally {
      isCancelling = false;
      _safeNotify();
    }
  }

  void clearError() {
    errorMessage = null;
  }

  void _safeNotify() {
    if (_disposed) return;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
