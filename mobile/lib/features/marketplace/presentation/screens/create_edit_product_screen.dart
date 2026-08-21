import 'dart:async';

import 'package:flutter/material.dart';
import 'package:geolocator/geolocator.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/error/app_exception.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../../domain/entities/product.dart';
import '../controllers/marketplace_controller.dart';
import '../widgets/product_network_image.dart';
import '../widgets/product_option_builder.dart';
import '../widgets/product_variant_stock_builder.dart';

class CreateEditProductScreen extends StatefulWidget {
  const CreateEditProductScreen({
    super.key,
    required this.marketplaceController,
    this.productId,
  });

  final MarketplaceController marketplaceController;
  final String? productId;

  bool get isEditing => productId != null;

  @override
  State<CreateEditProductScreen> createState() =>
      _CreateEditProductScreenState();
}

class _CreateEditProductScreenState extends State<CreateEditProductScreen> {
  static const _maxImages = 10;
  static const _acceptableGpsAccuracyMeters = 100.0;

  final _formKey = GlobalKey<FormState>();

  final _titleKey = GlobalKey<FormFieldState<String>>();
  final _descriptionKey = GlobalKey<FormFieldState<String>>();
  final _priceKey = GlobalKey<FormFieldState<String>>();
  final _quantityKey = GlobalKey<FormFieldState<String>>();
  final _categoryKey = GlobalKey<FormFieldState>();
  final _cityKey = GlobalKey<FormFieldState<String>>();
  final _addressKey = GlobalKey<FormFieldState<String>>();
  final _longitudeKey = GlobalKey<FormFieldState<String>>();
  final _latitudeKey = GlobalKey<FormFieldState<String>>();
  final _imagesKey = GlobalKey();

  final _titleController = TextEditingController();
  final _descriptionController = TextEditingController();
  final _priceController = TextEditingController();
  final _quantityController = TextEditingController();
  final _cityController = TextEditingController();
  final _addressController = TextEditingController();
  final _longitudeController = TextEditingController();
  final _latitudeController = TextEditingController();

  final _titleFocus = FocusNode();
  final _descriptionFocus = FocusNode();
  final _priceFocus = FocusNode();
  final _quantityFocus = FocusNode();
  final _longitudeFocus = FocusNode();
  final _latitudeFocus = FocusNode();

  String _condition = 'used';
  String? _categorySlug;
  final List<String> _imageUrls = [];
  bool _isSubmitting = false;
  bool _isUploading = false;
  bool _isLocating = false;
  bool _loadingDetail = false;
  bool _autovalidate = false;
  bool _manualLocationUnlocked = false;
  String? _locationHint;
  String? _imagesError;
  Map<String, String> _serverFieldErrors = {};
  final List<ProductOptionDraft> _optionGroups = [];
  final Map<String, TextEditingController> _variantQuantities = {};
  List<ProductVariant> _existingVariants = const [];

  @override
  void initState() {
    super.initState();
    widget.marketplaceController.addListener(_onUpdate);
    if (widget.marketplaceController.categories.isEmpty) {
      widget.marketplaceController.initialize();
    }
    if (widget.isEditing) {
      _loadingDetail = true;
      WidgetsBinding.instance.addPostFrameCallback((_) async {
        final product = await widget.marketplaceController
            .getProductDetail(widget.productId!);
        if (!mounted) return;
        if (product == null) {
          setState(() => _loadingDetail = false);
          return;
        }
        _populate(product);
        setState(() => _loadingDetail = false);
      });
    }
  }

  void _populate(Product product) {
    _titleController.text = product.title;
    _descriptionController.text = product.description;
    _priceController.text = product.price.toStringAsFixed(0);
    _quantityController.text = product.quantity.toString();
    _cityController.text = product.city ?? '';
    _addressController.text = product.address ?? '';
    _condition = product.condition;
    _categorySlug = product.category;
    _imageUrls
      ..clear()
      ..addAll(product.images);
    _optionGroups
      ..clear()
      ..addAll(draftsFromProduct(product.optionGroups));
    _existingVariants = product.variants;
    ProductVariantStockBuilder.syncControllers(
      groups: _optionGroups,
      quantities: _variantQuantities,
      existingVariants: _existingVariants,
    );
    if (product.location != null) {
      _longitudeController.text =
          product.location!.longitude.toStringAsFixed(6);
      _latitudeController.text = product.location!.latitude.toStringAsFixed(6);
      _manualLocationUnlocked = true;
      _locationHint = 'Existing listing coordinates loaded.';
    }
  }

