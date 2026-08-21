import 'dart:io';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:flutter/foundation.dart';

class SessionDeviceMetadata {
  const SessionDeviceMetadata({
    required this.deviceId,
    required this.deviceName,
    required this.platform,
  });

  final String deviceId;
  final String deviceName;
  final String platform;

  Map<String, dynamic> toJson() => {
        'deviceId': deviceId,
        'deviceName': deviceName,
        'platform': platform,
      };
}

class DeviceMetadataResolver {
  DeviceMetadataResolver({DeviceInfoPlugin? deviceInfoPlugin})
      : _deviceInfoPlugin = deviceInfoPlugin ?? DeviceInfoPlugin();

  final DeviceInfoPlugin _deviceInfoPlugin;

  Future<SessionDeviceMetadata> resolve() async {
    try {
      if (kIsWeb) {
        return const SessionDeviceMetadata(
          deviceId: 'web-browser',
          deviceName: 'Web Browser',
          platform: 'browser',
        );
      }

      if (Platform.isAndroid) {
        final info = await _deviceInfoPlugin.androidInfo;
        final deviceName = '${info.brand} ${info.model}'.trim();
        return SessionDeviceMetadata(
          deviceId: info.id.isNotEmpty ? info.id : 'android-${info.model}',
          deviceName: deviceName.isNotEmpty ? deviceName : 'Android Device',
          platform: 'android',
        );
      }

      if (Platform.isIOS) {
        final info = await _deviceInfoPlugin.iosInfo;
        final deviceId = info.identifierForVendor?.trim();
        final deviceName = info.name.trim();
        return SessionDeviceMetadata(
          deviceId: (deviceId != null && deviceId.isNotEmpty)
              ? deviceId
              : 'ios-${info.model}',
          deviceName: deviceName.isNotEmpty ? deviceName : info.model,
          platform: 'iphone',
        );
      }
    } catch (_) {
      // Fall back to generic metadata.
    }

    final platform = _fallbackPlatform();
    return SessionDeviceMetadata(
      deviceId: '$platform-device',
      deviceName: _fallbackDeviceName(platform),
      platform: platform,
    );
  }

  String _fallbackPlatform() {
    if (kIsWeb) {
      return 'browser';
    }
    if (Platform.isMacOS) {
      return 'macos';
    }
    if (Platform.isWindows) {
      return 'windows';
    }
    if (Platform.isLinux) {
      return 'linux';
    }
    return defaultTargetPlatform.name.toLowerCase();
  }

  String _fallbackDeviceName(String platform) {
    switch (platform) {
      case 'android':
        return 'Android Device';
      case 'iphone':
      case 'ios':
        return 'iPhone';
      case 'macos':
        return 'macOS Device';
      case 'windows':
        return 'Windows Device';
      case 'linux':
        return 'Linux Device';
      case 'browser':
        return 'Web Browser';
      default:
        return 'Unknown Device';
    }
  }
}
