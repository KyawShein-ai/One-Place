import '../../domain/entities/business_store.dart';
import '../../domain/entities/flash_drop_promo.dart';
import '../../domain/entities/nearby_seller.dart';
import '../../domain/entities/product.dart';
import '../../domain/entities/product_alternatives.dart';
import '../../domain/entities/product_filter.dart';
import '../../domain/entities/product_page.dart';
import '../../domain/repositories/product_repository.dart';
import '../datasources/product_remote_data_source.dart';

class ProductRepositoryImpl implements ProductRepository {
  ProductRepositoryImpl(this._remoteDataSource);

  final ProductRemoteDataSource _remoteDataSource;

  @override
  Future<ProductPage> listProducts(ProductFilter filter) async {
    final response = await _remoteDataSource.listProducts(filter);
    final data = response['data'] as Map<String, dynamic>;
    return ProductPage.fromJson(data);
  }

  @override
  Future<Product> getProduct(String id) async {
    final response = await _remoteDataSource.getProduct(id);
    final data = response['data'] as Map<String, dynamic>;
    return Product.fromJson(data);
  }

  @override
  Future<ProductAlternatives> getAlternatives(String productId) async {
    final response = await _remoteDataSource.getAlternatives(productId);
    final data = response['data'];
    if (data is Map<String, dynamic>) {
      return ProductAlternatives.fromJson(data);
    }
    return const ProductAlternatives();
  }

  @override
  Future<ProductPage> getMyProducts({
    int page = 1,
    int limit = 20,
    String? status,
  }) async {
    final response = await _remoteDataSource.getMyProducts(
      page: page,
      limit: limit,
      status: status,
    );
    final data = response['data'] as Map<String, dynamic>;
    return ProductPage.fromJson(data);
  }

  @override
  Future<List<Product>> getNearbyProducts({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 20,
  }) async {
    final response = await _remoteDataSource.getNearbyProducts(
      longitude: longitude,
      latitude: latitude,
      maxDistance: maxDistance,
      limit: limit,
    );
    final rawData = response['data'];
    List<dynamic> items;
    if (rawData is List) {
      items = rawData;
    } else if (rawData is Map<String, dynamic>) {
      items = rawData['items'] as List<dynamic>? ?? [];
    } else {
      items = [];
    }
    return items
        .map((e) => Product.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  @override
  Future<List<NearbySeller>> getNearbySellers({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 10,
  }) async {
    final response = await _remoteDataSource.getNearbySellers(
      longitude: longitude,
      latitude: latitude,
      maxDistance: maxDistance,
      limit: limit,
    );
    final rawData = response['data'];
    List<dynamic> items;
    if (rawData is List) {
      items = rawData;
    } else if (rawData is Map<String, dynamic>) {
      items = rawData['items'] as List<dynamic>? ?? [];
    } else {
      items = [];
    }
    return items
        .map((e) => NearbySeller.fromJson(e as Map<String, dynamic>))
        .toList();
  }

  @override
  Future<BusinessStorePage> listBusinessStores({
    int page = 1,
    int limit = 20,
    String? category,
    String? city,
    bool verifiedOnly = false,
  }) async {
    final response = await _remoteDataSource.listBusinessStores(
      page: page,
      limit: limit,
      category: category,
      city: city,
      verifiedOnly: verifiedOnly,
    );
    final data = response['data'];
    if (data is Map<String, dynamic>) {
      return BusinessStorePage.fromJson(data);
    }
    return BusinessStorePage(
      items: const [],
      total: 0,
      page: 1,
      totalPages: 0,
      limit: limit,
    );
  }

  @override
  Future<List<FlashDropPromo>> listActiveFlashDrops({int limit = 20}) async {
    final response = await _remoteDataSource.listActiveFlashDrops(limit: limit);
    final rawData = response['data'];
    List<dynamic> items;
    if (rawData is List) {
      items = rawData;
    } else if (rawData is Map<String, dynamic>) {
      items = rawData['items'] as List<dynamic>? ?? [];
    } else {
      items = [];
    }
    return items
        .whereType<Map<String, dynamic>>()
        .map(FlashDropPromo.fromJson)
        .where((item) => item.id.isNotEmpty && item.productId.isNotEmpty)
        .toList();
  }

  @override
  Future<Product> createProduct(Map<String, dynamic> data) async {
    final response = await _remoteDataSource.createProduct(data);
    final responseData = response['data'] as Map<String, dynamic>;
    return Product.fromJson(responseData);
  }

  @override
  Future<Product> updateProduct(String id, Map<String, dynamic> data) async {
    final response = await _remoteDataSource.updateProduct(id, data);
    final responseData = response['data'] as Map<String, dynamic>;
    return Product.fromJson(responseData);
  }

  @override
  Future<void> deleteProduct(String id) async {
    await _remoteDataSource.deleteProduct(id);
  }

  @override
  Future<String> uploadImage(String filePath) {
    return _remoteDataSource.uploadImage(filePath);
  }
}
