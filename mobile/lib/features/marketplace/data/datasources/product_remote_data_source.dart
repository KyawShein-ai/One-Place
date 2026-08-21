import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:path/path.dart' as p;

import '../../../../core/error/app_exception.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/network/api_client.dart';
import '../../../../core/session/session_manager.dart';
import '../../../../core/utils/media_url.dart';
import '../../domain/entities/product_filter.dart';

class ProductRemoteDataSource {
  ProductRemoteDataSource(this._client, this._sessionManager);

  final ApiClient _client;
  final SessionManager _sessionManager;

  Future<Map<String, dynamic>> listProducts(ProductFilter filter) {
    final params = filter.toQueryParams();
    final query = params.entries
        .map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}')
        .join('&');
    return _client.get('/products?$query');
  }

  Future<Map<String, dynamic>> getProduct(String id) {
    return _client.get('/products/$id');
  }

  Future<Map<String, dynamic>> getAlternatives(String productId) {
    return _client.get('/products/$productId/alternatives');
  }

  Future<Map<String, dynamic>> getMyProducts({
    int page = 1,
    int limit = 20,
    String? status,
  }) {
    final params = <String, String>{
      'page': page.toString(),
      'limit': limit.toString(),
    };
    if (status != null && status.isNotEmpty) params['status'] = status;
    final query = params.entries
        .map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}')
        .join('&');
    return _client.get('/products/my?$query', authenticated: true);
  }

  Future<Map<String, dynamic>> getNearbyProducts({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 20,
  }) {
    final query =
        'longitude=$longitude&latitude=$latitude&maxDistance=${maxDistance.round()}&limit=$limit';
    return _client.get('/products/nearby?$query');
  }

  Future<Map<String, dynamic>> getNearbySellers({
    required double longitude,
    required double latitude,
    double maxDistance = 50000,
    int limit = 10,
  }) {
    final query =
        'longitude=$longitude&latitude=$latitude&maxDistance=${maxDistance.round()}&limit=$limit';
    return _client.get('/products/nearby-sellers?$query');
  }

  Future<Map<String, dynamic>> listBusinessStores({
    int page = 1,
    int limit = 20,
    String? category,
    String? city,
    bool verifiedOnly = false,
  }) {
    final safePage = page < 1 ? 1 : page;
    final safeLimit = limit < 1 ? 1 : (limit > 50 ? 50 : limit);
    final params = <String, String>{
      'page': safePage.toString(),
      'limit': safeLimit.toString(),
    };
    if (category != null && category.isNotEmpty) params['category'] = category;
    if (city != null && city.isNotEmpty) params['city'] = city;
    if (verifiedOnly) params['verified'] = 'true';
    final query = params.entries
        .map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}')
        .join('&');
    return _client.get('/business/stores?$query');
  }

  Future<Map<String, dynamic>> listActiveFlashDrops({int limit = 20}) {
    return _client.get('/flash-drops/active?limit=$limit');
  }

  Future<Map<String, dynamic>> createProduct(Map<String, dynamic> data) {
    return _client.post('/products', body: data, authenticated: true);
  }

  Future<Map<String, dynamic>> updateProduct(
      String id, Map<String, dynamic> data) {
    return _client.patch('/products/$id', body: data, authenticated: true);
  }

  Future<void> deleteProduct(String id) async {
    await _client.delete('/products/$id', authenticated: true);
  }

  Future<String> uploadImage(String filePath) async {
    return _uploadImageOnce(filePath, retryOnUnauthorized: true);
  }

  Future<String> _uploadImageOnce(
    String filePath, {
    required bool retryOnUnauthorized,
  }) async {
    final token = _sessionManager.accessToken;
    if (token == null || token.isEmpty) {
      throw AppException(
        'Your session expired. Please log in again.',
        code: 'UNAUTHORIZED',
      );
    }

    final filename = p.basename(filePath);
    final mediaType = _mediaTypeForPath(filePath);

    try {
      final request = http.MultipartRequest(
        'POST',
        Uri.parse('${_client.baseUrl}/upload/image'),
      );
      request.headers['Authorization'] = 'Bearer $token';
      request.files.add(
        await http.MultipartFile.fromPath(
          'image',
          filePath,
          filename: filename,
          contentType: mediaType,
        ),
      );

      final streamedResponse =
          await request.send().timeout(const Duration(seconds: 45));
      final responseBody = await streamedResponse.stream.bytesToString();

      Map<String, dynamic> payload = const {};
      if (responseBody.isNotEmpty) {
        final decoded = jsonDecode(responseBody);
        if (decoded is Map<String, dynamic>) {
          payload = decoded;
        }
      }

      if (streamedResponse.statusCode == 401 && retryOnUnauthorized) {
        final refreshed = await _sessionManager.refreshSession();
        if (refreshed) {
          return _uploadImageOnce(filePath, retryOnUnauthorized: false);
        }
        throw AppException(
          'Your session expired. Please log in again.',
          code: 'UNAUTHORIZED',
        );
      }

      if (streamedResponse.statusCode >= 400) {
        final error = payload['error'] as Map<String, dynamic>?;
        final code = error?['code'] as String? ?? 'UPLOAD_ERROR';
        final rawMessage = (error?['message'] as String?)?.trim();
        throw AppException(
          (rawMessage == null || rawMessage.isEmpty)
              ? 'Image upload failed. Please try again.'
              : rawMessage,
          code: code,
          details: error?['details'],
          fieldErrors: extractFieldErrors(error?['details']),
        );
      }

      final data = payload['data'] as Map<String, dynamic>?;
      // Prefer relative path so hosts are not baked into stored listing images.
      final relativePath = data?['path'] as String?;
      if (relativePath != null && relativePath.trim().isNotEmpty) {
        return relativePath.trim();
      }
      final absoluteUrl = data?['url'] as String?;
      final resolved = MediaUrl.resolve(absoluteUrl);
      if (resolved.isEmpty) {
        throw AppException('Upload response was invalid.',
            code: 'UPLOAD_ERROR');
      }
      return resolved;
    } on TimeoutException {
      throw AppException(
        'Image upload timed out. Please check your connection and try again.',
        code: 'REQUEST_TIMEOUT',
      );
    } on AppException {
      rethrow;
    } on http.ClientException {
      throw AppException(
        'Unable to reach the server for image upload. Please check your connection.',
        code: 'NETWORK_ERROR',
      );
    } on FormatException {
      throw AppException(
        'Upload response was invalid. Please try again.',
        code: 'UPLOAD_ERROR',
      );
    }
  }

  MediaType _mediaTypeForPath(String filePath) {
    switch (p.extension(filePath).toLowerCase()) {
      case '.png':
        return MediaType('image', 'png');
      case '.webp':
        return MediaType('image', 'webp');
      case '.heic':
        return MediaType('image', 'heic');
      case '.heif':
        return MediaType('image', 'heif');
      case '.jpg':
      case '.jpeg':
      default:
        return MediaType('image', 'jpeg');
    }
  }
}
