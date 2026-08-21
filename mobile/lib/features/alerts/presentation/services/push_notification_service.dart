import 'dart:async';
import 'dart:io';

import 'package:device_info_plus/device_info_plus.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import '../../domain/repositories/alert_repository.dart';

const String kAlertNotificationChannelId = 'one_place_alerts';
const String kAlertNotificationChannelName = 'Alert matches';

String? validNotificationProductId(Object? value) {
  final productId = value?.toString().trim() ?? '';
  return RegExp(r'^[a-f\d]{24}$', caseSensitive: false).hasMatch(productId)
      ? productId
      : null;
}

String? productIdFromLink(Object? link) {
  final raw = link?.toString().trim() ?? '';
  if (raw.isEmpty) return null;
  final match = RegExp(
    r'oneplace://product/([a-f\d]{24})',
    caseSensitive: false,
  ).firstMatch(raw);
  return validNotificationProductId(match?.group(1));
}

String? alertMatchProductId(Map<String, dynamic> data) {
  final type = data['type']?.toString();
  // Accept missing type (some OEMs drop custom keys) but reject known non-match types.
  if (type != null && type.isNotEmpty && type != 'ALERT_MATCH') {
    return null;
  }
  return validNotificationProductId(data['productId']) ??
      productIdFromLink(data['link']);
}

Future<void> _ensureLocalNotificationChannel(
  FlutterLocalNotificationsPlugin plugin, {
  void Function(NotificationResponse response)? onResponse,
  bool forceInitialize = false,
}) async {
  if (forceInitialize || onResponse != null) {
    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const iosInit = DarwinInitializationSettings();
    await plugin.initialize(
      settings: const InitializationSettings(android: androidInit, iOS: iosInit),
      onDidReceiveNotificationResponse: onResponse,
    );
  }

  final androidPlugin = plugin.resolvePlatformSpecificImplementation<
      AndroidFlutterLocalNotificationsPlugin>();
  await androidPlugin?.createNotificationChannel(
    const AndroidNotificationChannel(
      kAlertNotificationChannelId,
      kAlertNotificationChannelName,
      description: 'Notifications when a listing matches your buyer alert',
      importance: Importance.high,
    ),
  );
}

Future<void> _showLocalAlertNotification({
  required FlutterLocalNotificationsPlugin plugin,
  required String? title,
  required String? body,
  required Map<String, dynamic> data,
  void Function(NotificationResponse response)? onResponse,
  bool initializePlugin = false,
}) async {
  // Never re-initialize the foreground plugin without the tap callback — that
  // previously wiped onDidReceiveNotificationResponse and broke Flow E.
  if (initializePlugin) {
    await _ensureLocalNotificationChannel(
      plugin,
      onResponse: onResponse,
      forceInitialize: true,
    );
  } else {
    final androidPlugin = plugin.resolvePlatformSpecificImplementation<
        AndroidFlutterLocalNotificationsPlugin>();
    await androidPlugin?.createNotificationChannel(
      const AndroidNotificationChannel(
        kAlertNotificationChannelId,
        kAlertNotificationChannelName,
        description: 'Notifications when a listing matches your buyer alert',
        importance: Importance.high,
      ),
    );
  }

  final notificationKey = data['notificationKey']?.toString() ?? '';
  final stableId =
      RegExp(r'^[a-f\d]{7,}$', caseSensitive: false).hasMatch(notificationKey)
          ? int.parse(notificationKey.substring(0, 7), radix: 16)
          : Object.hash(title, body, data['productId']);

  await plugin.show(
    id: stableId,
    title: title ?? data['title']?.toString() ?? 'New match for your alert',
    body: body ?? data['body']?.toString() ?? '',
    notificationDetails: const NotificationDetails(
      android: AndroidNotificationDetails(
        kAlertNotificationChannelId,
        kAlertNotificationChannelName,
        channelDescription:
            'Notifications when a listing matches your buyer alert',
        importance: Importance.high,
        priority: Priority.high,
      ),
      iOS: DarwinNotificationDetails(),
    ),
    payload: data['productId']?.toString(),
  );
}

@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  if (Firebase.apps.isEmpty) {
    await Firebase.initializeApp();
  }

  // If FCM already includes a notification payload, the OS displays it.
  // Only render a local notification for data-only deliveries to avoid duplicates.
  if (message.notification != null) {
    return;
  }

  // Data-only Android pushes must render a local notification so tap payload
  // always includes productId (OEM system trays often drop FCM data extras).
  if (message.data['type'] == 'ALERT_MATCH' ||
      validNotificationProductId(message.data['productId']) != null) {
    final plugin = FlutterLocalNotificationsPlugin();
    await _showLocalAlertNotification(
      plugin: plugin,
      title: message.notification?.title ?? message.data['title'],
      body: message.notification?.body ?? message.data['body'],
      data: message.data,
      initializePlugin: true,
    );
  }
}

