abstract class ReportRepository {
  Future<void> reportProduct({
    required String productId,
    required String reason,
    String? details,
  });
}
