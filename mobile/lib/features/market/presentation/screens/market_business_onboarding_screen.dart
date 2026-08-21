import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/app_exception.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../data/market_payload.dart';
import '../../data/market_remote_data_source.dart';
import '../widgets/private_document_image.dart';

class MarketBusinessOnboardingScreen extends StatefulWidget {
  const MarketBusinessOnboardingScreen({
    super.key,
    this.onContinueToPlans,
  });

  final VoidCallback? onContinueToPlans;

  @override
  State<MarketBusinessOnboardingScreen> createState() =>
      _MarketBusinessOnboardingScreenState();
}

class _MarketBusinessOnboardingScreenState
    extends State<MarketBusinessOnboardingScreen> {
  late final MarketRemoteDataSource _remote;
  final _storeName = TextEditingController();
  final _address = TextEditingController();
  final _city = TextEditingController();
  final _phone = TextEditingController();
  bool _saving = false;
  bool _locating = false;
  bool _uploading = false;
  String? _status;
  String? _storePhotoPath;
  String? _licensePath;
  double? _longitude;
  double? _latitude;
  String? _locationHint;

  bool get _canContinue {
    return _storeName.text.trim().length >= 2 &&
        _address.text.trim().length >= 5 &&
        (_storePhotoPath?.startsWith('/uploads/private/') ?? false) &&
        (_licensePath?.startsWith('/uploads/private/') ?? false) &&
        _longitude != null &&
        _latitude != null;
  }

  @override
  void initState() {
    super.initState();
    _remote = MarketRemoteDataSource(
      AppDependencies.apiClient,
      AppDependencies.sessionManager,
    );
    _phone.text = AppDependencies.sessionManager.currentUser?.phone ?? '';
    _load();
  }

  @override
  void dispose() {
    _storeName.dispose();
    _address.dispose();
    _city.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final response = await _remote.getBusinessProfile();
      final data = asStringKeyMap(unwrapData(response));
      if (data == null || !mounted) return;
      _storeName.text = data['storeName']?.toString() ?? '';
      _address.text = data['storeAddress']?.toString() ?? '';
      _city.text = data['city']?.toString() ?? '';
      _phone.text = data['phone']?.toString() ?? _phone.text;
      final location = asStringKeyMap(data['location']);
      setState(() {
        _status = data['verificationStatus']?.toString();
        _storePhotoPath = data['storePhotoPath']?.toString();
        _licensePath = data['businessLicensePath']?.toString();
        _longitude = (location?['longitude'] as num?)?.toDouble();
        _latitude = (location?['latitude'] as num?)?.toDouble();
        if (_longitude != null && _latitude != null) {
          _locationHint =
              'Location saved (${_latitude!.toStringAsFixed(5)}, ${_longitude!.toStringAsFixed(5)})';
        }
      });
    } catch (_) {
      // First-time onboarding — empty form is fine.
    }
  }

  Future<void> _pickDocument(void Function(String path) assign) async {
    if (_uploading || _saving) return;
    final picker = ImagePicker();
    final file = await picker.pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
      maxWidth: 1600,
      maxHeight: 1600,
      requestFullMetadata: false,
    );
    if (file == null) return;
    setState(() => _uploading = true);
    try {
      final bytes = await file.readAsBytes();
      if (bytes.isEmpty) {
        throw AppException(
          'The selected image is empty. Please choose another photo.',
          code: 'INVALID_FILE',
        );
      }
      final filename = file.name.trim().isEmpty ? 'document.jpg' : file.name;
      final path = await _remote.uploadVerificationDocument(
        bytes: bytes,
        filename: filename,
      );
      if (!mounted) return;
      if (!path.startsWith('/uploads/private/')) {
        AppFeedback.showError(context, 'Document upload failed. Please try again.');
        return;
      }
      setState(() => assign(path));
    } on AppException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Image upload failed.'),
      );
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Image upload failed.'),
      );
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _captureLocation() async {
    if (_locating || _saving) return;
    setState(() {
      _locating = true;
      _locationHint = null;
    });
    try {
      final serviceEnabled = await Geolocator.isLocationServiceEnabled();
      if (!serviceEnabled) {
        throw AppException(
          'Location services are turned off. Enable GPS and try again.',
          code: 'LOCATION_DISABLED',
        );
      }
      var permission = await Geolocator.checkPermission();
      if (permission == LocationPermission.denied) {
        permission = await Geolocator.requestPermission();
      }
      if (permission == LocationPermission.denied ||
          permission == LocationPermission.deniedForever) {
        throw AppException(
          'Location permission is required for store GPS.',
          code: 'LOCATION_DENIED',
        );
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings:
            const LocationSettings(accuracy: LocationAccuracy.high),
      ).timeout(const Duration(seconds: 20));
      if (!mounted) return;
      setState(() {
        _longitude = position.longitude;
        _latitude = position.latitude;
        _locationHint =
            'Location captured (${position.latitude.toStringAsFixed(5)}, ${position.longitude.toStringAsFixed(5)})';
      });
    } on AppException catch (error) {
      if (!mounted) return;
      setState(() => _locationHint = error.message);
      AppFeedback.showError(context, error.message);
    } catch (error) {
      if (!mounted) return;
      final message = resolveErrorMessage(
        error,
        fallback: 'Unable to capture GPS location.',
      );
      setState(() => _locationHint = message);
      AppFeedback.showError(context, message);
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Future<bool> _save({required bool submit}) async {
    if (_saving) return false;
    if (_storeName.text.trim().length < 2 ||
        _address.text.trim().length < 5) {
      AppFeedback.showError(
        context,
        'Enter store name and a complete store address.',
      );
      return false;
    }
    setState(() => _saving = true);
    try {
      await _remote.upsertBusinessProfile({
        'storeName': _storeName.text.trim(),
        'storeAddress': _address.text.trim(),
        'city': _city.text.trim(),
        if (_phone.text.trim().isNotEmpty) 'phone': _phone.text.trim(),
        if (_storePhotoPath != null) 'storePhotoPath': _storePhotoPath,
        if (_licensePath != null) 'businessLicensePath': _licensePath,
        if (_longitude != null) 'longitude': _longitude,
        if (_latitude != null) 'latitude': _latitude,
      });
      if (submit) {
        final submitted = await _remote.submitBusinessProfile();
        final data = asStringKeyMap(unwrapData(submitted));
        _status = data?['verificationStatus']?.toString();
      }
      if (!mounted) return false;
      AppFeedback.showSuccess(
        context,
        submit
            ? 'Business verification submitted for review.'
            : 'Business profile saved.',
      );
      setState(() {});
      return true;
    } on AppException catch (error) {
      if (!mounted) return false;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to save business profile.'),
      );
      return false;
    } catch (error) {
      if (!mounted) return false;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to save business profile.'),
      );
      return false;
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Widget _documentTile({
    required String label,
    required String? path,
    required VoidCallback onPick,
  }) {
    return Card(
      child: ListTile(
        leading: SizedBox(
          width: 56,
          height: 56,
          child: path == null
              ? const Icon(Icons.add_a_photo_outlined)
              : PrivateDocumentImage(path: path),
        ),
        title: Text(label),
        subtitle: Text(path == null ? 'Required photo' : 'Uploaded'),
        trailing: TextButton(
          onPressed: _uploading || _saving ? null : onPick,
          child: Text(path == null ? 'Upload' : 'Replace'),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ownerName =
        AppDependencies.sessionManager.currentUser?.fullName ?? '—';
    final locked = _status == 'submitted' ||
        _status == 'under_review' ||
        _status == 'approved';

    return ListView(
      padding: const EdgeInsets.all(20),
      children: [
        Text(
          'Business Seller onboarding',
          style: Theme.of(context).textTheme.titleLarge,
        ),
        const SizedBox(height: 8),
        Text(
          'Complete store details and business documents. Your existing seller NRC and face stay on this same account and are not requested again. Admin review is required for the Verified Badge.',
          style: Theme.of(context).textTheme.bodyMedium,
        ),
        if (_status != null) ...[
          const SizedBox(height: 12),
          Text('Verification status: $_status'),
        ],
        const SizedBox(height: 16),
        Text('Owner: $ownerName'),
        const SizedBox(height: 4),
        Text(
          'Business mail: ${AppDependencies.sessionManager.currentUser?.email ?? '—'}',
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _storeName,
          enabled: !locked,
          decoration: const InputDecoration(labelText: 'Store / business name'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _phone,
          enabled: !locked,
          keyboardType: TextInputType.phone,
          decoration: const InputDecoration(labelText: 'Business phone'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _address,
          enabled: !locked,
          decoration: const InputDecoration(labelText: 'Store address'),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _city,
          enabled: !locked,
          decoration: const InputDecoration(labelText: 'City'),
        ),
        const SizedBox(height: 16),
        OutlinedButton.icon(
          onPressed: locked || _locating ? null : _captureLocation,
          icon: _locating
              ? const SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(strokeWidth: 2),
                )
              : const Icon(Icons.my_location),
          label: const Text('Capture store GPS'),
        ),
        if (_locationHint != null) ...[
          const SizedBox(height: 8),
          Text(_locationHint!),
        ],
        const SizedBox(height: 16),
        _documentTile(
          label: 'Business license',
          path: _licensePath,
          onPick: () => _pickDocument((p) => _licensePath = p),
        ),
        _documentTile(
          label: 'Store photo',
          path: _storePhotoPath,
          onPick: () => _pickDocument((p) => _storePhotoPath = p),
        ),
        if (_uploading) ...[
          const SizedBox(height: 12),
          const LinearProgressIndicator(),
        ],
        const SizedBox(height: 20),
        if (!locked)
          LoadingButton(
            label: 'Save draft',
            isLoading: _saving,
            onPressed: () => _save(submit: false),
          ),
        const SizedBox(height: 12),
        if (!locked)
          OutlinedButton(
            onPressed: _saving ? null : () => _save(submit: true),
            child: const Text('Submit for admin review'),
          ),
        if (widget.onContinueToPlans != null) ...[
          const SizedBox(height: 12),
          FilledButton(
            onPressed: !_canContinue || _saving
                ? null
                : () async {
                    final saved = await _save(submit: false);
                    if (saved) widget.onContinueToPlans?.call();
                  },
            child: const Text('Continue to subscription plans'),
          ),
          if (!_canContinue)
            const Padding(
              padding: EdgeInsets.only(top: 8),
              child: Text(
                'Add store details, GPS, license, and store photo to continue.',
              ),
            ),
        ],
      ],
    );
  }
}
