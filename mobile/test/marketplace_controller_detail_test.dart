import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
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
import 'package:one_place_mobile/features/marketplace/presentation/controllers/marketplace_controller.dart';
import 'package:one_place_mobile/features/marketplace/presentation/product_detail_scope.dart';

Product _product(String id, String title) {
  return Product(
    id: id,
    title: title,
    description: 'desc',
    price: 1000,
    category: 'electronics',
    condition: 'used',
    images: const [],
    seller: const ProductSeller(
      id: '64b000000000000000000001',
      fullName: 'Seller',
      isVerifiedSeller: false,
    ),
    status: 'active',
    viewCount: 0,
    favoritesCount: 0,
    tags: const [],
    createdAt: DateTime.utc(2026, 1, 1),
    updatedAt: DateTime.utc(2026, 1, 1),
  );
}

class _FakeProductRepository implements ProductRepository {
  _FakeProductRepository(this._products, {this.delays});

  final Map<String, Product> _products;
  final Map<String, Future<void>>? delays;

  @override
  Future<Product> getProduct(String id) async {
    final delay = delays?[id];
    if (delay != null) await delay;
    final product = _products[id];
    if (product == null) {
      throw StateError('missing $id');
    }
    return product;
  }

  @override
  Future<ProductAlternatives> getAlternatives(String productId) async {
    return const ProductAlternatives();
  }

  @override
  Future<ProductPage> listProducts(ProductFilter filter) {
    throw UnimplementedError();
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
  Future<BusinessStorePage> listBusinessStores({
    int page = 1,
    int limit = 20,
    String? category,
    String? city,
    bool verifiedOnly = false,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<List<FlashDropPromo>> listActiveFlashDrops({int limit = 20}) {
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

class _FakeCategoryRepository implements CategoryRepository {
  @override
  Future<List<Category>> listCategories() async => const [];
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const idA = '64b00000000000000000000a';
  const idB = '64b00000000000000000000b';

  test(
      'last getProductDetail wins on the singleton, prior route keeps retained product',
      () async {
    final controller = MarketplaceController(
      _FakeProductRepository({
        idA: _product(idA, 'A'),
        idB: _product(idB, 'B'),
      }),
      _FakeCategoryRepository(),
    );

    await controller.getProductDetail(idA);
    expect(controller.currentDetail?.id, idA);
    expect(controller.loadingDetailId, idA);

    final retainedOnRouteA = retainScopedProduct(
      productId: idA,
      incoming: controller.currentDetail,
      retained: null,
    );

    await controller.getProductDetail(idB);
    expect(controller.currentDetail?.id, idB);
    expect(controller.loadingDetailId, idB);

    final stillOnRouteA = retainScopedProduct(
      productId: idA,
      incoming: controller.currentDetail,
      retained: retainedOnRouteA,
    );
    expect(stillOnRouteA?.id, idA);
    expect(stillOnRouteA?.title, 'A');

    controller.dispose();
  });

  test(
      'overlapping fetches: singleton keeps last write, each route keeps its own product',
      () async {
    const idC = '64b00000000000000000000c';
    final delayA = Completer<void>();
    final delayB = Completer<void>();
    final delayC = Completer<void>();
    final controller = MarketplaceController(
      _FakeProductRepository(
        {
          idA: _product(idA, 'A'),
          idB: _product(idB, 'B'),
          idC: _product(idC, 'C'),
        },
        delays: {
          idA: delayA.future,
          idB: delayB.future,
          idC: delayC.future,
        },
      ),
      _FakeCategoryRepository(),
    );

    Product? routeA;
    Product? routeB;
    Product? routeC;

    final futureA = controller.getProductDetail(idA);
    final futureB = controller.getProductDetail(idB);
    final futureC = controller.getProductDetail(idC);

    delayB.complete();
    routeB = adoptFetchedProduct(
      productId: idB,
      fetched: await futureB,
      retained: routeB,
    );
    routeA = retainScopedProduct(
      productId: idA,
      incoming: controller.currentDetail,
      retained: routeA,
    );
    routeC = retainScopedProduct(
      productId: idC,
      incoming: controller.currentDetail,
      retained: routeC,
    );
    expect(routeB?.title, 'B');
    expect(routeA, isNull);
    expect(controller.currentDetail?.id, isNot(idB));

    delayC.complete();
    routeC = adoptFetchedProduct(
      productId: idC,
      fetched: await futureC,
      retained: routeC,
    );
    routeA = retainScopedProduct(
      productId: idA,
      incoming: controller.currentDetail,
      retained: routeA,
    );
    routeB = retainScopedProduct(
      productId: idB,
      incoming: controller.currentDetail,
      retained: routeB,
    );
    expect(routeC?.title, 'C');
    expect(routeB?.title, 'B');
    expect(controller.currentDetail?.id, idC);

    delayA.complete();
    routeA = adoptFetchedProduct(
      productId: idA,
      fetched: await futureA,
      retained: routeA,
    );
    routeB = retainScopedProduct(
      productId: idB,
      incoming: controller.currentDetail,
      retained: routeB,
    );
    routeC = retainScopedProduct(
      productId: idC,
      incoming: controller.currentDetail,
      retained: routeC,
    );

    expect(routeA?.id, idA);
    expect(routeA?.title, 'A');
    expect(routeB?.id, idB);
    expect(routeC?.id, idC);
    expect(controller.currentDetail?.id, idC);

    controller.dispose();
  });
}
