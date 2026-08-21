import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

import '../../domain/entities/business_store.dart';
import 'store_tile_cache.dart';

const yangonCenter = LatLng(16.8409, 96.1735);

/// Voyager land/canvas fill so unloaded tiles do not flash dark.
const storeMapCanvas = Color(0xFFE7EEF2);
const storeMarkerBlue = Color(0xFF3B5BDB);
const storeMarkerSelected = Color(0xFFE8892C);

class StoreMapView extends StatefulWidget {
  const StoreMapView({
    super.key,
    required this.mapController,
    required this.stores,
    required this.selectedStoreId,
    required this.onSelectStore,
    required this.userLocation,
    this.onMapReady,
    this.onPositionChanged,
  });

  final MapController mapController;
  final List<BusinessStore> stores;
  final String? selectedStoreId;
  final ValueChanged<String> onSelectStore;
  final ValueListenable<LatLng?> userLocation;
  final VoidCallback? onMapReady;
  final void Function(MapCamera camera, bool hasGesture)? onPositionChanged;

  @override
  State<StoreMapView> createState() => _StoreMapViewState();
}

class _StoreMapViewState extends State<StoreMapView> {
  List<BusinessStore> _mappable = const [];
  late final MapOptions _options;
  late final StoreCachedTileProvider _tileProvider;

  @override
  void initState() {
    super.initState();
    _syncMappable();
    _tileProvider = StoreCachedTileProvider();
    unawaited(StoreTileDiskCache.instance.ensureReady());
    _options = MapOptions(
      initialCenter: yangonCenter,
      initialZoom: 12.5,
      minZoom: 5,
      maxZoom: 18,
      backgroundColor: storeMapCanvas,
      interactionOptions: const InteractionOptions(
        flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
      ),
      onMapReady: _handleMapReady,
      onPositionChanged: _handlePositionChanged,
    );
  }

  @override
  void didUpdateWidget(covariant StoreMapView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (!identical(oldWidget.stores, widget.stores)) {
      _syncMappable();
    }
  }

  void _handleMapReady() {
    widget.onMapReady?.call();
  }

  void _handlePositionChanged(MapCamera camera, bool hasGesture) {
    widget.onPositionChanged?.call(camera, hasGesture);
  }

  void _syncMappable() {
    _mappable = [
      for (final store in widget.stores)
        if (store.hasMapLocation) store,
    ];
  }

  @override
  Widget build(BuildContext context) {
    return FlutterMap(
      mapController: widget.mapController,
      options: _options,
      children: [
        _StoreBasemapLayer(tileProvider: _tileProvider),
        ValueListenableBuilder<LatLng?>(
          valueListenable: widget.userLocation,
          builder: (context, userLocation, _) {
            return MarkerLayer(
              markers: [
                if (userLocation != null)
                  Marker(
                    point: userLocation,
                    width: 18,
                    height: 18,
                    alignment: Alignment.center,
                    child: Semantics(
                      label: 'Your location',
                      child: DecoratedBox(
                        decoration: BoxDecoration(
                          color: const Color(0xFF2563EB),
                          shape: BoxShape.circle,
                          border: Border.all(color: Colors.white, width: 2.5),
                          boxShadow: const [
                            BoxShadow(
                              color: Color(0x33000000),
                              blurRadius: 5,
                            ),
                          ],
                        ),
                      ),
                    ),
                  ),
                for (final store in _mappable)
                  Marker(
                    key: ValueKey(store.markerKey),
                    point: LatLng(store.latitude!, store.longitude!),
                    width: 44,
                    height: 44,
                    alignment: Alignment.center,
                    child: GestureDetector(
                      onTap: () => widget.onSelectStore(store.id),
                      child: _StoreMarker(
                        selected: store.id == widget.selectedStoreId,
                        verified: store.verified,
                        label: store.storeName,
                      ),
                    ),
                  ),
              ],
            );
          },
        ),
      ],
    );
  }
}

/// Official CARTO Voyager raster tiles. Same free provider as before.
class _StoreBasemapLayer extends StatelessWidget {
  const _StoreBasemapLayer({required this.tileProvider});

  final TileProvider tileProvider;

  @override
  Widget build(BuildContext context) {
    return TileLayer(
      urlTemplate:
          'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
      subdomains: const ['a', 'b', 'c', 'd'],
      userAgentPackageName: 'one_place_mobile',
      retinaMode: false,
      tileDisplay: const TileDisplay.instantaneous(),
      keepBuffer: 2,
      panBuffer: 1,
      tileProvider: tileProvider,
      errorTileCallback: _ignoreStoreTileError,
    );
  }
}

void _ignoreStoreTileError(TileImage tile, Object error, StackTrace? stack) {}

Offset storeCalloutOffset({
  required MapController mapController,
  required BusinessStore store,
  required Size size,
  required EdgeInsets padding,
}) {
  Offset? screen;
  try {
    if (store.hasMapLocation) {
      final point = mapController.camera.latLngToScreenPoint(
        LatLng(store.latitude!, store.longitude!),
      );
      screen = Offset(point.x, point.y);
    }
  } catch (_) {
    screen = null;
  }

  final left =
      screen == null ? 16.0 : (screen.dx - 88).clamp(12.0, size.width - 188);
  final top = screen == null
      ? padding.top + 12
      : (screen.dy - 64).clamp(padding.top + 8, size.height * 0.38);
  return Offset(left, top);
}

class _StoreMarker extends StatelessWidget {
  const _StoreMarker({
    required this.selected,
    required this.verified,
    required this.label,
  });

  final bool selected;
  final bool verified;
  final String label;

  @override
  Widget build(BuildContext context) {
    final size = selected ? 36.0 : 26.0;
    final fill = selected ? storeMarkerSelected : storeMarkerBlue;
    return Semantics(
      button: true,
      selected: selected,
      label: selected ? 'Selected store $label' : 'Store $label',
      child: Center(
        child: SizedBox(
          width: size,
          height: size,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: fill,
              shape: BoxShape.circle,
              border: Border.all(
                color: Colors.white,
                width: selected ? 2.5 : 2,
              ),
              boxShadow: [
                BoxShadow(
                  color: Colors.black.withValues(alpha: selected ? 0.28 : 0.16),
                  blurRadius: selected ? 8 : 4,
                  offset: const Offset(0, 1),
                ),
              ],
            ),
            child: Icon(
              verified ? Icons.storefront : Icons.store_outlined,
              size: selected ? 16 : 12,
              color: Colors.white,
            ),
          ),
        ),
      ),
    );
  }
}

Future<void> moveMapToStore(
  MapController controller,
  BusinessStore store, {
  double zoom = 15.2,
}) async {
  if (!store.hasMapLocation) return;
  try {
    final current = controller.camera.zoom;
    final targetZoom = zoom > current ? zoom : (current < 13 ? 14.5 : current);
    controller.move(LatLng(store.latitude!, store.longitude!), targetZoom);
  } catch (_) {
    // Map may not be ready yet; selection still updates the sheet.
  }
}

Future<void> moveMapToPoint(
  MapController controller,
  LatLng point, {
  double zoom = 15,
}) async {
  try {
    controller.move(point, zoom);
  } catch (_) {}
}

void zoomMapBy(MapController controller, double delta) {
  try {
    final camera = controller.camera;
    final next = (camera.zoom + delta).clamp(5.0, 18.0);
    controller.move(camera.center, next);
  } catch (_) {}
}
