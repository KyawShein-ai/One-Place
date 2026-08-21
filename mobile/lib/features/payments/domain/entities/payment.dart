import '../../../marketplace/domain/entities/product.dart';

class PaymentReceiptLine {
  const PaymentReceiptLine({
    required this.title,
    required this.quantity,
    required this.unitPrice,
    required this.lineTotal,
    this.selectedOptions = const [],
  });

  final String title;
  final int quantity;
  final double unitPrice;
  final double lineTotal;
  final List<SelectedProductOption> selectedOptions;

  factory PaymentReceiptLine.fromJson(Map<String, dynamic> json) {
    return PaymentReceiptLine(
      title: json['title'] as String? ?? '',
      quantity: (json['quantity'] as num?)?.toInt() ?? 1,
      unitPrice: (json['unitPrice'] as num?)?.toDouble() ?? 0,
      lineTotal: (json['lineTotal'] as num?)?.toDouble() ?? 0,
      selectedOptions: selectedOptionsFromJson(json['selectedOptions']),
    );
  }
}

class PaymentReceiptDelivery {
  const PaymentReceiptDelivery({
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

  factory PaymentReceiptDelivery.fromJson(Map<String, dynamic> json) {
    return PaymentReceiptDelivery(
      fullName: json['fullName'] as String? ?? '',
      phone: json['phone'] as String? ?? '',
      address: json['address'] as String? ?? '',
      city: json['city'] as String? ?? '',
      township: json['township'] as String?,
      notes: json['notes'] as String?,
    );
  }
}

class PaymentReceipt {
  const PaymentReceipt({
    required this.issuedAt,
    required this.businessName,
    this.orderNumber,
    required this.lines,
    required this.subtotal,
    required this.total,
    required this.paymentMethod,
    required this.paymentStatus,
    this.sellerName,
    this.buyerName,
    this.buyerPhone,
    this.transactionId,
    this.orderStatus,
    this.cardBrand,
    this.cardLast4,
    this.mobileWallet,
    this.currency,
    this.delivery,
  });

  final DateTime issuedAt;
  final String businessName;
  final String? orderNumber;
  final List<PaymentReceiptLine> lines;
  final double subtotal;
  final double total;
  final String paymentMethod;
  final String paymentStatus;
  final String? sellerName;
  final String? buyerName;
  final String? buyerPhone;
  final String? transactionId;
  final String? orderStatus;
  final String? cardBrand;
  final String? cardLast4;
  final String? mobileWallet;
  final String? currency;
  final PaymentReceiptDelivery? delivery;

  factory PaymentReceipt.fromJson(Map<String, dynamic> json) {
    final rawLines = json['lines'] as List<dynamic>? ??
        json['items'] as List<dynamic>? ??
        [];
    final deliveryJson = json['delivery'];
    return PaymentReceipt(
      issuedAt: DateTime.tryParse(json['issuedAt'] as String? ?? '') ??
          DateTime.now(),
      businessName: json['businessName'] as String? ?? 'One Place',
      orderNumber: json['orderNumber'] as String?,
      lines: rawLines
          .whereType<Map<String, dynamic>>()
          .map(PaymentReceiptLine.fromJson)
          .toList(),
      subtotal: (json['subtotal'] as num?)?.toDouble() ?? 0,
      total: (json['total'] as num?)?.toDouble() ?? 0,
      paymentMethod: json['paymentMethod'] as String? ?? '',
      paymentStatus: json['paymentStatus'] as String? ?? '',
      sellerName: json['sellerName'] as String?,
      buyerName: json['buyerName'] as String?,
      buyerPhone: json['buyerPhone'] as String?,
      transactionId: json['transactionId'] as String?,
      orderStatus: json['orderStatus'] as String?,
      cardBrand: json['cardBrand'] as String?,
      cardLast4: json['cardLast4'] as String?,
      mobileWallet: json['mobileWallet'] as String?,
      currency: json['currency'] as String?,
      delivery: deliveryJson is Map<String, dynamic>
          ? PaymentReceiptDelivery.fromJson(deliveryJson)
          : null,
    );
  }
}

class Payment {
  const Payment({
    required this.id,
    required this.checkoutSessionId,
    this.orderId,
    required this.method,
    required this.status,
    required this.amount,
    required this.currency,
    required this.transactionId,
    required this.providerReference,
    required this.expiresAt,
    this.failureCode,
    this.failureReason,
    this.cardBrand,
    this.cardLast4,
    this.mobileWallet,
    this.receipt,
    required this.createdAt,
  });

  final String id;
  final String checkoutSessionId;
  final String? orderId;
  final String method;
  final String status;
  final double amount;
  final String currency;
  final String transactionId;
  final String providerReference;
  final DateTime expiresAt;
  final String? failureCode;
  final String? failureReason;
  final String? cardBrand;
  final String? cardLast4;
  final String? mobileWallet;
  final PaymentReceipt? receipt;
  final DateTime createdAt;

  bool get isSucceeded => status == 'succeeded';
  bool get isFailed =>
      status == 'failed' || status == 'cancelled' || status == 'expired';

  factory Payment.fromJson(Map<String, dynamic> json) {
    final receiptJson = json['receipt'];
    return Payment(
      id: json['id'] as String? ?? '',
      checkoutSessionId: json['checkoutSessionId'] as String? ?? '',
      orderId: json['orderId'] as String?,
      method: json['method'] as String? ?? 'card',
      status: json['status'] as String? ?? 'pending',
      amount: (json['amount'] as num?)?.toDouble() ?? 0,
      currency: json['currency'] as String? ?? 'MMK',
      transactionId: json['transactionId'] as String? ?? '',
      providerReference: json['providerReference'] as String? ?? '',
      expiresAt: DateTime.tryParse(json['expiresAt'] as String? ?? '') ??
          DateTime.now(),
      failureCode: json['failureCode'] as String?,
      failureReason: json['failureReason'] as String?,
      cardBrand: json['cardBrand'] as String?,
      cardLast4: json['cardLast4'] as String?,
      mobileWallet: json['mobileWallet'] as String?,
      receipt: receiptJson is Map<String, dynamic>
          ? PaymentReceipt.fromJson(receiptJson)
          : null,
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }
}

class OrderBrief {
  const OrderBrief({
    required this.id,
    required this.orderNumber,
    required this.status,
    required this.paymentStatus,
    required this.total,
    required this.currency,
    required this.createdAt,
  });

  final String id;
  final String orderNumber;
  final String status;
  final String paymentStatus;
  final double total;
  final String currency;
  final DateTime createdAt;

  factory OrderBrief.fromJson(Map<String, dynamic> json) {
    return OrderBrief(
      id: json['id'] as String? ?? '',
      orderNumber: json['orderNumber'] as String? ?? '',
      status: json['status'] as String? ?? '',
      paymentStatus: json['paymentStatus'] as String? ?? '',
      total: (json['total'] as num?)?.toDouble() ?? 0,
      currency: json['currency'] as String? ?? 'MMK',
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }
}

class PaymentProcessResult {
  const PaymentProcessResult({
    required this.payment,
    this.order,
  });

  final Payment payment;
  final OrderBrief? order;
}
