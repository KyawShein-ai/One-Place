import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../alerts/presentation/screens/alerts_screen.dart';
import '../../../cart/presentation/screens/cart_screen.dart';
import '../../../notifications/presentation/screens/notification_inbox_screen.dart';
import '../../../notifications/presentation/widgets/notification_bell_button.dart';
import '../../../home/presentation/screens/home_shell_screen.dart';
import '../../domain/entities/product_filter.dart';
import '../controllers/marketplace_controller.dart';
import '../widgets/flash_drop_strip.dart';
import '../widgets/product_card.dart';
import 'create_edit_product_screen.dart';
import 'my_listings_screen.dart';
import 'product_detail_screen.dart';

class MarketplaceScreen extends StatefulWidget {
  const MarketplaceScreen({
    super.key,
    required this.marketplaceController,
  });

  final MarketplaceController marketplaceController;

  @override
  State<MarketplaceScreen> createState() => _MarketplaceScreenState();
}

class _MarketplaceScreenState extends State<MarketplaceScreen> {
  final _searchController = TextEditingController();
  final _scrollController = ScrollController();

  @override
  void initState() {
    super.initState();
    widget.marketplaceController.addListener(_onControllerUpdate);
    AppDependencies.cartController.addListener(_onControllerUpdate);
    AppDependencies.notificationInboxController.addListener(_onControllerUpdate);
    _scrollController.addListener(_onScroll);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.marketplaceController.initialize();
      AppDependencies.cartController.loadCart(silent: true);
      AppDependencies.notificationInboxController.refresh();
    });
  }

  @override
  void dispose() {
    widget.marketplaceController.removeListener(_onControllerUpdate);
    AppDependencies.cartController.removeListener(_onControllerUpdate);
    AppDependencies.notificationInboxController.removeListener(_onControllerUpdate);
    _scrollController.dispose();
    _searchController.dispose();
    super.dispose();
  }

  void _onControllerUpdate() {
    if (!mounted) return;
    setState(() {});
    final isVisible = ActiveTabScope.of(context) &&
        (ModalRoute.of(context)?.isCurrent ?? true);
    if (!isVisible) return;
    final error = widget.marketplaceController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.marketplaceController.clearError();
    }
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 240) {
      widget.marketplaceController.loadMoreProducts();
    }
  }

  Future<void> _openFilters() async {
    final controller = widget.marketplaceController;
    final cityController =
        TextEditingController(text: controller.filter.city ?? '');
    final minController = TextEditingController(
      text: controller.filter.minPrice?.toStringAsFixed(0) ?? '',
    );
    final maxController = TextEditingController(
      text: controller.filter.maxPrice?.toStringAsFixed(0) ?? '',
    );
    String? condition = controller.filter.condition;
    String sortBy = controller.filter.sortBy;
    String sortOrder = controller.filter.sortOrder;

    final applied = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setModalState) {
            return Padding(
              padding: EdgeInsets.only(
                left: 20,
                right: 20,
                top: 8,
                bottom: MediaQuery.viewInsetsOf(context).bottom + 20,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text('Filters',
                      style: Theme.of(context).textTheme.titleLarge),
                  const SizedBox(height: 16),
                  TextField(
                    controller: cityController,
                    decoration: const InputDecoration(labelText: 'City'),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: minController,
                          keyboardType: TextInputType.number,
                          decoration:
                              const InputDecoration(labelText: 'Min price'),
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: TextField(
                          controller: maxController,
                          keyboardType: TextInputType.number,
                          decoration:
                              const InputDecoration(labelText: 'Max price'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String?>(
                    initialValue: condition,
                    decoration: const InputDecoration(labelText: 'Condition'),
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
                  const SizedBox(height: 12),
                  DropdownButtonFormField<String>(
                    initialValue: '$sortBy|$sortOrder',
                    decoration: const InputDecoration(labelText: 'Sort'),
                    items: const [
                      DropdownMenuItem(
                          value: 'createdAt|desc', child: Text('Newest')),
                      DropdownMenuItem(
                          value: 'createdAt|asc', child: Text('Oldest')),
                      DropdownMenuItem(
                          value: 'price|asc',
                          child: Text('Price: low to high')),
                      DropdownMenuItem(
                          value: 'price|desc',
                          child: Text('Price: high to low')),
                    ],
                    onChanged: (value) {
                      if (value == null) return;
                      final parts = value.split('|');
                      setModalState(() {
                        sortBy = parts[0];
                        sortOrder = parts[1];
                      });
                    },
                  ),
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: () => Navigator.pop(context, true),
                    child: const Text('Apply filters'),
                  ),
                ],
              ),
            );
          },
        );
      },
    );

    if (applied == true && mounted) {
      await controller.applyFilter(
        ProductFilter(
          search: controller.filter.search,
          category: controller.filter.category,
          city: cityController.text.trim().isEmpty
              ? null
              : cityController.text.trim(),
          minPrice: double.tryParse(minController.text.trim()),
          maxPrice: double.tryParse(maxController.text.trim()),
          condition: condition,
          sortBy: sortBy,
          sortOrder: sortOrder,
        ),
      );
    }

    cityController.dispose();
    minController.dispose();
    maxController.dispose();
  }

  bool get _isSeller {
    final user = AppDependencies.sessionManager.currentUser;
    return user != null && (user.role == 'seller' || user.role == 'admin');
  }

  void _openInbox() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => NotificationInboxScreen(
          inboxController: AppDependencies.notificationInboxController,
          marketplaceController: widget.marketplaceController,
          alertsScreenBuilder: (_) => AlertsScreen(
            alertsController: AppDependencies.alertsController,
            marketplaceController: widget.marketplaceController,
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.marketplaceController;
    final unreadCount =
        AppDependencies.notificationInboxController.unreadCount;

    return Scaffold(
      appBar: AppBar(
        title: const Text('One Place'),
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
            icon: Badge(
              isLabelVisible: AppDependencies.cartController.cart.itemCount > 0,
              label: Text(
                '${AppDependencies.cartController.cart.itemCount}',
              ),
              child: const Icon(Icons.shopping_cart_outlined),
            ),
          ),
          NotificationBellButton(
            unreadCount: unreadCount,
            onPressed: _openInbox,
          ),
          if (_isSeller) ...[
            IconButton(
              tooltip: 'My listings',
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => MyListingsScreen(
                      marketplaceController: controller,
                    ),
                  ),
                );
              },
              icon: const Icon(Icons.inventory_2_outlined),
            ),
            IconButton(
              tooltip: 'Sell item',
              onPressed: () {
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => CreateEditProductScreen(
                      marketplaceController: controller,
                    ),
                  ),
                );
              },
              icon: const Icon(Icons.add_box_outlined),
            ),
          ],
        ],
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: TextField(
              controller: _searchController,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: 'Search products',
                prefixIcon: const Icon(Icons.search),
                suffixIcon: _searchController.text.isEmpty
                    ? null
                    : IconButton(
                        onPressed: () {
                          _searchController.clear();
                          controller.searchProducts('');
                          setState(() {});
                        },
                        icon: const Icon(Icons.clear),
                      ),
              ),
              onChanged: (_) => setState(() {}),
              onSubmitted: controller.searchProducts,
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 0, 4, 0),
            child: Row(
              children: [
                Expanded(
                  child: SizedBox(
                    height: 44,
                    child: ListView.separated(
                      padding: const EdgeInsets.only(left: 8, right: 8),
                      scrollDirection: Axis.horizontal,
                      itemCount: controller.categories.length + 1,
                      separatorBuilder: (_, __) => const SizedBox(width: 8),
                      itemBuilder: (context, index) {
                        if (index == 0) {
                          final selected = controller.filter.category == null;
                          return ChoiceChip(
                            label: const Text('All'),
                            selected: selected,
                            onSelected: (_) {
                              controller.applyFilter(
                                ProductFilter(
                                  search: controller.filter.search,
                                  city: controller.filter.city,
                                  minPrice: controller.filter.minPrice,
                                  maxPrice: controller.filter.maxPrice,
                                  condition: controller.filter.condition,
                                  sortBy: controller.filter.sortBy,
                                  sortOrder: controller.filter.sortOrder,
                                ),
                              );
                            },
                          );
                        }

                        final category = controller.categories[index - 1];
                        final selected =
                            controller.filter.category == category.slug;
                        return ChoiceChip(
                          label: Text(category.name),
                          selected: selected,
                          onSelected: (_) {
                            controller.applyFilter(
                              ProductFilter(
                                search: controller.filter.search,
                                category: category.slug,
                                city: controller.filter.city,
                                minPrice: controller.filter.minPrice,
                                maxPrice: controller.filter.maxPrice,
                                condition: controller.filter.condition,
                                sortBy: controller.filter.sortBy,
                                sortOrder: controller.filter.sortOrder,
                              ),
                            );
                          },
                        );
                      },
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Filters',
                  onPressed: _openFilters,
                  icon: Badge(
                    isLabelVisible: controller.filter.hasAdvancedFilters,
                    smallSize: 8,
                    child: const Icon(Icons.tune),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 8),
          if (controller.activeFlashDrops.isNotEmpty)
            FlashDropStrip(
              items: controller.activeFlashDrops,
              onTap: (item) {
                if (item.productId.isEmpty) return;
                Navigator.of(context).push(
                  MaterialPageRoute(
                    builder: (_) => ProductDetailScreen(
                      productId: item.productId,
                      marketplaceController: controller,
                    ),
                  ),
                );
              },
            ),
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async {
                await Future.wait([
                  controller.loadProducts(refresh: true),
                  controller.loadActiveFlashDrops(),
                ]);
              },
              child: controller.isLoading && controller.products.isEmpty
                  ? const Center(child: CircularProgressIndicator())
                  : controller.products.isEmpty
                      ? ListView(
                          physics: const AlwaysScrollableScrollPhysics(),
                          children: const [
                            SizedBox(height: 120),
                            Center(child: Text('No products found.')),
                          ],
                        )
                      : GridView.builder(
                          controller: _scrollController,
                          padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
                          gridDelegate:
                              const SliverGridDelegateWithFixedCrossAxisCount(
                            crossAxisCount: 2,
                            mainAxisSpacing: 12,
                            crossAxisSpacing: 12,
                            childAspectRatio: 0.68,
                          ),
                          itemCount: controller.products.length +
                              (controller.isLoadingMore ? 1 : 0),
                          itemBuilder: (context, index) {
                            if (index >= controller.products.length) {
                              return const Center(
                                  child: CircularProgressIndicator());
                            }
                            final product = controller.products[index];
                            return ProductCard(
                              product: product,
                              onTap: () {
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => ProductDetailScreen(
                                      productId: product.id,
                                      marketplaceController: controller,
                                    ),
                                  ),
                                );
                              },
                              onFavoriteToggle: () =>
                                  controller.toggleFavorite(product.id),
                            );
                          },
                        ),
            ),
          ),
        ],
      ),
    );
  }
}
