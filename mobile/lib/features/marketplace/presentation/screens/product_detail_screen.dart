import 'dart:async';

import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/user_avatar.dart';
import '../../../cart/presentation/screens/cart_screen.dart';
import '../../../chat/presentation/screens/chat_thread_screen.dart';
import '../../../checkout/presentation/screens/checkout_screen.dart';
import '../../../market/presentation/screens/flash_drop_promote_screen.dart';
import '../../domain/entities/product.dart';
import '../controllers/compare_controller.dart';
import '../controllers/marketplace_controller.dart';
import '../product_compare_visibility.dart';
import '../product_detail_scope.dart';
import '../listing_watch_visibility.dart';
import '../product_report_visibility.dart';
import '../widgets/compare_tray.dart';
import '../widgets/pdp_alternatives_section.dart';
import '../widgets/product_network_image.dart';
import '../widgets/product_detail_watch_button.dart';
import '../widgets/product_option_selector.dart';
import '../widgets/product_reviews_section.dart';
import '../widgets/product_report_dialog.dart';
import 'compare_screen.dart';
import 'create_edit_product_screen.dart';

class ProductDetailScreen extends StatefulWidget {
  const ProductDetailScreen({
    super.key,
    required this.productId,
    required this.marketplaceController,
  });

  final String productId;
  final MarketplaceController marketplaceController;

  @override
  State<ProductDetailScreen> createState() => _ProductDetailScreenState();
}

class _ProductDetailScreenState extends State<ProductDetailScreen> {
  final Map<String, String> _selected = {};
  Product? _product;
  List<Product> _similar = const [];
  List<Product> _nearby = const [];
  int _loadGeneration = 0;
  bool _awaitingDetail = true;

  bool _optionsComplete(Product product) {
    if (!product.hasOptions) return true;
    return product.optionGroups
        .every((group) => (_selected[group.name] ?? '').isNotEmpty);
  }

  bool _canPurchase(Product product) {
    if (product.needsVariantSetup || product.soldOut) return false;
    if (!_optionsComplete(product)) return false;
    if (!product.hasOptions) return true;
    final selected = product.optionGroups
        .map(
          (group) => SelectedProductOption(
            name: group.name,
            value: _selected[group.name]!,
          ),
        )
        .toList();
    return product.remainingFor(selected) > 0;
  }

  List<SelectedProductOption>? _selectionOrError(Product product) {
    if (!product.hasOptions) return const [];
    final missing = product.optionGroups
        .where((group) => (_selected[group.name] ?? '').isEmpty)
        .map((group) => group.name)
        .toList();
    if (missing.isNotEmpty) {
      AppFeedback.showError(
        context,
        'Select ${missing.join(', ')} before continuing.',
      );
      return null;
    }
    return product.optionGroups
        .map((group) => SelectedProductOption(
              name: group.name,
              value: _selected[group.name]!,
            ))
        .toList();
  }

