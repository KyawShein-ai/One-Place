import '../entities/buyer_alert.dart';

abstract class AlertRepository {
  Future<List<BuyerAlert>> listAlerts();
  Future<BuyerAlert> createAlert(Map<String, dynamic> body);
  Future<BuyerAlert> updateAlert(String id, Map<String, dynamic> body);
  Future<void> deleteAlert(String id);
  Future<void> registerDeviceToken({
    required String token,
    String? platform,
    String? deviceId,
    String? appVersion,
  });
  Future<void> unregisterDeviceToken(String token);
  Future<Map<String, dynamic>> notificationSettings();
}