class PushNotificationService {
  PushNotificationService(
    this._repository, {
    this.onAlertMatchReceived,
    Future<void> Function(String productId)? onProductSelected,
  }) : _onProductSelected = onProductSelected;

  final AlertRepository _repository;
  final Future<void> Function()? onAlertMatchReceived;
  final FlutterLocalNotificationsPlugin _localNotifications =
      FlutterLocalNotificationsPlugin();

  Future<void> Function(String productId)? _onProductSelected;
  Future<void> Function(String productId)? get onProductSelected =>
      _onProductSelected;
  set onProductSelected(Future<void> Function(String productId)? value) {
    _onProductSelected = value;
    unawaited(flushPendingProductNavigation());
  }

  bool _started = false;
  bool _starting = false;
  bool _localNotificationsReady = false;
  bool _launchIntentsCaptured = false;
  int _generation = 0;
  String? _currentToken;
  String? _pendingProductId;
  StreamSubscription<String>? _tokenRefreshSub;
  StreamSubscription<RemoteMessage>? _foregroundSub;
  StreamSubscription<RemoteMessage>? _openedSub;
  Timer? _retryTimer;
  int _retryAttempt = 0;

  void _log(String message) {
    if (kDebugMode) debugPrint(message);
  }

  /// Capture cold-start notification intents as early as possible.
  /// Safe to call before auth; product navigation is queued until a handler exists.
  Future<void> captureLaunchIntents() async {
    if (kIsWeb || _launchIntentsCaptured) return;
    _launchIntentsCaptured = true;

    // flutter test sets FLUTTER_TEST; avoid Firebase timers that never complete.
    if (Platform.environment.containsKey('FLUTTER_TEST')) return;

    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp().timeout(const Duration(seconds: 30));
      }
      await _ensureAndroidChannel();

      final launchDetails =
          await _localNotifications.getNotificationAppLaunchDetails();
      if (launchDetails?.didNotificationLaunchApp == true) {
        _log('[W3][FCM] launched from local notification');
        await _openProduct(launchDetails!.notificationResponse?.payload);
      }

