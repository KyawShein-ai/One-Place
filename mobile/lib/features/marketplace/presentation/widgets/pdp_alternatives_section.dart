import 'package:flutter/material.dart';

import '../../domain/entities/product.dart';
import 'product_card.dart';

class PdpAlternativesSection extends StatelessWidget {
  const PdpAlternativesSection({
    super.key,
    required this.title,
    required this.products,
    required this.onOpenProduct,
    this.onAddToCompare,
    this.compareContains,
  });

  final String title;
  final List<Product> products;
  final ValueChanged<String> onOpenProduct;
  final ValueChanged<Product>? onAddToCompare;
  final bool Function(String productId)? compareContains;

  @override
  Widget build(BuildContext context) {
    if (products.isEmpty) return const SizedBox.shrink();
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(right: 20, bottom: 12),
            child: Text(title, style: theme.textTheme.titleMedium),
          ),
          SizedBox(
            height: onAddToCompare == null ? 236 : 284,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.only(right: 20),
              itemCount: products.length,
              separatorBuilder: (_, __) => const SizedBox(width: 12),
              itemBuilder: (context, index) {
                final product = products[index];
                final inCompare = compareContains?.call(product.id) ?? false;
                return SizedBox(
                  width: 168,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      SizedBox(
                        height: 220,
                        child: ProductCard(
                          product: product,
                          onTap: () => onOpenProduct(product.id),
                        ),
                      ),
                      if (onAddToCompare != null)
                        TextButton(
                          key: Key('alternatives-add-to-compare-${product.id}'),
                          onPressed: inCompare
                              ? null
                              : () => onAddToCompare!(product),
                          child: Text(
                            inCompare ? 'In compare' : 'Add to Compare',
                          ),
                        ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}
