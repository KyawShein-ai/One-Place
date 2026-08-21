import 'package:flutter/material.dart';

import '../../../../core/utils/media_url.dart';

/// Shared network image with loading/error placeholders and resolved media URLs.
class ProductNetworkImage extends StatelessWidget {
  const ProductNetworkImage({
    super.key,
    required this.url,
    this.fit = BoxFit.cover,
    this.borderRadius,
    this.placeholderIcon = Icons.image_outlined,
    this.placeholderSize,
    this.cacheDimension,
  });

  final String? url;
  final BoxFit fit;
  final BorderRadius? borderRadius;
  final IconData placeholderIcon;
  final double? placeholderSize;
  final int? cacheDimension;

  /// Only Store photo endpoint failures are remembered.
  /// Product listing images must not be poisoned by this cache.
  static final Set<String> _failedStorePhotoUrls = <String>{};

  static bool _isStorePhotoUrl(String url) {
    final lower = url.toLowerCase();
    return lower.contains('/business/stores/') && lower.contains('/photo');
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final resolved = MediaUrl.resolve(url);
    final dpr = MediaQuery.maybeOf(context)?.devicePixelRatio ?? 2;
    final memCache = cacheDimension == null
        ? null
        : (cacheDimension! * dpr).round().clamp(48, 1200);
    final iconSize = placeholderSize ?? 36;

    Widget placeholder() => _Placeholder(
          icon: placeholderIcon,
          color: theme.colorScheme.onSurfaceVariant,
          background: theme.colorScheme.surfaceContainerHighest,
          size: iconSize,
        );

    Widget child;
    if (resolved.isEmpty || _failedStorePhotoUrls.contains(resolved)) {
      child = placeholder();
    } else {
      child = Image.network(
        resolved,
        fit: fit,
        gaplessPlayback: true,
        filterQuality: FilterQuality.medium,
        cacheWidth: memCache,
        loadingBuilder: (context, image, progress) {
          if (progress == null) return image;
          return ColoredBox(
            color: theme.colorScheme.surfaceContainerHighest,
            child: Center(
              child: SizedBox(
                width: iconSize.clamp(14, 22),
                height: iconSize.clamp(14, 22),
                child: const CircularProgressIndicator(strokeWidth: 2),
              ),
            ),
          );
        },
        errorBuilder: (_, __, ___) {
          if (_isStorePhotoUrl(resolved)) {
            _failedStorePhotoUrls.add(resolved);
          }
          return placeholder();
        },
      );
    }

    if (borderRadius != null) {
      return ClipRRect(borderRadius: borderRadius!, child: child);
    }
    return child;
  }
}

class _Placeholder extends StatelessWidget {
  const _Placeholder({
    required this.icon,
    required this.color,
    required this.background,
    required this.size,
  });

  final IconData icon;
  final Color color;
  final Color background;
  final double size;

  @override
  Widget build(BuildContext context) {
    return ColoredBox(
      color: background,
      child: Center(child: Icon(icon, color: color, size: size)),
    );
  }
}
