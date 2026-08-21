import '../../domain/repositories/report_repository.dart';
import '../datasources/report_remote_data_source.dart';

class ReportRepositoryImpl implements ReportRepository {
  ReportRepositoryImpl(this._remoteDataSource);

  final ReportRemoteDataSource _remoteDataSource;

  @override
  Future<void> reportProduct({
    required String productId,
    required String reason,
    String? details,
  }) {
    return _remoteDataSource.reportProduct(
      productId: productId,
      reason: reason,
      details: details,
    );
  }
}
