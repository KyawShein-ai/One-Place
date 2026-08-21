import 'package:one_place_mobile/features/marketplace/domain/entities/business_store.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/category.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/flash_drop_promo.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/nearby_seller.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_alternatives.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_filter.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_page.dart';
import 'package:one_place_mobile/features/marketplace/domain/repositories/category_repository.dart';
import 'package:one_place_mobile/features/marketplace/domain/repositories/product_repository.dart';

Product identityProduct({
  required String id,
  required String sellerId,
  String title = 'Item',
}) {
  return Product(
    id: id,
    title: title,
    description: 'desc',
    price: 1000,
    category: 'electronics',
    condition: 'used',
    images: const [],
    seller: ProductSeller(
      id: sellerId,
      fullName: 'Seller',
      isVerifiedSeller: true,
    ),
    status: 'active',
    viewCount: 0,
    favoritesCount: 0,
    tags: const [],
    createdAt: DateTime.utc(2026, 1, 1),
    updatedAt: DateTime.utc(2026, 1, 1),
  );
}

BusinessStore identityStore({
  required String id,
  String name = 'Store',
  double longitude = 96.2,
  double latitude = 16.8,
}) {
  return BusinessStore(
    id: id,
    storeName: name,
    address: '1 Main St',
    verified: true,
    totalViews: 1,
    totalLikes: 1,
    activeProductCount: 1,
    longitude: longitude,
    latitude: latitude,
  );
}

class RecordingProductRepository implements ProductRepository {
  RecordingProductRepository({
    this.stores = const [],
    this.products = const [],
    this.flashDrops = const [],
    this.productById = const {},
    this.alternativesById = const {},
  });

  final List<BusinessStore> stores;
  final List<Product> products;
  final List<FlashDropPromo> flashDrops;
  final Map<String, Product> productById;
  final Map<String, ProductAlternatives> alternativesById;
  final List<ProductFilter> listProductFilters = [];
  final List<String> alternativeRequests = [];

  @override
  Future<ProductPage> listProducts(ProductFilter filter) async {
    listProductFilters.add(filter);
    final sellerId = filter.sellerId;
    final items = sellerId == null || sellerId.isEmpty
        ? products
        : products.where((product) => product.seller.id == sellerId).toList();
    return ProductPage(
      items: items,
      total: items.length,
      page: filter.page,
      totalPages: 1,
      limit: filter.limit,
    );
  }

  @override
  Future<Product> getProduct(String id) async {
    final product = productById[id];
    if (product == null) throw StateError('missing $id');
    return product;
  }

  @override
  Future<ProductAlternatives> getAlternatives(String productId) async {
    alternativeRequests.add(productId);
    return alternativesById[productId] ?? const ProductAlternatives();
  }

  @override
  Future<BusinessStorePage> listBusinessStores({
    int page = 1,
    int limit = 20,
    String? category,
    String? city,
    bool verifiedOnly = false,
  }) async {
    return BusinessStorePage(
      items: stores,
      total: stores.length,
      page: page,
      totalPages: 1,
      limit: limit,
    );
  }

  @override
  Future<List<FlashDropPromo>> listActiveFlashDrops({int limit = 20}) async {
    return flashDrops.take(limit).toList();
  }

  @override
  Future<ProductPage> getMyProducts(
      {int page = 1, int limit = 20, String? status}) {
    throw UnimplementedError();
  }

  @override
  Future<List<Product>> getNearbyProducts({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 20,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<List<NearbySeller>> getNearbySellers({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 10,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<Product> createProduct(Map<String, dynamic> data) {
    throw UnimplementedError();
  }

  @override
  Future<Product> updateProduct(String id, Map<String, dynamic> data) {
    throw UnimplementedError();
  }

  @override
  Future<void> deleteProduct(String id) {
    throw UnimplementedError();
  }

  @override
  Future<String> uploadImage(String filePath) {
    throw UnimplementedError();
  }
}

class EmptyCategoryRepository implements CategoryRepository {
  @override
  Future<List<Category>> listCategories() async => const [];
}
