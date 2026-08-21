import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';

import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../../../marketplace/domain/entities/category.dart';
import '../../../marketplace/presentation/controllers/marketplace_controller.dart';
import '../../domain/entities/buyer_alert.dart';
import '../controllers/alerts_controller.dart';

class CreateEditAlertScreen extends StatefulWidget {
  const CreateEditAlertScreen({
    super.key,
    required this.alertsController,
    required this.marketplaceController,
    this.alert,
  });

  final AlertsController alertsController;
  final MarketplaceController marketplaceController;
  final BuyerAlert? alert;

  bool get isEditing => alert != null;

  @override
  State<CreateEditAlertScreen> createState() => _CreateEditAlertScreenState();
}

class _CreateEditAlertScreenState extends State<CreateEditAlertScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _nameController;
  late final TextEditingController _queryController;
  late final TextEditingController _minPriceController;
  late final TextEditingController _maxPriceController;

  String? _category;
  bool _isActive = true;
  bool _notifyEnabled = true;
  bool _useLocation = false;
  bool _locating = false;
  double? _latitude;
  double? _longitude;
  int _maxDistanceMeters = 25000;

  @override
  void initState() {
    super.initState();
    final alert = widget.alert;
    _nameController = TextEditingController(text: alert?.name ?? '');
    _queryController = TextEditingController(text: alert?.query ?? '');
    _minPriceController = TextEditingController(
      text: alert?.minPrice != null ? alert!.minPrice!.toStringAsFixed(0) : '',
    );
    _maxPriceController = TextEditingController(
      text: alert?.maxPrice != null ? alert!.maxPrice!.toStringAsFixed(0) : '',
    );
    _category = alert?.category;
    _isActive = alert?.isActive ?? true;
    _notifyEnabled = alert?.notifyEnabled ?? true;
    _maxDistanceMeters = alert?.maxDistanceMeters ?? 25000;
    if (alert?.latitude != null && alert?.longitude != null) {
      _useLocation = true;
      _latitude = alert!.latitude;
      _longitude = alert.longitude;
    }
    // Defer: shared MarketplaceController notifies Browse/Nearby listeners.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      widget.marketplaceController.ensureCategoriesLoaded();
    });
  }

  @override
  void dispose() {
    _nameController.dispose();
    _queryController.dispose();
    _minPriceController.dispose();
    _maxPriceController.dispose();
    super.dispose();
  }

  Future<void> _useCurrentLocation() async {
    setState(() => _locating = true);
    try {
      final enabled = await Geolocator.isLocationServiceEnabled();
      if (!enabled) throw Exception('Location services are disabled.');
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        throw Exception('Location permission is required.');
      }
      final position = await Geolocator.getCurrentPosition()
          .timeout(const Duration(seconds: 20));
      if (!mounted) return;
      setState(() {
        _latitude = position.latitude;
        _longitude = position.longitude;
        _useLocation = true;
      });
    } catch (error) {
      if (mounted) {
        AppFeedback.showError(
          context,
          'Unable to get your current location. Check GPS permission and try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;

    final minPrice = double.tryParse(_minPriceController.text.trim());
    final maxPrice = double.tryParse(_maxPriceController.text.trim());
    if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
      AppFeedback.showError(
          context, 'Minimum price cannot be greater than maximum price.');
      return;
    }
    if (_useLocation && (_latitude == null || _longitude == null)) {
      AppFeedback.showError(
          context, 'Choose "Use current location" before saving this alert.');
      return;
    }

    final body = <String, dynamic>{
      'name': _nameController.text.trim(),
      'query': _queryController.text.trim(),
      'isActive': _isActive,
      'notifyEnabled': _notifyEnabled,
    };
    if (_category != null && _category!.isNotEmpty) {
      body['category'] = _category;
    } else if (widget.isEditing) {
      body['category'] = null;
    }

    if (_minPriceController.text.trim().isNotEmpty) body['minPrice'] = minPrice;
    if (_maxPriceController.text.trim().isNotEmpty) body['maxPrice'] = maxPrice;
    if (widget.isEditing && _minPriceController.text.trim().isEmpty) {
      body['minPrice'] = null;
    }
    if (widget.isEditing && _maxPriceController.text.trim().isEmpty) {
      body['maxPrice'] = null;
    }

    if (_useLocation && _latitude != null && _longitude != null) {
      body['location'] = {'latitude': _latitude, 'longitude': _longitude};
      body['maxDistanceMeters'] = _maxDistanceMeters;
    } else if (widget.isEditing) {
      body['location'] = null;
    }

    final success = widget.isEditing
        ? await widget.alertsController.updateAlert(widget.alert!.id, body)
        : await widget.alertsController.createAlert(body);

    if (!mounted) return;
    if (!success) {
      AppFeedback.showError(
        context,
        widget.alertsController.errorMessage ?? 'Unable to save alert.',
      );
      return;
    }

    AppFeedback.showSuccess(
        context, widget.isEditing ? 'Alert updated.' : 'Alert created.');
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final categories = widget.marketplaceController.categories;

    return Scaffold(
      appBar:
          AppBar(title: Text(widget.isEditing ? 'Edit alert' : 'Create alert')),
      body: ResponsiveFormBody(
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextFormField(
                controller: _nameController,
                decoration: const InputDecoration(labelText: 'Alert name'),
                validator: (v) =>
                    (v == null || v.trim().length < 2) ? 'Enter a name.' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _queryController,
                maxLines: 3,
                decoration: const InputDecoration(
                  labelText: 'What are you looking for?',
                  helperText:
                      'Example: used iPhone 13 under 800000 near downtown',
                ),
                validator: (v) => (v == null || v.trim().length < 2)
                    ? 'Enter a search query.'
                    : null,
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String?>(
                initialValue: categories.any((c) => c.slug == _category)
                    ? _category
                    : null,
                decoration:
                    const InputDecoration(labelText: 'Category (optional)'),
                items: [
                  const DropdownMenuItem<String?>(
                      value: null, child: Text('Any category')),
                  ...categories.map(
                    (Category c) => DropdownMenuItem<String?>(
                        value: c.slug, child: Text(c.name)),
                  ),
                ],
                onChanged: (value) => setState(() => _category = value),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _minPriceController,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Min price'),
                      validator: _validateOptionalPrice,
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextFormField(
                      controller: _maxPriceController,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Max price'),
                      validator: _validateOptionalPrice,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Limit by location'),
                value: _useLocation,
                onChanged: (value) => setState(() => _useLocation = value),
              ),
              if (_useLocation) ...[
                FilledButton.tonalIcon(
                  onPressed: _locating ? null : _useCurrentLocation,
                  icon: _locating
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.my_location),
                  label: Text(_locating
                      ? 'Getting location...'
                      : 'Use current location'),
                ),
                if (_latitude != null && _longitude != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(
                      'Lat ${_latitude!.toStringAsFixed(5)}, Lng ${_longitude!.toStringAsFixed(5)}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
                Text(
                    'Radius: ${(_maxDistanceMeters / 1000).toStringAsFixed(0)} km'),
                Slider(
                  value: _maxDistanceMeters.toDouble(),
                  min: 1000,
                  max: 200000,
                  divisions: 199,
                  label: '${(_maxDistanceMeters / 1000).round()} km',
                  onChanged: (v) =>
                      setState(() => _maxDistanceMeters = v.round()),
                ),
              ],
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Alert active'),
                value: _isActive,
                onChanged: (v) => setState(() => _isActive = v),
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Push notifications'),
                value: _notifyEnabled,
                onChanged: (v) => setState(() => _notifyEnabled = v),
              ),
              const SizedBox(height: 16),
              LoadingButton(
                label: widget.isEditing ? 'Save changes' : 'Create alert',
                isLoading: widget.alertsController.isSaving,
                onPressed: _submit,
              ),
            ],
          ),
        ),
      ),
    );
  }

  String? _validateOptionalPrice(String? value) {
    final text = value?.trim() ?? '';
    if (text.isEmpty) return null;
    final price = double.tryParse(text);
    if (price == null) return 'Enter a valid price.';
    if (price < 0) return 'Price cannot be negative.';
    return null;
  }
}
