import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../../../../core/di/app_dependencies.dart';
import '../../../../core/error/error_message_resolver.dart';
import '../../../../core/session/session_manager.dart';
import '../../../../core/validation/account_validators.dart';
import '../../../../core/widgets/app_feedback.dart';
import '../../../../core/widgets/loading_button.dart';
import '../../../../core/widgets/responsive_form_body.dart';
import '../../../../core/widgets/user_avatar.dart';
import '../../../auth/domain/entities/device_session.dart';
import '../../../cart/presentation/screens/cart_screen.dart';
import '../../../chat/presentation/screens/conversations_screen.dart';
import '../../../marketplace/presentation/screens/my_listings_screen.dart';
import '../../../market/presentation/screens/market_open_screen.dart';
import '../../../market/presentation/screens/subscription_history_screen.dart';
import '../../../orders/presentation/screens/purchase_history_screen.dart';
import '../../../orders/presentation/screens/seller_orders_screen.dart';
import '../../../profit/presentation/screens/profit_screen.dart';
import '../../../verification/presentation/controllers/verification_controller.dart';
import '../../../verification/presentation/screens/verification_screen.dart';
import '../../domain/entities/user_profile.dart';
import '../controllers/profile_controller.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({
    super.key,
    required this.sessionManager,
    required this.profileController,
    this.pickProfileImage,
  });

  final SessionManager sessionManager;
  final ProfileController profileController;

  /// Test seam. Production uses gallery ImagePicker.
  final Future<String?> Function()? pickProfileImage;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _fullNameController;
  late final TextEditingController _phoneController;

  bool _isLoadingSessions = false;
  List<DeviceSession> _sessions = const [];

  @override
  void initState() {
    super.initState();
    final sessionUser = widget.sessionManager.currentUser;
    _fullNameController =
        TextEditingController(text: sessionUser?.fullName ?? '');
    _phoneController = TextEditingController(text: sessionUser?.phone ?? '');
    widget.profileController.addListener(_onProfileUpdate);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      widget.profileController.fetchProfile();
      _loadSessions();
    });
  }

  @override
  void dispose() {
    widget.profileController.removeListener(_onProfileUpdate);
    _fullNameController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  void _onProfileUpdate() {
    if (!mounted) {
      return;
    }

    final controller = widget.profileController;
    final profile = controller.profile;
    if (profile != null) {
      if (_fullNameController.text != profile.fullName) {
        _fullNameController.text = profile.fullName;
      }
      final phone = profile.phone ?? '';
      if (_phoneController.text != phone) {
        _phoneController.text = phone;
      }
    }

    setState(() {});

    if (controller.errorMessage != null) {
      AppFeedback.showError(context, controller.errorMessage!);
      controller.clearError();
    }
  }

  Future<void> _loadSessions() async {
    setState(() => _isLoadingSessions = true);
    try {
      final sessions = await widget.sessionManager.listSessions();
      if (!mounted) {
        return;
      }
      setState(() {
        _sessions = List<DeviceSession>.unmodifiable(sessions);
      });
    } catch (error) {
      if (!mounted) {
        return;
      }
      AppFeedback.showError(
          context,
          resolveErrorMessage(error,
              fallback: 'Unable to load device sessions right now.'));
    } finally {
      if (mounted) {
        setState(() => _isLoadingSessions = false);
      }
    }
  }

  Future<void> _saveProfile() async {
    if (!_formKey.currentState!.validate()) {
      return;
    }

    final updated = await widget.profileController.updateProfile(
      fullName: _fullNameController.text.trim(),
      phone: _phoneController.text.trim().isEmpty
          ? null
          : _phoneController.text.trim(),
    );

    if (!mounted || updated == null) {
      return;
    }

    AppFeedback.showSuccess(context, 'Profile updated successfully.');
  }

  Future<String?> _pickProfileImagePath() {
    final customPicker = widget.pickProfileImage;
    if (customPicker != null) {
      return customPicker();
    }
    return _pickFromGallery();
  }

  Future<String?> _pickFromGallery() async {
    final picker = ImagePicker();
    final file = await picker.pickImage(
      source: ImageSource.gallery,
      imageQuality: 85,
      maxWidth: 1600,
      maxHeight: 1600,
      requestFullMetadata: false,
    );
    return file?.path;
  }

  Future<void> _changeAvatar() async {
    final controller = widget.profileController;
    if (controller.isUploadingAvatar || controller.isLoading) {
      return;
    }

    final path = await _pickProfileImagePath();
    if (path == null || path.trim().isEmpty) {
      return;
    }

    final updated = await controller.updateAvatar(path);
    if (!mounted || updated == null) {
      return;
    }

    AppFeedback.showSuccess(context, 'Profile photo updated.');
  }

  Widget _avatarEditor(UserProfile display) {
    final theme = Theme.of(context);
    final uploading = widget.profileController.isUploadingAvatar;
    final blocked = uploading || widget.profileController.isLoading;

    return Semantics(
      button: true,
      label: 'Change profile photo',
      child: InkWell(
        key: const ValueKey('profile-avatar'),
        customBorder: const CircleBorder(),
        onTap: blocked ? null : _changeAvatar,
        child: SizedBox(
          width: 72,
          height: 72,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              UserAvatar(
                name: display.fullName,
                imageUrl: display.profileImageUrl,
                radius: 34,
              ),
              if (uploading)
                const Positioned.fill(
                  child: DecoratedBox(
                    decoration: BoxDecoration(
                      color: Color(0x88000000),
                      shape: BoxShape.circle,
                    ),
                    child: Center(
                      child: SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      ),
                    ),
                  ),
                ),
              Positioned(
                right: 0,
                bottom: 0,
                child: Material(
                  color: theme.colorScheme.primary,
                  shape: const CircleBorder(),
                  elevation: 1,
                  child: Padding(
                    padding: const EdgeInsets.all(5),
                    child: Icon(
                      Icons.edit,
                      size: 14,
                      color: theme.colorScheme.onPrimary,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _logoutCurrentDevice() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Logout this device'),
        content: const Text(
            'You will need to sign in again on this device to continue.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Logout'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      await widget.sessionManager.logout();
    }
  }

  Future<void> _logoutAllDevices() async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Logout all devices'),
        content:
            const Text('This will end every active session for your account.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Logout all'),
          ),
        ],
      ),
    );

    if (confirmed == true) {
      await widget.sessionManager.logoutAll();
    }
  }

  Future<void> _showSessions() async {
    if (_sessions.isEmpty && !_isLoadingSessions) {
      await _loadSessions();
    }
    if (!mounted) {
      return;
    }

    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (context) {
        if (_isLoadingSessions) {
          return const Padding(
            padding: EdgeInsets.all(24),
            child: Center(child: CircularProgressIndicator()),
          );
        }

        if (_sessions.isEmpty) {
          return const Padding(
            padding: EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.devices_outlined, size: 40),
                SizedBox(height: 12),
                Text(
                  'No active sessions found.',
                  textAlign: TextAlign.center,
                ),
              ],
            ),
          );
        }

        return ListView.separated(
          shrinkWrap: true,
          padding: const EdgeInsets.all(16),
          itemCount: _sessions.length,
          separatorBuilder: (context, index) => const Divider(),
          itemBuilder: (context, index) =>
              _SessionTile(session: _sessions[index]),
        );
      },
    );
  }

  void _openVerification() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => VerificationScreen(
          verificationController: VerificationController(
            AppDependencies.createVerificationRepository(),
          ),
        ),
      ),
    );
  }

  void _openSellerCta() {
    final sessionUser = widget.sessionManager.currentUser;
    final profile = widget.profileController.profile;
    final role = profile?.role ?? sessionUser?.role ?? 'buyer';
    final sellerStatus =
        profile?.sellerStatus ?? sessionUser?.sellerStatus ?? 'unverified';
    final isVerifiedSeller =
        role == 'seller' || role == 'admin' || sellerStatus == 'verified';
    if (isVerifiedSeller) {
      Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => const MarketOpenScreen(),
        ),
      );
      return;
    }
    _openVerification();
  }

  String _sellerCallToAction(UserProfile profile) {
    final isVerifiedSeller = profile.role == 'seller' ||
        profile.role == 'admin' ||
        profile.sellerStatus == 'verified';
    if (isVerifiedSeller) {
      return 'Open a Market';
    }
    switch (profile.sellerStatus) {
      case 'pending':
        return 'View verification progress';
      default:
        return 'Become a Seller';
    }
  }

  @override
  Widget build(BuildContext context) {
    final sessionUser = widget.sessionManager.currentUser;
    final profile = widget.profileController.profile;
    final display = profile ??
        UserProfile(
          id: sessionUser?.id ?? '',
          fullName: sessionUser?.fullName ?? '',
          email: sessionUser?.email ?? '',
          role: sessionUser?.role ?? 'buyer',
          status: sessionUser?.status ?? 'ACTIVE',
          verifiedEmail: sessionUser?.verifiedEmail ?? false,
          nrcStatus: sessionUser?.nrcStatus ?? 'not_submitted',
          sellerStatus: sessionUser?.sellerStatus ?? 'unverified',
          phone: sessionUser?.phone,
          profileImageUrl: sessionUser?.profileImageUrl,
        );

    return Scaffold(
      appBar: AppBar(
        title: const Text('Profile'),
        actions: [
          PopupMenuButton<String>(
            onSelected: (value) {
              switch (value) {
                case 'sessions':
                  _showSessions();
                  break;
                case 'logout':
                  _logoutCurrentDevice();
                  break;
                case 'logout_all':
                  _logoutAllDevices();
                  break;
              }
            },
            itemBuilder: (context) => const [
              PopupMenuItem(value: 'sessions', child: Text('Active sessions')),
              PopupMenuItem(value: 'logout', child: Text('Logout this device')),
              PopupMenuItem(
                  value: 'logout_all', child: Text('Logout all devices')),
            ],
          ),
        ],
      ),
      body: ResponsiveFormBody(
        child: Form(
          key: _formKey,
          autovalidateMode: AutovalidateMode.onUserInteraction,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  _avatarEditor(display),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          display.fullName,
                          style: Theme.of(context).textTheme.titleLarge,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 4),
                        Text(
                          display.email,
                          style: Theme.of(context).textTheme.bodyMedium,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  Chip(label: Text('Role: ${display.role}')),
                  Chip(label: Text('Account: ${display.status}')),
                  Chip(
                      label: Text(display.verifiedEmail
                          ? 'Email Verified'
                          : 'Email Not Verified')),
                  Chip(label: Text('Seller: ${display.sellerStatus}')),
                ],
              ),
              const SizedBox(height: 20),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Security & Sessions',
                          style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 8),
                      Text(
                          'Verified Email: ${display.verifiedEmail ? 'Yes' : 'No'}'),
                      Text('Account Status: ${display.status}'),
                      Text('Active Device Sessions: ${_sessions.length}'),
                      const SizedBox(height: 12),
                      Wrap(
                        spacing: 12,
                        runSpacing: 12,
                        children: [
                          OutlinedButton(
                            onPressed:
                                _isLoadingSessions ? null : _showSessions,
                            child: const Text('View Device Sessions'),
                          ),
                          OutlinedButton(
                            onPressed: _logoutCurrentDevice,
                            child: const Text('Logout This Device'),
                          ),
                          OutlinedButton(
                            onPressed: _logoutAllDevices,
                            child: const Text('Logout All Devices'),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Orders & Messages',
                          style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 12),
                      OutlinedButton(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => PurchaseHistoryScreen(
                                ordersController:
                                    AppDependencies.createOrdersController(),
                              ),
                            ),
                          );
                        },
                        child: const Text('Manage orders'),
                      ),
                      const SizedBox(height: 8),
                      OutlinedButton(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => ConversationsScreen(
                                conversationsController:
                                    AppDependencies.conversationsController,
                              ),
                            ),
                          );
                        },
                        child: const Text('Messages'),
                      ),
                      const SizedBox(height: 8),
                      OutlinedButton(
                        onPressed: () {
                          Navigator.of(context).push(
                            MaterialPageRoute(
                              builder: (_) => CartScreen(
                                cartController:
                                    AppDependencies.cartController,
                              ),
                            ),
                          );
                        },
                        child: const Text('Cart'),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Seller Access',
                          style: Theme.of(context).textTheme.titleMedium),
                      const SizedBox(height: 8),
                      Text(
                        display.role == 'seller' ||
                                display.role == 'admin' ||
                                display.sellerStatus == 'verified'
                            ? 'Your seller account is verified. Open a Market for Business Seller plans and checkout.'
                            : 'Want to sell on One Place? Start or continue the seller verification flow.',
                      ),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _openSellerCta,
                        child: Text(_sellerCallToAction(display)),
                      ),
                      if (display.role == 'seller' ||
                          display.role == 'admin') ...[
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) =>
                                    const SubscriptionHistoryScreen(),
                              ),
                            );
                          },
                          child: const Text('Subscription history'),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => MyListingsScreen(
                                  marketplaceController:
                                      AppDependencies.marketplaceController,
                                ),
                              ),
                            );
                          },
                          child: const Text('My listings'),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => SellerOrdersScreen(
                                  sellerOrdersController: AppDependencies
                                      .createSellerOrdersController(),
                                ),
                              ),
                            );
                          },
                          child: const Text('Manage orders'),
                        ),
                        const SizedBox(height: 8),
                        OutlinedButton(
                          onPressed: () {
                            Navigator.of(context).push(
                              MaterialPageRoute(
                                builder: (_) => ProfitScreen(
                                  profitController:
                                      AppDependencies.profitController,
                                ),
                              ),
                            );
                          },
                          child: const Text('Profit'),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 20),
              TextFormField(
                controller: _fullNameController,
                textInputAction: TextInputAction.next,
                autofillHints: const [AutofillHints.name],
                decoration: const InputDecoration(labelText: 'Full name'),
                validator: AccountValidators.validateFullName,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _phoneController,
                keyboardType: TextInputType.phone,
                textInputAction: TextInputAction.next,
                autofillHints: const [AutofillHints.telephoneNumber],
                decoration: const InputDecoration(labelText: 'Phone'),
                validator: (value) {
                  final trimmed = value?.trim() ?? '';
                  if (trimmed.isEmpty) {
                    return null;
                  }
                  return AccountValidators.validateMyanmarPhone(trimmed);
                },
              ),
              const SizedBox(height: 20),
              LoadingButton(
                isLoading: widget.profileController.isLoading,
                onPressed: widget.profileController.isUploadingAvatar
                    ? null
                    : _saveProfile,
                label: 'Save profile',
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _SessionTile extends StatelessWidget {
  const _SessionTile({required this.session});

  final DeviceSession session;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      contentPadding: EdgeInsets.zero,
      isThreeLine: true,
      title: Text(
        session.deviceName,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      subtitle: Text(
        '${session.platform.toUpperCase()} • ${session.ipAddress}\n'
        'Created: ${session.createdAt.toLocal()}\n'
        'Last active: ${session.lastActiveAt.toLocal()}',
      ),
      trailing: session.isCurrent
          ? Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
              decoration: BoxDecoration(
                color: Theme.of(context).colorScheme.primaryContainer,
                borderRadius: BorderRadius.circular(999),
              ),
              child: const Text('Current'),
            )
          : null,
    );
  }
}
