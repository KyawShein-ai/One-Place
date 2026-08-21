class DailySalesPoint {
  const DailySalesPoint({required this.date, required this.sales});

  final String date;
  final double sales;

  factory DailySalesPoint.fromJson(Map<String, dynamic> json) {
    return DailySalesPoint(
      date: json['date'] as String? ?? '',
      sales: (json['sales'] as num?)?.toDouble() ?? 0,
    );
  }
}

class ProductSalesRow {
  const ProductSalesRow({
    required this.productId,
    required this.title,
    required this.unitsSold,
    required this.salesAmount,
  });

  final String productId;
  final String title;
  final int unitsSold;
  final double salesAmount;

  factory ProductSalesRow.fromJson(Map<String, dynamic> json) {
    return ProductSalesRow(
      productId: json['productId'] as String? ?? '',
      title: json['title'] as String? ?? '',
      unitsSold: (json['unitsSold'] as num?)?.toInt() ?? 0,
      salesAmount: (json['salesAmount'] as num?)?.toDouble() ?? 0,
    );
  }
}

class ProfitRecentOrder {
  const ProfitRecentOrder({
    required this.id,
    required this.orderNumber,
    required this.total,
    required this.currency,
    required this.status,
    required this.createdAt,
  });

  final String id;
  final String orderNumber;
  final double total;
  final String currency;
  final String status;
  final DateTime? createdAt;

  factory ProfitRecentOrder.fromJson(Map<String, dynamic> json) {
    return ProfitRecentOrder(
      id: json['id'] as String? ?? '',
      orderNumber: json['orderNumber'] as String? ?? '',
      total: (json['total'] as num?)?.toDouble() ?? 0,
      currency: json['currency'] as String? ?? 'MMK',
      status: json['status'] as String? ?? '',
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? ''),
    );
  }
}

class ProfitSummary {
  const ProfitSummary({
    required this.range,
    required this.timezone,
    required this.currency,
    required this.totalSales,
    required this.orderCount,
    required this.unitsSold,
    required this.averageOrderValue,
    required this.cancelledOrderCount,
    required this.cancelledAmount,
    required this.dailySales,
    required this.productSales,
    required this.recentOrders,
  });

  final String range;
  final String timezone;
  final String currency;
  final double totalSales;
  final int orderCount;
  final int unitsSold;
  final double averageOrderValue;
  final int cancelledOrderCount;
  final double cancelledAmount;
  final List<DailySalesPoint> dailySales;
  final List<ProductSalesRow> productSales;
  final List<ProfitRecentOrder> recentOrders;

  bool get hasRecognizedSales => orderCount > 0 || totalSales > 0;

  factory ProfitSummary.fromJson(Map<String, dynamic> json) {
    return ProfitSummary(
      range: json['range'] as String? ?? 'thisMonth',
      timezone: json['timezone'] as String? ?? 'Asia/Yangon',
      currency: json['currency'] as String? ?? 'MMK',
      totalSales: (json['totalSales'] as num?)?.toDouble() ?? 0,
      orderCount: (json['orderCount'] as num?)?.toInt() ?? 0,
      unitsSold: (json['unitsSold'] as num?)?.toInt() ?? 0,
      averageOrderValue: (json['averageOrderValue'] as num?)?.toDouble() ?? 0,
      cancelledOrderCount: (json['cancelledOrderCount'] as num?)?.toInt() ?? 0,
      cancelledAmount: (json['cancelledAmount'] as num?)?.toDouble() ?? 0,
      dailySales: (json['dailySales'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(DailySalesPoint.fromJson)
          .toList(growable: false),
      productSales: (json['productSales'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(ProductSalesRow.fromJson)
          .toList(growable: false),
      recentOrders: (json['recentOrders'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(ProfitRecentOrder.fromJson)
          .toList(growable: false),
    );
  }
}
