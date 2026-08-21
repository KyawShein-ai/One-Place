import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:geolocator/geolocator.dart';
import 'package:latlong2/latlong.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/utils/popularity.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../home/presentation/screens/home_shell_screen.dart';
import '../../../market/presentation/screens/market_open_screen.dart';
import '../../domain/entities/business_store.dart';
import '../controllers/marketplace_controller.dart';
import '../controllers/store_discovery_controller.dart';
import '../widgets/store_map_controls.dart';
import '../widgets/store_map_view.dart';
import '../widgets/store_seller_card.dart';
import 'create_edit_product_screen.dart';
import 'my_listings_screen.dart';
import 'seller_store_screen.dart';

class StoreScreen extends StatefulWidget {
  const StoreScreen({
    super.key,
    required this.marketplaceController,
  });

  final MarketplaceController marketplaceController;

  @override
  State<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends State<StoreScreen> {
  static const _collapsedSheet = 0.28;
  static const _midSheet = 0.54;
  static const _expandedSheet = 0.92;

  late final StoreDiscoveryController _discovery;
  final MapController _mapController = MapController();
  final DraggableScrollableController _sheetController =
      DraggableScrollableController();
  final ValueNotifier<bool> _sheetExpanded = ValueNotifier(false);
  final ValueNotifier<double> _sheetSize = ValueNotifier(_collapsedSheet);
  final ValueNotifier<Offset> _calloutOffset = ValueNotifier(Offset.zero);

  bool _initialLoadRequested = false;
  bool _mapReady = false;
  bool _didFitInitialCamera = false;
  bool _sheetExtentScheduled = false;
  DateTime? _lastCalloutStamp;
  final ValueNotifier<LatLng?> _userLocation = ValueNotifier(null);

  bool get _isSeller {
    final user = AppDependencies.sessionManager.currentUser;
    return user != null && (user.role == 'seller' || user.role == 'admin');
  }

  @override
  void initState() {
    super.initState();
    _discovery = StoreDiscoveryController(
      AppDependencies.createProductRepository(),
    );
    _discovery.addListener(_onDiscoveryUpdate);
    _sheetController.addListener(_onSheetExtent);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!ActiveTabScope.of(context) || _initialLoadRequested) return;
    _initialLoadRequested = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      _discovery.refresh();
      _maybeReadUserLocation(requestPermission: false);
    });
  }

  @override
  void dispose() {
    _discovery.removeListener(_onDiscoveryUpdate);
    _sheetController.removeListener(_onSheetExtent);
    _discovery.dispose();
    _mapController.dispose();
    _sheetController.dispose();
    _sheetExpanded.dispose();
    _sheetSize.dispose();
    _calloutOffset.dispose();
    _userLocation.dispose();
    super.dispose();
  }

  void _onDiscoveryUpdate() {
    if (!mounted) return;
    _fitInitialCameraIfNeeded();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _syncCalloutOffset();
    });
  }

  void _onMapReady() {
    if (!mounted) return;
    _mapReady = true;
    _fitInitialCameraIfNeeded();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _syncCalloutOffset();
    });
  }

  void _onCameraMoved(MapCamera camera, bool hasGesture) {
    if (!mounted) return;
    if (_sheetExpanded.value) return;
    final tab = context.getInheritedWidgetOfExactType<ActiveTabScope>();
    if (tab != null && !tab.isActive) return;
    if (hasGesture) {
      final now = DateTime.now();
      final last = _lastCalloutStamp;
      if (last != null &&
          now.difference(last) < const Duration(milliseconds: 32)) {
        return;
      }
      _lastCalloutStamp = now;
    } else {
      _lastCalloutStamp = null;
    }
    _syncCalloutOffset();
  }

  void _syncCalloutOffset() {
    if (!_mapReady || !mounted) return;
    final store = _discovery.selectedStore;
    if (store == null || !store.hasMapLocation) return;
    final next = storeCalloutOffset(
      mapController: _mapController,
      store: store,
      size: MediaQuery.sizeOf(context),
      padding: MediaQuery.paddingOf(context),
    );
    if ((_calloutOffset.value - next).distanceSquared > 0.25) {
      _calloutOffset.value = next;
    }
  }

  void _onSheetExtent() {
    if (!_sheetController.isAttached || _sheetExtentScheduled) return;
    _sheetExtentScheduled = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _sheetExtentScheduled = false;
      if (!mounted || !_sheetController.isAttached) return;
      final size = _sheetController.size;
      if ((_sheetSize.value - size).abs() > 0.004) {
        _sheetSize.value = size;
      }
      final expanded = size >= _midSheet - 0.04;
      if (_sheetExpanded.value != expanded) {
        _sheetExpanded.value = expanded;
        if (!expanded) _syncCalloutOffset();
      }
    });
  }

  void _fitInitialCameraIfNeeded() {
    if (_didFitInitialCamera || !_mapReady) return;
    final selected = _discovery.selectedStore;
    if (selected != null && selected.hasMapLocation) {
      _didFitInitialCamera = true;
      moveMapToStore(_mapController, selected);
    }
  }

  Future<void> _maybeReadUserLocation({required bool requestPermission}) async {
    try {
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied && requestPermission) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        if (requestPermission && mounted) {
          AppFeedback.showError(
            context,
            'Location permission is needed to show your position.',
          );
        }
        return;
      }
      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) {
        if (requestPermission && mounted) {
          AppFeedback.showError(
            context,
            'Turn on location services to use My Location.',
          );
        }
        return;
      }
      final position = await Geolocator.getLastKnownPosition() ??
          await Geolocator.getCurrentPosition(
            locationSettings: const LocationSettings(
              accuracy: LocationAccuracy.medium,
              timeLimit: Duration(seconds: 8),
            ),
          );
      if (!mounted) return;
      final latitude = position.latitude;
      final longitude = position.longitude;
      if (!latitude.isFinite ||
          !longitude.isFinite ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180 ||
          (latitude == 0 && longitude == 0)) {
        if (requestPermission) {
          AppFeedback.showError(context, 'Unable to read a valid location.');
        }
        return;
      }
      _userLocation.value = LatLng(latitude, longitude);
      if (requestPermission && _mapReady) {
        await moveMapToPoint(_mapController, _userLocation.value!, zoom: 15);
      }
    } catch (_) {
      if (requestPermission && mounted) {
        AppFeedback.showError(context, 'Unable to read your location.');
      }
    }
  }

  Future<void> _selectStore(String storeId) async {
    _discovery.selectStore(storeId);
    if (!mounted) return;
    await _revealMapIfCovered();
    if (!mounted) return;
    final store = _discovery.selectedStore;
    if (store != null && _mapReady) {
      await moveMapToStore(_mapController, store);
      if (mounted) _syncCalloutOffset();
    }
  }

  Future<void> _revealMapIfCovered() async {
    if (!_sheetController.isAttached) return;
    if (_sheetController.size < _expandedSheet - 0.08) return;
    try {
      await _sheetController.animateTo(
        _midSheet,
        duration: const Duration(milliseconds: 240),
        curve: Curves.easeOutCubic,
      );
    } catch (_) {}
  }

  Future<void> _collapseSheet() async {
    if (!_sheetController.isAttached) return;
    try {
      await _sheetController.animateTo(
        MediaQuery.sizeOf(context).height < 680 ? 0.34 : _collapsedSheet,
        duration: const Duration(milliseconds: 280),
        curve: Curves.easeOutCubic,
      );
    } catch (_) {}
  }

  Future<void> _openDirections(BusinessStore store) async {
    if (!store.hasMapLocation) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        'Directions unavailable for this store.',
      );
      return;
    }
    await _selectStore(store.id);
    if (!mounted) return;
    await _collapseSheet();
    if (!mounted || !_mapReady) return;
    await moveMapToStore(_mapController, store, zoom: 16);
  }

  void _openSellerStore(BusinessStore store) {
    if (!isMongoObjectId(store.id)) {
      AppFeedback.showError(context, 'This store is unavailable.');
      return;
    }
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => SellerStoreScreen(
          sellerId: store.id,
          storeName: store.storeName,
          store: store,
          marketplaceController: widget.marketplaceController,
        ),
      ),
    );
  }

  Future<void> _openFilters() async {
    final applied = await showModalBottomSheet<_StoreFilterResult>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) {
        return _StoreFilterSheet(
          initialCity: _discovery.city ?? '',
          initialVerifiedOnly: _discovery.verifiedOnly,
        );
      },
    );
    if (applied != null && mounted) {
      _didFitInitialCamera = false;
      await _discovery.applyFilters(
        city: applied.city,
        verifiedOnly: applied.verifiedOnly,
      );
    }
  }

  Future<void> _openSellerTools() async {
    final value = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (context) {
        return SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.inventory_2_outlined),
                title: const Text('My listings'),
                onTap: () => Navigator.pop(context, 'listings'),
              ),
              ListTile(
                leading: const Icon(Icons.add_box_outlined),
                title: const Text('Create listing'),
                onTap: () => Navigator.pop(context, 'create'),
              ),
              ListTile(
                leading: const Icon(Icons.storefront_outlined),
                title: const Text('Open a Market'),
                onTap: () => Navigator.pop(context, 'market'),
              ),
            ],
          ),
        );
      },
    );
    if (!mounted || value == null) return;
    if (value == 'listings') {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => MyListingsScreen(
            marketplaceController: widget.marketplaceController,
          ),
        ),
      );
    } else if (value == 'create') {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => CreateEditProductScreen(
            marketplaceController: widget.marketplaceController,
          ),
        ),
      );
    } else if (value == 'market') {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => const MarketOpenScreen(),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final collapsed =
        MediaQuery.sizeOf(context).height < 680 ? 0.34 : _collapsedSheet;
    return Scaffold(
      backgroundColor: storeMapCanvas,
      body: Stack(
        children: [
          Positioned.fill(
            child: RepaintBoundary(
              child: _StoreMapHost(
                discovery: _discovery,
                mapController: _mapController,
                userLocation: _userLocation,
                onSelectStore: _selectStore,
                onMapReady: _onMapReady,
                onPositionChanged: _onCameraMoved,
              ),
            ),
          ),
          AnimatedBuilder(
            animation: _discovery,
            builder: (context, _) {
              final selected = _discovery.selectedStore;
              return ValueListenableBuilder<bool>(
                valueListenable: _sheetExpanded,
                builder: (context, expanded, __) {
                  if (expanded ||
                      selected == null ||
                      !selected.hasMapLocation) {
                    return const SizedBox.shrink();
                  }
                  return ValueListenableBuilder<Offset>(
                    valueListenable: _calloutOffset,
                    child: StoreSelectedInfoCard(
                      key: ValueKey('store-callout-${selected.id}'),
                      store: selected,
                      onTap: () => _selectStore(selected.id),
                    ),
                    builder: (context, offset, child) {
                      return Positioned(
                        left: offset.dx,
                        top: offset.dy,
                        child: child!,
                      );
                    },
                  );
                },
              );
            },
          ),
          AnimatedBuilder(
            animation: _discovery,
            builder: (context, _) {
              return _StoreBottomSheet(
                controller: _discovery,
                sheetController: _sheetController,
                collapsed: collapsed,
                mid: _midSheet,
                expanded: _expandedSheet,
                sheetExpanded: _sheetExpanded,
                isSeller: _isSeller,
                onSelect: _selectStore,
                onViewProducts: _openSellerStore,
                onDirections: _openDirections,
                onFilter: _openFilters,
                onSellerTools: _openSellerTools,
                onRetry: () {
                  _didFitInitialCamera = false;
                  return _discovery.refresh();
                },
              );
            },
          ),
          ValueListenableBuilder<bool>(
            valueListenable: _sheetExpanded,
            builder: (context, expanded, _) {
              if (expanded) return const SizedBox.shrink();
              return ValueListenableBuilder<double>(
                valueListenable: _sheetSize,
                builder: (context, extent, __) {
                  final height = MediaQuery.sizeOf(context).height;
                  return Positioned(
                    left: 12,
                    right: 12,
                    bottom: height * extent + 12,
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.end,
                      children: [
                        const Flexible(child: _MapAttribution()),
                        const SizedBox(width: 12),
                        StoreMapControls(
                          onMyLocation: () => _maybeReadUserLocation(
                            requestPermission: true,
                          ),
                          onZoomIn: () => zoomMapBy(_mapController, 1),
                          onZoomOut: () => zoomMapBy(_mapController, -1),
                        ),
                      ],
                    ),
                  );
                },
              );
            },
          ),
        ],
      ),
    );
  }
}

