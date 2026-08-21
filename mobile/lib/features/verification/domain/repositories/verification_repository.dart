import '../entities/nrc_ocr_result.dart';

abstract class VerificationRepository {
  Future<NrcOcrResult> submitNrc({
    String? imageBase64,
    String? nrcImagePath,
  });

  Future<void> requestSellerVerification({
    String? faceImagePath,
    String? nrcImagePath,
    double? longitude,
    double? latitude,
  });
}
