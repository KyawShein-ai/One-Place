import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:path/path.dart' as p;

import '../../../core/error/app_exception.dart';
import '../../../core/network/api_client.dart';
import '../../../core/session/session_manager.dart';

class MarketRemoteDataSource {
  MarketRemoteDataSource(this._client, this._sessionManager);

  final ApiClient _client;
  final SessionManager _sessionManager;

  Future<Map<String, dynamic>> listPlans() {
    return _client.get('/subscriptions/plans', authenticated: true);
  }

  Future<Map<String, dynamic>> startSubscription(String planId) {
    return _client.post(
      '/subscriptions',
      body: {'planId': planId},
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> initSubscriptionPayment({
    required String subscriptionId,
    required String method,
    required String idempotencyKey,
  }) {
    return _client.post(
      '/subscriptions/$subscriptionId/payments/initialize',
      body: {'method': method, 'idempotencyKey': idempotencyKey},
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> processSubscriptionPayment(
    Map<String, dynamic> body,
  ) {
    return _client.post(
      '/subscriptions/payments/process',
      body: body,
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> listSubscriptions() {
    return _client.get('/subscriptions', authenticated: true);
  }

  Future<Map<String, dynamic>> getSubscriptionReceipt(String id) {
    return _client.get('/subscriptions/$id/receipt', authenticated: true);
  }

  Future<Map<String, dynamic>> getFlashDropReceipt(String id) {
    return _client.get('/flash-drops/$id/receipt', authenticated: true);
  }

  Future<Map<String, dynamic>> getBusinessProfile() {
    return _client.get('/business/profile', authenticated: true);
  }

  Future<Map<String, dynamic>> upsertBusinessProfile(
    Map<String, dynamic> body,
  ) {
    return _client.put(
      '/business/profile',
      body: body,
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> submitBusinessProfile() {
    return _client.post('/business/profile/submit', authenticated: true);
  }

  Future<Map<String, dynamic>> listFlashPackages() {
    return _client.get('/flash-drops/packages', authenticated: true);
  }

  Future<Map<String, dynamic>> createFlashDrop({
    required String productId,
    required String packageId,
    required int discountPercent,
  }) {
    return _client.post(
      '/flash-drops',
      body: {
        'productId': productId,
        'packageId': packageId,
        'discountPercent': discountPercent,
      },
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> initFlashPayment({
    required String flashDropId,
    required String method,
    required String idempotencyKey,
  }) {
    return _client.post(
      '/flash-drops/$flashDropId/payments/initialize',
      body: {'method': method, 'idempotencyKey': idempotencyKey},
      authenticated: true,
    );
  }

  Future<Map<String, dynamic>> processFlashPayment(
    Map<String, dynamic> body,
  ) {
    return _client.post(
      '/flash-drops/payments/process',
      body: body,
      authenticated: true,
    );
  }

  Future<String> uploadVerificationDocument({
    required List<int> bytes,
    String filename = 'document.jpg',
  }) async {
    final token = _sessionManager.accessToken;
    if (token == null || token.isEmpty) {
      throw AppException(
        'Your session expired. Please log in again.',
        code: 'UNAUTHORIZED',
      );
    }
    if (bytes.isEmpty) {
      throw AppException(
        'The selected image is empty. Please choose another file.',
        code: 'INVALID_FILE',
      );
    }
    final safeName = filename.trim().isEmpty ? 'document.jpg' : p.basename(filename);
    final ext = p.extension(safeName).toLowerCase();
    final mediaType = switch (ext) {
      '.png' => MediaType('image', 'png'),
      '.webp' => MediaType('image', 'webp'),
      '.heic' => MediaType('image', 'heic'),
      '.heif' => MediaType('image', 'heif'),
      _ => MediaType('image', 'jpeg'),
    };
    try {
      final request = http.MultipartRequest(
        'POST',
        Uri.parse('${_client.baseUrl}/upload/document'),
      );
      request.headers['Authorization'] = 'Bearer $token';
      request.files.add(
        http.MultipartFile.fromBytes(
          'image',
          bytes,
          filename: safeName.contains('.') ? safeName : '$safeName.jpg',
          contentType: mediaType,
        ),
      );
      final streamed =
          await request.send().timeout(const Duration(seconds: 45));
      final body = await streamed.stream.bytesToString();
      Map<String, dynamic> payload = const {};
      if (body.isNotEmpty) {
        final decoded = jsonDecode(body);
        if (decoded is Map<String, dynamic>) payload = decoded;
      }
      if (streamed.statusCode >= 400) {
        final error = payload['error'] as Map<String, dynamic>?;
        throw AppException(
          (error?['message'] as String?)?.trim().isNotEmpty == true
              ? error!['message'] as String
              : 'Document upload failed. Please try again.',
          code: error?['code'] as String? ?? 'UPLOAD_ERROR',
        );
      }
      final data = payload['data'] as Map<String, dynamic>?;
      final stored = data?['path'] as String?;
      if (stored == null || !stored.startsWith('/uploads/private/')) {
        throw AppException(
          'Upload response was invalid.',
          code: 'UPLOAD_ERROR',
        );
      }
      return stored;
    } on TimeoutException {
      throw AppException(
        'Document upload timed out. Please try again.',
        code: 'REQUEST_TIMEOUT',
      );
    } on AppException {
      rethrow;
    } on http.ClientException {
      throw AppException(
        'Unable to reach the server for document upload.',
        code: 'NETWORK_ERROR',
      );
    }
  }
}
