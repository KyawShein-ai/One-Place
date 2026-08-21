import 'package:flutter/material.dart';

import '../../../../core/utils/popularity.dart';
import '../../domain/entities/flash_drop_promo.dart';
import '../controllers/marketplace_controller.dart';
import '../screens/product_detail_screen.dart';
import 'flash_drop_strip.dart';

/// Compact live Flash Drop recommendations. Does not mutate Alerts or Favorites.
class RecommendedForYouSection extends StatefulWidget {
  const RecommendedForYouSection({
    super.key,
    required this.marketplaceController,
    this.limit = 8,
  });

  final MarketplaceController marketplaceController;
  final int limit;

  @override
  State<RecommendedForYouSection> createState() =>
      _RecommendedForYouSectionState();
}

class _RecommendedForYouSectionState extends State<RecommendedForYouSection> {
  String _signature = '';

  @override
  void initState() {
    super.initState();
    widget.marketplaceController.addListener(_onUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      widget.marketplaceController.ensureActiveFlashDropsLoaded();
    });
  }

  @override
  void dispose() {
    widget.marketplaceController.removeListener(_onUpdate);
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    final next = _itemsSignature(_visibleItems());
    if (next == _signature) return;
    setState(() => _signature = next);
  }

  List<FlashDropPromo> _visibleItems() {
    return widget.marketplaceController.activeFlashDrops
        .where((item) => item.isLive && isMongoObjectId(item.productId))
        .take(widget.limit)
        .toList(growable: false);
  }

  String _itemsSignature(List<FlashDropPromo> items) {
    if (items.isEmpty) return '';
    return items.map((item) => item.id).join(',');
  }

  void _openProduct(FlashDropPromo item) {
    if (!isMongoObjectId(item.productId)) return;
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => ProductDetailScreen(
          productId: item.productId,
          marketplaceController: widget.marketplaceController,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final items = _visibleItems();
    _signature = _itemsSignature(items);
    if (items.isEmpty) return const SizedBox.shrink();

    return FlashDropStrip(
      items: items,
      title: 'Recommended For You',
      showLiveBadge: false,
      onTap: _openProduct,
    );
  }
}
