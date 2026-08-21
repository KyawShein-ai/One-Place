import '../../../../core/utils/popularity.dart';

class ProductFlashDrop {
  const ProductFlashDrop({
    required this.id,
    required this.discountPercent,
    required this.discountAmount,
    required this.flashPrice,
    required this.originalPrice,
    required this.startsAt,
    required this.endsAt,
  });

  final String id;
  final int discountPercent;
  final double discountAmount;
  final double flashPrice;
  final double originalPrice;
  final DateTime startsAt;
  final DateTime endsAt;

  bool get isLive =>
      endsAt.isAfter(DateTime.now()) && !startsAt.isAfter(DateTime.now());

  factory ProductFlashDrop.fromJson(Map<String, dynamic> json) {
    return ProductFlashDrop(
      id: json['id']?.toString() ?? '',
      discountPercent: (json['discountPercent'] as num?)?.toInt() ?? 0,
      discountAmount: (json['discountAmount'] as num?)?.toDouble() ?? 0,
      flashPrice: (json['flashPrice'] as num?)?.toDouble() ?? 0,
      originalPrice: (json['originalPrice'] as num?)?.toDouble() ?? 0,
      startsAt: DateTime.tryParse(json['startsAt']?.toString() ?? '') ??
          DateTime.now(),
      endsAt:
          DateTime.tryParse(json['endsAt']?.toString() ?? '') ?? DateTime.now(),
    );
  }
}

class ProductSeller {
  const ProductSeller({
    required this.id,
    required this.fullName,
    this.profileImageUrl,
    required this.isVerifiedSeller,
  });

  final String id;
  final String fullName;
  final String? profileImageUrl;
  final bool isVerifiedSeller;

  factory ProductSeller.fromJson(Map<String, dynamic> json) {
    return ProductSeller(
      id: json['id'] as String? ?? '',
      fullName: json['fullName'] as String? ?? '',
      profileImageUrl: json['profileImageUrl'] as String?,
      isVerifiedSeller: json['isVerifiedSeller'] as bool? ?? false,
    );
  }
}

class ProductLocation {
  const ProductLocation({required this.longitude, required this.latitude});

  final double longitude;
  final double latitude;

  factory ProductLocation.fromJson(Map<String, dynamic> json) {
    return ProductLocation(
      longitude: (json['longitude'] as num?)?.toDouble() ?? 0.0,
      latitude: (json['latitude'] as num?)?.toDouble() ?? 0.0,
    );
  }
}

class ProductOptionGroup {
  const ProductOptionGroup({
    required this.name,
    required this.values,
  });

  final String name;
  final List<String> values;

  factory ProductOptionGroup.fromJson(Map<String, dynamic> json) {
    return ProductOptionGroup(
      name: json['name'] as String? ?? '',
      values: (json['values'] as List<dynamic>?)
              ?.map((value) => value.toString())
              .where((value) => value.trim().isNotEmpty)
              .toList() ??
          const [],
    );
  }

  Map<String, dynamic> toJson() => {
        'name': name,
        'values': values,
      };
}

class SelectedProductOption {
  const SelectedProductOption({
    required this.name,
    required this.value,
  });

  final String name;
  final String value;

  factory SelectedProductOption.fromJson(Map<String, dynamic> json) {
    return SelectedProductOption(
      name: json['name'] as String? ?? '',
      value: json['value'] as String? ?? '',
    );
  }

  Map<String, dynamic> toJson() => {
        'name': name,
        'value': value,
      };
}

String formatSelectedOptions(List<SelectedProductOption> options) {
  if (options.isEmpty) return '';
  return options.map((item) => '${item.name}: ${item.value}').join(' · ');
}

List<SelectedProductOption> selectedOptionsFromJson(dynamic raw) {
  if (raw is! List) return const [];
  return raw
      .whereType<Map<String, dynamic>>()
      .map(SelectedProductOption.fromJson)
      .where((item) => item.name.isNotEmpty && item.value.isNotEmpty)
      .toList();
}

class ProductVariant {
  const ProductVariant({
    required this.variantKey,
    required this.selectedOptions,
    required this.quantity,
    this.soldQuantity = 0,
    this.retired = false,
  });

  final String variantKey;
  final List<SelectedProductOption> selectedOptions;
  final int quantity;
  final int soldQuantity;
  final bool retired;

