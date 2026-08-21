import '../../domain/entities/profit_summary.dart';
import '../../domain/repositories/profit_repository.dart';
import '../datasources/profit_remote_data_source.dart';

class ProfitRepositoryImpl implements ProfitRepository {
  ProfitRepositoryImpl(this._remoteDataSource);

  final ProfitRemoteDataSource _remoteDataSource;

  @override
  Future<ProfitSummary> fetchSummary({required String range}) async {
    final response = await _remoteDataSource.fetchSummary(range: range);
    final data = response['data'] as Map<String, dynamic>;
    return ProfitSummary.fromJson(data);
  }
}
