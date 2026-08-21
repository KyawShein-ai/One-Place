import 'package:flutter/material.dart';

import '../../../../core/utils/popularity.dart';
import '../../domain/entities/business_store.dart';
import 'product_network_image.dart';

class StoreSellerProfileHeader extends StatelessWidget {
  const StoreSellerProfileHeader({
    super.key,
    required this.storeName,
    this.store,
  });

  final String storeName;
  final BusinessStore? store;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final media = MediaQuery.sizeOf(context);
    final coverHeight = (media.height * 0.09).clamp(56.0, 76.0);
    final verified = store?.verified == true;
    final avatarUrl = _storeAvatarUrl(store);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Stack(
          clipBehavior: Clip.none,
          children: [
            SizedBox(
              height: coverHeight,
              width: double.infinity,
              child: ProductNetworkImage(
                url: store?.storeImageUrl,
                placeholderIcon: Icons.storefront_outlined,
                placeholderSize: 28,
                cacheDimension: media.width.round().clamp(240, 900),
              ),
            ),
            Positioned(
              left: 16,
              bottom: -18,
              child: DecoratedBox(
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.white, width: 2.5),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.14),
                      blurRadius: 6,
                      offset: const Offset(0, 1),
                    ),
                  ],
                ),
                child: _StoreAvatar(
                  name: storeName,
                  imageUrl: avatarUrl,
                  radius: 22,
                ),
              ),
            ),
          ],
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 24, 16, 6),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      storeName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                  if (verified) ...[
                    const SizedBox(width: 6),
                    Tooltip(
                      message: 'Verified business',
                      child: Icon(
                        Icons.verified,
                        size: 16,
                        color: theme.colorScheme.primary,
                      ),
                    ),
                    const SizedBox(width: 4),
                    Text(
                      'Verified',
                      style: theme.textTheme.labelSmall?.copyWith(
                        color: theme.colorScheme.primary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ],
              ),
              if (store != null) ...[
                const SizedBox(height: 8),
                _StoreMetricsRow(store: store!),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

class _StoreMetricsRow extends StatelessWidget {
  const _StoreMetricsRow({required this.store});

  final BusinessStore store;

  @override
  Widget build(BuildContext context) {
    final items = <(String, String)>[
      if (store.soldCount != null)
        ('Sold', formatEngagementCount(store.soldCount!)),
      ('Listings', formatEngagementCount(store.activeProductCount)),
      ('Views', formatEngagementCount(store.totalViews)),
      ('Likes', formatEngagementCount(store.totalLikes)),
    ];

    return Row(
      children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0)
            Container(
              width: 1,
              height: 18,
              margin: const EdgeInsets.symmetric(horizontal: 6),
              color: Theme.of(context).colorScheme.outlineVariant,
            ),
          Expanded(
            child: _Metric(
              label: items[i].$1,
              value: items[i].$2,
            ),
          ),
        ],
      ],
    );
  }
}

class _Metric extends StatelessWidget {
  const _Metric({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      children: [
        Text(
          value,
          style: theme.textTheme.labelLarge?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
            fontSize: 10,
          ),
        ),
      ],
    );
  }
}

String? _storeAvatarUrl(BusinessStore? store) {
  final profile = store?.profileImageUrl;
  if (profile != null &&
      profile.isNotEmpty &&
      !profile.toLowerCase().contains('dicebear.com')) {
    return profile;
  }
  return store?.storeImageUrl;
}

class _StoreAvatar extends StatelessWidget {
  const _StoreAvatar({
    required this.name,
    required this.radius,
    this.imageUrl,
  });

  final String name;
  final String? imageUrl;
  final double radius;

  String get _initials {
    final parts =
        name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final size = radius * 2;
    final url = imageUrl;
    if (url == null || url.isEmpty) {
      return CircleAvatar(
        radius: radius,
        backgroundColor: theme.colorScheme.primaryContainer,
        foregroundColor: theme.colorScheme.onPrimaryContainer,
        child: Text(
          _initials,
          style: TextStyle(
            fontWeight: FontWeight.w700,
            fontSize: radius * 0.7,
          ),
        ),
      );
    }

    return SizedBox(
      width: size,
      height: size,
      child: ClipOval(
        child: ProductNetworkImage(
          url: url,
          placeholderIcon: Icons.storefront_outlined,
          placeholderSize: 18,
          cacheDimension: size.round(),
        ),
      ),
    );
  }
}
