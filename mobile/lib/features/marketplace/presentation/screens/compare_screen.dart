import 'package:flutter/material.dart';

import '../../../../core/utils/format_money.dart';
import '../../domain/entities/product.dart';
import '../controllers/compare_controller.dart';
import '../controllers/marketplace_controller.dart';
import 'product_detail_screen.dart';

class CompareScreen extends StatelessWidget {
  const CompareScreen({
    super.key,
    required this.compareController,
    required this.marketplaceController,
  });

  final CompareController compareController;
  final MarketplaceController marketplaceController;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: compareController,
      builder: (context, _) {
        final products = compareController.products;
        return Scaffold(
          appBar: AppBar(
            title: const Text('Compare'),
          ),
          body: products.length < 2
              ? const Center(child: Text('Select at least 2 products to compare.'))
              : ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        for (final product in products)
                          Expanded(
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 4),
                              child: InkWell(
                                key: Key('compare-product-${product.id}'),
                                onTap: () {
                                  Navigator.of(context).push(
                                    MaterialPageRoute(
                                      builder: (_) => ProductDetailScreen(
                                        productId: product.id,
                                        marketplaceController:
                                            marketplaceController,
                                      ),
                                    ),
                                  );
                                },
                                child: Text(
                                  product.title,
                                  maxLines: 3,
                                  overflow: TextOverflow.ellipsis,
                                  style: Theme.of(context)
                                      .textTheme
                                      .titleSmall
                                      ?.copyWith(fontWeight: FontWeight.w700),
                                ),
                              ),
                            ),
                          ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    _CompareRow(
                      label: 'Price',
                      values: products
                          .map((product) => formatMoney(product.price))
                          .toList(),
                    ),
                    _CompareRow(
                      label: 'Display price',
                      values: products
                          .map((product) => formatMoney(product.displayPrice))
                          .toList(),
                    ),
                    _CompareRow(
                      label: 'Flash Drop',
                      values: products.map(_flashLabel).toList(),
                    ),
                    _CompareRow(
                      label: 'Category',
                      values: products.map((product) => product.category).toList(),
                    ),
                    _CompareRow(
                      label: 'Condition',
                      values: products.map((product) => product.condition).toList(),
                    ),
                    _CompareRow(
                      label: 'City',
                      values: products
                          .map((product) => product.city?.isNotEmpty == true
                              ? product.city!
                              : '—')
                          .toList(),
                    ),
                    _CompareRow(
                      label: 'Seller',
                      values: products
                          .map((product) => product.seller.fullName)
                          .toList(),
                    ),
                    _CompareRow(
                      label: 'Verified seller',
                      values: products
                          .map((product) =>
                              product.seller.isVerifiedSeller ? 'Yes' : 'No')
                          .toList(),
                    ),
                    _CompareRow(
                      label: 'Availability',
                      values: products.map(_availabilityLabel).toList(),
                    ),
                    _CompareRow(
                      label: 'Status',
                      values: products.map((product) => product.status).toList(),
                    ),
                    _CompareRow(
                      label: 'Quantity',
                      values: products
                          .map((product) => product.quantity.toString())
                          .toList(),
                    ),
                    _CompareRow(
                      label: 'Options',
                      values: products
                          .map((product) => product.hasOptions ? 'Yes' : 'No')
                          .toList(),
                    ),
                  ],
                ),
        );
      },
    );
  }

  static String _flashLabel(Product product) {
    if (!product.hasLiveFlashDrop || product.flashDrop == null) return 'None';
    final flash = product.flashDrop!;
    return '${flash.discountPercent}% · ${formatMoney(flash.flashPrice)}';
  }

  static String _availabilityLabel(Product product) {
    if (product.soldOut) return 'Sold out';
    return 'Available';
  }
}

class _CompareRow extends StatelessWidget {
  const _CompareRow({required this.label, required this.values});

  final String label;
  final List<String> values;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: theme.textTheme.labelLarge?.copyWith(
              color: theme.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 6),
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final value in values)
                Expanded(
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    child: Text(value, style: theme.textTheme.bodyMedium),
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}
