import 'package:flutter/material.dart';

import '../../../../core/utils/popularity.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../home/presentation/screens/home_shell_screen.dart';
import '../../../marketplace/presentation/controllers/marketplace_controller.dart';
import '../../../marketplace/presentation/screens/product_detail_screen.dart';
import '../../../marketplace/presentation/widgets/product_card.dart';
import '../../../marketplace/presentation/widgets/recommended_for_you_section.dart';
import '../controllers/favorites_controller.dart';

class FavoritesScreen extends StatefulWidget {
  const FavoritesScreen({
    super.key,
    required this.favoritesController,
    required this.marketplaceController,
  });

  final FavoritesController favoritesController;
  final MarketplaceController marketplaceController;

  @override
  State<FavoritesScreen> createState() => _FavoritesScreenState();
}

class _FavoritesScreenState extends State<FavoritesScreen> {
  final _scrollController = ScrollController();
  bool _initialLoadRequested = false;

  @override
  void initState() {
    super.initState();
    widget.favoritesController.addListener(_onUpdate);
    _scrollController.addListener(_onScroll);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!ActiveTabScope.of(context) || _initialLoadRequested) return;
    _initialLoadRequested = true;
    widget.favoritesController.loadFavorites(refresh: true);
  }

  @override
  void dispose() {
    widget.favoritesController.removeListener(_onUpdate);
    _scrollController.dispose();
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    final error = widget.favoritesController.errorMessage;
    if (error != null) {
      AppFeedback.showError(context, error);
      widget.favoritesController.clearError();
    }
    setState(() {});
  }

  void _onScroll() {
    if (!_scrollController.hasClients) return;
    if (_scrollController.position.pixels >=
        _scrollController.position.maxScrollExtent - 240) {
      widget.favoritesController.loadMore();
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.favoritesController;

    return Scaffold(
      appBar: AppBar(title: const Text('Favorites')),
      body: RefreshIndicator(
        onRefresh: () async {
          await Future.wait([
            controller.loadFavorites(refresh: true),
            widget.marketplaceController.loadActiveFlashDrops(),
          ]);
        },
        child: controller.isLoading && controller.favorites.isEmpty
            ? const Center(child: CircularProgressIndicator())
            : CustomScrollView(
                controller: _scrollController,
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [
                  if (controller.favorites.isEmpty)
                    const SliverToBoxAdapter(
                      child: Padding(
                        padding: EdgeInsets.fromLTRB(16, 80, 16, 16),
                        child: Center(child: Text('No favorites yet.')),
                      ),
                    )
                  else
                    SliverPadding(
                      padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
                      sliver: SliverGrid(
                        gridDelegate:
                            const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 2,
                          mainAxisSpacing: 12,
                          crossAxisSpacing: 12,
                          childAspectRatio: 0.68,
                        ),
                        delegate: SliverChildBuilderDelegate(
                          (context, index) {
                            final product = controller.favorites[index];
                            return ProductCard(
                              product: product.copyWith(isFavorited: true),
                              onTap: () {
                                if (!isMongoObjectId(product.id)) return;
                                Navigator.of(context).push(
                                  MaterialPageRoute(
                                    builder: (_) => ProductDetailScreen(
                                      productId: product.id,
                                      marketplaceController:
                                          widget.marketplaceController,
                                    ),
                                  ),
                                );
                              },
                              onFavoriteToggle: () async {
                                await controller.removeFavorite(product.id);
                                widget.marketplaceController
                                    .applyFavoriteState(product.id, false);
                              },
                            );
                          },
                          childCount: controller.favorites.length,
                        ),
                      ),
                    ),
                  if (controller.isLoadingMore)
                    const SliverToBoxAdapter(
                      child: Padding(
                        padding: EdgeInsets.symmetric(vertical: 16),
                        child: Center(child: CircularProgressIndicator()),
                      ),
                    ),
                  if (ActiveTabScope.of(context))
                    SliverToBoxAdapter(
                      child: RecommendedForYouSection(
                        marketplaceController: widget.marketplaceController,
                      ),
                    ),
                  const SliverToBoxAdapter(child: SizedBox(height: 24)),
                ],
              ),
      ),
    );
  }
}
