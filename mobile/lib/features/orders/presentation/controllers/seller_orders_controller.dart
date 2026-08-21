import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../domain/entities/order.dart';
import '../../domain/repositories/order_repository.dart';

class SellerOrdersController extends ChangeNotifier {
  SellerOrdersController(this._orderRepository);

  final OrderRepository _orderRepository;

  bool _disposed = false;
  bool isLoading = false;
  bool isLoadingMore = false;
  bool isUpdating = false;
  bool hasMore = true;
  String? errorMessage;
  List<Order> orders = [];
  Order? currentOrder;
  bool isLoadingDetail = false;
  int _page = 1;
  static const int _limit = 20;

  /// Allowed API statuses from current order status.
  static List<String> nextStatusesFor(String status) {
    switch (status) {
      case 'confirmed':
        return const ['processing', 'cancelled'];
      case 'processing':
        return const ['shipped', 'cancelled'];
      case 'shipped':
        return const ['delivered'];
      default:
        return const [];
    }
  }

  Future<void> loadOrders({bool refresh = false}) async {
    if (isLoading) return;
    if (refresh) {
      _page = 1;
      hasMore = true;
    }
    isLoading = true;
    errorMessage = null;
    _safeNotify();

    try {
      final page =
          await _orderRepository.listSellerOrders(page: _page, limit: _limit);
      orders = page.items;
      hasMore = page.hasNextPage;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load seller orders.',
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
      final page =
          await _orderRepository.listSellerOrders(page: _page, limit: _limit);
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
      currentOrder = await _orderRepository.getSellerOrder(orderId);
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load order.',
      );
    } finally {
      isLoadingDetail = false;
      _safeNotify();
    }
  }

  Future<bool> updateStatus(String orderId, String status) async {
    if (isUpdating) return false;
    isUpdating = true;
    errorMessage = null;
    _safeNotify();
    try {
      final updated = await _orderRepository.updateSellerStatus(
        orderId: orderId,
        status: status,
      );
      currentOrder = updated;
      orders = [
        for (final order in orders)
          if (order.id == orderId) updated else order,
      ];
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to update order status.',
      );
      return false;
    } finally {
      isUpdating = false;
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
