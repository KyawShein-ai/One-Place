import 'package:flutter/foundation.dart' show ChangeNotifier;
import 'package:flutter/scheduler.dart';

import '../../../../core/error/app_exception.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../favorites/domain/repositories/favorite_repository.dart';
import '../../../watches/domain/repositories/watch_repository.dart';
import '../../domain/entities/category.dart';
import '../../domain/entities/flash_drop_promo.dart';
import '../../domain/entities/nearby_seller.dart';
import '../../domain/entities/product.dart';
import '../../domain/entities/product_alternatives.dart';
import '../../domain/entities/product_filter.dart';
import '../../domain/entities/product_page.dart';
import '../../domain/repositories/category_repository.dart';
import '../../domain/repositories/product_repository.dart';

class MarketplaceController extends ChangeNotifier {
  MarketplaceController(
    this._productRepository,
    this._categoryRepository, {
    FavoriteRepository? favoriteRepository,
    WatchRepository? watchRepository,
  })  : _favoriteRepository = favoriteRepository,
        _watchRepository = watchRepository;

  final ProductRepository _productRepository;
  final CategoryRepository _categoryRepository;
  final FavoriteRepository? _favoriteRepository;
  final WatchRepository? _watchRepository;

  bool _disposed = false;
  final Set<String> _favoriteInFlight = {};
  final Set<String> _watchInFlight = {};
  int _detailRequestSeq = 0;

  bool isLoading = false;
  bool isSaving = false;
  bool isLoadingMore = false;
  bool hasMore = true;
  String? errorMessage;
  Map<String, String> fieldErrors = {};

  List<Product> products = [];
  List<Product> myProducts = [];
  List<Category> categories = [];
  List<Product> nearbyProducts = [];
  List<NearbySeller> nearbySellers = [];
  List<FlashDropPromo> activeFlashDrops = [];
  bool _activeFlashDropsLoaded = false;
  Future<void>? _activeFlashDropsInFlight;
  ProductPage? currentPage;
  ProductFilter filter = const ProductFilter();

  /// Latest successful detail fetch. Not route-scoped — ProductDetailScreen
  /// must display by [widget.productId], not this field alone.
  Product? currentDetail;
  bool isLoadingDetail = false;
  String? loadingDetailId;
  String? detailError;

  Future<void> initialize() async {
    await Future.wait([
      ensureCategoriesLoaded(),
      loadProducts(refresh: true),
      loadActiveFlashDrops(),
    ]);
  }

  Future<void> loadActiveFlashDrops() {
    final inFlight = _activeFlashDropsInFlight;
    if (inFlight != null) return inFlight;
    final future = _loadActiveFlashDrops();
    _activeFlashDropsInFlight = future;
    return future.whenComplete(() {
      if (identical(_activeFlashDropsInFlight, future)) {
        _activeFlashDropsInFlight = null;
      }
    });
  }

  Future<void> _loadActiveFlashDrops() async {
    try {
      final items = await _productRepository.listActiveFlashDrops();
      if (_disposed) return;
      activeFlashDrops = items.where((item) => item.isLive).toList();
      _activeFlashDropsLoaded = true;
      _safeNotifyListeners();
    } catch (_) {
      if (_disposed) return;
      activeFlashDrops = [];
      _activeFlashDropsLoaded = true;
      _safeNotifyListeners();
    }
  }

  Future<void> ensureActiveFlashDropsLoaded() {
    if (_activeFlashDropsLoaded || _disposed) return Future.value();
    return loadActiveFlashDrops();
  }

  Future<void> ensureCategoriesLoaded() async {
    if (categories.isNotEmpty) return;
    await _loadCategories();
  }

  Future<void> _loadCategories() async {
    try {
      categories = await _categoryRepository.listCategories();
      _safeNotifyListeners();
    } catch (_) {
      // Categories are non-critical; silently ignore load failure.
    }
  }

  Future<void> loadProducts({bool refresh = false}) async {
    if (isLoading) return;

    if (refresh) {
      filter = filter.copyWith(page: 1);
      hasMore = true;
    }

    isLoading = true;
    errorMessage = null;
    _safeNotifyListeners();

    try {
      final page = await _productRepository.listProducts(filter);
      currentPage = page;
      if (refresh) {
        products = page.items;
      } else {
        products = [...products, ...page.items];
      }
      hasMore = page.hasNextPage;
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoading = false;
      _safeNotifyListeners();
    }
  }

  Future<void> loadMoreProducts() async {
    if (isLoadingMore || !hasMore || isLoading) return;

    isLoadingMore = true;
    _safeNotifyListeners();

    try {
      filter = filter.copyWith(page: filter.page + 1);
      final page = await _productRepository.listProducts(filter);
      currentPage = page;
      products = [...products, ...page.items];
      hasMore = page.hasNextPage;
    } catch (error) {
      filter = filter.copyWith(page: filter.page - 1);
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoadingMore = false;
      _safeNotifyListeners();
    }
  }

