String formatMoney(num amount, [String currency = 'MMK']) {
  final whole = amount.round();
  final digits = whole.toString();
  final buffer = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    final fromEnd = digits.length - i;
    buffer.write(digits[i]);
    if (fromEnd > 1 && fromEnd % 3 == 1) {
      buffer.write(',');
    }
  }
  return '${buffer.toString()} $currency';
}

String formatOrderStatus(String status) {
  if (status.isEmpty) return status;
  return status[0].toUpperCase() + status.substring(1);
}

String idempotencyKey([String prefix = 'op']) {
  return '${prefix}_${DateTime.now().microsecondsSinceEpoch}';
}
