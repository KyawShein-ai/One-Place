import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/utils/popularity.dart';
import '../../domain/entities/business_store.dart';
import '../../domain/entities/product.dart';
import '../../domain/entities/product_filter.dart';
import '../../domain/repositories/product_repository.dart';
import '../controllers/marketplace_controller.dart';
import '../widgets/product_card.dart';
import '../widgets/store_category_filter_bar.dart';
import '../widgets/store_seller_profile_header.dart';
import 'product_detail_screen.dart';

class SellerStoreScreen extends StatefulWidget {
  const SellerStoreScreen({
    super.key,
    required this.sellerId,
    required this.storeName,
    required this.marketplaceController,
    this.store,
    this.productRepository,
  });

  /// Canonical seller identity: BusinessProfile.userId == Product.sellerId.
  final String sellerId;
  final String storeName;
  final MarketplaceController marketplaceController;
  final BusinessStore? store;
  final ProductRepository? productRepository;

  @override
  State<SellerStoreScreen> createState() => _SellerStoreScreenState();
}

class _SellerStoreScreenState extends State<SellerStoreScreen> {
  static const _pageSize = 20;

  final _scrollController = ScrollController();
  bool _loading = true;
  bool _loadingMore = false;
  bool _hasMore = true;
  int _page = 1;
  int _loadSeq = 0;
  String? _error;
  String? _category;
  String? _condition;
  List<Product> _products = const [];

  @override
  void initState() {
    super.initState();
    widget.marketplaceController.addListener(_onMarketplaceUpdate);
    _scrollController.addListener(_onScroll);
    widget.marketplaceController.ensureCategoriesLoaded();
    _load(refresh: true);
  }

  @override
  void dispose() {
    widget.marketplaceController.removeListener(_onMarketplaceUpdate);
    _scrollController.dispose();
    super.dispose();
  }

