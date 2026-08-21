import '../config/app_config.dart';

/// Resolves product/media URLs so device builds can load images served by the API host.
///
/// Backend may return:
/// - absolute URLs with localhost / 127.0.0.1 (unusable on a physical device)
/// - absolute URLs with the LAN host
/// - relative paths like `/uploads/...`
class MediaUrl {
  const MediaUrl._();

  static Uri get _apiOrigin {
    final api = Uri.parse(AppConfig.baseUrl);
    return Uri(
      scheme: api.scheme,
      host: api.host,
      port: api.hasPort ? api.port : null,
    );
  }

  static String resolve(String? raw) {
    if (raw == null) return '';
    final value = raw.trim();
    if (value.isEmpty) return '';

    if (value.startsWith('/')) {
      return _apiOrigin.replace(path: value).toString();
    }

    final parsed = Uri.tryParse(value);
    if (parsed == null || !parsed.hasScheme) {
      final path = value.startsWith('uploads/') ? '/$value' : '/uploads/$value';
      return _apiOrigin.replace(path: path).toString();
    }

    final host = parsed.host.toLowerCase();
    if (host == 'localhost' || host == '127.0.0.1' || host == '0.0.0.0') {
      return parsed
          .replace(
            scheme: _apiOrigin.scheme,
            host: _apiOrigin.host,
            port: _apiOrigin.hasPort ? _apiOrigin.port : null,
          )
          .toString();
    }

    return value;
  }
}
