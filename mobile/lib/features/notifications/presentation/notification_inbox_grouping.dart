import '../domain/entities/notification_receipt.dart';

class NotificationDayGroup {
  const NotificationDayGroup({
    required this.label,
    required this.items,
  });

  final String label;
  final List<NotificationReceipt> items;
}

DateTime localCalendarDay(DateTime value) {
  final local = value.toLocal();
  return DateTime(local.year, local.month, local.day);
}

String notificationDayLabel(DateTime createdAt, DateTime now) {
  final day = localCalendarDay(createdAt);
  final today = localCalendarDay(now);
  final difference = today.difference(day).inDays;
  if (difference == 0) return 'Today';
  if (difference == 1) return 'Yesterday';
  final month = day.month.toString().padLeft(2, '0');
  final date = day.day.toString().padLeft(2, '0');
  return '${day.year}-$month-$date';
}

List<NotificationDayGroup> groupNotificationsByLocalDay(
  List<NotificationReceipt> items, {
  DateTime? now,
}) {
  if (items.isEmpty) return const [];
  final clock = now ?? DateTime.now();
  final groups = <NotificationDayGroup>[];
  String? currentLabel;
  var bucket = <NotificationReceipt>[];

  for (final item in items) {
    final label = notificationDayLabel(item.createdAt, clock);
    if (currentLabel != null && label != currentLabel) {
      groups.add(
        NotificationDayGroup(
          label: currentLabel,
          items: List<NotificationReceipt>.unmodifiable(bucket),
        ),
      );
      bucket = <NotificationReceipt>[];
    }
    currentLabel = label;
    bucket.add(item);
  }

  if (currentLabel != null && bucket.isNotEmpty) {
    groups.add(
      NotificationDayGroup(
        label: currentLabel,
        items: List<NotificationReceipt>.unmodifiable(bucket),
      ),
    );
  }

  return groups;
}
