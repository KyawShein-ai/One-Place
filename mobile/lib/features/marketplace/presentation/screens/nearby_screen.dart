import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/widgets/user_avatar.dart';
import '../../../home/presentation/screens/home_shell_screen.dart';
import '../controllers/marketplace_controller.dart';
import '../widgets/product_card.dart';
import 'product_detail_screen.dart';

class NearbyScreen extends StatefulWidget {
  const NearbyScreen({
    super.key,
    required this.marketplaceController,
  });

  final MarketplaceController marketplaceController;

  @override
  State<NearbyScreen> createState() => _NearbyScreenState();
}

class _NearbyScreenState extends State<NearbyScreen> {
  bool _isLocating = false;
  bool _initialLoadRequested = false;
  String? _locationLabel;
  String? _loadError;
  bool _offerAppSettings = false;
  bool _offerLocationSettings = false;

  @override
  void initState() {
    super.initState();
    widget.marketplaceController.addListener(_onUpdate);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (!ActiveTabScope.of(context) || _initialLoadRequested) return;
    _initialLoadRequested = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _refreshNearby();
    });
  }

  @override
  void dispose() {
    widget.marketplaceController.removeListener(_onUpdate);
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  Future<void> _refreshNearby() async {
    if (_isLocating) return;
    setState(() {
      _isLocating = true;
      _loadError = null;
      _offerAppSettings = false;
      _offerLocationSettings = false;
    });
    widget.marketplaceController.clearNearbyResults();
    widget.marketplaceController.clearError();
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        if (!mounted) return;
        setState(() {
          _loadError =
              'Location services are turned off. Enable GPS, then retry.';
          _offerLocationSettings = true;
        });
        return;
      }

      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.deniedForever) {
        if (!mounted) return;
        setState(() {
          _loadError =
              'Location permission is permanently denied. Enable it in app settings, then retry.';
          _offerAppSettings = true;
        });
        return;
      }
      if (permission == LocationPermission.denied) {
        if (!mounted) return;
        setState(() {
          _loadError =
              'Location permission is required to find nearby products and sellers.';
        });
        return;
      }

      final position = await Geolocator.getCurrentPosition(
        locationSettings:
            const LocationSettings(accuracy: LocationAccuracy.high),
      ).timeout(const Duration(seconds: 20));

      if (!position.latitude.isFinite ||
          !position.longitude.isFinite ||
          position.latitude < -90 ||
          position.latitude > 90 ||
          position.longitude < -180 ||
          position.longitude > 180) {
        throw Exception(
          'Invalid GPS coordinates: lat=${position.latitude}, lng=${position.longitude}',
        );
      }

      _locationLabel =
          '${position.latitude.toStringAsFixed(4)}, ${position.longitude.toStringAsFixed(4)}';

      await Future.wait([
        widget.marketplaceController.loadNearby(
          longitude: position.longitude,
          latitude: position.latitude,
        ),
        widget.marketplaceController.loadNearbySellers(
          longitude: position.longitude,
          latitude: position.latitude,
        ),
      ]);
    } on TimeoutException {
      if (mounted) {
        widget.marketplaceController.clearNearbyResults();
        setState(() {
          _loadError =
              'Getting your GPS location timed out. Move to an open area and try again.';
        });
      }
    } catch (error) {
      if (mounted) {
        widget.marketplaceController.clearNearbyResults();
        widget.marketplaceController.clearError();
        setState(() {
          _loadError = resolveErrorMessage(
            error,
            fallback: 'Unable to load nearby results. Please try again.',
          );
        });
      }
    } finally {
      if (mounted) {
        setState(() => _isLocating = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final controller = widget.marketplaceController;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Nearby'),
        actions: [
          IconButton(
            onPressed: _isLocating ? null : _refreshNearby,
            icon: const Icon(Icons.my_location),
            tooltip: 'Refresh location',
          ),
        ],
      ),
      body: _isLocating && controller.nearbyProducts.isEmpty
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: _refreshNearby,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 24),
                children: [
                  if (_locationLabel != null)
                    Text(
                      'Location: $_locationLabel',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  const SizedBox(height: 12),
                  if (_loadError != null)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Text(_loadError!),
                            const SizedBox(height: 12),
                            if (_offerLocationSettings)
                              const OutlinedButton(
                                onPressed: Geolocator.openLocationSettings,
                                child: Text('Open location settings'),
                              ),
                            if (_offerAppSettings)
                              const OutlinedButton(
                                onPressed: Geolocator.openAppSettings,
                                child: Text('Open app settings'),
                              ),
                            FilledButton(
                              onPressed: _refreshNearby,
                              child: const Text('Retry'),
                            ),
                          ],
                        ),
                      ),
                    )
                  else ...[
                    Text('Nearby products',
                        style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 8),
                    if (controller.nearbyProducts.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 24),
                        child: Center(
                          child: Text(
                            'No nearby products found within 50 km of your location.',
                          ),
                        ),
                      )
                    else
                      GridView.builder(
                        shrinkWrap: true,
                        physics: const NeverScrollableScrollPhysics(),
                        itemCount: controller.nearbyProducts.length,
                        gridDelegate:
                            const SliverGridDelegateWithFixedCrossAxisCount(
                          crossAxisCount: 2,
                          mainAxisSpacing: 12,
                          crossAxisSpacing: 12,
                          childAspectRatio: 0.68,
                        ),
                        itemBuilder: (context, index) {
                          final product = controller.nearbyProducts[index];
                          return ProductCard(
                            product: product,
                            onTap: () {
                              Navigator.of(context).push(
                                MaterialPageRoute(
                                  builder: (_) => ProductDetailScreen(
                                    productId: product.id,
                                    marketplaceController: controller,
                                  ),
                                ),
                              );
                            },
                            onFavoriteToggle: () =>
                                controller.toggleFavorite(product.id),
                          );
                        },
                      ),
                    const SizedBox(height: 24),
                    Text('Nearby sellers',
                        style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 8),
                    if (controller.nearbySellers.isEmpty)
                      const Padding(
                        padding: EdgeInsets.symmetric(vertical: 24),
                        child: Center(child: Text('No nearby sellers found.')),
                      )
                    else
                      ...controller.nearbySellers.map((seller) {
                        return Card(
                          child: ListTile(
                            leading: UserAvatar(
                              name: seller.fullName,
                              imageUrl: seller.profileImageUrl,
                            ),
                            title: Text(seller.fullName),
                            subtitle: Text(
                              [
                                if (seller.distanceLabel.isNotEmpty)
                                  seller.distanceLabel,
                                if (seller.city?.isNotEmpty == true)
                                  seller.city!,
                                '${seller.activeProductCount} active listings',
                              ].join(' · '),
                            ),
                          ),
                        );
                      }),
                  ],
                ],
              ),
            ),
    );
  }
}
