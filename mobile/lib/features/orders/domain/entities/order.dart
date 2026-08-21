import '../../../marketplace/domain/entities/product.dart';

class OrderItem {
  const OrderItem({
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

  factory OrderItem.fromJson(Map<String, dynamic> json) {
    return OrderItem(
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

class OrderStatusEvent {
  const OrderStatusEvent({
    required this.status,
    required this.at,
    this.note,
  });

  final String status;
  final DateTime at;
  final String? note;

  factory OrderStatusEvent.fromJson(Map<String, dynamic> json) {
    return OrderStatusEvent(
      status: json['status'] as String? ?? '',
      at: DateTime.tryParse(json['at'] as String? ?? '') ?? DateTime.now(),
      note: json['note'] as String?,
    );
  }
}

class OrderTrackingStep {
  const OrderTrackingStep({
    required this.key,
    required this.label,
    required this.completed,
    this.at,
  });

  final String key;
  final String label;
  final bool completed;
  final DateTime? at;

  factory OrderTrackingStep.fromJson(Map<String, dynamic> json) {
    final atRaw = json['at'] as String?;
    return OrderTrackingStep(
      key: json['key'] as String? ?? '',
      label: json['label'] as String? ?? '',
      completed: json['completed'] as bool? ?? false,
      at: atRaw != null ? DateTime.tryParse(atRaw) : null,
    );
  }
}

class OrderDelivery {
  const OrderDelivery({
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

  factory OrderDelivery.fromJson(Map<String, dynamic> json) {
    return OrderDelivery(
      fullName: json['fullName'] as String? ?? '',
      phone: json['phone'] as String? ?? '',
      address: json['address'] as String? ?? '',
      city: json['city'] as String? ?? '',
      township: json['township'] as String?,
      notes: json['notes'] as String?,
    );
  }
}

class Order {
  const Order({
    required this.id,
    required this.orderNumber,
    required this.buyerId,
    required this.sellerId,
    required this.items,
    required this.delivery,
    required this.subtotal,
    required this.total,
    required this.currency,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.paymentId,
    required this.transactionId,
    required this.status,
    required this.statusHistory,
    required this.tracking,
    required this.receiptAvailable,
    required this.canBuyerCancel,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String orderNumber;
  final String buyerId;
  final String sellerId;
  final List<OrderItem> items;
  final OrderDelivery delivery;
  final double subtotal;
  final double total;
  final String currency;
  final String paymentMethod;
  final String paymentStatus;
  final String paymentId;
  final String transactionId;
  final String status;
  final List<OrderStatusEvent> statusHistory;
  final List<OrderTrackingStep> tracking;
  final bool receiptAvailable;
  final bool canBuyerCancel;
  final DateTime createdAt;
  final DateTime updatedAt;

  factory Order.fromJson(Map<String, dynamic> json) {
    return Order(
      id: json['id'] as String? ?? '',
      orderNumber: json['orderNumber'] as String? ?? '',
      buyerId: json['buyerId'] as String? ?? '',
      sellerId: json['sellerId'] as String? ?? '',
      items: (json['items'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(OrderItem.fromJson)
          .toList(),
      delivery: OrderDelivery.fromJson(
        json['delivery'] as Map<String, dynamic>? ?? {},
      ),
      subtotal: (json['subtotal'] as num?)?.toDouble() ?? 0,
      total: (json['total'] as num?)?.toDouble() ?? 0,
      currency: json['currency'] as String? ?? 'MMK',
      paymentMethod: json['paymentMethod'] as String? ?? '',
      paymentStatus: json['paymentStatus'] as String? ?? '',
      paymentId: json['paymentId'] as String? ?? '',
      transactionId: json['transactionId'] as String? ?? '',
      status: json['status'] as String? ?? '',
      statusHistory: (json['statusHistory'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(OrderStatusEvent.fromJson)
          .toList(),
      tracking: (json['tracking'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(OrderTrackingStep.fromJson)
          .toList(),
      receiptAvailable: json['receiptAvailable'] as bool? ?? false,
      canBuyerCancel: json['canBuyerCancel'] as bool? ?? false,
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }
}

class OrderPage {
  const OrderPage({
    required this.items,
    required this.total,
    required this.page,
    required this.limit,
    required this.totalPages,
  });

  final List<Order> items;
  final int total;
  final int page;
  final int limit;
  final int totalPages;

  bool get hasNextPage => page < totalPages;

  factory OrderPage.fromJson(Map<String, dynamic> json) {
    return OrderPage(
      items: (json['items'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(Order.fromJson)
          .toList(),
      total: (json['total'] as num?)?.toInt() ?? 0,
      page: (json['page'] as num?)?.toInt() ?? 1,
      limit: (json['limit'] as num?)?.toInt() ?? 20,
      totalPages: (json['totalPages'] as num?)?.toInt() ?? 0,
    );
  }
}