  factory ProductVariant.fromJson(Map<String, dynamic> json) {
    return ProductVariant(
      variantKey: json['variantKey'] as String? ?? '',
      selectedOptions: selectedOptionsFromJson(json['selectedOptions']),
      quantity: (json['quantity'] as num?)?.toInt() ?? 0,
      soldQuantity: (json['soldQuantity'] as num?)?.toInt() ?? 0,
      retired: json['retired'] as bool? ?? false,
    );
  }

  Map<String, dynamic> toSellerJson() => {
        'selectedOptions':
            selectedOptions.map((item) => item.toJson()).toList(),
        'quantity': quantity,
      };
}

List<ProductVariant> productVariantsFromJson(dynamic raw) {
  if (raw is! List) return const [];
  return raw
      .whereType<Map<String, dynamic>>()
      .map(ProductVariant.fromJson)
      .toList();
}

List<List<SelectedProductOption>> generateOptionCombinations(
  List<ProductOptionGroup> groups,
) {
  if (groups.isEmpty) return const [];
  var combos = <List<SelectedProductOption>>[const []];
  for (final group in groups) {
    final next = <List<SelectedProductOption>>[];
    for (final combo in combos) {
      for (final value in group.values) {
        next.add([
          ...combo,
          SelectedProductOption(name: group.name, value: value),
        ]);
      }
    }
    combos = next;
  }
  return combos.where((combo) => combo.isNotEmpty).toList();
}

String combinationLabel(List<SelectedProductOption> options) {
  return options.map((item) => item.value).join(' / ');
}