  @override
  void initState() {
    super.initState();
    _syncScopedProduct();
    widget.marketplaceController.addListener(_onUpdate);
    AppDependencies.cartController.addListener(_onUpdate);
    AppDependencies.compareController.addListener(_onUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      unawaited(_loadDetail());
    });
  }

  @override
  void dispose() {
    _loadGeneration++;
    widget.marketplaceController.removeListener(_onUpdate);
    AppDependencies.cartController.removeListener(_onUpdate);
    AppDependencies.compareController.removeListener(_onUpdate);
    super.dispose();
  }

  Future<void> _loadDetail() async {
    final requestedId = widget.productId;
    final generation = ++_loadGeneration;
    final fetchedFuture =
        widget.marketplaceController.getProductDetail(widget.productId);
    try {
      final alternatives =
          await widget.marketplaceController.getAlternatives(requestedId);
      if (!mounted || widget.productId != requestedId) return;
      setState(() {
        _similar = alternatives.similar;
        _nearby = alternatives.nearby;
      });
    } catch (_) {
      if (!mounted || widget.productId != requestedId) return;
      setState(() {
        _similar = const [];
        _nearby = const [];
      });
    }
    final fetched = await fetchedFuture;
    if (!mounted || generation != _loadGeneration) return;
    setState(() {
      _awaitingDetail = false;
      _product = adoptFetchedProduct(
        productId: widget.productId,
        fetched: fetched,
        retained: _product,
      );
    });
  }

  void _openStackedProduct(String productId) {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ProductDetailScreen(
          productId: productId,
          marketplaceController: widget.marketplaceController,
        ),
      ),
    );
  }

  void _addToCompare(Product product) {
    final result = AppDependencies.compareController.add(product);
    if (result == CompareAddResult.limitReached && mounted) {
      AppFeedback.showError(context, 'You can compare up to 3 products.');
    }
  }

  void _openCompare() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => CompareScreen(
          compareController: AppDependencies.compareController,
          marketplaceController: widget.marketplaceController,
        ),
      ),
    );
  }

  void _syncScopedProduct() {
    _product = retainScopedProduct(
      productId: widget.productId,
      incoming: widget.marketplaceController.currentDetail,
      retained: _product,
    );
  }

  void _onUpdate() {
    if (!mounted) return;
    _syncScopedProduct();
    final controller = widget.marketplaceController;
    if (isDetailErrorForProduct(
      productId: widget.productId,
      loadingProductId: controller.loadingDetailId,
      detailError: controller.detailError,
    )) {
      AppFeedback.showError(context, controller.detailError!);
      controller.clearDetailError();
    }
    setState(() {});
  }

  Future<void> _toggleFavorite(Product product) async {
    final wasFavorited = product.isFavorited ?? false;
    setState(() {
      _product = product.copyWith(isFavorited: !wasFavorited);
    });
    final success = await widget.marketplaceController.toggleFavorite(
      product.id,
      currentlyFavorited: wasFavorited,
    );
    if (!mounted) return;
    if (!success) {
      setState(() {
        if (_product?.id == product.id) {
          _product = _product!.copyWith(isFavorited: wasFavorited);
        }
      });
    }
  }

  Future<void> _toggleWatch(Product product) async {
    final wasWatched = product.isWatched ?? false;
    setState(() {
      _product = product.copyWith(isWatched: !wasWatched);
    });
    final success = await widget.marketplaceController.toggleWatch(
      product.id,
      currentlyWatched: wasWatched,
    );
    if (!mounted) return;
    if (!success) {
      setState(() {
        if (_product?.id == product.id) {
          _product = _product!.copyWith(isWatched: wasWatched);
        }
      });
    }
  }

  Product? get _scopedProduct =>
      _product?.id == widget.productId ? _product : null;

  bool get _canManage {
    final product = _scopedProduct;
    final user = AppDependencies.sessionManager.currentUser;
    if (product == null || user == null) return false;
    return product.seller.id == user.id &&
        (user.role == 'seller' || user.role == 'admin');
  }

  bool get _isOwner => _canManage;

  bool get _isListingOwner {
    final product = _scopedProduct;
    final user = AppDependencies.sessionManager.currentUser;
    if (product == null || user == null) return false;
    return product.seller.id == user.id;
  }

  Future<void> _addToCart() async {
    final product = _scopedProduct;
    if (product == null) return;
    final selected = _selectionOrError(product);
    if (selected == null) return;
    final success = await AppDependencies.cartController.addItem(
      productId: product.id,
      quantity: 1,
      selectedOptions: selected,
    );
    if (!mounted) return;
    if (!success) {
      AppFeedback.showError(
        context,
        AppDependencies.cartController.errorMessage ?? 'Unable to add to cart.',
      );
      AppDependencies.cartController.clearError();
      return;
    }
    AppFeedback.showSuccess(context, 'Added to cart.');
  }

  void _buyNow() {
    final product = _scopedProduct;
    if (product == null) return;
    final selected = _selectionOrError(product);
    if (selected == null) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => CheckoutScreen(
          mode: CheckoutMode.buyNow,
          checkoutController: AppDependencies.createCheckoutController(),
          productId: product.id,
          productTitle: product.title,
          productImage: product.images.isNotEmpty ? product.images.first : null,
          unitPrice: product.displayPrice,
          quantity: 1,
          maxQuantity: product.hasOptions
              ? product.remainingFor(selected)
              : product.quantity,
          selectedOptions: selected,
        ),
      ),
    );
  }

  Future<void> _messageSeller() async {
    final product = _scopedProduct;
    if (product == null) return;
    final conversation = await AppDependencies.conversationsController.open(
      productId: product.id,
    );
    if (!mounted) return;
    if (conversation == null) {
      AppFeedback.showError(
        context,
        AppDependencies.conversationsController.errorMessage ??
            'Unable to open chat.',
      );
      AppDependencies.conversationsController.clearError();
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ChatThreadScreen(conversationId: conversation.id),
      ),
    );
  }

  Future<void> _reportListing(Product product) async {
    final submitted = await showProductReportDialog(
      context: context,
      productId: product.id,
      reportRepository: AppDependencies.createReportRepository(),
    );
    if (!mounted || !submitted) return;
    AppFeedback.showSuccess(context, 'Report submitted.');
  }

  Future<void> _deleteListing() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete listing'),
        content:
            const Text('This listing will be removed from the marketplace.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Cancel')),
          FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Delete')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    final success =
        await widget.marketplaceController.deleteProduct(widget.productId);
    if (!mounted) return;
    if (!success) {
      AppFeedback.showError(
        context,
        widget.marketplaceController.errorMessage ??
            'Failed to delete listing.',
      );
      return;
    }
    AppFeedback.showSuccess(context, 'Listing deleted.');
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.marketplaceController;
    final product = _scopedProduct;
    final showLoading = _awaitingDetail && product == null;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Product details'),
        actions: [
          IconButton(
            tooltip: 'Cart',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute(
                  builder: (_) => CartScreen(
                    cartController: AppDependencies.cartController,
                  ),
                ),
              );
            },
            icon: const Icon(Icons.shopping_cart_outlined),
          ),
          if (product != null)
            IconButton(
              onPressed: () => _toggleFavorite(product),
              icon: Icon(
                (product.isFavorited ?? false)
                    ? Icons.favorite
                    : Icons.favorite_border,
                color: (product.isFavorited ?? false)
                    ? theme.colorScheme.error
                    : null,
              ),
            ),
          if (product != null &&
              showProductCompareControl(isListingOwner: _isListingOwner))
            IconButton(
              key: const Key('pdp-add-to-compare'),
              tooltip: AppDependencies.compareController.contains(product.id)
                  ? 'In compare'
                  : 'Add to Compare',
              onPressed: AppDependencies.compareController.contains(product.id)
                  ? null
                  : () => _addToCompare(product),
              icon: const Icon(Icons.compare_arrows),
            ),
          if (product != null &&
              showListingWatchControl(
                isAuthenticated:
                    AppDependencies.sessionManager.currentUser != null,
                isListingOwner: product.seller.id ==
                    AppDependencies.sessionManager.currentUser?.id,
              ))
            ProductDetailWatchButton(
              isWatched: product.isWatched ?? false,
              onPressed: () => _toggleWatch(product),
            ),
        ],
      ),
      body: showLoading
          ? const Center(child: CircularProgressIndicator())
          : product == null
              ? const Center(child: Text('Product not found.'))
              : ListView(
                  padding: const EdgeInsets.only(bottom: 24),
                  children: [
                    SizedBox(
                      height: 280,
                      child: product.images.isEmpty
                          ? const ProductNetworkImage(url: null)
                          : PageView.builder(
                              itemCount: product.images.length,
                              itemBuilder: (context, index) {
                                return ProductNetworkImage(
                                    url: product.images[index]);
                              },
                            ),
                    ),
                    Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(product.title,
                              style: theme.textTheme.headlineSmall),
                          const SizedBox(height: 8),
                          if (product.hasLiveFlashDrop) ...[
                            Text(
                              '${product.price.toStringAsFixed(0)} MMK',
                              style: theme.textTheme.titleMedium?.copyWith(
                                decoration: TextDecoration.lineThrough,
                                color: theme.colorScheme.onSurfaceVariant,
                              ),
                            ),
                            Text(
                              '${product.displayPrice.toStringAsFixed(0)} MMK',
                              style: theme.textTheme.titleLarge?.copyWith(
                                color: theme.colorScheme.primary,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            Text(
                              '${product.flashDrop!.discountPercent}% OFF · Flash Drop',
                              style: theme.textTheme.labelLarge?.copyWith(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            _FlashDropCountdown(
                                endsAt: product.flashDrop!.endsAt),
                          ] else
                            Text(
                              '${product.price.toStringAsFixed(0)} MMK',
                              style: theme.textTheme.titleLarge?.copyWith(
                                color: theme.colorScheme.primary,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              Chip(label: Text(product.category)),
                              Chip(
                                  label: Text(
                                      product.condition.replaceAll('_', ' '))),
                              if (product.soldOut)
                                const Chip(label: Text('SOLD OUT')),
                              if (product.city != null &&
                                  product.city!.isNotEmpty)
                                Chip(label: Text(product.city!)),
                            ],
                          ),
                          const SizedBox(height: 16),
                          Text('Description',
                              style: theme.textTheme.titleMedium),
                          const SizedBox(height: 8),
                          Text(product.description),
                          const SizedBox(height: 12),
                          Text(
                            product.soldOut
                                ? 'SOLD OUT · ${product.soldQuantity} sold'
                                : '${product.quantity} available · ${product.soldQuantity} sold',
                            style: theme.textTheme.titleSmall,
                          ),
                          const SizedBox(height: 20),
                          ListTile(
                            contentPadding: EdgeInsets.zero,
                            leading: UserAvatar(
                              name: product.seller.fullName,
                              imageUrl: product.seller.profileImageUrl,
                            ),
                            title: Text(product.seller.fullName),
                            subtitle: Text(
                              product.seller.isVerifiedSeller
                                  ? 'Verified seller'
                                  : 'Seller',
                            ),
                          ),
                          const SizedBox(height: 12),
                          Text(
                            '${product.viewCount} views · ${product.favoritesCount} favorites',
                            style: theme.textTheme.bodySmall,
                          ),
                          if (_isOwner) ...[
                            const SizedBox(height: 20),
                            LoadingButton(
                              label: 'Flash Drop',
                              isLoading: false,
                              onPressed: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => FlashDropPromoteScreen(
                                      productId: product.id,
                                      productTitle: product.title,
                                      originalPrice: product.price,
                                    ),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 12),
                            LoadingButton(
                              label: 'Edit listing',
                              isLoading: false,
                              onPressed: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => CreateEditProductScreen(
                                      marketplaceController: controller,
                                      productId: product.id,
                                    ),
                                  ),
                                );
                              },
                            ),
                            const SizedBox(height: 12),
                            OutlinedButton(
                              onPressed:
                                  controller.isSaving ? null : _deleteListing,
                              child: const Text('Delete listing'),
                            ),
                          ] else ...[
                            const SizedBox(height: 20),
                            if (product.needsVariantSetup)
                              Text(
                                'This listing is not available until the seller sets stock for each option.',
                                style: theme.textTheme.bodyMedium,
                              )
                            else if (product.soldOut)
                              Text(
                                'This product is sold out. The listing remains available for reviews.',
                                style: theme.textTheme.bodyMedium,
                              )
                            else ...[
                              if (product.hasOptions) ...[
                                ProductOptionSelector(
                                  groups: product.optionGroups,
                                  selected: _selected,
                                  product: product,
                                  onSelected: (name, value) {
                                    setState(() => _selected[name] = value);
                                  },
                                ),
                              ],
                              LoadingButton(
                                label: 'Buy now',
                                isLoading: false,
                                onPressed:
                                    _canPurchase(product) ? _buyNow : null,
                              ),
                              const SizedBox(height: 12),
                              LoadingButton(
                                label: 'Add to cart',
                                isLoading:
                                    AppDependencies.cartController.isMutating,
                                onPressed:
                                    _canPurchase(product) ? _addToCart : null,
                              ),
                            ],
                            const SizedBox(height: 12),
                            OutlinedButton(
                              onPressed: _messageSeller,
                              child: const Text('Message seller'),
                            ),
                            if (showProductReportControl(
                              isAuthenticated: AppDependencies
                                      .sessionManager.currentUser !=
                                  null,
                              isListingOwner: _isListingOwner,
                            )) ...[
                              const SizedBox(height: 12),
                              OutlinedButton(
                                key: const Key('pdp-report-listing'),
                                onPressed: () => _reportListing(product),
                                child: const Text('Report listing'),
                              ),
                            ],
                          ],
                          const SizedBox(height: 24),
                          ProductReviewsSection(productId: product.id),
                          if (_similar.isNotEmpty)
                            PdpAlternativesSection(
                              key: const Key('pdp-similar-section'),
                              title: 'Similar products',
                              products: _similar,
                              onOpenProduct: _openStackedProduct,
                              onAddToCompare: _addToCompare,
                              compareContains:
                                  AppDependencies.compareController.contains,
                            ),
                          if (_nearby.isNotEmpty)
                            PdpAlternativesSection(
                              key: const Key('pdp-nearby-section'),
                              title: 'Nearby products',
                              products: _nearby,
                              onOpenProduct: _openStackedProduct,
                              onAddToCompare: _addToCompare,
                              compareContains:
                                  AppDependencies.compareController.contains,
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
      bottomNavigationBar: AppDependencies.compareController.hasSelection
          ? CompareTray(
              controller: AppDependencies.compareController,
              onOpenCompare: _openCompare,
            )
          : null,
    );
  }
}

class _FlashDropCountdown extends StatefulWidget {
  const _FlashDropCountdown({required this.endsAt});

  final DateTime endsAt;

  @override
  State<_FlashDropCountdown> createState() => _FlashDropCountdownState();
}

class _FlashDropCountdownState extends State<_FlashDropCountdown> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final remaining = widget.endsAt.difference(DateTime.now());
    if (remaining.isNegative) {
      return const Text('Flash Drop ended');
    }
    final hh = remaining.inHours.toString().padLeft(2, '0');
    final mm = remaining.inMinutes.remainder(60).toString().padLeft(2, '0');
    final ss = remaining.inSeconds.remainder(60).toString().padLeft(2, '0');
    return Text('$hh:$mm:$ss remaining');
  }
}