      final initialMessage =
          await FirebaseMessaging.instance.getInitialMessage();
      if (initialMessage != null) {
        _log('[W3][FCM] launched from FCM notification');
        await _handleRemoteMessageTap(initialMessage);
      }
    } catch (error, stack) {
      _log('[W3][FCM] captureLaunchIntents failed: $error');
      if (kDebugMode) debugPrintStack(stackTrace: stack);
    }
  }

  Future<void> flushPendingProductNavigation() async {
    final pending = _pendingProductId;
    if (pending == null || _onProductSelected == null) return;
    await _openProduct(pending);
  }

  Future<void> clearPendingNavigation() async {
    _pendingProductId = null;
  }

  Future<void> start() async {
    if (kIsWeb || _started || _starting) return;
    _starting = true;
    final generation = _generation;

    try {
      _log('[W3][FCM] startup begin');
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp().timeout(const Duration(seconds: 30));
      }
      if (generation != _generation) return;

      await _ensureAndroidChannel();
      await captureLaunchIntents();
      if (generation != _generation) return;

      final messaging = FirebaseMessaging.instance;
      final settings = await messaging.requestPermission(
        alert: true,
        badge: true,
        sound: true,
      );

      if (settings.authorizationStatus == AuthorizationStatus.denied) {
        _log('[W3][FCM] notification permission denied');
        return;
      }

      if (Platform.isIOS) {
        await messaging.setForegroundNotificationPresentationOptions(
          alert: true,
          badge: true,
          sound: true,
        );
      }

      _log('[W3][FCM] requesting token');
      final token =
          await messaging.getToken().timeout(const Duration(seconds: 45));
      if (generation != _generation) return;
      if (token == null) {
        throw StateError('Firebase returned no registration token.');
      }
      await _registerToken(token);
      if (generation != _generation) return;

      await _tokenRefreshSub?.cancel();
      _tokenRefreshSub = messaging.onTokenRefresh.listen((token) {
        unawaited(_registerRefreshedToken(token));
      });

      await _foregroundSub?.cancel();
      _foregroundSub =
          FirebaseMessaging.onMessage.listen(_showForegroundNotification);
      await _openedSub?.cancel();
      _openedSub = FirebaseMessaging.onMessageOpenedApp.listen((message) {
        _log('[W3][FCM] onMessageOpenedApp');
        unawaited(_handleRemoteMessageTap(message));
      });

      _started = true;
      _retryAttempt = 0;
      _retryTimer?.cancel();
      _retryTimer = null;
      await flushPendingProductNavigation();
      _log('[W3][FCM] push service started');
    } catch (error, stack) {
      if (generation != _generation) return;
      _log('[W3][FCM] start failed: $error');
      if (kDebugMode) debugPrintStack(stackTrace: stack);
      _started = false;
      _scheduleRetry();
    } finally {
      if (generation == _generation) {
        _starting = false;
      }
    }
  }

  Future<void> stop() async {
    _log('[W3][FCM][LOGOUT_SYNC] begin');
    _generation += 1;
    _retryTimer?.cancel();
    _retryTimer = null;
    _retryAttempt = 0;
    _pendingProductId = null;
    await _tokenRefreshSub?.cancel();
    _tokenRefreshSub = null;
    await _foregroundSub?.cancel();
    _foregroundSub = null;
    await _openedSub?.cancel();
    _openedSub = null;
    final token = _currentToken;
    _currentToken = null;
    _started = false;
    _starting = false;
    if (token == null) {
      _log('[W3][FCM][LOGOUT_SYNC] no token to unregister');
      return;
    }
    try {
      await _repository.unregisterDeviceToken(token);
      _log('[W3][FCM][UNREGISTER] ok');
      _log('[W3][FCM][LOGOUT_SYNC] complete');
    } catch (error) {
      _log('[W3][FCM][UNREGISTER] failed: $error');
      _log('[W3][FCM][LOGOUT_SYNC] failed: $error');
    }
  }

  Future<void> _ensureAndroidChannel() async {
    if (_localNotificationsReady) return;
    await _ensureLocalNotificationChannel(
      _localNotifications,
      onResponse: (response) {
        _log('[W3][FCM] local notification response');
        unawaited(_openProduct(response.payload));
      },
      forceInitialize: true,
    );
    _localNotificationsReady = true;
  }

  Future<void> _showForegroundNotification(RemoteMessage message) async {
    _log('[W3][FCM] foreground message');
    await _ensureAndroidChannel();
    await _showLocalAlertNotification(
      plugin: _localNotifications,
      title: message.notification?.title ?? message.data['title'],
      body: message.notification?.body ?? message.data['body'],
      data: message.data,
      initializePlugin: false,
    );
    if (message.data['type'] == 'ALERT_MATCH' ||
        validNotificationProductId(message.data['productId']) != null) {
      final refresh = onAlertMatchReceived?.call();
      if (refresh != null) {
        unawaited(
          refresh.catchError((Object error) {
            _log('[W3][FCM] alert refresh after push failed: $error');
          }),
        );
      }
    }
  }

  Future<void> _handleRemoteMessageTap(RemoteMessage message) async {
    await _openProduct(alertMatchProductId(message.data));
  }

  Future<void> _openProduct(String? productId) async {
    final normalized = validNotificationProductId(productId);
    if (normalized == null) {
      _log('[W3][FCM] ignored invalid notification product id');
      return;
    }
    final handler = _onProductSelected;
    if (handler == null) {
      _pendingProductId = normalized;
      _log('[W3][FCM] queued product navigation');
      return;
    }
    _pendingProductId = null;
    _log('[W3][FCM] open product');
    await handler(normalized);
  }

  Future<void> _registerToken(String token) async {
    String platform = 'unknown';
    String? deviceId;
    if (Platform.isAndroid) {
      platform = 'android';
      final info = await DeviceInfoPlugin().androidInfo;
      deviceId = info.id;
    } else if (Platform.isIOS) {
      platform = 'ios';
      final info = await DeviceInfoPlugin().iosInfo;
      deviceId = info.identifierForVendor;
    }

    await _repository.registerDeviceToken(
      token: token,
      platform: platform,
      deviceId: deviceId,
    );
    _currentToken = token;
    _log('[W3][FCM][REGISTER] platform=$platform');
    _log('[W3][FCM][LOGIN_SYNC] token sync complete platform=$platform');
  }

  Future<void> _registerRefreshedToken(String token) async {
    try {
      _log('[W3][FCM][REFRESH] begin');
      await _registerToken(token);
      _retryAttempt = 0;
      _log('[W3][FCM][REFRESH] ok');
    } catch (error, stack) {
      _log('[W3][FCM][REFRESH] failed: $error');
      if (kDebugMode) debugPrintStack(stackTrace: stack);
      _started = false;
      _scheduleRetry();
    }
  }

  void _scheduleRetry() {
    if (_retryTimer?.isActive == true) return;
    final seconds = (1 << _retryAttempt.clamp(0, 5)) * 2;
    _retryAttempt += 1;
    _retryTimer = Timer(Duration(seconds: seconds), () {
      _retryTimer = null;
      unawaited(start());
    });
    _log('[W3][FCM] retry scheduled in ${seconds}s');
  }
}
