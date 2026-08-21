import '../../domain/entities/nrc_ocr_result.dart';
import '../../domain/repositories/verification_repository.dart';
import '../datasources/verification_remote_data_source.dart';

class VerificationRepositoryImpl implements VerificationRepository {
  VerificationRepositoryImpl(this._remoteDataSource);

  final VerificationRemoteDataSource _remoteDataSource;

  @override
  Future<NrcOcrResult> submitNrc({
    String? imageBase64,
    String? nrcImagePath,
  }) {
    return _remoteDataSource.submitNrc(
      imageBase64: imageBase64,
      nrcImagePath: nrcImagePath,
    );
  }

  @override
  Future<void> requestSellerVerification({
    String? faceImagePath,
    String? nrcImagePath,
    double? longitude,
    double? latitude,
  }) {
    return _remoteDataSource.requestSellerVerification(
      faceImagePath: faceImagePath,
      nrcImagePath: nrcImagePath,
      longitude: longitude,
      latitude: latitude,
    );
  }
}
