import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/features/marketplace/domain/entities/product.dart';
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

void main() {
  const idA = '64b00000000000000000000a';
  const idB = '64b00000000000000000000b';

  test('adopts incoming detail when ids match', () {
    final incoming = _product(idA, 'A');
    final result = retainScopedProduct(
      productId: idA,
      incoming: incoming,
      retained: null,
    );
    expect(result?.title, 'A');
  });

  test('keeps retained product when controller switches to another id', () {
    final retained = _product(idA, 'A');
    final incoming = _product(idB, 'B');
    final result = retainScopedProduct(
      productId: idA,
      incoming: incoming,
      retained: retained,
    );
    expect(result?.id, idA);
    expect(result?.title, 'A');
  });

  test('does not render a mismatched incoming product', () {
    final result = retainScopedProduct(
      productId: idA,
      incoming: _product(idB, 'B'),
      retained: null,
    );
    expect(result, isNull);
  });

  test('adopts this route fetch even when singleton already shows another id',
      () {
    final result = adoptFetchedProduct(
      productId: idA,
      fetched: _product(idA, 'A'),
      retained: null,
    );
    expect(result?.id, idA);
  });

  test('ignores a fetched product that belongs to another route', () {
    final retained = _product(idA, 'A');
    final result = adoptFetchedProduct(
      productId: idA,
      fetched: _product(idB, 'B'),
      retained: retained,
    );
    expect(result?.id, idA);
    expect(result?.title, 'A');
  });

  test('attributes detail errors only to the in-flight product id', () {
    expect(
      isDetailErrorForProduct(
        productId: idA,
        loadingProductId: idB,
        detailError: 'not found',
      ),
      isFalse,
    );
    expect(
      isDetailErrorForProduct(
        productId: idB,
        loadingProductId: idB,
        detailError: 'not found',
      ),
      isTrue,
    );
  });
}
