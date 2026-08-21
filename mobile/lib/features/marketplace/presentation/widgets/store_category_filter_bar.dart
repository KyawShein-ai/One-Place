import 'package:flutter/material.dart';

import '../../domain/entities/category.dart';

class StoreCategoryFilterBar extends StatelessWidget {
  const StoreCategoryFilterBar({
    super.key,
    required this.categories,
    required this.selectedCategory,
    required this.filterActive,
    required this.onCategorySelected,
    required this.onFilterTap,
    this.showAllChip = true,
  });

  final List<Category> categories;
  final String? selectedCategory;
  final bool filterActive;
  final ValueChanged<String?> onCategorySelected;
  final VoidCallback onFilterTap;
  final bool showAllChip;

  @override
  Widget build(BuildContext context) {
    final itemCount = categories.length + (showAllChip ? 1 : 0);
    return SizedBox(
      height: 48,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(8, 4, 4, 4),
        child: Row(
          children: [
            Expanded(
              child: ListView.separated(
                padding: const EdgeInsets.only(left: 8, right: 4),
                scrollDirection: Axis.horizontal,
                itemCount: itemCount,
                separatorBuilder: (_, __) => const SizedBox(width: 6),
                itemBuilder: (context, index) {
                  if (showAllChip && index == 0) {
                    return ChoiceChip(
                      label: const Text('All'),
                      visualDensity: VisualDensity.compact,
                      selected: selectedCategory == null,
                      onSelected: (_) => onCategorySelected(null),
                    );
                  }
                  final category = categories[showAllChip ? index - 1 : index];
                  return ChoiceChip(
                    label: Text(category.name),
                    visualDensity: VisualDensity.compact,
                    selected: selectedCategory == category.slug,
                    onSelected: (_) => onCategorySelected(category.slug),
                  );
                },
              ),
            ),
            IconButton(
              tooltip: 'Filters',
              visualDensity: VisualDensity.compact,
              onPressed: onFilterTap,
              icon: Badge(
                isLabelVisible: filterActive,
                smallSize: 8,
                child: const Icon(Icons.tune, size: 20),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
