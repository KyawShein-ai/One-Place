Map<String, dynamic>? asStringKeyMap(dynamic value) {
  if (value is Map<String, dynamic>) return value;
  if (value is Map) {
    return value.map((key, item) => MapEntry(key.toString(), item));
  }
  return null;
}

List<Map<String, dynamic>> asMapList(dynamic value) {
  if (value is! List) return const [];
  return value.map(asStringKeyMap).whereType<Map<String, dynamic>>().toList();
}

dynamic unwrapData(Map<String, dynamic> response) => response['data'];
