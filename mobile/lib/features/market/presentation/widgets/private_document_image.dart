import 'package:flutter/material.dart';

import '../../../../core/config/app_config.dart';
import '../../../../core/di/app_dependencies.dart';

class PrivateDocumentImage extends StatelessWidget {
  const PrivateDocumentImage({
    super.key,
    required this.path,
    this.fit = BoxFit.cover,
  });

  final String path;
  final BoxFit fit;

  @override
  Widget build(BuildContext context) {
    final token = AppDependencies.sessionManager.accessToken;
    if (token == null || token.isEmpty || !path.startsWith('/uploads/private/')) {
      return const ColoredBox(
        color: Color(0xFFE8EEF4),
        child: Icon(Icons.lock_outline),
      );
    }
    final url =
        '${AppConfig.baseUrl}/documents?path=${Uri.encodeQueryComponent(path)}';
    return Image.network(
      url,
      fit: fit,
      headers: {'Authorization': 'Bearer $token'},
      errorBuilder: (_, __, ___) => const ColoredBox(
        color: Color(0xFFE8EEF4),
        child: Icon(Icons.broken_image_outlined),
      ),
    );
  }
}
