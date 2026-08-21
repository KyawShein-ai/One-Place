import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/utils/popularity.dart';
import '../../domain/entities/business_store.dart';
import '../../domain/repositories/product_repository.dart';

class StoreDiscoveryController extends ChangeNotifier {
  StoreDiscoveryController(this._productRepository);

  final ProductRepository _productRepository;

  static const int pageSize = 20;

  bool _disposed = false;
  int _loadSeq = 0;
  int _page = 1;

  bool isLoading = false;
  bool isLoadingMore = false;
  bool hasMore = true;
  bool loadMoreFailed = false;
  String? errorMessage;
  String? city;
  bool verifiedOnly = false;
  String? selectedStoreId;
  List<BusinessStore> stores = const [];

  bool get hasFilters => (city != null && city!.isNotEmpty) || verifiedOnly;

  BusinessStore? get selectedStore {
    if (stores.isEmpty) return null;
    final selectedId = selectedStoreId;
    if (selectedId != null) {
      for (final store in stores) {
        if (store.id == selectedId) return store;
      }
    }
    return stores.first;
  }

  Future<void> refresh() async {
    final seq = ++_loadSeq;
    isLoading = true;
    isLoadingMore = false;
    loadMoreFailed = false;
    errorMessage = null;
    _page = 1;
    hasMore = true;
    _notify();

    try {
      final page = await _productRepository.listBusinessStores(
        page: 1,
        limit: pageSize,
        city: city,
        verifiedOnly: verifiedOnly,
      );
      if (_disposed || seq != _loadSeq) return;
      stores = _dedupe(page.items);
      _page = page.page;
      hasMore = page.hasNextPage && page.items.isNotEmpty;
      _ensureSelection();
      isLoading = false;
      errorMessage = null;
      _notify();
    } catch (error) {
      if (_disposed || seq != _loadSeq) return;
      isLoading = false;
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load stores. Please try again.',
      );
      _notify();
    }
  }

  Future<void> loadMore() async {
    if (isLoading || isLoadingMore || !hasMore || loadMoreFailed) return;
    final seq = _loadSeq;
    isLoadingMore = true;
    _notify();
    try {
      final nextPage = _page + 1;
      final page = await _productRepository.listBusinessStores(
        page: nextPage,
        limit: pageSize,
        city: city,
        verifiedOnly: verifiedOnly,
      );
      if (_disposed || seq != _loadSeq) return;
      stores = _dedupe([...stores, ...page.items]);
      _page = page.page;
      hasMore = page.hasNextPage && page.items.isNotEmpty;
      isLoadingMore = false;
      loadMoreFailed = false;
      _ensureSelection();
      _notify();
    } catch (error) {
      if (_disposed || seq != _loadSeq) return;
      isLoadingMore = false;
      loadMoreFailed = true;
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load more stores.',
      );
      _notify();
    }
  }

  Future<void> retryLoadMore() {
    loadMoreFailed = false;
    errorMessage = null;
    return loadMore();
  }

  Future<void> applyFilters({
    String? city,
    bool? verifiedOnly,
  }) {
    this.city = (city == null || city.trim().isEmpty) ? null : city.trim();
    if (verifiedOnly != null) this.verifiedOnly = verifiedOnly;
    return refresh();
  }

  void selectStore(String storeId) {
    if (!isMongoObjectId(storeId)) return;
    if (selectedStoreId == storeId) return;
    if (!stores.any((store) => store.id == storeId)) return;
    selectedStoreId = storeId;
    _notify();
  }

  void clearError() {
    if (errorMessage == null) return;
    errorMessage = null;
    _notify();
  }

  void _ensureSelection() {
    if (stores.isEmpty) {
      selectedStoreId = null;
      return;
    }
    final exists = stores.any((store) => store.id == selectedStoreId);
    if (!exists) {
      selectedStoreId = stores.first.id;
    }
  }

  List<BusinessStore> _dedupe(List<BusinessStore> incoming) {
    final seen = <String>{};
    final result = <BusinessStore>[];
    for (final store in incoming) {
      if (!isMongoObjectId(store.id) || seen.contains(store.id)) continue;
      seen.add(store.id);
      result.add(store);
    }
    return result;
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
