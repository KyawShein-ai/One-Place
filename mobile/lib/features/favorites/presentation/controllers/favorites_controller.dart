import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../marketplace/domain/entities/product.dart';
import '../../../marketplace/domain/entities/product_page.dart';
import '../../domain/repositories/favorite_repository.dart';

class FavoritesController extends ChangeNotifier {
  FavoritesController(this._favoriteRepository);

  final FavoriteRepository _favoriteRepository;

  bool _disposed = false;

  bool isLoading = false;
  bool isLoadingMore = false;
  bool hasMore = true;
  String? errorMessage;

  ProductPage? currentPage;
  List<Product> favorites = [];
  int _page = 1;
  static const int _limit = 20;

  Future<void> loadFavorites({bool refresh = false}) async {
    if (isLoading) return;

    if (refresh) {
      _page = 1;
      hasMore = true;
    }

    isLoading = true;
    errorMessage = null;
    _safeNotifyListeners();

    try {
      final page =
          await _favoriteRepository.getFavorites(page: _page, limit: _limit);
      currentPage = page;
      if (refresh) {
        favorites = page.items;
      } else {
        favorites = [...favorites, ...page.items];
      }
      hasMore = page.hasNextPage;
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoading = false;
      _safeNotifyListeners();
    }
  }

  Future<void> loadMore() async {
    if (isLoadingMore || !hasMore || isLoading) return;

    isLoadingMore = true;
    _safeNotifyListeners();

    try {
      _page += 1;
      final page =
          await _favoriteRepository.getFavorites(page: _page, limit: _limit);
      currentPage = page;
      favorites = [...favorites, ...page.items];
      hasMore = page.hasNextPage;
    } catch (error) {
      _page -= 1;
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoadingMore = false;
      _safeNotifyListeners();
    }
  }

  Future<void> addFavorite(String productId) async {
    try {
      await _favoriteRepository.addFavorite(productId);
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
      _safeNotifyListeners();
    }
  }

  Future<void> removeFavorite(String productId) async {
    // Optimistic update.
    final removed = favorites.where((p) => p.id == productId).toList();
    favorites = favorites.where((p) => p.id != productId).toList();
    _safeNotifyListeners();

    try {
      await _favoriteRepository.removeFavorite(productId);
    } catch (error) {
      // Revert on failure.
      favorites = [...favorites, ...removed];
      errorMessage = resolveErrorMessage(error);
      _safeNotifyListeners();
    }
  }

  void clearError() {
    errorMessage = null;
  }

  void _safeNotifyListeners() {
    if (_disposed) return;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