class _StoreMapHost extends StatefulWidget {
  const _StoreMapHost({
    required this.discovery,
    required this.mapController,
    required this.userLocation,
    required this.onSelectStore,
    required this.onMapReady,
    required this.onPositionChanged,
  });

  final StoreDiscoveryController discovery;
  final MapController mapController;
  final ValueListenable<LatLng?> userLocation;
  final ValueChanged<String> onSelectStore;
  final VoidCallback onMapReady;
  final void Function(MapCamera camera, bool hasGesture) onPositionChanged;

  @override
  State<_StoreMapHost> createState() => _StoreMapHostState();
}

class _StoreMapHostState extends State<_StoreMapHost> {
  late List<BusinessStore> _stores;
  late String? _selectedStoreId;

  @override
  void initState() {
    super.initState();
    _stores = widget.discovery.stores;
    _selectedStoreId = widget.discovery.selectedStoreId;
    widget.discovery.addListener(_onDiscovery);
  }

  @override
  void dispose() {
    widget.discovery.removeListener(_onDiscovery);
    super.dispose();
  }

  void _onDiscovery() {
    final stores = widget.discovery.stores;
    final selected = widget.discovery.selectedStoreId;
    if (identical(stores, _stores) && selected == _selectedStoreId) return;
    if (!mounted) return;
    setState(() {
      _stores = stores;
      _selectedStoreId = selected;
    });
  }

