import 'package:flutter/material.dart';

import '../../domain/entities/product.dart';

class ProductOptionSelector extends StatelessWidget {
  const ProductOptionSelector({
    super.key,
    required this.groups,
    required this.selected,
    required this.onSelected,
    this.product,
  });

  final List<ProductOptionGroup> groups;
  final Map<String, String> selected;
  final void Function(String name, String value) onSelected;
  final Product? product;

  bool get isComplete =>
      groups.isNotEmpty &&
      groups.every((group) => (selected[group.name] ?? '').isNotEmpty);

  List<SelectedProductOption> get currentSelection => groups
      .where((group) => (selected[group.name] ?? '').isNotEmpty)
      .map(
        (group) => SelectedProductOption(
          name: group.name,
          value: selected[group.name]!,
        ),
      )
      .toList();

  bool get _selectionSoldOut =>
      isComplete && (product?.remainingFor(currentSelection) ?? 0) <= 0;

  String _selectionStockLabel() {
    final label = 'Selected: ${formatSelectedOptions(currentSelection)}';
    if (!isComplete || product == null) return label;
    final remaining = product!.remainingFor(currentSelection);
    if (remaining <= 0) return '$label · SOLD OUT';
    return '$label · Only $remaining left';
  }

  @override
  Widget build(BuildContext context) {
    if (groups.isEmpty) {
      return const SizedBox.shrink();
    }
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Select options', style: theme.textTheme.titleMedium),
        const SizedBox(height: 8),
        ...groups.map((group) {
          return Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(group.name, style: theme.textTheme.titleSmall),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: group.values.map((value) {
                    final isSelected = selected[group.name] == value;
                    return ChoiceChip(
                      label: Text(value),
                      selected: isSelected,
                      onSelected: (_) => onSelected(group.name, value),
                    );
                  }).toList(),
                ),
              ],
            ),
          );
        }),
        if (currentSelection.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              _selectionStockLabel(),
              style: theme.textTheme.bodySmall?.copyWith(
                color: _selectionSoldOut ? theme.colorScheme.error : null,
              ),
            ),
          ),
        if (!isComplete)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Text(
              'Select a value for every option before buying.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: theme.colorScheme.error,
              ),
            ),
          ),
      ],
    );
  }
}
