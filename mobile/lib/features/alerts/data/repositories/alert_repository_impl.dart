import '../../domain/entities/buyer_alert.dart';
import '../../domain/repositories/alert_repository.dart';
import '../datasources/alert_remote_data_source.dart';

class AlertRepositoryImpl implements AlertRepository {
  AlertRepositoryImpl(this._remote);

  final AlertRemoteDataSource _remote;

  @override
  Future<List<BuyerAlert>> listAlerts() async {
    final payload = await _remote.listAlerts();
    final data = payload['data'];
    if (data is! List) return const [];
    return data
        .whereType<Map<String, dynamic>>()
        .map(BuyerAlert.fromJson)
        .toList(growable: false);
  }

  @override
  Future<BuyerAlert> createAlert(Map<String, dynamic> body) async {
    final payload = await _remote.createAlert(body);
    return BuyerAlert.fromJson(payload['data'] as Map<String, dynamic>);
  }

  @override
  Future<BuyerAlert> updateAlert(String id, Map<String, dynamic> body) async {
    final payload = await _remote.updateAlert(id, body);
    return BuyerAlert.fromJson(payload['data'] as Map<String, dynamic>);
  }

  @override
  Future<void> deleteAlert(String id) async {
    await _remote.deleteAlert(id);
  }

  @override
  Future<void> registerDeviceToken({
    required String token,
    String? platform,
    String? deviceId,
    String? appVersion,
  }) async {
    await _remote.registerDeviceToken({
      'token': token,
      if (platform != null) 'platform': platform,
      if (deviceId != null) 'deviceId': deviceId,
      if (appVersion != null) 'appVersion': appVersion,
    });
  }

  @override
  Future<void> unregisterDeviceToken(String token) async {
    await _remote.unregisterDeviceToken({'token': token});
  }

  @override
  Future<Map<String, dynamic>> notificationSettings() async {
    final payload = await _remote.notificationSettings();
    final data = payload['data'];
    if (data is Map<String, dynamic>) return data;
    return const {};
  }
}
