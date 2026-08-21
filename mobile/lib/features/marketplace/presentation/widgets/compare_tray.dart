import 'package:flutter/material.dart';

import '../controllers/compare_controller.dart';

class CompareTray extends StatelessWidget {
  const CompareTray({
    super.key,
    required this.controller,
    required this.onOpenCompare,
  });

  final CompareController controller;
  final VoidCallback onOpenCompare;

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        if (!controller.hasSelection) return const SizedBox.shrink();
        final theme = Theme.of(context);
        return Material(
          key: const Key('compare-tray'),
          elevation: 8,
          color: theme.colorScheme.surface,
          child: SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '${controller.count} selected',
                      style: theme.textTheme.titleSmall,
                    ),
                  ),
                  TextButton(
                    onPressed: controller.count == 0 ? null : controller.clear,
                    child: const Text('Clear'),
                  ),
                  FilledButton(
                    key: const Key('compare-open-button'),
                    style: FilledButton.styleFrom(
                      // App theme uses Size.fromHeight(48) = infinite width.
                      // That is valid in a Column, but crashes this Row.
                      minimumSize: const Size(0, 48),
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: controller.canCompare ? onOpenCompare : null,
                    child: Text('Compare (${controller.count})'),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    );
  }
}
