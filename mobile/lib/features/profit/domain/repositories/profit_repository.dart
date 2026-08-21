import '../entities/profit_summary.dart';

abstract class ProfitRepository {
  Future<ProfitSummary> fetchSummary({required String range});
}