  @override
  Widget build(BuildContext context) {
    return StoreMapView(
      mapController: widget.mapController,
      stores: _stores,
      selectedStoreId: _selectedStoreId,
      userLocation: widget.userLocation,
      onSelectStore: widget.onSelectStore,
      onMapReady: widget.onMapReady,
      onPositionChanged: widget.onPositionChanged,
    );
  }
}

class _MapAttribution extends StatelessWidget {
  const _MapAttribution();

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.bottomLeft,
      child: Material(
        color: Colors.white.withValues(alpha: 0.92),
        elevation: 1,
        shadowColor: Colors.black.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
        child: const Padding(
          padding: EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          child: Text(
            '© OpenStreetMap · © CARTO',
            style: TextStyle(fontSize: 10, color: Color(0xFF4B5563)),
          ),
        ),
      ),
    );
  }
}

class _StoreBottomSheet extends StatelessWidget {
  const _StoreBottomSheet({
    required this.controller,
    required this.sheetController,
    required this.collapsed,
    required this.mid,
    required this.expanded,
    required this.sheetExpanded,
    required this.isSeller,
    required this.onSelect,
    required this.onViewProducts,
    required this.onDirections,
    required this.onFilter,
    required this.onSellerTools,
    required this.onRetry,
  });

  final StoreDiscoveryController controller;
  final DraggableScrollableController sheetController;
  final double collapsed;
  final double mid;
  final double expanded;
  final ValueNotifier<bool> sheetExpanded;
  final bool isSeller;
  final ValueChanged<String> onSelect;
  final ValueChanged<BusinessStore> onViewProducts;
  final ValueChanged<BusinessStore> onDirections;
  final VoidCallback onFilter;
  final VoidCallback onSellerTools;
  final Future<void> Function() onRetry;