  @override
  void dispose() {
    widget.marketplaceController.removeListener(_onUpdate);
    _titleController.dispose();
    _descriptionController.dispose();
    _priceController.dispose();
    _quantityController.dispose();
    _cityController.dispose();
    _addressController.dispose();
    _longitudeController.dispose();
    _latitudeController.dispose();
    _titleFocus.dispose();
    _descriptionFocus.dispose();
    _priceFocus.dispose();
    _quantityFocus.dispose();
    _longitudeFocus.dispose();
    _latitudeFocus.dispose();
    for (final controller in _variantQuantities.values) {
      controller.dispose();
    }
    super.dispose();
  }

  void _onUpdate() {
    if (!mounted) return;
    setState(() {});
  }

  String? _serverError(String field) => _serverFieldErrors[field];

  void _clearServerError(String field) {
    if (!_serverFieldErrors.containsKey(field) &&
        !_serverFieldErrors.containsKey('location.$field')) {
      return;
    }
    setState(() {
      _serverFieldErrors.remove(field);
      _serverFieldErrors.remove('location.$field');
    });
  }

  void _dropServerError(String field) {
    _serverFieldErrors.remove(field);
    _serverFieldErrors.remove('location.$field');
  }

  Future<void> _pickAndUploadImage() async {
    if (_isUploading || _isSubmitting) return;
    if (_imageUrls.length >= _maxImages) {
      AppFeedback.showError(
          context, 'You can upload at most $_maxImages images.');
      return;
    }

    final picker = ImagePicker();
    final file = await picker.pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
      maxWidth: 1600,
      maxHeight: 1600,
      requestFullMetadata: false,
    );
    if (file == null) return;

    setState(() {
      _isUploading = true;
      _imagesError = null;
    });

