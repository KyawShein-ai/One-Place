import 'package:flutter/material.dart';

import '../utils/media_url.dart';

/// Circle avatar that never attempts to decode SVG (unsupported by Flutter Image.network).
class UserAvatar extends StatelessWidget {
  const UserAvatar({
    super.key,
    required this.name,
    this.imageUrl,
    this.radius = 20,
  });

  final String name;
  final String? imageUrl;
  final double radius;

  /// Rewrites known DiceBear SVG URLs to PNG for Flutter decoding.
  static String? normalizeUrl(String? url) {
    if (url == null) return null;
    final resolvedMedia = MediaUrl.resolve(url.trim());
    final value = resolvedMedia.trim();
    if (value.isEmpty) return null;

    if (value.contains('api.dicebear.com') && value.contains('/svg')) {
      return value.replaceFirst('/svg', '/png');
    }

    final lower = value.toLowerCase();
    if (lower.contains('/svg') || RegExp(r'\.svg(\?|#|$)').hasMatch(lower)) {
      return null;
    }

    return value;
  }

  String get _initials {
    final parts =
        name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).toList();
    if (parts.isEmpty) return '?';
    if (parts.length == 1) return parts.first[0].toUpperCase();
    return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
  }

  Widget _initialsAvatar(ThemeData theme) {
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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final resolved = normalizeUrl(imageUrl);

    if (resolved == null) {
      return _initialsAvatar(theme);
    }

    final size = radius * 2;
    return CircleAvatar(
      radius: radius,
      backgroundColor: theme.colorScheme.surfaceContainerHighest,
      child: ClipOval(
        child: Image.network(
          resolved,
          width: size,
          height: size,
          fit: BoxFit.cover,
          errorBuilder: (_, __, ___) => ColoredBox(
            color: theme.colorScheme.primaryContainer,
            child: Center(
              child: Text(
                _initials,
                style: TextStyle(
                  fontWeight: FontWeight.w700,
                  fontSize: radius * 0.7,
                  color: theme.colorScheme.onPrimaryContainer,
                ),
              ),
            ),
          ),
          loadingBuilder: (context, child, progress) {
            if (progress == null) return child;
            return SizedBox(
              width: size,
              height: size,
              child: const Center(
                child: SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}
