import '../../../marketplace/domain/entities/product_page.dart';

abstract class FavoriteRepository {
  Future<ProductPage> getFavorites({int page = 1, int limit = 20});
  Future<void> addFavorite(String productId);
  Future<void> removeFavorite(String productId);
}