class Product {
  const Product({
    required this.id,
    required this.title,
    required this.description,
    required this.price,
    required this.category,
    required this.condition,
    required this.images,
    required this.seller,
    this.location,
    this.address,
    this.city,
    required this.status,
    required this.viewCount,
    required this.favoritesCount,
    required this.tags,
    this.isFavorited,
    this.isWatched,
    this.distanceMeters,
    this.flashDrop,
    this.quantity = 1,
    this.soldQuantity = 0,
    this.optionGroups = const [],
    this.variants = const [],
    this.variantsConfigured = false,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String title;
  final String description;
  final double price;
  final String category;
  final String condition;
  final List<String> images;
  final ProductSeller seller;
  final ProductLocation? location;
  final String? address;
  final String? city;
  final String status;
  final int viewCount;
  final int favoritesCount;
  final List<String> tags;
  final bool? isFavorited;
  final bool? isWatched;

  /// Authoritative distance from Nearby `$geoNear` (metres). Null outside Nearby.
  final double? distanceMeters;
  final ProductFlashDrop? flashDrop;
  final int quantity;
  final int soldQuantity;
  final List<ProductOptionGroup> optionGroups;
  final List<ProductVariant> variants;
  final bool variantsConfigured;
  final DateTime createdAt;
  final DateTime updatedAt;

  int get popularity => calculatePopularity(viewCount, favoritesCount);

  bool get soldOut {
    if (hasOptions) {
      if (!variantsConfigured) return true;
      return activeVariants.every((variant) => variant.quantity <= 0);
    }
    return quantity <= 0 || status == 'sold';
  }

  bool get hasOptions => optionGroups.isNotEmpty;

  bool get needsVariantSetup => hasOptions && !variantsConfigured;

  List<ProductVariant> get activeVariants =>
      variants.where((variant) => !variant.retired).toList();

  ProductVariant? variantFor(List<SelectedProductOption> selected) {
    if (selected.isEmpty) return null;
    final wanted = formatSelectedOptions(selected);
    for (final variant in activeVariants) {
      if (formatSelectedOptions(variant.selectedOptions) == wanted) {
        return variant;
      }
    }
    return null;
  }

  int remainingFor(List<SelectedProductOption> selected) {
    return variantFor(selected)?.quantity ?? 0;
  }

  double get displayPrice =>
      flashDrop != null && flashDrop!.isLive ? flashDrop!.flashPrice : price;

  bool get hasLiveFlashDrop => flashDrop != null && flashDrop!.isLive;

  factory Product.fromJson(Map<String, dynamic> json) {
    final locationJson = json['location'] as Map<String, dynamic>?;
    return Product(
      id: json['id'] as String? ?? '',
      title: json['title'] as String? ?? '',
      description: json['description'] as String? ?? '',
      price: (json['price'] as num?)?.toDouble() ?? 0.0,
      category: json['category'] as String? ?? '',
      condition: json['condition'] as String? ?? 'used',
      images:
          (json['images'] as List<dynamic>?)?.whereType<String>().toList() ??
              [],
      seller:
          ProductSeller.fromJson(json['seller'] as Map<String, dynamic>? ?? {}),
      location:
          locationJson != null ? ProductLocation.fromJson(locationJson) : null,
      address: json['address'] as String?,
      city: json['city'] as String?,
      status: json['status'] as String? ?? 'active',
      viewCount: (json['viewCount'] as num?)?.toInt() ?? 0,
      favoritesCount: (json['favoritesCount'] as num?)?.toInt() ?? 0,
      tags:
          (json['tags'] as List<dynamic>?)?.whereType<String>().toList() ?? [],
      isFavorited: json['isFavorited'] as bool?,
      isWatched: json['isWatched'] as bool?,
      distanceMeters: (json['distanceMeters'] as num?)?.toDouble(),
      flashDrop: json['flashDrop'] is Map<String, dynamic>
          ? ProductFlashDrop.fromJson(json['flashDrop'] as Map<String, dynamic>)
          : null,
      quantity: (json['quantity'] as num?)?.toInt() ??
          ((json['status'] as String?) == 'sold' ? 0 : 1),
      soldQuantity: (json['soldQuantity'] as num?)?.toInt() ?? 0,
      optionGroups: (json['optionGroups'] as List<dynamic>? ?? [])
          .whereType<Map<String, dynamic>>()
          .map(ProductOptionGroup.fromJson)
          .where((group) => group.name.isNotEmpty && group.values.isNotEmpty)
          .toList(),
      variants: productVariantsFromJson(json['variants']),
      variantsConfigured: json['variantsConfigured'] as bool? ??
          productVariantsFromJson(json['variants'])
              .any((variant) => !variant.retired),
      createdAt: DateTime.tryParse(json['createdAt'] as String? ?? '') ??
          DateTime.now(),
      updatedAt: DateTime.tryParse(json['updatedAt'] as String? ?? '') ??
          DateTime.now(),
    );
  }

  Product copyWith({
    String? id,
    String? title,
    String? description,
    double? price,
    String? category,
    String? condition,
    List<String>? images,
    ProductSeller? seller,
    ProductLocation? location,
    String? address,
    String? city,
    String? status,
    int? viewCount,
    int? favoritesCount,
    List<String>? tags,
    bool? isFavorited,
    bool? isWatched,
    double? distanceMeters,
    ProductFlashDrop? flashDrop,
    int? quantity,
    int? soldQuantity,
    List<ProductOptionGroup>? optionGroups,
    List<ProductVariant>? variants,
    bool? variantsConfigured,
    DateTime? createdAt,
    DateTime? updatedAt,
  }) {
    return Product(
      id: id ?? this.id,
      title: title ?? this.title,
      description: description ?? this.description,
      price: price ?? this.price,
      category: category ?? this.category,
      condition: condition ?? this.condition,
      images: images ?? this.images,
      seller: seller ?? this.seller,
      location: location ?? this.location,
      address: address ?? this.address,
      city: city ?? this.city,
      status: status ?? this.status,
      viewCount: viewCount ?? this.viewCount,
      favoritesCount: favoritesCount ?? this.favoritesCount,
      tags: tags ?? this.tags,
      isFavorited: isFavorited ?? this.isFavorited,
      isWatched: isWatched ?? this.isWatched,
      distanceMeters: distanceMeters ?? this.distanceMeters,
      flashDrop: flashDrop ?? this.flashDrop,
      quantity: quantity ?? this.quantity,
      soldQuantity: soldQuantity ?? this.soldQuantity,
      optionGroups: optionGroups ?? this.optionGroups,
      variants: variants ?? this.variants,
      variantsConfigured: variantsConfigured ?? this.variantsConfigured,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }
}

/// Formats Mongo `$geoNear` metres for Nearby UI.
String formatDistanceMeters(num meters) {
  if (meters < 100) {
    return '${meters.round()} m away';
  }
  final km = meters / 1000;
  return '${km.toStringAsFixed(1)} km away';
}
