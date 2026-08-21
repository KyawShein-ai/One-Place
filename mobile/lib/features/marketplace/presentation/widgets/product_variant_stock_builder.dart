import 'package:flutter/material.dart';

import '../../domain/entities/product.dart';
import 'product_option_builder.dart';

class ProductVariantStockBuilder extends StatelessWidget {
  const ProductVariantStockBuilder({
    super.key,
    required this.groups,
    required this.quantities,
    required this.onChanged,
    this.enabled = true,
    this.existingVariants = const [],
  });

  final List<ProductOptionDraft> groups;
  final Map<String, TextEditingController> quantities;
  final VoidCallback onChanged;
  final bool enabled;
  final List<ProductVariant> existingVariants;

  static const maxVariants = 48;

  static List<ProductOptionGroup> readyGroups(List<ProductOptionDraft> groups) {
    return groups
        .map(
          (group) => ProductOptionGroup(
            name: group.name.trim(),
            values: group.values
                .map((value) => value.trim())
                .where((value) => value.isNotEmpty)
                .toList(),
          ),
        )
        .where((group) => group.name.isNotEmpty && group.values.isNotEmpty)
        .toList();
  }

  static String comboKey(List<SelectedProductOption> options) {
    return formatSelectedOptions(options);
  }

  static void syncControllers({
    required List<ProductOptionDraft> groups,
    required Map<String, TextEditingController> quantities,
    List<ProductVariant> existingVariants = const [],
  }) {
    final combos = generateOptionCombinations(readyGroups(groups));
    final keep = <String>{};
    for (final combo in combos) {
      final key = comboKey(combo);
      keep.add(key);
      quantities.putIfAbsent(key, () {
        final existing = existingVariants.cast<ProductVariant?>().firstWhere(
              (variant) =>
                  variant != null && comboKey(variant.selectedOptions) == key,
              orElse: () => null,
            );
        return TextEditingController(
          text: existing == null ? '' : existing.quantity.toString(),
        );
      });
    }
    final stale = quantities.keys.where((key) => !keep.contains(key)).toList();
    for (final key in stale) {
      quantities.remove(key)?.dispose();
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final ready = readyGroups(groups);
    if (ready.isEmpty) {
      return const SizedBox.shrink();
    }
    final combos = generateOptionCombinations(ready);
    if (combos.length > maxVariants) {
      return Text(
        'Too many combinations (${combos.length}). Use at most $maxVariants variants.',
        style: theme.textTheme.bodySmall?.copyWith(
          color: theme.colorScheme.error,
        ),
      );
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Variant stock', style: theme.textTheme.titleMedium),
        const SizedBox(height: 4),
        Text(
          'Set remaining stock for every combination. Sold counts are kept by the server.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 12),
        ...combos.map((combo) {
          final key = comboKey(combo);
          final controller = quantities.putIfAbsent(
            key,
            () => TextEditingController(),
          );
          final existing = existingVariants.cast<ProductVariant?>().firstWhere(
                (variant) =>
                    variant != null && comboKey(variant.selectedOptions) == key,
                orElse: () => null,
              );
          return Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Row(
              children: [
                Expanded(
                  child: Text(combinationLabel(combo)),
                ),
                SizedBox(
                  width: 96,
                  child: TextFormField(
                    controller: controller,
                    enabled: enabled,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'Stock',
                      isDense: true,
                    ),
                    onChanged: (_) => onChanged(),
                    validator: (value) {
                      final parsed = int.tryParse(value?.trim() ?? '');
                      if (parsed == null) return 'Required';
                      if (parsed < 0) return 'Min 0';
                      if (parsed > 9999) return 'Too large';
                      return null;
                    },
                  ),
                ),
                if (existing != null && existing.soldQuantity > 0) ...[
                  const SizedBox(width: 8),
                  Text(
                    'Sold ${existing.soldQuantity}',
                    style: theme.textTheme.bodySmall,
                  ),
                ],
              ],
            ),
          );
        }),
      ],
    );
  }
}
