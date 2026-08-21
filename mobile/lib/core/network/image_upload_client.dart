import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';
import 'package:path/path.dart' as p;

import '../error/app_exception.dart';
import '../error/error_message_resolver.dart';
import '../session/session_manager.dart';
import 'api_client.dart';

class ImageUploadResult {
  const ImageUploadResult({
    required this.url,
    this.path,
  });

  final String url;
  final String? path;
}

/// Authenticated public image upload against POST /upload/image.
///
/// Returns the absolute [ImageUploadResult.url] from the backend. Callers that
/// store listing/chat media may still use [ImageUploadResult.path].
class ImageUploadClient {
  ImageUploadClient(this._client, this._sessionManager);

  final ApiClient _client;
  final SessionManager _sessionManager;

  Future<ImageUploadResult> uploadImage(String filePath) {
    return _uploadImageOnce(filePath, retryOnUnauthorized: true);
  }

  Future<ImageUploadResult> _uploadImageOnce(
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
      final absoluteUrl = (data?['url'] as String?)?.trim() ?? '';
      if (absoluteUrl.isEmpty) {
        throw AppException(
          'Upload response was invalid.',
          code: 'UPLOAD_ERROR',
        );
      }

      final parsed = Uri.tryParse(absoluteUrl);
      if (parsed == null || !parsed.hasScheme || !parsed.hasAuthority) {
        throw AppException(
          'Upload response was invalid.',
          code: 'UPLOAD_ERROR',
        );
      }

      final relativePath = (data?['path'] as String?)?.trim();
      return ImageUploadResult(
        url: absoluteUrl,
        path: relativePath == null || relativePath.isEmpty ? null : relativePath,
      );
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