  Future<void> loadMyProducts({bool refresh = false}) async {
    if (isLoading && myProducts.isNotEmpty && !refresh) return;

    isLoading = true;
    errorMessage = null;
    _safeNotifyListeners();

    try {
      final page = await _productRepository.getMyProducts();
      myProducts = page.items;
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoading = false;
      _safeNotifyListeners();
    }
  }

  Future<void> applyFilter(ProductFilter newFilter) async {
    filter = ProductFilter(
      page: 1,
      limit: newFilter.limit,
      search: newFilter.search,
      category: newFilter.category,
      condition: newFilter.condition,
      minPrice: newFilter.minPrice,
      maxPrice: newFilter.maxPrice,
      city: newFilter.city,
      sortBy: newFilter.sortBy,
      sortOrder: newFilter.sortOrder,
      status: newFilter.status,
    );
    await loadProducts(refresh: true);
  }

  Future<void> searchProducts(String query) async {
    filter = ProductFilter(
      page: 1,
      limit: filter.limit,
      search: query.isEmpty ? null : query,
      category: filter.category,
      condition: filter.condition,
      minPrice: filter.minPrice,
      maxPrice: filter.maxPrice,
      city: filter.city,
      sortBy: filter.sortBy,
      sortOrder: filter.sortOrder,
      status: filter.status,
    );
    await loadProducts(refresh: true);
  }

  Future<void> loadNearby({
    required double longitude,
    required double latitude,
  }) async {
    try {
      nearbyProducts = await _productRepository.getNearbyProducts(
        longitude: longitude,
        latitude: latitude,
      );
      _safeNotifyListeners();
    } catch (error) {
      nearbyProducts = const [];
      errorMessage = resolveErrorMessage(error);
      _safeNotifyListeners();
      rethrow;
    }
  }

  Future<void> loadNearbySellers({
    required double longitude,
    required double latitude,
  }) async {
    try {
      nearbySellers = await _productRepository.getNearbySellers(
        longitude: longitude,
        latitude: latitude,
      );
      _safeNotifyListeners();
    } catch (error) {
      nearbySellers = const [];
      errorMessage = resolveErrorMessage(error);
      _safeNotifyListeners();
      rethrow;
    }
  }

  void clearNearbyResults() {
    nearbyProducts = const [];
    nearbySellers = const [];
    _safeNotifyListeners();
  }

  bool _isFavoritedEverywhere(String productId) {
    final inProducts = products.where((p) => p.id == productId);
    if (inProducts.isNotEmpty) return inProducts.first.isFavorited ?? false;

    final inNearby = nearbyProducts.where((p) => p.id == productId);
    if (inNearby.isNotEmpty) return inNearby.first.isFavorited ?? false;

    final inMine = myProducts.where((p) => p.id == productId);
    if (inMine.isNotEmpty) return inMine.first.isFavorited ?? false;

    if (currentDetail?.id == productId) {
      return currentDetail?.isFavorited ?? false;
    }
    return false;
  }

  void _patchFavoriteState(String productId, bool isFavorited) {
    products = [
      for (final product in products)
        if (product.id == productId)
          product.copyWith(isFavorited: isFavorited)
        else
          product,
    ];
    nearbyProducts = [
      for (final product in nearbyProducts)
        if (product.id == productId)
          product.copyWith(isFavorited: isFavorited)
        else
          product,
    ];
    myProducts = [
      for (final product in myProducts)
        if (product.id == productId)
          product.copyWith(isFavorited: isFavorited)
        else
          product,
    ];
    if (currentDetail?.id == productId) {
      currentDetail = currentDetail!.copyWith(isFavorited: isFavorited);
    }
  }

  void applyFavoriteState(String productId, bool isFavorited) {
    _patchFavoriteState(productId, isFavorited);
    _safeNotifyListeners();
  }

  Future<bool> toggleFavorite(
    String productId, {
    bool? currentlyFavorited,
  }) async {
    final favorites = _favoriteRepository;
    if (favorites == null) return false;
    if (_favoriteInFlight.contains(productId)) return false;

    final currentIsFav =
        currentlyFavorited ?? _isFavoritedEverywhere(productId);
    _favoriteInFlight.add(productId);
    _patchFavoriteState(productId, !currentIsFav);
    _safeNotifyListeners();

    try {
      if (currentIsFav) {
        await favorites.removeFavorite(productId);
      } else {
        await favorites.addFavorite(productId);
      }
      return true;
    } catch (error) {
      _patchFavoriteState(productId, currentIsFav);
      errorMessage = resolveErrorMessage(error);
      _safeNotifyListeners();
      return false;
    } finally {
      _favoriteInFlight.remove(productId);
    }
  }

  void _patchWatchState(String productId, bool isWatched) {
    products = [
      for (final product in products)
        if (product.id == productId)
          product.copyWith(isWatched: isWatched)
        else
          product,
    ];
    nearbyProducts = [
      for (final product in nearbyProducts)
        if (product.id == productId)
          product.copyWith(isWatched: isWatched)
        else
          product,
    ];
    myProducts = [
      for (final product in myProducts)
        if (product.id == productId)
          product.copyWith(isWatched: isWatched)
        else
          product,
    ];
    if (currentDetail?.id == productId) {
      currentDetail = currentDetail!.copyWith(isWatched: isWatched);
    }
  }

