import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../marketplace/domain/entities/product.dart';
import '../../domain/entities/cart.dart';
import '../../domain/repositories/cart_repository.dart';

class CartController extends ChangeNotifier {
  CartController(this._cartRepository);

  final CartRepository _cartRepository;

  bool _disposed = false;
  bool isLoading = false;
  bool isMutating = false;
  String? errorMessage;
  Cart cart = Cart.empty();

  Future<void> loadCart({bool silent = false}) async {
    if (isLoading) return;
    if (!silent) {
      isLoading = true;
      errorMessage = null;
      _safeNotify();
    }

    try {
      cart = await _cartRepository.getCart();
    } catch (error) {
      errorMessage = resolveErrorMessage(error, fallback: 'Unable to load cart.');
    } finally {
      isLoading = false;
      _safeNotify();
    }
  }

  Future<bool> addItem({
    required String productId,
    int quantity = 1,
    List<SelectedProductOption> selectedOptions = const [],
  }) async {
    if (isMutating) return false;
    isMutating = true;
    errorMessage = null;
    _safeNotify();

    try {
      cart = await _cartRepository.addItem(
        productId: productId,
        quantity: quantity,
        selectedOptions: selectedOptions,
      );
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to add item to cart.',
      );
      return false;
    } finally {
      isMutating = false;
      _safeNotify();
    }
  }

  Future<bool> updateQuantity(
    String productId,
    int quantity, {
    String variantKey = '',
  }) async {
    if (isMutating) return false;
    isMutating = true;
    errorMessage = null;
    _safeNotify();

    try {
      cart = await _cartRepository.updateItem(
        productId: productId,
        quantity: quantity,
        variantKey: variantKey,
      );
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to update quantity.',
      );
      return false;
    } finally {
      isMutating = false;
      _safeNotify();
    }
  }

  Future<bool> removeItem(String productId, {String variantKey = ''}) async {
    if (isMutating) return false;
    isMutating = true;
    errorMessage = null;
    _safeNotify();

    try {
      cart = await _cartRepository.removeItem(productId, variantKey: variantKey);
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to remove item.',
      );
      return false;
    } finally {
      isMutating = false;
      _safeNotify();
    }
  }

  Future<bool> clearCart() async {
    if (isMutating) return false;
    isMutating = true;
    errorMessage = null;
    _safeNotify();

    try {
      cart = await _cartRepository.clear();
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to clear cart.',
      );
      return false;
    } finally {
      isMutating = false;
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