  @override
  Widget build(BuildContext context) {
    final bottomInset = MediaQuery.paddingOf(context).bottom;
    return NotificationListener<DraggableScrollableNotification>(
      onNotification: (notification) {
        final isExpanded = notification.extent >= mid - 0.04;
        if (sheetExpanded.value != isExpanded) {
          sheetExpanded.value = isExpanded;
        }
        return false;
      },
      child: DraggableScrollableSheet(
        controller: sheetController,
        minChildSize: collapsed,
        initialChildSize: collapsed,
        maxChildSize: expanded,
        snap: true,
        snapSizes: [collapsed, mid, expanded],
        builder: (context, scrollController) {
          return Material(
            color: Colors.white,
            elevation: 16,
            shadowColor: Colors.black.withValues(alpha: 0.22),
            borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
            clipBehavior: Clip.antiAlias,
            child: ValueListenableBuilder<bool>(
              valueListenable: sheetExpanded,
              builder: (context, isExpanded, _) {
                final selected = controller.selectedStore;
                return CustomScrollView(
                  controller: scrollController,
                  slivers: [
                    const SliverToBoxAdapter(child: _SheetHandle()),
                    SliverToBoxAdapter(
                      child: _SheetToolbar(
                        expanded: isExpanded,
                        storeCount: controller.stores.length,
                        filterActive: controller.hasFilters,
                        isSeller: isSeller,
                        onFilter: onFilter,
                        onSellerTools: onSellerTools,
                      ),
                    ),
                    if (controller.errorMessage != null &&
                        controller.stores.isNotEmpty)
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
                          child: _SheetMessage(
                            message: controller.errorMessage!,
                            actionLabel: controller.loadMoreFailed
                                ? 'Load more'
                                : 'Retry',
                            onAction: controller.loadMoreFailed
                                ? controller.retryLoadMore
                                : onRetry,
                          ),
                        ),
                      ),
                    if (controller.isLoading && controller.stores.isEmpty)
                      const SliverFillRemaining(
                        hasScrollBody: false,
                        child: _StoreCardSkeleton(),
                      )
                    else if (controller.errorMessage != null &&
                        controller.stores.isEmpty)
                      SliverFillRemaining(
                        hasScrollBody: false,
                        child: _SheetMessage(
                          message: controller.errorMessage!,
                          actionLabel: 'Retry',
                          onAction: onRetry,
                        ),
                      )
                    else if (controller.stores.isEmpty)
                      const SliverFillRemaining(
                        hasScrollBody: false,
                        child: _SheetMessage(
                          message: 'No stores available nearby.',
                        ),
                      )
                    else if (!isExpanded && selected != null)
                      SliverToBoxAdapter(
                        child: Padding(
                          padding: EdgeInsets.fromLTRB(
                            16,
                            0,
                            16,
                            12 + bottomInset,
                          ),
                          child: StoreSellerCard(
                            store: selected,
                            selected: true,
                            compact: true,
                            onTap: () => onSelect(selected.id),
                            onViewProducts: () => onViewProducts(selected),
                            onDirections: () => onDirections(selected),
                          ),
                        ),
                      )
                    else if (isExpanded)
                      SliverPadding(
                        padding:
                            EdgeInsets.fromLTRB(16, 0, 16, 24 + bottomInset),
                        sliver: SliverList(
                          delegate: SliverChildBuilderDelegate(
                            (context, index) {
                              if (index >= controller.stores.length) {
                                if (controller.loadMoreFailed) {
                                  return Padding(
                                    padding:
                                        const EdgeInsets.symmetric(vertical: 8),
                                    child: Center(
                                      child: TextButton(
                                        onPressed: controller.retryLoadMore,
                                        child: const Text('Load more'),
                                      ),
                                    ),
                                  );
                                }
                                if (controller.hasMore &&
                                    !controller.isLoadingMore) {
                                  WidgetsBinding.instance
                                      .addPostFrameCallback((_) {
                                    controller.loadMore();
                                  });
                                }
                                return const Padding(
                                  padding: EdgeInsets.symmetric(vertical: 16),
                                  child: Center(
                                    child: CircularProgressIndicator(),
                                  ),
                                );
                              }
                              final store = controller.stores[index];
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 12),
                                child: StoreSellerCard(
                                  key: ValueKey('store-card-${store.id}'),
                                  store: store,
                                  selected:
                                      store.id == controller.selectedStoreId,
                                  onTap: () => onSelect(store.id),
                                  onViewProducts: () => onViewProducts(store),
                                  onDirections: () => onDirections(store),
                                ),
                              );
                            },
                            childCount: controller.stores.length +
                                (controller.hasMore ||
                                        controller.isLoadingMore ||
                                        controller.loadMoreFailed
                                    ? 1
                                    : 0),
                          ),
                        ),
                      )
                    else
                      const SliverToBoxAdapter(child: SizedBox.shrink()),
                  ],
                );
              },
            ),
          );
        },
      ),
    );
  }
}

