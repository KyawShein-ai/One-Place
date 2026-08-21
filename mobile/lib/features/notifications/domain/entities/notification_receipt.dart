class NotificationReceipt {
  const NotificationReceipt({
    required this.id,
    required this.alertId,
    required this.productId,
    required this.title,
    required this.body,
    this.score,
    required this.status,
    required this.createdAt,
    this.sentAt,
    this.readAt,
    required this.read,
  });

  final String id;
  final String alertId;
  final String productId;
  final String title;
  final String body;
  final double? score;
  final String status;
  final DateTime createdAt;
  final DateTime? sentAt;
  final DateTime? readAt;
  final bool read;

  bool get isUnread => !read;

  NotificationReceipt copyWith({
    DateTime? readAt,
    bool? read,
  }) {
    return NotificationReceipt(
      id: id,
      alertId: alertId,
      productId: productId,
      title: title,
      body: body,
      score: score,
      status: status,
      createdAt: createdAt,
      sentAt: sentAt,
      readAt: readAt ?? this.readAt,
      read: read ?? this.read,
    );
  }

  factory NotificationReceipt.fromJson(Map<String, dynamic> json) {
    final readAt = _parseDate(json['readAt']);
    return NotificationReceipt(
      id: json['id'] as String? ?? '',
      alertId: json['alertId'] as String? ?? '',
      productId: json['productId'] as String? ?? '',
      title: json['title'] as String? ?? '',
      body: json['body'] as String? ?? '',
      score: (json['score'] as num?)?.toDouble(),
      status: json['status'] as String? ?? 'queued',
      createdAt: _parseDate(json['createdAt']) ?? DateTime.now(),
      sentAt: _parseDate(json['sentAt']),
      readAt: readAt,
      read: json['read'] as bool? ?? readAt != null,
    );
  }

  static DateTime? _parseDate(Object? value) {
    if (value == null) return null;
    if (value is DateTime) return value;
    return DateTime.tryParse(value.toString());
  }
}

class NotificationInboxPage {
  const NotificationInboxPage({
    required this.items,
    required this.unreadCount,
    this.nextCursor,
  });

  final List<NotificationReceipt> items;
  final int unreadCount;
  final String? nextCursor;

  factory NotificationInboxPage.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'];
    return NotificationInboxPage(
      items: rawItems is List
          ? rawItems
              .whereType<Map<String, dynamic>>()
              .map(NotificationReceipt.fromJson)
              .toList(growable: false)
          : const [],
      unreadCount: (json['unreadCount'] as num?)?.toInt() ?? 0,
      nextCursor: json['nextCursor'] as String?,
    );
  }
}