  Future<bool> toggleWatch(
    String productId, {
    bool? currentlyWatched,
  }) async {
    final watches = _watchRepository;
    if (watches == null) return false;
    if (_watchInFlight.contains(productId)) return false;

    final currentIsWatched = currentlyWatched ??
        (currentDetail?.id == productId
            ? currentDetail?.isWatched ?? false
            : false);
    _watchInFlight.add(productId);
    _patchWatchState(productId, !currentIsWatched);
    _safeNotifyListeners();

    try {
      if (currentIsWatched) {
        await watches.removeWatch(productId);
      } else {
        await watches.addWatch(productId);
      }
      return true;
    } catch (error) {
      _patchWatchState(productId, currentIsWatched);
      errorMessage = resolveErrorMessage(error);
      _safeNotifyListeners();
      return false;
    } finally {
      _watchInFlight.remove(productId);
    }
  }

  Future<ProductAlternatives> getAlternatives(String productId) {
    return _productRepository.getAlternatives(productId);
  }

  Future<Product?> getProductDetail(String productId) async {
    final requestSeq = ++_detailRequestSeq;
    loadingDetailId = productId;
    isLoadingDetail = true;
    detailError = null;
    _safeNotifyListeners();

    try {
      final product = await _productRepository.getProduct(productId);
      if (requestSeq != _detailRequestSeq) {
        // Caller (the route that requested this id) still receives the
        // product. Do not write it onto the shared currentDetail cache.
        return product;
      }
      currentDetail = product;
      return product;
    } catch (error) {
      if (requestSeq != _detailRequestSeq) {
        return null;
      }
      detailError = resolveErrorMessage(error);
      return null;
    } finally {
      if (requestSeq == _detailRequestSeq) {
        isLoadingDetail = false;
        _safeNotifyListeners();
      }
    }
  }

  Future<bool> createProduct(Map<String, dynamic> data) async {
    if (isSaving) return false;
    isSaving = true;
    errorMessage = null;
    fieldErrors = {};
    _safeNotifyListeners();

    try {
      await _productRepository.createProduct(data);
      isSaving = false;
      await loadProducts(refresh: true);
      await loadMyProducts(refresh: true);
      return true;
    } catch (error) {
      _captureSaveError(error,
          fallback: 'Failed to create listing. Please try again.');
      return false;
    } finally {
      isSaving = false;
      _safeNotifyListeners();
    }
  }

  Future<bool> updateProduct(String id, Map<String, dynamic> data) async {
    if (isSaving) return false;
    isSaving = true;
    errorMessage = null;
    fieldErrors = {};
    _safeNotifyListeners();

    try {
      final updated = await _productRepository.updateProduct(id, data);
      currentDetail = updated;
      isSaving = false;
      await loadProducts(refresh: true);
      await loadMyProducts(refresh: true);
      return true;
    } catch (error) {
      _captureSaveError(error,
          fallback: 'Failed to update listing. Please try again.');
      return false;
    } finally {
      isSaving = false;
      _safeNotifyListeners();
    }
  }

  void _captureSaveError(Object error, {required String fallback}) {
    if (error is AppException) {
      fieldErrors = Map<String, String>.from(error.fieldErrors);
      if (fieldErrors.isEmpty && error.details != null) {
        fieldErrors = extractFieldErrors(error.details);
      }
      errorMessage = resolveErrorMessage(error, fallback: fallback);
      return;
    }
    fieldErrors = {};
    errorMessage = resolveErrorMessage(error, fallback: fallback);
  }

  Future<bool> deleteProduct(String id) async {
    isSaving = true;
    errorMessage = null;
    _safeNotifyListeners();

    try {
      await _productRepository.deleteProduct(id);
      if (currentDetail?.id == id) currentDetail = null;
      isSaving = false;
      await loadProducts(refresh: true);
      await loadMyProducts(refresh: true);
      return true;
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
      return false;
    } finally {
      isSaving = false;
      _safeNotifyListeners();
    }
  }

  Future<String?> uploadImage(String filePath) async {
    try {
      return await _productRepository.uploadImage(filePath);
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Image upload failed. Please try again.',
      );
      _safeNotifyListeners();
      return null;
    }
  }

  void clearError() {
    errorMessage = null;
    fieldErrors = {};
  }

  void clearDetailError() {
    detailError = null;
  }

  void _safeNotifyListeners() {
    if (_disposed) return;
    final phase = SchedulerBinding.instance.schedulerPhase;
    if (phase == SchedulerPhase.idle ||
        phase == SchedulerPhase.postFrameCallbacks) {
      notifyListeners();
      return;
    }
    // Avoid setState-during-build when listeners are attached to other screens.
    SchedulerBinding.instance.addPostFrameCallback((_) {
      if (_disposed) return;
      notifyListeners();
    });
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
