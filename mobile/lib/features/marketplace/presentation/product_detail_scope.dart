import '../domain/entities/product.dart';

/// Keeps a Product Detail route on [productId] when the shared controller
/// [incoming] detail is overwritten by a later stacked fetch.
Product? retainScopedProduct({
  required String productId,
  required Product? incoming,
  required Product? retained,
}) {
  if (incoming != null && incoming.id == productId) {
    return incoming;
  }
  if (retained != null && retained.id == productId) {
    return retained;
  }
  return null;
}

/// Adopts this route's [fetched] result even when the singleton already
/// moved on to another product. Never adopts a mismatched id.
Product? adoptFetchedProduct({
  required String productId,
  required Product? fetched,
  required Product? retained,
}) {
  if (fetched != null && fetched.id == productId) {
    return fetched;
  }
  if (retained != null && retained.id == productId) {
    return retained;
  }
  return null;
}

bool isDetailErrorForProduct({
  required String productId,
  required String? loadingProductId,
  required String? detailError,
}) {
  if (detailError == null || detailError.isEmpty) return false;
  return loadingProductId == productId;
}
