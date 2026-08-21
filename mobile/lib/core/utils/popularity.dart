int calculatePopularity(int views, int likes) {
  final safeViews = views < 0 ? 0 : views;
  final safeLikes = likes < 0 ? 0 : likes;
  return safeViews + safeLikes;
}

final _mongoObjectIdPattern = RegExp(r'^[a-fA-F0-9]{24}$');

bool isMongoObjectId(String? value) {
  if (value == null || value.length != 24) return false;
  return _mongoObjectIdPattern.hasMatch(value);
}

int _clampEngagement(int value) => value < 0 ? 0 : value;

String formatEngagementCount(int value) {
  final safe = _clampEngagement(value);
  if (safe >= 1000000) {
    return '${(safe / 1000000).toStringAsFixed(safe % 1000000 == 0 ? 0 : 1)}M';
  }
  if (safe >= 1000) {
    return '${(safe / 1000).toStringAsFixed(safe % 1000 == 0 ? 0 : 1)}K';
  }
  return '$safe';
}
