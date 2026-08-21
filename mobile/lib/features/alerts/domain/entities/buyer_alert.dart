class BuyerAlert {
  const BuyerAlert({
    required this.id,
    required this.name,
    required this.query,
    this.category,
    this.minPrice,
    this.maxPrice,
    this.longitude,
    this.latitude,
    this.maxDistanceMeters,
    required this.isActive,
    required this.notifyEnabled,
    required this.matchCount,
    this.lastMatchedAt,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String name;
  final String query;
  final String? category;
  final double? minPrice;
  final double? maxPrice;
  final double? longitude;
  final double? latitude;
  final int? maxDistanceMeters;
  final bool isActive;
  final bool notifyEnabled;
  final int matchCount;
  final DateTime? lastMatchedAt;
  final DateTime createdAt;
  final DateTime updatedAt;

  factory BuyerAlert.fromJson(Map<String, dynamic> json) {
    final location = json['location'] as Map<String, dynamic>?;
    return BuyerAlert(
      id: json['id'] as String? ?? '',
      name: json['name'] as String? ?? '',
      query: json['query'] as String? ?? '',
      category: json['category'] as String?,
      minPrice: (json['minPrice'] as num?)?.toDouble(),
      maxPrice: (json['maxPrice'] as num?)?.toDouble(),
      longitude: (location?['longitude'] as num?)?.toDouble(),
      latitude: (location?['latitude'] as num?)?.toDouble(),
      maxDistanceMeters: (json['maxDistanceMeters'] as num?)?.toInt(),
      isActive: json['isActive'] as bool? ?? true,
      notifyEnabled: json['notifyEnabled'] as bool? ?? true,
      matchCount: (json['matchCount'] as num?)?.toInt() ?? 0,
      lastMatchedAt: json['lastMatchedAt'] != null
          ? DateTime.tryParse(json['lastMatchedAt'] as String)
          : null,
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }

  Map<String, dynamic> toCreateBody() {
    final body = <String, dynamic>{
      'name': name,
      'query': query,
      'isActive': isActive,
      'notifyEnabled': notifyEnabled,
    };
    if (category != null && category!.isNotEmpty) body['category'] = category;
    if (minPrice != null) body['minPrice'] = minPrice;
    if (maxPrice != null) body['maxPrice'] = maxPrice;
    if (maxDistanceMeters != null) {
      body['maxDistanceMeters'] = maxDistanceMeters;
    }
    if (longitude != null && latitude != null) {
      body['location'] = {'longitude': longitude, 'latitude': latitude};
    }
    return body;
  }
}
