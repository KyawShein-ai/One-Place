import 'product.dart';

class ProductPage {
  const ProductPage({
    required this.items,
    required this.total,
    required this.page,
    required this.totalPages,
    required this.limit,
  });

  final List<Product> items;
  final int total;
  final int page;
  final int totalPages;
  final int limit;

  bool get hasNextPage => page < totalPages;

  factory ProductPage.fromJson(Map<String, dynamic> json) {
    return ProductPage(
      items: (json['items'] as List<dynamic>?)
              ?.map((e) => Product.fromJson(e as Map<String, dynamic>))
              .toList() ??
          [],
      total: json['total'] as int? ?? 0,
      page: json['page'] as int? ?? 1,
      totalPages: json['totalPages'] as int? ?? 1,
      limit: json['limit'] as int? ?? 20,
    );
  }
}
