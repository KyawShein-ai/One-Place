import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/utils/popularity.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/business_store.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product_filter.dart';

void main() {
  const sellerId = '64b000000000000000000001';
  const productId = '64b00000000000000000000a';

  test(
      'Store.id from JSON is the seller ObjectId, not a BusinessProfile _id field',
      () {
    final store = BusinessStore.fromJson({
      'id': sellerId,
      'storeName': 'Corner Shop',
      'address': '1 Main St',
      'verified': true,
      'totalViews': 10,
      'totalLikes': 3,
      'activeProductCount': 2,
    });
    expect(store.id, sellerId);
    expect(isMongoObjectId(store.id), isTrue);
    expect(store.popularity, 13);
  });

  test('BusinessStore drops private upload paths from public photo fields', () {
    final store = BusinessStore.fromJson({
      'id': sellerId,
      'storeName': 'Corner Shop',
      'address': '1 Main St',
      'storeImageUrl': '/uploads/private/$sellerId/nrc.jpg',
      'profileImageUrl': '/uploads/store.jpg',
      'verified': false,
      'totalViews': 0,
      'totalLikes': 0,
      'activeProductCount': 0,
    });
    expect(store.storeImageUrl, isNull);
    expect(store.profileImageUrl, '/uploads/store.jpg');
  });

  test('BusinessStorePage drops stores whose id is not a Mongo ObjectId', () {
    final page = BusinessStorePage.fromJson({
      'items': [
        {
          'id': 'not-an-object-id',
          'storeName': 'Bad',
          'address': 'x',
          'verified': false,
          'totalViews': 0,
          'totalLikes': 0,
          'activeProductCount': 0,
        },
        {
          'id': sellerId,
          'storeName': 'Good',
          'address': 'x',
          'verified': false,
          'totalViews': 0,
          'totalLikes': 0,
          'activeProductCount': 0,
        },
      ],
      'total': 2,
      'page': 1,
      'totalPages': 1,
      'limit': 20,
    });
    expect(page.items, hasLength(1));
    expect(page.items.single.id, sellerId);
  });

  test('Seller Store queries ProductFilter.sellerId as Product.sellerId', () {
    const filter = ProductFilter(sellerId: sellerId, sortBy: 'popularity');
    expect(filter.toQueryParams()['sellerId'], sellerId);
    expect(filter.toQueryParams()['sortBy'], 'popularity');
  });

  test(
      'Product.displayPrice uses live flashPrice and leaves Product.price unchanged',
      () {
    final now = DateTime.now();
    final product = Product(
      id: productId,
      title: 'Phone',
      description: 'desc',
      price: 100000,
      category: 'electronics',
      condition: 'used',
      images: const [],
      seller: const ProductSeller(
        id: sellerId,
        fullName: 'Seller',
        isVerifiedSeller: true,
      ),
      status: 'active',
      viewCount: 4,
      favoritesCount: 2,
      tags: const [],
      flashDrop: ProductFlashDrop(
        id: '64b0000000000000000000fd',
        discountPercent: 10,
        discountAmount: 10000,
        flashPrice: 90000,
        originalPrice: 100000,
        startsAt: now.subtract(const Duration(hours: 1)),
        endsAt: now.add(const Duration(hours: 1)),
      ),
      createdAt: now,
      updatedAt: now,
    );
    expect(product.id, productId);
    expect(product.seller.id, sellerId);
    expect(product.price, 100000);
    expect(product.displayPrice, 90000);
    expect(product.popularity, 6);
  });
}
