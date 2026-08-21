import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../domain/entities/nrc_ocr_result.dart';
import '../../domain/repositories/verification_repository.dart';

class VerificationController extends ChangeNotifier {
  VerificationController(this._verificationRepository);

  final VerificationRepository _verificationRepository;

  bool _disposed = false;
  bool isLoading = false;
  String? errorMessage;
  String? successMessage;
  NrcOcrResult? nrcOcrResult;

  Future<NrcOcrResult?> submitNrc({
    String? imageBase64,
    String? nrcImagePath,
  }) async {
    NrcOcrResult? result;
    await _run(() async {
      result = await _verificationRepository.submitNrc(
        imageBase64: imageBase64,
        nrcImagePath: nrcImagePath,
      );
      nrcOcrResult = result;
    });
    final extractedName = result?.extractedName?.trim() ?? '';
    final extractedNrcId =
        (result?.extractedNrcId ?? result?.nrcNumber)?.trim() ?? '';
    if (errorMessage == null &&
        result != null &&
        extractedName.isNotEmpty &&
        extractedNrcId.isNotEmpty) {
      successMessage = 'NRC name and ID extracted. Pending admin review.';
      _safeNotifyListeners();
      return result;
    }
    if (errorMessage == null && result != null) {
      nrcOcrResult = null;
      errorMessage =
          'OCR could not extract the Myanmar name and NRC ID. Choose a clearer front-side photo.';
      _safeNotifyListeners();
    }
    return errorMessage == null ? result : null;
  }

  Future<void> requestSellerVerification({
    String? faceImagePath,
    String? nrcImagePath,
    double? longitude,
    double? latitude,
  }) async {
    await _run(() => _verificationRepository.requestSellerVerification(
          faceImagePath: faceImagePath,
          nrcImagePath: nrcImagePath,
          longitude: longitude,
          latitude: latitude,
        ));
    if (errorMessage == null) {
      successMessage = 'Seller request submitted for admin review.';
      _safeNotifyListeners();
    }
  }

  void clearMessages() {
    errorMessage = null;
    successMessage = null;
  }

  Future<void> _run(Future<void> Function() callback) async {
    isLoading = true;
    errorMessage = null;
    successMessage = null;
    _safeNotifyListeners();

    try {
      await callback();
    } catch (error) {
      errorMessage = resolveErrorMessage(error);
    } finally {
      isLoading = false;
      _safeNotifyListeners();
    }
  }

  void _safeNotifyListeners() {
    if (_disposed) {
      return;
    }
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
