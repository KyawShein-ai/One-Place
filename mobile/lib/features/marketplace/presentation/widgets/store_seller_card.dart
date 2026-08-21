import 'package:flutter/material.dart';

import '../../../../core/utils/popularity.dart';
import '../../domain/entities/business_store.dart';
import 'product_network_image.dart';

class StoreSellerCard extends StatelessWidget {
  const StoreSellerCard({
    super.key,
    required this.store,
    required this.onViewProducts,
    required this.onDirections,
    this.onTap,
    this.selected = false,
    this.compact = false,
  });

  final BusinessStore store;
  final VoidCallback onViewProducts;
  final VoidCallback onDirections;
  final VoidCallback? onTap;
  final bool selected;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final imageSize = compact ? 52.0 : 56.0;
    final address = store.address.isNotEmpty
        ? store.address
        : (store.city?.isNotEmpty == true
            ? store.city!
            : 'Address unavailable');
    final canNavigate = store.hasMapLocation;

    return Material(
      color: selected ? Colors.white : const Color(0xFFF7F8F9),
      elevation: selected ? 1.5 : 0,
      shadowColor: Colors.black.withValues(alpha: 0.08),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: selected
              ? const Color(0xFFE8892C).withValues(alpha: 0.8)
              : const Color(0xFFE6E8EB),
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.all(compact ? 10 : 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    label: '${store.storeName} store image',
                    child: SizedBox(
                      width: imageSize,
                      height: imageSize,
                      child: ProductNetworkImage(
                        url: store.storeImageUrl,
                        borderRadius: BorderRadius.circular(10),
                        placeholderIcon: Icons.storefront_outlined,
                        placeholderSize: 22,
                        cacheDimension: imageSize.round(),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                store.storeName,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: theme.textTheme.titleSmall?.copyWith(
                                  fontWeight: FontWeight.w700,
                                  height: 1.2,
                                ),
                              ),
                            ),
                            if (store.verified) ...[
                              const SizedBox(width: 4),
                              Tooltip(
                                message: 'Verified business',
                                child: Icon(
                                  Icons.verified,
                                  size: 16,
                                  color: theme.colorScheme.primary,
                                ),
                              ),
                            ],
                          ],
                        ),
                        const SizedBox(height: 3),
                        Text(
                          address,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${formatEngagementCount(store.totalLikes)} likes  ·  ${formatEngagementCount(store.totalViews)} views',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: theme.colorScheme.onSurfaceVariant,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  Expanded(
                    child: Semantics(
                      button: true,
                      label: 'View products at ${store.storeName}',
                      child: FilledButton(
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(44, 40),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          visualDensity: VisualDensity.compact,
                          padding: const EdgeInsets.symmetric(horizontal: 10),
                          textStyle: theme.textTheme.labelLarge,
                        ),
                        onPressed: onViewProducts,
                        child: const Text('View Products'),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Semantics(
                      button: true,
                      label: canNavigate
                          ? 'Show ${store.storeName} on the map'
                          : 'Directions unavailable for this store.',
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(44, 40),
                          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                          visualDensity: VisualDensity.compact,
                          padding: const EdgeInsets.symmetric(horizontal: 10),
                          textStyle: theme.textTheme.labelLarge,
                        ),
                        onPressed: canNavigate ? onDirections : null,
                        child: const Text('Directions'),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class StoreSelectedInfoCard extends StatelessWidget {
  const StoreSelectedInfoCard({
    super.key,
    required this.store,
    required this.onTap,
  });

  final BusinessStore store;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Material(
          color: Colors.white,
          elevation: 4,
          shadowColor: Colors.black.withValues(alpha: 0.16),
          borderRadius: BorderRadius.circular(12),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 176),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(6, 5, 8, 5),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    SizedBox(
                      width: 28,
                      height: 28,
                      child: ProductNetworkImage(
                        url: store.storeImageUrl,
                        borderRadius: BorderRadius.circular(7),
                        placeholderIcon: Icons.storefront_outlined,
                        placeholderSize: 14,
                        cacheDimension: 28,
                      ),
                    ),
                    const SizedBox(width: 7),
                    Flexible(
                      child: Row(
                        children: [
                          Flexible(
                            child: Text(
                              store.storeName,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: theme.textTheme.labelMedium?.copyWith(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                          if (store.verified)
                            Padding(
                              padding: const EdgeInsets.only(left: 4),
                              child: Tooltip(
                                message: 'Verified business',
                                child: Icon(
                                  Icons.verified,
                                  size: 13,
                                  color: theme.colorScheme.primary,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
        CustomPaint(
          size: const Size(12, 6),
          painter: _CalloutCaretPainter(),
        ),
      ],
    );
  }
}

class _CalloutCaretPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final path = Path()
      ..moveTo(0, 0)
      ..lineTo(size.width / 2, size.height)
      ..lineTo(size.width, 0)
      ..close();
    canvas.drawPath(
      path,
      Paint()
        ..color = Colors.white
        ..style = PaintingStyle.fill,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