class _SheetHandle extends StatelessWidget {
  const _SheetHandle();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 8, bottom: 2),
      child: Center(
        child: Semantics(
          label: 'Swipe up to explore stores',
          child: const SizedBox(
            width: 36,
            height: 4,
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: Color(0xFFD1D5DB),
                borderRadius: BorderRadius.all(Radius.circular(99)),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SheetToolbar extends StatelessWidget {
  const _SheetToolbar({
    required this.expanded,
    required this.storeCount,
    required this.filterActive,
    required this.isSeller,
    required this.onFilter,
    required this.onSellerTools,
  });

  final bool expanded;
  final int storeCount;
  final bool filterActive;
  final bool isSeller;
  final VoidCallback onFilter;
  final VoidCallback onSellerTools;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 0, 4, 4),
      child: Row(
        children: [
          Icon(
            expanded ? Icons.keyboard_arrow_down : Icons.keyboard_arrow_up,
            size: 18,
            color: theme.colorScheme.onSurfaceVariant,
          ),
          const SizedBox(width: 4),
          Expanded(
            child: Text(
              expanded
                  ? (storeCount > 0 ? 'Stores · $storeCount' : 'Stores')
                  : 'Stores',
              style: theme.textTheme.labelLarge?.copyWith(
                fontWeight: FontWeight.w600,
                color: const Color(0xFF374151),
              ),
            ),
          ),
          IconButton(
            tooltip: 'Filters',
            visualDensity: VisualDensity.compact,
            onPressed: onFilter,
            icon: Badge(
              isLabelVisible: filterActive,
              smallSize: 8,
              child: const Icon(Icons.tune, size: 20),
            ),
          ),
          if (isSeller)
            IconButton(
              tooltip: 'Seller tools',
              visualDensity: VisualDensity.compact,
              onPressed: onSellerTools,
              icon: const Icon(Icons.more_horiz, size: 22),
            ),
        ],
      ),
    );
  }
}

