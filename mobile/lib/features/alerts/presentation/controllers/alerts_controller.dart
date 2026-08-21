import 'package:flutter/foundation.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../domain/entities/buyer_alert.dart';
import '../../domain/repositories/alert_repository.dart';

class AlertsController extends ChangeNotifier {
  AlertsController(this._repository);

  final AlertRepository _repository;
  bool _disposed = false;

  bool isLoading = false;
  bool isSaving = false;
  String? errorMessage;
  List<BuyerAlert> alerts = const [];

  int get matchBadgeCount =>
      alerts.fold<int>(0, (sum, alert) => sum + alert.matchCount);

  Future<void> loadAlerts({bool refresh = false}) async {
    if (isLoading) return;
    isLoading = true;
    errorMessage = null;
    _safeNotify();

    try {
      alerts = await _repository.listAlerts();
    } catch (error) {
      errorMessage =
          resolveErrorMessage(error, fallback: 'Unable to load alerts.');
    } finally {
      isLoading = false;
      _safeNotify();
    }
  }

  Future<bool> createAlert(Map<String, dynamic> body) async {
    if (isSaving) return false;
    isSaving = true;
    errorMessage = null;
    _safeNotify();
    try {
      final created = await _repository.createAlert(body);
      alerts = [created, ...alerts];
      return true;
    } catch (error) {
      errorMessage =
          resolveErrorMessage(error, fallback: 'Unable to create alert.');
      return false;
    } finally {
      isSaving = false;
      _safeNotify();
    }
  }

  Future<bool> updateAlert(String id, Map<String, dynamic> body) async {
    if (isSaving) return false;
    isSaving = true;
    errorMessage = null;
    _safeNotify();
    try {
      final updated = await _repository.updateAlert(id, body);
      alerts =
          alerts.map((a) => a.id == id ? updated : a).toList(growable: false);
      return true;
    } catch (error) {
      errorMessage =
          resolveErrorMessage(error, fallback: 'Unable to update alert.');
      return false;
    } finally {
      isSaving = false;
      _safeNotify();
    }
  }

  Future<bool> deleteAlert(String id) async {
    if (isSaving) return false;
    isSaving = true;
    errorMessage = null;
    _safeNotify();
    try {
      await _repository.deleteAlert(id);
      alerts = alerts.where((a) => a.id != id).toList(growable: false);
      return true;
    } catch (error) {
      errorMessage =
          resolveErrorMessage(error, fallback: 'Unable to delete alert.');
      return false;
    } finally {
      isSaving = false;
      _safeNotify();
    }
  }

  void clearError() {
    errorMessage = null;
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
