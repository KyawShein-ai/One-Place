class DeviceSession {
  const DeviceSession({
    required this.id,
    required this.deviceId,
    required this.deviceName,
    required this.platform,
    required this.ipAddress,
    required this.createdAt,
    required this.lastActiveAt,
    required this.isCurrent,
  });

  final String id;
  final String deviceId;
  final String deviceName;
  final String platform;
  final String ipAddress;
  final DateTime createdAt;
  final DateTime lastActiveAt;
  final bool isCurrent;
}
