import 'package:flutter/material.dart';

import '../../domain/entities/product.dart';

class ProductOptionDraft {
  ProductOptionDraft({this.name = '', List<String>? values})
      : values = List<String>.from(values ?? const []);

  String name;
  final List<String> values;

  Map<String, dynamic> toJson() => {
        'name': name.trim(),
        'values': values
            .map((value) => value.trim())
            .where((value) => value.isNotEmpty)
            .toList(),
      };
}

class ProductOptionBuilder extends StatelessWidget {
  const ProductOptionBuilder({
    super.key,
    required this.groups,
    required this.onChanged,
    this.enabled = true,
  });

  final List<ProductOptionDraft> groups;
  final VoidCallback onChanged;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Product options / variants', style: theme.textTheme.titleMedium),
        const SizedBox(height: 4),
        Text(
          'Optional. Add seller-defined groups such as Color, Size, or Type. Leave empty if this listing has no variants.',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: 12),
        ...groups.asMap().entries.map((entry) {
          final index = entry.key;
          final group = entry.value;
          return Card(
            margin: const EdgeInsets.only(bottom: 12),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: TextFormField(
                          initialValue: group.name,
                          enabled: enabled,
                          decoration: const InputDecoration(
                            labelText: 'Option name',
                            hintText: 'Color, Size, Type…',
                          ),
                          onChanged: (value) {
                            group.name = value;
                            onChanged();
                          },
                        ),
                      ),
                      IconButton(
                        tooltip: 'Remove option',
                        onPressed: enabled
                            ? () {
                                groups.removeAt(index);
                                onChanged();
                              }
                            : null,
                        icon: const Icon(Icons.close),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      ...group.values.asMap().entries.map((valueEntry) {
                        return InputChip(
                          label: Text(valueEntry.value),
                          onDeleted: enabled
                              ? () {
                                  group.values.removeAt(valueEntry.key);
                                  onChanged();
                                }
                              : null,
                        );
                      }),
                      ActionChip(
                        label: const Text('+ Add value'),
                        onPressed:
                            enabled ? () => _addValue(context, group) : null,
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        }),
        OutlinedButton.icon(
          onPressed: enabled
              ? () {
                  groups.add(ProductOptionDraft());
                  onChanged();
                }
              : null,
          icon: const Icon(Icons.add),
          label: const Text('Add option'),
        ),
      ],
    );
  }

  Future<void> _addValue(BuildContext context, ProductOptionDraft group) async {
    final controller = TextEditingController();
    final value = await showDialog<String>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          title: Text(group.name.trim().isEmpty
              ? 'Add value'
              : 'Add ${group.name.trim()} value'),
          content: TextField(
            controller: controller,
            autofocus: true,
            decoration: const InputDecoration(
              hintText: 'Black, 128GB, Serum 30ml…',
            ),
            onSubmitted: (text) => Navigator.of(dialogContext).pop(text),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(),
              child: const Text('Cancel'),
            ),
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(controller.text),
              child: const Text('Add'),
            ),
          ],
        );
      },
    );
    final trimmed = value?.trim() ?? '';
    if (trimmed.isEmpty) return;
    if (group.values
        .any((item) => item.toLowerCase() == trimmed.toLowerCase())) {
      return;
    }
    group.values.add(trimmed);
    onChanged();
  }
}

List<ProductOptionDraft> draftsFromProduct(List<ProductOptionGroup> groups) {
  return groups
      .map(
          (group) => ProductOptionDraft(name: group.name, values: group.values))
      .toList();
}
