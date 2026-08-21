import '../../../marketplace/domain/entities/product.dart';

class DeliveryInfo {
  const DeliveryInfo({
    required this.fullName,
    required this.phone,
    required this.address,
    required this.city,
    this.township,
    this.notes,
  });

  final String fullName;
  final String phone;
  final String address;
  final String city;
  final String? township;
  final String? notes;

  Map<String, dynamic> toJson() {
    return {
      'fullName': fullName,
      'phone': phone,
      'address': address,
      'city': city,
      if (township != null && township!.isNotEmpty) 'township': township,
      if (notes != null && notes!.isNotEmpty) 'notes': notes,
    };
  }

  factory DeliveryInfo.fromJson(Map<String, dynamic> json) {
    return DeliveryInfo(
      fullName: json['fullName'] as String? ?? '',
      phone: json['phone'] as String? ?? '',
      address: json['address'] as String? ?? '',
      city: json['city'] as String? ?? '',
      township: json['township'] as String?,
      notes: json['notes'] as String?,
    );
  }
}

class CheckoutLineItem {
  const CheckoutLineItem({
    required this.productId,
    required this.sellerId,
    required this.title,
    this.image,
    required this.unitPrice,
    required this.quantity,
    required this.lineTotal,
    this.variantKey = '',
    this.selectedOptions = const [],
  });

  final String productId;
  final String sellerId;
  final String title;
  final String? image;
  final double unitPrice;
  final int quantity;
  final double lineTotal;
  final String variantKey;
  final List<SelectedProductOption> selectedOptions;

  factory CheckoutLineItem.fromJson(Map<String, dynamic> json) {
    return CheckoutLineItem(
      productId: json['productId'] as String? ?? '',
      sellerId: json['sellerId'] as String? ?? '',
      title: json['title'] as String? ?? '',
      image: json['image'] as String?,
      unitPrice: (json['unitPrice'] as num?)?.toDouble() ?? 0,
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      lineTotal: (json['lineTotal'] as num?)?.toDouble() ?? 0,
      variantKey: json['variantKey'] as String? ?? '',
      selectedOptions: selectedOptionsFromJson(json['selectedOptions']),
    );
  }
}

class CheckoutSession {
  const CheckoutSession({
    required this.id,
    required this.source,
    required this.status,
    required this.sellerId,
    required this.items,
    required this.delivery,
    required this.subtotal,
    required this.total,
    required this.currency,
    required this.expiresAt,
    required this.createdAt,
  });

  final String id;
  final String source;
  final String status;
  final String sellerId;
  final List<CheckoutLineItem> items;
  final DeliveryInfo delivery;
  final double subtotal;
  final double total;
  final String currency;
  final DateTime expiresAt;
  final DateTime createdAt;

  factory CheckoutSession.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>? ?? [];
    return CheckoutSession(
      id: json['id'] as String? ?? '',
      source: json['source'] as String? ?? '',
      status: json['status'] as String? ?? 'open',
      sellerId: json['sellerId'] as String? ?? '',
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(CheckoutLineItem.fromJson)
          .toList(),
      delivery: DeliveryInfo.fromJson(
        json['delivery'] as Map<String, dynamic>? ?? {},
      ),
      subtotal: (json['subtotal'] as num?)?.toDouble() ?? 0,
      total: (json['total'] as num?)?.toDouble() ?? 0,
      currency: json['currency'] as String? ?? 'MMK',
      expiresAt: DateTime.tryParse(json['expiresAt'] as String? ?? '') ??
          DateTime.now(),
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }
}
