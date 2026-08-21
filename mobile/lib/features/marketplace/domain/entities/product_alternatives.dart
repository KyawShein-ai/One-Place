import 'product.dart';

class ProductAlternatives {
  const ProductAlternatives({
    this.similar = const [],
    this.nearby = const [],
  });

  final List<Product> similar;
  final List<Product> nearby;

  factory ProductAlternatives.fromJson(Map<String, dynamic> json) {
    return ProductAlternatives(
      similar: _productsOf(json['similar']),
      nearby: _productsOf(json['nearby']),
    );
  }

  static List<Product> _productsOf(dynamic raw) {
    if (raw is! List) return const [];
    return raw
        .whereType<Map<String, dynamic>>()
        .map(Product.fromJson)
        .where((product) => product.id.isNotEmpty)
        .toList();
  }
}
