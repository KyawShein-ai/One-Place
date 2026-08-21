import '../../../marketplace/domain/entities/product_page.dart';
import '../../domain/repositories/favorite_repository.dart';
import '../datasources/favorite_remote_data_source.dart';

class FavoriteRepositoryImpl implements FavoriteRepository {
  FavoriteRepositoryImpl(this._remoteDataSource);

  final FavoriteRemoteDataSource _remoteDataSource;

  @override
  Future<ProductPage> getFavorites({int page = 1, int limit = 20}) async {
    final response =
        await _remoteDataSource.getFavorites(page: page, limit: limit);
    final data = response['data'] as Map<String, dynamic>;
    return ProductPage.fromJson(data);
  }

  @override
  Future<void> addFavorite(String productId) async {
    await _remoteDataSource.addFavorite(productId);
  }

  @override
  Future<void> removeFavorite(String productId) async {
    await _remoteDataSource.removeFavorite(productId);
  }
}
