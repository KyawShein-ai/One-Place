class FlashDropPromo {
  const FlashDropPromo({
    required this.id,
    required this.productId,
    required this.status,
    this.productTitle,
    this.productPrice,
    this.originalPrice,
    this.discountPercent,
    this.flashPrice,
    this.productImage,
    this.sellerName,
    this.packageName,
    this.amount,
    this.endsAt,
  });

  final String id;
  final String productId;
  final String status;
  final String? productTitle;
  final double? productPrice;
  final double? originalPrice;
  final int? discountPercent;
  final double? flashPrice;
  final String? productImage;
  final String? sellerName;
  final String? packageName;
  final double? amount;
  final DateTime? endsAt;

  bool get isLive {
    if (status != 'active') return false;
    if (endsAt == null) return false;
    return endsAt!.isAfter(DateTime.now());
  }

  factory FlashDropPromo.fromJson(Map<String, dynamic> json) {
    return FlashDropPromo(
      id: json['id']?.toString() ?? '',
      productId: json['productId']?.toString() ?? '',
      status: json['status']?.toString() ?? '',
      productTitle: json['productTitle']?.toString(),
      productPrice: (json['productPrice'] as num?)?.toDouble(),
      originalPrice: (json['originalPrice'] as num?)?.toDouble(),
      discountPercent: (json['discountPercent'] as num?)?.toInt(),
      flashPrice: (json['flashPrice'] as num?)?.toDouble(),
      productImage: json['productImage']?.toString(),
      sellerName: json['sellerName']?.toString(),
      packageName: json['packageName']?.toString(),
      amount: (json['amount'] as num?)?.toDouble(),
      endsAt: DateTime.tryParse(json['endsAt']?.toString() ?? ''),
    );
  }
}
