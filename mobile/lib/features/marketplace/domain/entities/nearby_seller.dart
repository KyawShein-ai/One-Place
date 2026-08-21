import 'product.dart';

class NearbySeller {
  const NearbySeller({
    required this.id,
    required this.fullName,
    this.profileImageUrl,
    this.city,
    required this.activeProductCount,
    this.distanceMeters,
  });

  final String id;
  final String fullName;
  final String? profileImageUrl;
  final String? city;
  final int activeProductCount;
  final double? distanceMeters;

  factory NearbySeller.fromJson(Map<String, dynamic> json) {
    return NearbySeller(
      id: json['id'] as String? ?? '',
      fullName: json['fullName'] as String? ?? '',
      profileImageUrl: json['profileImageUrl'] as String?,
      city: json['city'] as String?,
      activeProductCount: (json['activeProductCount'] as num?)?.toInt() ?? 0,
      distanceMeters: (json['distanceMeters'] as num?)?.toDouble(),
    );
  }

  String get distanceLabel {
    final meters = distanceMeters;
    if (meters == null) return '';
    return formatDistanceMeters(meters);
  }
}
