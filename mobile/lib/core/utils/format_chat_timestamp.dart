String formatChatTimestamp(DateTime createdAt, {DateTime? now}) {
  final local = createdAt.toLocal();
  final current = (now ?? DateTime.now()).toLocal();
  final today = DateTime(current.year, current.month, current.day);
  final messageDay = DateTime(local.year, local.month, local.day);
  final time =
      '${local.hour.toString().padLeft(2, '0')}:${local.minute.toString().padLeft(2, '0')}';

  if (messageDay == today) {
    return time;
  }
  if (messageDay == today.subtract(const Duration(days: 1))) {
    return 'Yesterday $time';
  }
  return '${local.year}-${local.month.toString().padLeft(2, '0')}-${local.day.toString().padLeft(2, '0')} $time';
}
