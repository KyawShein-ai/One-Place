import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/app_exception.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../../../market/data/market_remote_data_source.dart';
import '../controllers/verification_controller.dart';

class VerificationScreen extends StatefulWidget {
  const VerificationScreen({
    super.key,
    required this.verificationController,
  });

  final VerificationController verificationController;

  @override
  State<VerificationScreen> createState() => _VerificationScreenState();
}

class _VerificationScreenState extends State<VerificationScreen> {
  late final MarketRemoteDataSource _uploadRemote;
  final _picker = ImagePicker();

  Uint8List? _nrcBytes;
  String _nrcFilename = 'nrc.jpg';
  String? _nrcStoredPath;
  Uint8List? _faceBytes;
  String _faceFilename = 'face.jpg';
  String? _faceStoredPath;
  double? _longitude;
  double? _latitude;
  String? _locationHint;
  bool _uploading = false;
  bool _locating = false;

  @override
  void initState() {
    super.initState();
    _uploadRemote = MarketRemoteDataSource(
      AppDependencies.apiClient,
      AppDependencies.sessionManager,
    );
    widget.verificationController.addListener(_onControllerUpdate);
  }

  @override
  void dispose() {
    widget.verificationController.removeListener(_onControllerUpdate);
    widget.verificationController.dispose();
    super.dispose();
  }

  void _onControllerUpdate() {
    if (!mounted) return;
    setState(() {});
    final controller = widget.verificationController;
    if (controller.errorMessage != null) {
      AppFeedback.showError(context, controller.errorMessage!);
      controller.clearMessages();
      return;
    }
    if (controller.successMessage != null) {
      AppFeedback.showSuccess(context, controller.successMessage!);
      controller.clearMessages();
    }
  }

