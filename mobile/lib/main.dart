import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'app/app.dart';
import 'core/config/app_config.dart';
import 'features/alerts/presentation/services/push_notification_service.dart';

void main() {
  // ensureInitialized and runApp must run in the same zone.
  runZonedGuarded(
    () async {
      WidgetsFlutterBinding.ensureInitialized();

      FlutterError.onError = (details) {
        FlutterError.presentError(details);
        if (kDebugMode) {
          debugPrint('Flutter error: ${details.exceptionAsString()}');
        }
      };

      PlatformDispatcher.instance.onError = (error, stack) {
        if (kDebugMode) {
          debugPrint('Platform error: $error');
          debugPrintStack(stackTrace: stack);
        }
        return true;
      };

      try {
        if (Firebase.apps.isEmpty) {
          await Firebase.initializeApp();
        }
        FirebaseMessaging.onBackgroundMessage(
            firebaseMessagingBackgroundHandler);
      } catch (error, stack) {
        if (kDebugMode) {
          debugPrint('Firebase init deferred: $error');
          debugPrintStack(stackTrace: stack);
        }
      }

      try {
        await AppConfig.configure();
      } on StateError catch (error) {
        runApp(_MisconfiguredApiApp(message: error.message));
        return;
      }

      runApp(const OnePlaceApp());
    },
    (error, stackTrace) {
      if (kDebugMode) {
        debugPrint('Uncaught zone error: $error');
        debugPrintStack(stackTrace: stackTrace);
      }
    },
  );
}

/// Shown only when a release/profile build is missing a valid API dart-define.
class _MisconfiguredApiApp extends StatelessWidget {
  const _MisconfiguredApiApp({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      home: Scaffold(
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Center(
              child: Text(
                message,
                textAlign: TextAlign.center,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
