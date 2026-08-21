import 'dart:async';

import 'package:flutter/material.dart';

import '../core/di/app_dependencies.dart';
import '../core/session/session_manager.dart';
import '../features/auth/presentation/screens/login_screen.dart';
import '../features/auth/presentation/screens/splash_screen.dart';
import '../features/home/presentation/screens/home_shell_screen.dart';
import '../features/marketplace/presentation/screens/product_detail_screen.dart';

class OnePlaceApp extends StatefulWidget {
  const OnePlaceApp({
    super.key,
    this.autoRestoreSession = true,
  });

  final bool autoRestoreSession;

  @override
  State<OnePlaceApp> createState() => _OnePlaceAppState();
}

class _OnePlaceAppState extends State<OnePlaceApp> {
  final GlobalKey<NavigatorState> _navigatorKey = GlobalKey<NavigatorState>();
  String? _pendingProductId;
  bool _navigationScheduled = false;
  SessionStatus? _lastSessionStatus;

  @override
  void initState() {
    super.initState();
    AppDependencies.initialize();
    AppDependencies.pushNotificationService.onProductSelected =
        _openMatchedProduct;
    AppDependencies.sessionManager.addListener(_onSessionChanged);
    // Capture cold-start notification intents before HomeShell mounts.
    unawaited(
      AppDependencies.pushNotificationService.captureLaunchIntents(),
    );
    if (widget.autoRestoreSession) {
      unawaited(AppDependencies.sessionManager.restoreSession());
    }
  }

  void _onSessionChanged() {
    final status = AppDependencies.sessionManager.status;
    if (status == SessionStatus.unauthenticated) {
      _pendingProductId = null;
      _navigationScheduled = false;
      unawaited(AppDependencies.pushNotificationService.clearPendingNavigation());
    }
    if (status == SessionStatus.authenticated &&
        _lastSessionStatus != SessionStatus.authenticated) {
      unawaited(
        AppDependencies.pushNotificationService.flushPendingProductNavigation(),
      );
      _schedulePendingNavigation();
    }
    _lastSessionStatus = status;
  }

  Future<void> _openMatchedProduct(String productId) async {
    _pendingProductId = productId;
    _schedulePendingNavigation();
  }

  void _schedulePendingNavigation() {
    if (_navigationScheduled ||
        _pendingProductId == null ||
        AppDependencies.sessionManager.status != SessionStatus.authenticated) {
      return;
    }
    _navigationScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _navigationScheduled = false;
      if (!mounted) return;
      final navigator = _navigatorKey.currentState;
      final productId = _pendingProductId;
      if (navigator == null || productId == null) {
        _schedulePendingNavigation();
        return;
      }
      _pendingProductId = null;
      navigator.push(
        MaterialPageRoute(
          builder: (_) => ProductDetailScreen(
            productId: productId,
            marketplaceController: AppDependencies.marketplaceController,
          ),
        ),
      );
    });
  }

  @override
  void dispose() {
    AppDependencies.sessionManager.removeListener(_onSessionChanged);
    AppDependencies.pushNotificationService.onProductSelected = null;
    AppDependencies.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      navigatorKey: _navigatorKey,
      title: 'One Place',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF2E7D32)),
        useMaterial3: true,
        inputDecorationTheme: const InputDecorationTheme(
          border: OutlineInputBorder(),
          alignLabelWithHint: true,
        ),
        snackBarTheme: const SnackBarThemeData(
          behavior: SnackBarBehavior.floating,
        ),
        filledButtonTheme: FilledButtonThemeData(
          style: FilledButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
          ),
        ),
        outlinedButtonTheme: OutlinedButtonThemeData(
          style: OutlinedButton.styleFrom(
            minimumSize: const Size.fromHeight(48),
          ),
        ),
      ),
      home: AnimatedBuilder(
        animation: AppDependencies.sessionManager,
        builder: (context, _) {
          switch (AppDependencies.sessionManager.status) {
            case SessionStatus.unknown:
              if (!widget.autoRestoreSession) {
                return const LoginScreen();
              }
              return const SplashScreen();
            case SessionStatus.authenticated:
              return const HomeShellScreen();
            case SessionStatus.unauthenticated:
              return const LoginScreen();
          }
        },
      ),
    );
  }
}