class _StoreCardSkeleton extends StatelessWidget {
  const _StoreCardSkeleton();

  @override
  Widget build(BuildContext context) {
    final color = Theme.of(context).colorScheme.surfaceContainerHighest;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      child: Column(
        children: [
          Container(
            height: 72,
            decoration: BoxDecoration(
              color: color,
              borderRadius: BorderRadius.circular(16),
            ),
          ),
          const SizedBox(height: 16),
          const CircularProgressIndicator(),
        ],
      ),
    );
  }
}

class _SheetMessage extends StatelessWidget {
  const _SheetMessage({
    required this.message,
    this.actionLabel,
    this.onAction,
  });

  final String message;
  final String? actionLabel;
  final Future<void> Function()? onAction;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Text(message, textAlign: TextAlign.center),
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: 12),
            FilledButton(
              onPressed: () {
                onAction!();
              },
              child: Text(actionLabel!),
            ),
          ],
        ],
      ),
    );
  }
}

class _StoreFilterResult {
  const _StoreFilterResult({
    required this.city,
    required this.verifiedOnly,
  });

  final String city;
  final bool verifiedOnly;
}

class _StoreFilterSheet extends StatefulWidget {
  const _StoreFilterSheet({
    required this.initialCity,
    required this.initialVerifiedOnly,
  });

  final String initialCity;
  final bool initialVerifiedOnly;

  @override
  State<_StoreFilterSheet> createState() => _StoreFilterSheetState();
}

class _StoreFilterSheetState extends State<_StoreFilterSheet> {
  late final TextEditingController _cityController;
  late bool _verifiedOnly;

  @override
  void initState() {
    super.initState();
    _cityController = TextEditingController(text: widget.initialCity);
    _verifiedOnly = widget.initialVerifiedOnly;
  }

  @override
  void dispose() {
    _cityController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.only(
          left: 20,
          right: 20,
          top: 8,
          bottom: MediaQuery.viewInsetsOf(context).bottom + 20,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Filters', style: Theme.of(context).textTheme.titleLarge),
              const SizedBox(height: 16),
              TextField(
                controller: _cityController,
                decoration: const InputDecoration(
                  labelText: 'City',
                  hintText: 'Filter by city or address',
                ),
              ),
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Verified businesses only'),
                value: _verifiedOnly,
                onChanged: (value) => setState(() => _verifiedOnly = value),
              ),
              const SizedBox(height: 12),
              FilledButton(
                onPressed: () => Navigator.pop(
                  context,
                  _StoreFilterResult(
                    city: _cityController.text,
                    verifiedOnly: _verifiedOnly,
                  ),
                ),
                child: const Text('Apply filters'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
