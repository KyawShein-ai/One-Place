class ProductFilter {
  const ProductFilter({
    this.page = 1,
    this.limit = 20,
    this.search,
    this.category,
    this.condition,
    this.minPrice,
    this.maxPrice,
    this.city,
    this.sortBy = 'createdAt',
    this.sortOrder = 'desc',
    this.status,
    this.sellerId,
  });

  final int page;
  final int limit;
  final String? search;
  final String? category;
  final String? condition;
  final double? minPrice;
  final double? maxPrice;
  final String? city;
  final String sortBy;
  final String sortOrder;
  final String? status;
  final String? sellerId;

  /// Seller Store catalog query. Always scoped to Product.sellerId.
  factory ProductFilter.sellerStore({
    required String sellerId,
    String? category,
    String? condition,
    int page = 1,
    int limit = 20,
  }) {
    return ProductFilter(
      page: page,
      limit: limit,
      category: category,
      condition: condition,
      sortBy: 'popularity',
      sortOrder: 'desc',
      sellerId: sellerId,
    );
  }

  bool get hasAdvancedFilters =>
      (city != null && city!.isNotEmpty) ||
      minPrice != null ||
      maxPrice != null ||
      (condition != null && condition!.isNotEmpty) ||
      sortBy != 'createdAt' ||
      sortOrder != 'desc';

  ProductFilter copyWith({
    int? page,
    int? limit,
    String? search,
    String? category,
    String? condition,
    double? minPrice,
    double? maxPrice,
    String? city,
    String? sortBy,
    String? sortOrder,
    String? status,
    String? sellerId,
  }) {
    return ProductFilter(
      page: page ?? this.page,
      limit: limit ?? this.limit,
      search: search ?? this.search,
      category: category ?? this.category,
      condition: condition ?? this.condition,
      minPrice: minPrice ?? this.minPrice,
      maxPrice: maxPrice ?? this.maxPrice,
      city: city ?? this.city,
      sortBy: sortBy ?? this.sortBy,
      sortOrder: sortOrder ?? this.sortOrder,
      status: status ?? this.status,
      sellerId: sellerId ?? this.sellerId,
    );
  }

  Map<String, String> toQueryParams() {
    final params = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
      'sortBy': sortBy,
      'sortOrder': sortOrder,
    };
    if (status != null && status!.isNotEmpty) params['status'] = status!;
    if (search != null && search!.isNotEmpty) params['search'] = search!;
    if (category != null && category!.isNotEmpty) {
      params['category'] = category!;
    }
    if (condition != null && condition!.isNotEmpty) {
      params['condition'] = condition!;
    }
    if (minPrice != null) params['minPrice'] = minPrice!.toStringAsFixed(0);
    if (maxPrice != null) params['maxPrice'] = maxPrice!.toStringAsFixed(0);
    if (city != null && city!.isNotEmpty) params['city'] = city!;
    if (sellerId != null && sellerId!.isNotEmpty) {
      params['sellerId'] = sellerId!;
    }
    return params;
  }
}
