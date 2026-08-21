import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../config/app_config.dart';
import '../error/app_exception.dart';
import '../error/error_message_resolver.dart';
import '../session/session_manager.dart';

String _fallbackMessageForStatus(int statusCode, String code) {
  switch (code) {
    case 'UNAUTHORIZED':
      return 'Your session expired. Please log in again.';
    case 'FORBIDDEN':
      return 'You do not have permission to perform this action.';
    case 'INVALID_CATEGORY':
      return 'Please choose a valid category.';
    case 'NOT_FOUND':
      return 'The requested item was not found.';
    case 'VALIDATION_ERROR':
      return 'Please fix the form errors and try again.';
    case 'FILE_TOO_LARGE':
      return 'Image must be 5 MB or smaller.';
    case 'INVALID_FILE_TYPE':
      return 'Only JPEG, PNG, and WebP images are allowed.';
    case 'UPLOAD_ERROR':
      return 'Image upload failed. Please try again.';
    default:
      break;
  }

  if (statusCode == 401) return 'Your session expired. Please log in again.';
  if (statusCode == 403) {
    return 'You do not have permission to perform this action.';
  }
  if (statusCode == 404) return 'The requested item was not found.';
  if (statusCode >= 500) {
    return 'The server is temporarily unavailable. Please try again.';
  }
  return 'Something went wrong. Please try again.';
}

class ApiClient {
  ApiClient({String? baseUrl, http.Client? client})
      : _explicitBaseUrl = baseUrl,
        _client = client ?? http.Client();

  final String? _explicitBaseUrl;
  final http.Client _client;
  SessionManager? _sessionManager;

  String get baseUrl => _explicitBaseUrl ?? AppConfig.baseUrl;

  void attachSessionManager(SessionManager sessionManager) {
    _sessionManager = sessionManager;
  }

  void dispose() {
    _client.close();
  }

  Future<Map<String, dynamic>> get(
    String path, {
    bool authenticated = false,
  }) async {
    return _send('GET', path, authenticated: authenticated);
  }

  Future<Map<String, dynamic>> post(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
  }) async {
    return _send('POST', path, body: body, authenticated: authenticated);
  }

  Future<Map<String, dynamic>> patch(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
  }) async {
    return _send('PATCH', path, body: body, authenticated: authenticated);
  }

  Future<Map<String, dynamic>> put(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
  }) async {
    return _send('PUT', path, body: body, authenticated: authenticated);
  }

  Future<Map<String, dynamic>> delete(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = false,
  }) async {
    return _send('DELETE', path, body: body, authenticated: authenticated);
  }

  Future<Map<String, dynamic>> _send(
    String method,
    String path, {
    Map<String, dynamic>? body,
    required bool authenticated,
    bool retryOnUnauthorized = true,
  }) async {
    final headers = <String, String>{
      'Content-Type': 'application/json',
    };

    if (authenticated) {
      final accessToken = _sessionManager?.accessToken;
      if (accessToken == null || accessToken.isEmpty) {
        throw AppException('Your session expired. Please log in again.',
            code: 'UNAUTHORIZED');
      }
      headers['Authorization'] = 'Bearer $accessToken';
    } else {
      final accessToken = _sessionManager?.accessToken;
      if (accessToken != null && accessToken.isNotEmpty) {
        headers['Authorization'] = 'Bearer $accessToken';
      }
    }

    try {
      final request = http.Request(method, Uri.parse('$baseUrl$path'));
      request.headers.addAll(headers);
      if (body != null) {
        request.body = jsonEncode(body);
      }

      final streamedResponse =
          await _client.send(request).timeout(const Duration(seconds: 15));
      final responseBody = await streamedResponse.stream
          .bytesToString()
          .timeout(const Duration(seconds: 15));
      final payload = _decodePayload(responseBody);

      if (streamedResponse.statusCode == 401 &&
          authenticated &&
          retryOnUnauthorized) {
        final refreshed = await _sessionManager?.refreshSession() ?? false;
        if (refreshed) {
          return _send(
            method,
            path,
            body: body,
            authenticated: authenticated,
            retryOnUnauthorized: false,
          );
        }

        throw AppException('Your session expired. Please log in again.',
            code: 'UNAUTHORIZED');
      }

      if (streamedResponse.statusCode >= 400) {
        final error = payload['error'] as Map<String, dynamic>?;
        final code =
            error?['code'] as String? ?? streamedResponse.statusCode.toString();
        final details = error?['details'];
        final fieldErrors = extractFieldErrors(details);
        final rawMessage = (error?['message'] as String?)?.trim();
        final message = (rawMessage == null ||
                rawMessage.isEmpty ||
                rawMessage == 'Validation failed.')
            ? (fieldErrors.isNotEmpty
                ? formatValidationDetails(details)
                : _fallbackMessageForStatus(streamedResponse.statusCode, code))
            : rawMessage;

        throw AppException(
          message,
          code: code,
          fieldErrors: fieldErrors,
          details: details,
        );
      }

      return payload;
    } on TimeoutException {
      throw AppException(
        'The request timed out. Please check your connection and try again.',
        code: 'REQUEST_TIMEOUT',
      );
    } on http.ClientException catch (error) {
      final message = error.message.toLowerCase().contains('socket')
          ? 'No internet connection. Please check your network and try again.'
          : 'Unable to reach the server right now. Please try again.';
      throw AppException(message, code: 'NETWORK_ERROR');
    }
  }

  Map<String, dynamic> _decodePayload(String responseBody) {
    if (responseBody.isEmpty) {
      return <String, dynamic>{};
    }

    try {
      final decoded = jsonDecode(responseBody);
      if (decoded is Map<String, dynamic>) {
        return decoded;
      }
    } catch (_) {
      // Fall through to generic payload.
    }

    return <String, dynamic>{};
  }
}