  void _onMarketplaceUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 240) {
      _load(refresh: false);
    }
  }

  Future<void> _load({required bool refresh}) async {
    if (!isMongoObjectId(widget.sellerId)) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        _hasMore = false;
        _error = 'This store is unavailable.';
        _products = const [];
      });
      return;
    }
    if (refresh) {
      _loadSeq += 1;
      setState(() {
        _loading = true;
        _loadingMore = false;
        _error = null;
        _page = 1;
        _hasMore = true;
      });
    } else {
      if (_loading || _loadingMore || !_hasMore || _error != null) return;
      setState(() => _loadingMore = true);
    }
    final seq = _loadSeq;

    try {
      final page = await (widget.productRepository ??
              AppDependencies.createProductRepository())
          .listProducts(
        ProductFilter.sellerStore(
          sellerId: widget.sellerId,
          category: _category,
          condition: _condition,
          page: refresh ? 1 : _page + 1,
          limit: _pageSize,
        ),
      );
      if (!mounted || seq != _loadSeq) return;
      setState(() {
        if (refresh) {
          _products = _dedupe(page.items);
        } else {
          _products = _dedupe([..._products, ...page.items]);
        }
        _page = page.page;
        _hasMore = page.hasNextPage && page.items.isNotEmpty;
        _loading = false;
        _loadingMore = false;
      });
    } catch (error) {
      if (!mounted || seq != _loadSeq) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        _error = resolveErrorMessage(
          error,
          fallback: 'Unable to load this store.',
        );
      });
    }
  }

  List<Product> _dedupe(List<Product> incoming) {
    final seen = <String>{};
    final result = <Product>[];
    for (final product in incoming) {
      if (product.id.isEmpty ||
          !isMongoObjectId(product.id) ||
          seen.contains(product.id)) {
        continue;
      }
      seen.add(product.id);
      result.add(product);
    }
    return result;
  }

  List<Product> get _flashProducts =>
      _products.where((product) => product.flashDrop?.isLive == true).toList();

  List<Product> get _popularProducts =>
      _products.where((product) => product.flashDrop?.isLive != true).toList();

  bool get _hasStoreFilters => _condition != null && _condition!.isNotEmpty;

  Future<void> _openFilters() async {
    String? condition = _condition;
    final applied = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return SafeArea(
              child: Padding(
                padding: EdgeInsets.only(
                  left: 20,
                  right: 20,
                  top: 8,
                  bottom: MediaQuery.viewInsetsOf(context).bottom + 20,
                ),
                child: SingleChildScrollView(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text('Filters',
                          style: Theme.of(context).textTheme.titleLarge),
                      const SizedBox(height: 16),
                      DropdownButtonFormField<String?>(
                        initialValue: condition,
                        decoration:
                            const InputDecoration(labelText: 'Condition'),
                        items: const [
                          DropdownMenuItem(value: null, child: Text('Any')),
                          DropdownMenuItem(value: 'new', child: Text('New')),
                          DropdownMenuItem(
                              value: 'like_new', child: Text('Like new')),
                          DropdownMenuItem(value: 'used', child: Text('Used')),
                        ],
                        onChanged: (value) =>
                            setModalState(() => condition = value),
                      ),
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: () => Navigator.pop(context, true),
                        child: const Text('Apply filters'),
                      ),
                    ],
                  ),
                ),
              ),
            );
          },
        );
      },
    );
    if (applied == true && mounted) {
      setState(() => _condition = condition);
      await _load(refresh: true);
    }
  }

  void _openProduct(Product product) {
    if (!isMongoObjectId(product.id)) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ProductDetailScreen(
          productId: product.id,
          marketplaceController: widget.marketplaceController,
        ),
      ),
    );
  }

  Future<void> _toggleFavorite(Product product) async {
    final current = product.isFavorited ?? false;
    widget.marketplaceController.applyFavoriteState(product.id, current);
    setState(() {
      _products = [
        for (final item in _products)
          if (item.id == product.id)
            item.copyWith(isFavorited: !current)
          else
            item,
      ];
    });
    await widget.marketplaceController.toggleFavorite(product.id);
    if (!mounted) return;
    if (widget.marketplaceController.errorMessage != null) {
      setState(() {
        _products = [
          for (final item in _products)
            if (item.id == product.id)
              item.copyWith(isFavorited: current)
            else
              item,
        ];
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final flash = _flashProducts;
    final popular = _popularProducts;
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.storeName),
        toolbarHeight: 44,
        titleTextStyle: theme.textTheme.titleSmall?.copyWith(
          fontWeight: FontWeight.w600,
          color: theme.colorScheme.onSurface,
        ),
      ),
      body: RefreshIndicator(
        onRefresh: () => _load(refresh: true),
        child: CustomScrollView(
          controller: _scrollController,
          physics: const AlwaysScrollableScrollPhysics(),
          slivers: [
            SliverToBoxAdapter(
              child: StoreSellerProfileHeader(
                storeName: widget.storeName,
                store: widget.store,
              ),
            ),
            SliverPersistentHeader(
              pinned: true,
              delegate: _PinnedFilterBarDelegate(
                child: StoreCategoryFilterBar(
                  categories: widget.marketplaceController.categories,
                  selectedCategory: _category,
                  filterActive: _hasStoreFilters,
                  onCategorySelected: (slug) {
                    setState(() => _category = slug);
                    _load(refresh: true);
                  },
                  onFilterTap: _openFilters,
                ),
              ),
            ),
            if (_loading && _products.isEmpty)
              const SliverFillRemaining(
                hasScrollBody: false,
                child: Center(child: CircularProgressIndicator()),
              )
            else if (_error != null && _products.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Text(_error!, textAlign: TextAlign.center),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: () => _load(refresh: true),
                        child: const Text('Retry'),
                      ),
                    ],
                  ),
                ),
              )
            else if (_products.isEmpty)
              const SliverFillRemaining(
                hasScrollBody: false,
                child: Center(child: Text('This store has no products yet.')),
              )
            else ...[
              if (flash.isNotEmpty) ...[
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
                    child: Text(
                      'Flash Drop',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
                _ProductGrid(
                  products: flash,
                  onOpen: _openProduct,
                  onFavoriteToggle: _toggleFavorite,
                ),
              ],
              if (popular.isNotEmpty) ...[
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                    child: Text(
                      flash.isEmpty ? 'Products' : 'Popular Products',
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
                _ProductGrid(
                  products: popular,
                  onOpen: _openProduct,
                  onFavoriteToggle: _toggleFavorite,
                ),
              ],
              if (_loadingMore)
                const SliverToBoxAdapter(
                  child: Padding(
                    padding: EdgeInsets.symmetric(vertical: 16),
                    child: Center(child: CircularProgressIndicator()),
                  ),
                )
              else if (_error != null)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                    child: Column(
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        TextButton(
                          onPressed: () {
                            setState(() => _error = null);
                            _load(refresh: false);
                          },
                          child: const Text('Load more'),
                        ),
                      ],
                    ),
                  ),
                ),
              const SliverToBoxAdapter(child: SizedBox(height: 24)),
            ],
          ],
        ),
      ),
    );
  }
}

class _PinnedFilterBarDelegate extends SliverPersistentHeaderDelegate {
  _PinnedFilterBarDelegate({required this.child});

  final Widget child;

  static const double _extent = 48;

  @override
  double get minExtent => _extent;

  @override
  double get maxExtent => _extent;

  @override
  Widget build(
    BuildContext context,
    double shrinkOffset,
    bool overlapsContent,
  ) {
    return SizedBox(
      height: _extent,
      width: double.infinity,
      child: Material(
        color: Theme.of(context).colorScheme.surface,
        elevation: overlapsContent ? 1 : 0,
        child: child,
      ),
    );
  }

  @override
  bool shouldRebuild(covariant _PinnedFilterBarDelegate oldDelegate) {
    return oldDelegate.child != child;
  }
}

class _ProductGrid extends StatelessWidget {
  const _ProductGrid({
    required this.products,
    required this.onOpen,
    required this.onFavoriteToggle,
  });

  final List<Product> products;
  final ValueChanged<Product> onOpen;
  final ValueChanged<Product> onFavoriteToggle;

  @override
  Widget build(BuildContext context) {
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
      sliver: SliverGrid(
        gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
          crossAxisCount: 2,
          mainAxisSpacing: 12,
          crossAxisSpacing: 12,
          childAspectRatio: 0.68,
        ),
        delegate: SliverChildBuilderDelegate(
          (context, index) {
            final product = products[index];
            return ProductCard(
              product: product,
              onTap: () => onOpen(product),
              onFavoriteToggle: () => onFavoriteToggle(product),
            );
          },
          childCount: products.length,
        ),
      ),
    );
  }
}
