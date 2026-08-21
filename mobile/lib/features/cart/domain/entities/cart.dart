import '../../../marketplace/domain/entities/product.dart';

class CartItem {
  const CartItem({
    required this.productId,
    required this.quantity,
    required this.available,
    this.title,
    this.image,
    this.unitPrice,
    this.lineTotal,
    this.sellerId,
    this.status,
    this.variantKey = '',
    this.selectedOptions = const [],
    required this.addedAt,
  });

  final String productId;
  final int quantity;
  final bool available;
  final String? title;
  final String? image;
  final double? unitPrice;
  final double? lineTotal;
  final String? sellerId;
  final String? status;
  final String variantKey;
  final List<SelectedProductOption> selectedOptions;
  final DateTime addedAt;

  factory CartItem.fromJson(Map<String, dynamic> json) {
    return CartItem(
      productId: json['productId'] as String? ?? '',
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      available: json['available'] as bool? ?? false,
      title: json['title'] as String?,
      image: json['image'] as String?,
      unitPrice: (json['unitPrice'] as num?)?.toDouble(),
      lineTotal: (json['lineTotal'] as num?)?.toDouble(),
      sellerId: json['sellerId'] as String?,
      status: json['status'] as String?,
      variantKey: json['variantKey'] as String? ?? '',
      selectedOptions: selectedOptionsFromJson(json['selectedOptions']),
      addedAt: DateTime.tryParse(json['addedAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }
}

class Cart {
  const Cart({
    required this.id,
    required this.items,
    required this.itemCount,
    required this.subtotal,
    required this.currency,
    required this.updatedAt,
  });

  final String id;
  final List<CartItem> items;
  final int itemCount;
  final double subtotal;
  final String currency;
  final DateTime updatedAt;

  bool get isEmpty => items.isEmpty;

  factory Cart.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? [];
    return Cart(
      id: json['id'] as String? ?? '',
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(CartItem.fromJson)
          .toList(),
      itemCount: (json['itemCount'] as num?)?.toInt() ?? 0,
      subtotal: (json['subtotal'] as num?)?.toDouble() ?? 0,
      currency: json['currency'] as String? ?? 'MMK',
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }

  static Cart empty() => Cart(
        id: '',
        items: const [],
        itemCount: 0,
        subtotal: 0,
        currency: 'MMK',
        updatedAt: DateTime.now(),
      );
}