    try {
      final url = await widget.marketplaceController.uploadImage(file.path);
      if (!mounted) return;
      if (url == null) {
        setState(() {
          _imagesError = widget.marketplaceController.errorMessage ??
              'Image upload failed. Please try again.';
        });
        AppFeedback.showError(context, _imagesError!);
        return;
      }
      setState(() {
        _imageUrls.add(url);
        _imagesError = null;
      });
    } on TimeoutException {
      if (!mounted) return;
      setState(
          () => _imagesError = 'Image upload timed out. Please try again.');
      AppFeedback.showError(context, _imagesError!);
    } on AppException catch (error) {
      if (!mounted) return;
      final message = resolveErrorMessage(error,
          fallback: 'Image upload failed. Please try again.');
      setState(() => _imagesError = message);
      AppFeedback.showError(context, message);
    } catch (error) {
      if (!mounted) return;
      final message = resolveErrorMessage(error,
          fallback: 'Image upload failed. Please try again.');
      setState(() => _imagesError = message);
      AppFeedback.showError(context, message);
    } finally {
      if (mounted) setState(() => _isUploading = false);
    }
  }

  Future<void> _useCurrentLocation() async {
    if (_isLocating || _isSubmitting) return;
    setState(() {
      _isLocating = true;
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
      if (permission == LocationPermission.denied) {
        throw AppException(
          'Location permission is required to fill coordinates.',
          code: 'LOCATION_DENIED',
        );
      }
      if (permission == LocationPermission.deniedForever) {
        throw AppException(
          'Location permission is permanently denied. Enable it in system settings.',
          code: 'LOCATION_DENIED_FOREVER',
        );
      }

      final position = await Geolocator.getCurrentPosition(
        locationSettings:
            const LocationSettings(accuracy: LocationAccuracy.high),
      ).timeout(const Duration(seconds: 20));

      if (position.latitude < -90 ||
          position.latitude > 90 ||
          position.longitude < -180 ||
          position.longitude > 180) {
        throw AppException(
          'GPS returned invalid coordinates. Please try again or enter them manually.',
          code: 'INVALID_COORDINATES',
        );
      }

      final accuracy = position.accuracy;
      final accuracyLabel =
          accuracy.isFinite ? '${accuracy.round()} m' : 'unknown';

      if (!mounted) return;
      setState(() {
        _latitudeController.text = position.latitude.toStringAsFixed(6);
        _longitudeController.text = position.longitude.toStringAsFixed(6);
        _manualLocationUnlocked = false;
        _dropServerError('latitude');
        _dropServerError('longitude');
        _serverFieldErrors.remove('location');
        if (accuracy.isFinite && accuracy > _acceptableGpsAccuracyMeters) {
          _locationHint =
              'Location captured with low accuracy ($accuracyLabel). You can refine coordinates manually.';
          _manualLocationUnlocked = true;
        } else {
          _locationHint = 'Location captured (accuracy ~$accuracyLabel).';
        }
      });

      if (mounted) {
        AppFeedback.showSuccess(context, 'Current location applied.');
      }
    } on TimeoutException {
      if (!mounted) return;
      AppFeedback.showError(
          context, 'Timed out while getting GPS location. Try again outdoors.');
      setState(() => _manualLocationUnlocked = true);
    } on AppException catch (error) {
      if (!mounted) return;
      AppFeedback.showError(context, error.message);
      setState(() => _manualLocationUnlocked = true);
    } catch (error) {
      if (!mounted) return;
      AppFeedback.showError(
        context,
        resolveErrorMessage(error, fallback: 'Could not get current location.'),
      );
      setState(() => _manualLocationUnlocked = true);
    } finally {
      if (mounted) setState(() => _isLocating = false);
    }
  }

  String? _validateLongitude(String? value) {
    final text = value?.trim() ?? '';
    final latText = _latitudeController.text.trim();
    final server =
        _serverError('longitude') ?? _serverError('location.longitude');
    if (server != null) return server;

    if (text.isEmpty && latText.isEmpty) return null;
    if (text.isEmpty && latText.isNotEmpty) {
      return 'Longitude is required when latitude is set.';
    }
    final parsed = double.tryParse(text);
    if (parsed == null) return 'Enter a valid longitude.';
    if (parsed < -180 || parsed > 180) {
      return 'Longitude must be between -180 and 180.';
    }
    return null;
  }

  String? _validateLatitude(String? value) {
    final text = value?.trim() ?? '';
    final lngText = _longitudeController.text.trim();
    final server =
        _serverError('latitude') ?? _serverError('location.latitude');
    if (server != null) return server;

    if (text.isEmpty && lngText.isEmpty) return null;
    if (text.isEmpty && lngText.isNotEmpty) {
      return 'Latitude is required when longitude is set.';
    }
    final parsed = double.tryParse(text);
    if (parsed == null) return 'Enter a valid latitude.';
    if (parsed < -90 || parsed > 90) {
      return 'Latitude must be between -90 and 90.';
    }
    return null;
  }

  bool _validateClientSide() {
    setState(() {
      _autovalidate = true;
      _imagesError = null;
    });

    final formValid = _formKey.currentState?.validate() ?? false;
    if (!formValid) {
      _scrollToFirstInvalid();
      return false;
    }

    if (_isUploading) {
      setState(() => _imagesError =
          'Wait for the image upload to finish before publishing.');
      _scrollToKey(_imagesKey);
      AppFeedback.showError(context, _imagesError!);
      return false;
    }

    return true;
  }

  void _applyServerFieldErrors(Map<String, String> errors) {
    _serverFieldErrors = Map<String, String>.from(errors);
    _formKey.currentState?.validate();
    _scrollToFirstInvalid();
  }

  Future<void> _scrollToKey(GlobalKey key) async {
    final context = key.currentContext;
    if (context == null) return;
    await Scrollable.ensureVisible(
      context,
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOut,
      alignment: 0.1,
    );
  }

  void _scrollToFirstInvalid() {
    final orderedKeys = <GlobalKey>[
      _titleKey,
      _descriptionKey,
      _priceKey,
      _quantityKey,
      _categoryKey,
      _cityKey,
      _addressKey,
      _latitudeKey,
      _longitudeKey,
      _imagesKey,
    ];

    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final key in orderedKeys) {
        final state = key.currentState;
        if (state is FormFieldState && state.hasError) {
          _scrollToKey(key);
          return;
        }
      }
      if (_imagesError != null || _serverError('images') != null) {
        _scrollToKey(_imagesKey);
      }
    });
  }

  Future<void> _submit() async {
    if (_isSubmitting || widget.marketplaceController.isSaving) return;
    if (!_validateClientSide()) return;

    final longitude = double.tryParse(_longitudeController.text.trim());
    final latitude = double.tryParse(_latitudeController.text.trim());

    final optionGroups = _optionGroups
        .map((group) => group.toJson())
        .where((group) =>
            (group['name'] as String).isNotEmpty &&
            (group['values'] as List).isNotEmpty)
        .toList();
    final readyGroups = ProductVariantStockBuilder.readyGroups(_optionGroups);
    final payload = <String, dynamic>{
      'title': _titleController.text.trim(),
      'description': _descriptionController.text.trim(),
      'price': double.parse(_priceController.text.trim()),
      'category': _categorySlug,
      'condition': _condition,
      'images': List<String>.from(_imageUrls),
      'optionGroups': optionGroups,
    };
    if (readyGroups.isEmpty) {
      payload['quantity'] = int.parse(_quantityController.text.trim());
    } else {
      payload['variants'] =
          generateOptionCombinations(readyGroups).map((combo) {
        final key = ProductVariantStockBuilder.comboKey(combo);
        return {
          'selectedOptions': combo.map((item) => item.toJson()).toList(),
          'quantity': int.parse(_variantQuantities[key]?.text.trim() ?? ''),
        };
      }).toList();
    }

    final city = _cityController.text.trim();
    final address = _addressController.text.trim();
    if (city.isNotEmpty) payload['city'] = city;
    if (address.isNotEmpty) payload['address'] = address;
    if (longitude != null && latitude != null) {
      payload['location'] = {
        'longitude': longitude,
        'latitude': latitude,
      };
    }

    setState(() {
      _isSubmitting = true;
      _serverFieldErrors = {};
    });

    final success = widget.isEditing
        ? await widget.marketplaceController
            .updateProduct(widget.productId!, payload)
        : await widget.marketplaceController.createProduct(payload);

    if (!mounted) return;
    setState(() => _isSubmitting = false);

    if (!success) {
      final message = widget.marketplaceController.errorMessage ??
          (widget.isEditing
              ? 'Failed to update listing. Please try again.'
              : 'Failed to create listing. Please try again.');
      final fields = widget.marketplaceController.fieldErrors;
      if (fields.isNotEmpty) {
        _applyServerFieldErrors(fields);
      }
      AppFeedback.showError(context, message);
      return;
    }

    AppFeedback.showSuccess(
      context,
      widget.isEditing ? 'Listing updated.' : 'Listing created.',
    );
    Navigator.of(context).pop();
  }

  InputDecoration _decoration(String label,
      {String? helper, String? errorText}) {
    return InputDecoration(
      labelText: label,
      helperText: helper,
      errorText: errorText,
    );
  }

  @override
  Widget build(BuildContext context) {
    final categories = widget.marketplaceController.categories;
    final locationReadOnly = !_manualLocationUnlocked;
    final busy = _isSubmitting || widget.marketplaceController.isSaving;

    return Scaffold(
      appBar: AppBar(
        title: Text(widget.isEditing ? 'Edit listing' : 'Create listing'),
      ),
      body: _loadingDetail
          ? const Center(child: CircularProgressIndicator())
          : ResponsiveFormBody(
              child: Form(
                key: _formKey,
                autovalidateMode: _autovalidate
                    ? AutovalidateMode.onUserInteraction
                    : AutovalidateMode.disabled,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextFormField(
                      key: _titleKey,
                      controller: _titleController,
                      focusNode: _titleFocus,
                      textInputAction: TextInputAction.next,
                      decoration: _decoration('Title'),
                      onChanged: (_) => _clearServerError('title'),
                      validator: (value) {
                        final server = _serverError('title');
                        if (server != null) return server;
                        if (value == null || value.trim().length < 3) {
                          return 'Title must be at least 3 characters.';
                        }
                        if (value.trim().length > 200) {
                          return 'Title must be at most 200 characters.';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      key: _descriptionKey,
                      controller: _descriptionController,
                      focusNode: _descriptionFocus,
                      maxLines: 4,
                      decoration: _decoration('Description'),
                      onChanged: (_) => _clearServerError('description'),
                      validator: (value) {
                        final server = _serverError('description');
                        if (server != null) return server;
                        if (value == null || value.trim().length < 10) {
                          return 'Description must be at least 10 characters.';
                        }
                        if (value.trim().length > 3000) {
                          return 'Description must be at most 3000 characters.';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      key: _priceKey,
                      controller: _priceController,
                      focusNode: _priceFocus,
                      keyboardType:
                          const TextInputType.numberWithOptions(decimal: true),
                      decoration: _decoration('Price (MMK)'),
                      onChanged: (_) => _clearServerError('price'),
                      validator: (value) {
                        final server = _serverError('price');
                        if (server != null) return server;
                        final parsed = double.tryParse(value?.trim() ?? '');
                        if (parsed == null) return 'Enter a valid price.';
                        if (parsed < 0) return 'Price cannot be negative.';
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    if (ProductVariantStockBuilder.readyGroups(_optionGroups)
                        .isEmpty)
                      TextFormField(
                        key: _quantityKey,
                        controller: _quantityController,
                        focusNode: _quantityFocus,
                        keyboardType: TextInputType.number,
                        decoration: _decoration(
                          'Quantity',
                          helper: widget.isEditing
                              ? 'Remaining stock for this listing. Sold count is kept.'
                              : 'How many units are available.',
                        ),
                        onChanged: (_) => _clearServerError('quantity'),
                        validator: (value) {
                          if (ProductVariantStockBuilder.readyGroups(
                            _optionGroups,
                          ).isNotEmpty) {
                            return null;
                          }
                          final server = _serverError('quantity');
                          if (server != null) return server;
                          final parsed = int.tryParse(value?.trim() ?? '');
                          if (parsed == null) {
                            return 'Enter a whole number quantity.';
                          }
                          if (widget.isEditing) {
                            if (parsed < 0) {
                              return 'Quantity cannot be negative.';
                            }
                          } else if (parsed < 1) {
                            return 'Quantity must be at least 1.';
                          }
                          if (parsed > 9999) return 'Quantity is too large.';
                          return null;
                        },
                      ),
                    const SizedBox(height: 16),
                    ProductOptionBuilder(
                      groups: _optionGroups,
                      enabled: !busy,
                      onChanged: () {
                        ProductVariantStockBuilder.syncControllers(
                          groups: _optionGroups,
                          quantities: _variantQuantities,
                          existingVariants: _existingVariants,
                        );
                        setState(() {});
                      },
                    ),
                    const SizedBox(height: 12),
                    ProductVariantStockBuilder(
                      groups: _optionGroups,
                      quantities: _variantQuantities,
                      existingVariants: _existingVariants,
                      enabled: !busy,
                      onChanged: () => setState(() {}),
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      key: _categoryKey,
                      initialValue:
                          categories.any((c) => c.slug == _categorySlug)
                              ? _categorySlug
                              : null,
                      decoration: _decoration('Category'),
                      items: categories
                          .map(
                            (category) => DropdownMenuItem(
                              value: category.slug,
                              child: Text(category.name),
                            ),
                          )
                          .toList(),
                      onChanged: busy
                          ? null
                          : (value) {
                              setState(() => _categorySlug = value);
                              _clearServerError('category');
                            },
                      validator: (_) {
                        final server = _serverError('category');
                        if (server != null) return server;
                        if (_categorySlug == null || _categorySlug!.isEmpty) {
                          return 'Select a category.';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      key: ValueKey('condition-$_condition'),
                      initialValue: _condition,
                      decoration: _decoration('Condition'),
                      items: const [
                        DropdownMenuItem(value: 'new', child: Text('New')),
                        DropdownMenuItem(
                            value: 'like_new', child: Text('Like new')),
                        DropdownMenuItem(value: 'used', child: Text('Used')),
                      ],
                      onChanged: busy
                          ? null
                          : (value) {
                              if (value != null) {
                                setState(() => _condition = value);
                                _clearServerError('condition');
                              }
                            },
                      validator: (_) => _serverError('condition'),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      key: _cityKey,
                      controller: _cityController,
                      decoration: _decoration('City (optional)'),
                      onChanged: (_) => _clearServerError('city'),
                      validator: (value) {
                        final server = _serverError('city');
                        if (server != null) return server;
                        if ((value?.trim().length ?? 0) > 100) {
                          return 'City must be at most 100 characters.';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      key: _addressKey,
                      controller: _addressController,
                      decoration: _decoration('Address (optional)'),
                      onChanged: (_) => _clearServerError('address'),
                      validator: (value) {
                        final server = _serverError('address');
                        if (server != null) return server;
                        if ((value?.trim().length ?? 0) > 300) {
                          return 'Address must be at most 300 characters.';
                        }
                        return null;
                      },
                    ),
                    const SizedBox(height: 16),
                    Text('Location',
                        style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 4),
                    Text(
                      'Use GPS for accurate nearby results. Manual edits are available when needed.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 8),
                    FilledButton.tonalIcon(
                      onPressed:
                          (_isLocating || busy) ? null : _useCurrentLocation,
                      icon: _isLocating
                          ? const SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Icon(Icons.my_location),
                      label: Text(_isLocating
                          ? 'Getting location...'
                          : 'Use current location'),
                    ),
                    if (_locationHint != null) ...[
                      const SizedBox(height: 8),
                      Text(
                        _locationHint!,
                        style: Theme.of(context).textTheme.bodySmall?.copyWith(
                              color: Theme.of(context).colorScheme.primary,
                            ),
                      ),
                    ],
                    Align(
                      alignment: Alignment.centerLeft,
                      child: TextButton(
                        onPressed: busy
                            ? null
                            : () => setState(() => _manualLocationUnlocked =
                                !_manualLocationUnlocked),
                        child: Text(
                          locationReadOnly
                              ? 'Edit coordinates manually'
                              : 'Lock coordinates',
                        ),
                      ),
                    ),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: TextFormField(
                            key: _latitudeKey,
                            controller: _latitudeController,
                            focusNode: _latitudeFocus,
                            readOnly: locationReadOnly,
                            keyboardType: const TextInputType.numberWithOptions(
                              decimal: true,
                              signed: true,
                            ),
                            decoration: _decoration(
                              'Latitude',
                              helper: locationReadOnly ? 'Filled by GPS' : null,
                            ),
                            onChanged: (_) {
                              _clearServerError('latitude');
                              if (_autovalidate) {
                                _formKey.currentState?.validate();
                              }
                            },
                            validator: _validateLatitude,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextFormField(
                            key: _longitudeKey,
                            controller: _longitudeController,
                            focusNode: _longitudeFocus,
                            readOnly: locationReadOnly,
                            keyboardType: const TextInputType.numberWithOptions(
                              decimal: true,
                              signed: true,
                            ),
                            decoration: _decoration(
                              'Longitude',
                              helper: locationReadOnly ? 'Filled by GPS' : null,
                            ),
                            onChanged: (_) {
                              _clearServerError('longitude');
                              if (_autovalidate) {
                                _formKey.currentState?.validate();
                              }
                            },
                            validator: _validateLongitude,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 16),
                    Text('Images',
                        style: Theme.of(context).textTheme.titleMedium),
                    const SizedBox(height: 4),
                    Text(
                      'Optional, up to $_maxImages photos. Wait for uploads to finish before publishing.',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                    const SizedBox(height: 8),
                    KeyedSubtree(
                      key: _imagesKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Wrap(
                            spacing: 8,
                            runSpacing: 8,
                            children: [
                              ..._imageUrls.asMap().entries.map((entry) {
                                return Stack(
                                  children: [
                                    SizedBox(
                                      width: 88,
                                      height: 88,
                                      child: ProductNetworkImage(
                                        url: entry.value,
                                        borderRadius: BorderRadius.circular(8),
                                      ),
                                    ),
                                    Positioned(
                                      top: 0,
                                      right: 0,
                                      child: IconButton(
                                        visualDensity: VisualDensity.compact,
                                        onPressed: busy
                                            ? null
                                            : () => setState(() {
                                                  _imageUrls
                                                      .removeAt(entry.key);
                                                  _imagesError = null;
                                                }),
                                        icon:
                                            const Icon(Icons.cancel, size: 20),
                                      ),
                                    ),
                                  ],
                                );
                              }),
                              OutlinedButton.icon(
                                onPressed: (_isUploading || busy)
                                    ? null
                                    : _pickAndUploadImage,
                                icon: _isUploading
                                    ? const SizedBox(
                                        width: 16,
                                        height: 16,
                                        child: CircularProgressIndicator(
                                            strokeWidth: 2),
                                      )
                                    : const Icon(
                                        Icons.add_photo_alternate_outlined),
                                label: Text(_isUploading
                                    ? 'Uploading...'
                                    : 'Add image'),
                              ),
                            ],
                          ),
                          if (_imagesError != null) ...[
                            const SizedBox(height: 8),
                            Text(
                              _imagesError!,
                              style: TextStyle(
                                  color: Theme.of(context).colorScheme.error),
                            ),
                          ],
                          if (_serverError('images') != null) ...[
                            const SizedBox(height: 8),
                            Text(
                              _serverError('images')!,
                              style: TextStyle(
                                  color: Theme.of(context).colorScheme.error),
                            ),
                          ],
                        ],
                      ),
                    ),
                    const SizedBox(height: 24),
                    LoadingButton(
                      label:
                          widget.isEditing ? 'Save changes' : 'Publish listing',
                      isLoading: busy || _isUploading,
                      onPressed: (_isUploading || busy) ? null : _submit,
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}
