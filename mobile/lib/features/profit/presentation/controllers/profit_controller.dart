import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../domain/entities/profit_summary.dart';
import '../../domain/repositories/profit_repository.dart';

const profitRangeLast7Days = 'last7Days';
const profitRangeThisMonth = 'thisMonth';
const profitRangeLast30Days = 'last30Days';
const profitRangeAllTime = 'allTime';

class ProfitController extends ChangeNotifier {
  ProfitController(this._repository);

  final ProfitRepository _repository;

  bool _disposed = false;
  bool isLoading = false;
  String range = profitRangeThisMonth;
  String? errorMessage;
  ProfitSummary? summary;

  Future<void> load({String? nextRange, bool force = false}) async {
    if (isLoading) return;
    if (nextRange != null && nextRange != range) {
      range = nextRange;
    } else if (!force && summary != null && errorMessage == null) {
      return;
    }

    isLoading = true;
    errorMessage = null;
    _safeNotify();

    try {
      summary = await _repository.fetchSummary(range: range);
    } catch (error) {
      errorMessage = resolveErrorMessage(
        error,
        fallback: 'Unable to load profit.',
      );
    } finally {
      isLoading = false;
      _safeNotify();
    }
  }

  Future<void> retry() => load(force: true);

  void clear() {
    summary = null;
    errorMessage = null;
    isLoading = false;
    range = profitRangeThisMonth;
    _safeNotify();
  }

  void _safeNotify() {
    if (_disposed) return;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
