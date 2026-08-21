import '../../../../core/network/api_client.dart';

class AlertRemoteDataSource {
  AlertRemoteDataSource(this._client);

  final ApiClient _client;

  Future<Map<String, dynamic>> listAlerts() {
    return _client.get('/alerts', authenticated: true);
  }

  Future<Map<String, dynamic>> createAlert(Map<String, dynamic> body) {
    return _client.post('/alerts', body: body, authenticated: true);
  }

  Future<Map<String, dynamic>> updateAlert(
      String id, Map<String, dynamic> body) {
    return _client.patch('/alerts/$id', body: body, authenticated: true);
  }

  Future<Map<String, dynamic>> deleteAlert(String id) {
    return _client.delete('/alerts/$id', authenticated: true);
  }

  Future<Map<String, dynamic>> registerDeviceToken(Map<String, dynamic> body) {
    return _client.post('/notifications/device-token',
        body: body, authenticated: true);
  }

  Future<Map<String, dynamic>> unregisterDeviceToken(
      Map<String, dynamic> body) {
    return _client.delete('/notifications/device-token',
        body: body, authenticated: true);
  }

  Future<Map<String, dynamic>> notificationSettings() {
    return _client.get('/notifications/settings');
  }
}
