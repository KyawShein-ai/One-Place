import 'package:flutter/foundation.dart';

import '../../domain/entities/product.dart';

enum CompareAddResult { added, alreadyAdded, limitReached }

class CompareController extends ChangeNotifier {
  static const int maxProducts = 3;

  final List<Product> _products = [];

  List<Product> get products => List.unmodifiable(_products);

  int get count => _products.length;

  bool get canCompare => _products.length >= 2;

  bool get hasSelection => _products.isNotEmpty;

  bool get isFull => _products.length >= maxProducts;

  bool contains(String productId) =>
      _products.any((product) => product.id == productId);

  CompareAddResult add(Product product) {
    if (product.id.isEmpty) return CompareAddResult.alreadyAdded;
    if (contains(product.id)) return CompareAddResult.alreadyAdded;
    if (isFull) return CompareAddResult.limitReached;
    _products.add(product);
    notifyListeners();
    return CompareAddResult.added;
  }

  void remove(String productId) {
    final next = _products.where((product) => product.id != productId).toList();
    if (next.length == _products.length) return;
    _products
      ..clear()
      ..addAll(next);
    notifyListeners();
  }

  void clear() {
    if (_products.isEmpty) return;
    _products.clear();
    notifyListeners();
  }
}
