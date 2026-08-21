import 'package:flutter/foundation.dart';

import 'app_exception.dart';

String resolveErrorMessage(
  Object error, {
  String fallback = 'Something went wrong. Please try again.',
}) {
  if (error is AppException) {
    if (error.message.trim().isNotEmpty) {
      return error.message;
    }
    switch (error.code) {
      case 'UNAUTHORIZED':
      case '401':
        return 'Your session expired. Please log in again.';
      case 'FORBIDDEN':
      case '403':
        return 'You do not have permission to perform this action.';
      case 'REQUEST_TIMEOUT':
        return 'The request timed out. Please check your connection and try again.';
      case 'NETWORK_ERROR':
        return 'Unable to reach the server. Please check your internet connection.';
      case 'VALIDATION_ERROR':
        return 'Please fix the highlighted fields and try again.';
      case 'INVALID_CATEGORY':
        return 'Please choose a valid category.';
      case 'REPORT_OWN_LISTING':
        return 'You cannot report your own listing.';
      case 'REPORT_ALREADY_EXISTS':
        return 'You already reported this listing.';
      case 'REPORT_DETAILS_REQUIRED':
        return 'Please describe the issue in at least 10 characters.';
      default:
        return fallback;
    }
  }

  var message = error.toString().trim();
  if (message.isEmpty || message == 'Exception' || message == 'null') {
    return fallback;
  }

  if (message.startsWith('Exception: ')) {
    message = message.substring('Exception: '.length).trim();
  }

  final lower = message.toLowerCase();
  if (lower.contains('socket') ||
      lower.contains('failed host lookup') ||
      lower.contains('connection refused')) {
    return 'Unable to reach the server. Please check your internet connection.';
  }

  if (lower.contains('timeout')) {
    return 'The request timed out. Please try again.';
  }

  if (lower.contains('permission') && lower.contains('location')) {
    return 'Location permission is required.';
  }

  if (lower.contains('location services are disabled')) {
    return 'Location services are disabled.';
  }

  if (lower.contains('invalid gps')) {
    return 'Unable to read a valid GPS position. Please try again.';
  }

  // Never surface stack/platform internals to end users in release builds.
  if (kReleaseMode || message.startsWith('PlatformException')) {
    return fallback;
  }

  return message.isNotEmpty ? message : fallback;
}

/// Builds a single user-facing message from backend validation details.
String formatValidationDetails(Object? details) {
  if (details is Map) {
    final fields = details['fields'];
    if (fields is Map && fields.isNotEmpty) {
      final first = fields.entries.first;
      return '${_friendlyFieldName(first.key.toString())}: ${first.value}';
    }
    final issues = details['issues'];
    if (issues is List && issues.isNotEmpty) {
      return issues.first.toString();
    }
  }
  if (details is List && details.isNotEmpty) {
    final first = details.first;
    if (first is Map && first['message'] != null) {
      return first['message'].toString();
    }
    return first.toString();
  }
  return 'Please fix the form errors and try again.';
}

Map<String, String> extractFieldErrors(Object? details) {
  final result = <String, String>{};
  if (details is! Map) return result;

  final fields = details['fields'];
  if (fields is Map) {
    for (final entry in fields.entries) {
      final key = entry.key.toString();
      final value = entry.value?.toString().trim() ?? '';
      if (key.isNotEmpty && value.isNotEmpty) {
        result[key] = value;
      }
    }
  }

  // Fallback: parse Zod-style issue list from older responses.
  final rawIssues = details['issues'] ?? details;
  if (result.isEmpty && rawIssues is List) {
    for (final item in rawIssues) {
      if (item is! Map) continue;
      final path = item['path'];
      final message = item['message']?.toString();
      if (message == null || message.isEmpty) continue;
      if (path is List && path.isNotEmpty) {
        final cleaned = path
            .where((segment) =>
                segment != 'body' && segment != 'params' && segment != 'query')
            .map((segment) => segment.toString())
            .join('.');
        if (cleaned.isNotEmpty) {
          result.putIfAbsent(cleaned, () => message);
        }
      }
    }
  }

  return result;
}

String _friendlyFieldName(String path) {
  switch (path) {
    case 'title':
      return 'Title';
    case 'description':
      return 'Description';
    case 'price':
      return 'Price';
    case 'category':
      return 'Category';
    case 'condition':
      return 'Condition';
    case 'images':
      return 'Images';
    case 'city':
      return 'City';
    case 'address':
      return 'Address';
    case 'location':
      return 'Location';
    case 'location.latitude':
    case 'latitude':
      return 'Latitude';
    case 'location.longitude':
    case 'longitude':
      return 'Longitude';
    default:
      return path;
  }
}
