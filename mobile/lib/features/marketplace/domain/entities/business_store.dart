import '../../../../core/utils/popularity.dart';

class BusinessStore {
  const BusinessStore({
    required this.id,
    required this.storeName,
    required this.address,
    this.city,
    this.storeImageUrl,
    this.profileImageUrl,
    required this.verified,
    required this.totalViews,
    required this.totalLikes,
    required this.activeProductCount,
    this.soldCount,
    this.longitude,
    this.latitude,
  });

  /// Canonical seller identity: BusinessProfile.userId == Product.sellerId.
  final String id;
  final String storeName;
  final String address;
  final String? city;

  /// Public Store photo URL from Open a Market. Never a product image.
  final String? storeImageUrl;

  /// Public user profile image, if the backend already exposes one.
  final String? profileImageUrl;
  final bool verified;
  final int totalViews;
  final int totalLikes;
  final int activeProductCount;

  /// Derived from existing Product.soldQuantity. Null if the API omitted it.
  final int? soldCount;
  final double? longitude;
  final double? latitude;

  int get popularity => calculatePopularity(totalViews, totalLikes);

  /// Marker identity is the seller ObjectId, not BusinessProfile._id.
  String get markerKey => 'store-marker-$id';

  bool get hasMapLocation {
    final lng = longitude;
    final lat = latitude;
    if (lng == null || lat == null) return false;
    if (!lng.isFinite || !lat.isFinite) return false;
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
    if (lng == 0 && lat == 0) return false;
    return true;
  }

  factory BusinessStore.fromJson(Map<String, dynamic> json) {
    final location = json['location'] as Map<String, dynamic>?;
    return BusinessStore(
      id: json['id']?.toString() ?? '',
      storeName: json['storeName'] as String? ?? 'Store',
      address: json['address'] as String? ?? '',
      city: json['city'] as String?,
      storeImageUrl: _publicMediaUrl(json['storeImageUrl']),
      profileImageUrl: _publicMediaUrl(json['profileImageUrl']),
      verified: json['verified'] == true,
      totalViews: _nonNegativeInt(json['totalViews']),
      totalLikes: _nonNegativeInt(json['totalLikes']),
      activeProductCount: _nonNegativeInt(json['activeProductCount']),
      soldCount:
          json['soldCount'] == null ? null : _nonNegativeInt(json['soldCount']),
      longitude: (location?['longitude'] as num?)?.toDouble(),
      latitude: (location?['latitude'] as num?)?.toDouble(),
    );
  }
}

int _nonNegativeInt(Object? value) {
  final parsed = value is num ? value.toInt() : 0;
  return parsed < 0 ? 0 : parsed;
}

String? _publicMediaUrl(Object? value) {
  if (value is! String) return null;
  final trimmed = value.trim();
  if (trimmed.isEmpty) return null;
  if (trimmed.contains('/uploads/private/')) return null;
  if (trimmed.toLowerCase().contains('dicebear.com')) return null;
  return trimmed;
}

class BusinessStorePage {
  const BusinessStorePage({
    required this.items,
    required this.total,
    required this.page,
    required this.totalPages,
    required this.limit,
  });

  final List<BusinessStore> items;
  final int total;
  final int page;
  final int totalPages;
  final int limit;

  bool get hasNextPage => page < totalPages;

  factory BusinessStorePage.fromJson(Map<String, dynamic> json) {
    return BusinessStorePage(
      items: (json['items'] as List<dynamic>?)
              ?.whereType<Map<String, dynamic>>()
              .map(BusinessStore.fromJson)
              .where((store) => isMongoObjectId(store.id))
              .toList() ??
          const [],
      total: (json['total'] as num?)?.toInt() ?? 0,
      page: (json['page'] as num?)?.toInt() ?? 1,
      totalPages: (json['totalPages'] as num?)?.toInt() ?? 1,
      limit: (json['limit'] as num?)?.toInt() ?? 20,
    );
  }
}
