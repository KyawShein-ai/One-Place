import 'package:flutter/material.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../favorites/presentation/screens/favorites_screen.dart';
import '../../../marketplace/presentation/screens/marketplace_screen.dart';
import '../../../marketplace/presentation/screens/nearby_screen.dart';
import '../../../marketplace/presentation/screens/store_screen.dart';
import '../../../profile/presentation/screens/profile_screen.dart';

/// Exposes whether a home tab is currently visible inside [IndexedStack].
class ActiveTabScope extends InheritedWidget {
  const ActiveTabScope({
    super.key,
    required this.isActive,
    required super.child,
  });

  final bool isActive;

  static bool of(BuildContext context) {
    return context
            .dependOnInheritedWidgetOfExactType<ActiveTabScope>()
            ?.isActive ??
        true;
  }

  @override
  bool updateShouldNotify(ActiveTabScope oldWidget) =>
      isActive != oldWidget.isActive;
}

class HomeShellScreen extends StatefulWidget {
  const HomeShellScreen({super.key});

  @override
  State<HomeShellScreen> createState() => _HomeShellScreenState();
}

class _HomeShellScreenState extends State<HomeShellScreen>
    with WidgetsBindingObserver {
  int _currentIndex = 0;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      AppDependencies.pushNotificationService.start();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      AppDependencies.pushNotificationService.start();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(
        // Keep every tab mounted so Store's FlutterMap (and in-memory tiles)
        // survive tab switches. Do not lazy-build Store — that delays first paint.
        index: _currentIndex,
        children: [
          ActiveTabScope(
            isActive: _currentIndex == 0,
            child: MarketplaceScreen(
              marketplaceController: AppDependencies.marketplaceController,
            ),
          ),
          ActiveTabScope(
            isActive: _currentIndex == 1,
            child: NearbyScreen(
              marketplaceController: AppDependencies.marketplaceController,
            ),
          ),
          ActiveTabScope(
            isActive: _currentIndex == 2,
            child: StoreScreen(
              marketplaceController: AppDependencies.marketplaceController,
            ),
          ),
          ActiveTabScope(
            isActive: _currentIndex == 3,
            child: FavoritesScreen(
              favoritesController: AppDependencies.favoritesController,
              marketplaceController: AppDependencies.marketplaceController,
            ),
          ),
          ActiveTabScope(
            isActive: _currentIndex == 4,
            child: ProfileScreen(
              sessionManager: AppDependencies.sessionManager,
              profileController: AppDependencies.profileController,
            ),
          ),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _currentIndex,
        onDestinationSelected: (index) {
          setState(() => _currentIndex = index);
        },
        destinations: const [
          NavigationDestination(
            icon: Icon(Icons.storefront_outlined),
            selectedIcon: Icon(Icons.storefront),
            label: 'Browse',
          ),
          NavigationDestination(
            icon: Icon(Icons.near_me_outlined),
            selectedIcon: Icon(Icons.near_me),
            label: 'Nearby',
          ),
          NavigationDestination(
            icon: Icon(Icons.store_outlined),
            selectedIcon: Icon(Icons.store),
            label: 'Store',
          ),
          NavigationDestination(
            icon: Icon(Icons.favorite_border),
            selectedIcon: Icon(Icons.favorite),
            label: 'Favorites',
          ),
          NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Profile',
          ),
        ],
      ),
    );
  }
}