  Future<void> _pickNrcFromGallery() async {
    if (_busy) return;
    try {
      final file = await _picker.pickImage(
        source: ImageSource.gallery,
        imageQuality: 95,
        maxWidth: 2000,
        maxHeight: 2000,
        requestFullMetadata: false,
      );
      if (file == null) return;
      final bytes = await file.readAsBytes();
      if (bytes.isEmpty) {
        throw AppException(
          'The selected NRC image is empty. Please choose another photo.',
          code: 'INVALID_FILE',
        );
      }
      if (!mounted) return;
      setState(() {
        _nrcBytes = bytes;
        _nrcFilename = file.name.trim().isEmpty ? 'nrc.jpg' : file.name;
        _nrcStoredPath = null;
      });
      widget.verificationController.nrcOcrResult = null;
      await _processNrcOcr();
    } on AppException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(context, error.message);
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to select an NRC image.'),
      );
    }
  }

  Future<void> _scanFaceWithCamera() async {
    if (_busy) return;
    try {
      final file = await _picker.pickImage(
        source: ImageSource.camera,
        preferredCameraDevice: CameraDevice.front,
        imageQuality: 85,
        maxWidth: 1200,
        maxHeight: 1200,
        requestFullMetadata: false,
      );
      if (file == null) return;
      final bytes = await file.readAsBytes();
      if (bytes.isEmpty) {
        throw AppException(
          'The face scan is empty. Please capture again.',
          code: 'INVALID_FILE',
        );
      }
      if (!mounted) return;
      setState(() {
        _faceBytes = bytes;
        _faceFilename = file.name.trim().isEmpty ? 'face.jpg' : file.name;
        _faceStoredPath = null;
      });
    } on AppException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(context, error.message);
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(
          error,
          fallback: 'Unable to open the camera for face scan.',
        ),
      );
    }
  }

  Future<void> _captureLocation() async {
    if (_busy) return;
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
          'Location permission is required for seller GPS.',
          code: 'LOCATION_DENIED',
        );
      }
      final position = await Geolocator.getCurrentPosition(
        locationSettings:
            const LocationSettings(accuracy: LocationAccuracy.high),
      ).timeout(const Duration(seconds: 20));
      if (!mounted) return;
      if (!_validGps(position.latitude, position.longitude)) {
        throw AppException(
          'Captured GPS coordinates are invalid.',
          code: 'INVALID_GPS',
        );
      }
      setState(() {
        _latitude = position.latitude;
        _longitude = position.longitude;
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

  bool _validGps(double latitude, double longitude) {
    return latitude.abs() <= 90 &&
        longitude.abs() <= 180 &&
        !(latitude == 0 && longitude == 0);
  }

  bool get _busy =>
      _uploading || _locating || widget.verificationController.isLoading;

  Future<void> _processNrcOcr() async {
    if (_nrcBytes == null) return;
    setState(() => _uploading = true);
    try {
      final nrcPath =
          _nrcStoredPath ?? await _uploadPrivate(_nrcBytes!, _nrcFilename);
      if (!mounted) return;
      setState(() => _nrcStoredPath = nrcPath);
      await widget.verificationController.submitNrc(
        nrcImagePath: nrcPath,
      );
    } on AppException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(context, error.message);
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to read the NRC image.'),
      );
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<String> _uploadPrivate(Uint8List bytes, String filename) async {
    final stored = await _uploadRemote.uploadVerificationDocument(
      bytes: bytes,
      filename: filename,
    );
    if (!stored.startsWith('/uploads/private/')) {
      throw AppException(
        'Document upload failed. Please try again.',
        code: 'UPLOAD_ERROR',
      );
    }
    return stored;
  }

  Future<void> _submitApplication() async {
    if (_busy) return;
    if (_nrcBytes == null) {
      AppFeedback.showError(context, 'Choose an NRC photo from the gallery first.');
      return;
    }
    final ocr = widget.verificationController.nrcOcrResult;
    if (ocr == null ||
        (ocr.extractedName == null || ocr.extractedName!.isEmpty) ||
        ((ocr.extractedNrcId ?? ocr.nrcNumber) == null ||
            (ocr.extractedNrcId ?? ocr.nrcNumber)!.isEmpty)) {
      AppFeedback.showError(
        context,
        'Wait for NRC OCR to extract the name and NRC ID, or choose a clearer front-side photo.',
      );
      return;
    }
    if (_faceBytes == null) {
      AppFeedback.showError(context, 'Complete the face scan first.');
      return;
    }
    if (_latitude == null ||
        _longitude == null ||
        !_validGps(_latitude!, _longitude!)) {
      AppFeedback.showError(context, 'Capture a valid GPS location first.');
      return;
    }

    setState(() => _uploading = true);
    try {
      final nrcPath =
          _nrcStoredPath ?? await _uploadPrivate(_nrcBytes!, _nrcFilename);
      final facePath =
          _faceStoredPath ?? await _uploadPrivate(_faceBytes!, _faceFilename);
      if (!mounted) return;
      setState(() {
        _nrcStoredPath = nrcPath;
        _faceStoredPath = facePath;
      });

      if (widget.verificationController.nrcOcrResult == null) {
        await widget.verificationController.submitNrc(
          nrcImagePath: nrcPath,
        );
        if (widget.verificationController.errorMessage != null) return;
      }

      await widget.verificationController.requestSellerVerification(
        faceImagePath: facePath,
        nrcImagePath: nrcPath,
        longitude: _longitude,
        latitude: _latitude,
      );
    } on AppException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(context, error.message);
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Unable to submit seller request.'),
      );
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Become a Seller')),
      body: ResponsiveFormBody(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Submit NRC, a face scan, and GPS on this same account. Admin approval turns this Buyer into a Seller without creating another user.',
              style: Theme.of(context).textTheme.bodyMedium,
            ),
            const SizedBox(height: 16),
            _StepCard(
              title: '1. NRC',
              subtitle:
                  'Choose the front of your Myanmar NRC from the gallery. The server extracts the name and NRC ID with OCR. Do not type NRC text.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_nrcBytes != null)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: Image.memory(
                        _nrcBytes!,
                        height: 140,
                        fit: BoxFit.cover,
                      ),
                    ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _pickNrcFromGallery,
                    icon: const Icon(Icons.photo_library_outlined),
                    label: Text(_uploading && _nrcBytes != null
                        ? 'Processing OCR…'
                        : 'Gallery'),
                  ),
                  if (widget.verificationController.nrcOcrResult != null) ...[
                    const SizedBox(height: 12),
                    Text(
                      'Name: ${widget.verificationController.nrcOcrResult!.extractedName ?? '—'}',
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                    Text(
                      'NRC ID: ${widget.verificationController.nrcOcrResult!.extractedNrcId ?? widget.verificationController.nrcOcrResult!.nrcNumber ?? '—'}',
                      style: Theme.of(context).textTheme.bodyMedium,
                    ),
                    Text(
                      'Saved on this same User. Admin still reviews the request.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 12),
            _StepCard(
              title: '2. Face Scan',
              subtitle:
                  'The camera must open. Gallery cannot be used for face scan. This face stays on the same User.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_faceBytes != null)
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: Image.memory(
                        _faceBytes!,
                        height: 140,
                        fit: BoxFit.cover,
                      ),
                    ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _scanFaceWithCamera,
                    icon: const Icon(Icons.photo_camera_outlined),
                    label: const Text('Scan Face'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            _StepCard(
              title: '3. GPS Location',
              subtitle: 'Share the location used for this seller application.',
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (_locationHint != null)
                    Text(
                      _locationHint!,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  const SizedBox(height: 12),
                  OutlinedButton.icon(
                    onPressed: _busy ? null : _captureLocation,
                    icon: const Icon(Icons.my_location),
                    label: Text(_locating ? 'Locating…' : 'Select Location'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 20),
            LoadingButton(
              isLoading: _busy,
              onPressed: _submitApplication,
              label: 'Submit Seller Request',
            ),
          ],
        ),
      ),
    );
  }
}

class _StepCard extends StatelessWidget {
  const _StepCard({
    required this.title,
    required this.subtitle,
    required this.child,
  });

  final String title;
  final String subtitle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(title, style: Theme.of(context).textTheme.titleLarge),
            const SizedBox(height: 8),
            Text(subtitle, style: Theme.of(context).textTheme.bodyMedium),
            const SizedBox(height: 12),
            child,
          ],
        ),
      ),
    );
  }
}
