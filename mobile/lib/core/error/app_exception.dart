class AppException implements Exception {
  AppException(
    this.message, {
    this.code,
    this.fieldErrors = const {},
    this.details,
  });

  final String message;
  final String? code;
  final Map<String, String> fieldErrors;
  final Object? details;

  bool get hasFieldErrors => fieldErrors.isNotEmpty;

  @override
  String toString() => message;
}
