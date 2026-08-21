import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/error/app_exception.dart';
import 'package:one_place_mobile/core/session/device_metadata_resolver.dart';
import 'package:one_place_mobile/core/session/session_manager.dart';
import 'package:one_place_mobile/core/widgets/user_avatar.dart';
import 'package:one_place_mobile/features/auth/domain/entities/auth_user.dart';
import 'package:one_place_mobile/features/auth/domain/entities/device_session.dart';
import 'package:one_place_mobile/features/auth/domain/repositories/auth_repository.dart';
import 'package:one_place_mobile/features/profile/domain/entities/user_profile.dart';
import 'package:one_place_mobile/features/profile/domain/repositories/profile_repository.dart';
import 'package:one_place_mobile/features/profile/presentation/controllers/profile_controller.dart';
import 'package:one_place_mobile/features/profile/presentation/screens/profile_screen.dart';

const _userId = '64b0000000000000000000aa';

AuthUser _sessionUser({
  String fullName = 'Session Name',
  String? phone = '959777000001',
  String? profileImageUrl = 'https://cdn.example.com/session.png',
}) {
  return AuthUser(
    id: _userId,
    fullName: fullName,
    email: 'actor@oneplace.test',
    role: 'seller',
    status: 'ACTIVE',
    verifiedEmail: true,
    nrcStatus: 'verified',
    sellerStatus: 'verified',
    phone: phone,
    profileImageUrl: profileImageUrl,
  );
}

UserProfile _profile({
  String fullName = 'Fetched Name',
  String? phone = '959777000001',
  String? profileImageUrl = 'https://cdn.example.com/fetched.png',
}) {
  return UserProfile(
    id: _userId,
    fullName: fullName,
    email: 'actor@oneplace.test',
    role: 'seller',
    status: 'ACTIVE',
    verifiedEmail: true,
    nrcStatus: 'verified',
    sellerStatus: 'verified',
    phone: phone,
    profileImageUrl: profileImageUrl,
  );
}

class RecordingProfileRepository implements ProfileRepository {
  RecordingProfileRepository(
    this.current, {
    this.uploadUrl = 'https://cdn.example.com/uploaded.png',
  });

  UserProfile current;
  String uploadUrl;
  Object? uploadError;
  Object? updateError;
  final List<Map<String, Object?>> payloads = [];
  final List<String> uploadedPaths = [];

  @override
  Future<UserProfile> fetchProfile() async => current;

  @override
  Future<UserProfile> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  }) async {
    if (updateError != null) {
      throw updateError!;
    }
    payloads.add({
      if (fullName != null) 'fullName': fullName,
      if (phone != null) 'phone': phone,
      if (profileImageUrl != null) 'profileImageUrl': profileImageUrl,
    });
    current = UserProfile(
      id: current.id,
      fullName: fullName ?? current.fullName,
      email: current.email,
      role: current.role,
      status: current.status,
      verifiedEmail: current.verifiedEmail,
      nrcStatus: current.nrcStatus,
      sellerStatus: current.sellerStatus,
      phone: phone ?? current.phone,
      profileImageUrl: profileImageUrl ?? current.profileImageUrl,
    );
    return current;
  }

  @override
  Future<String> uploadImage(String filePath) async {
    uploadedPaths.add(filePath);
    if (uploadError != null) {
      throw uploadError!;
    }
    return uploadUrl;
  }
}

class FailingProfileRepository implements ProfileRepository {
  FailingProfileRepository(this.exception, {required this.current});

  final AppException exception;
  final UserProfile current;

  @override
  Future<UserProfile> fetchProfile() async => current;

  @override
  Future<UserProfile> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  }) async {
    throw exception;
  }

  @override
  Future<String> uploadImage(String filePath) async {
    throw exception;
  }
}

class DelayedProfileRepository implements ProfileRepository {
  DelayedProfileRepository(this.current);

  final UserProfile current;
  final Completer<UserProfile> updateCompleter = Completer<UserProfile>();
  bool updateStarted = false;

  @override
  Future<UserProfile> fetchProfile() async => current;

  @override
  Future<UserProfile> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  }) {
    updateStarted = true;
    return updateCompleter.future;
  }

  @override
  Future<String> uploadImage(String filePath) {
    throw UnimplementedError();
  }
}

class _FakeAuthRepository implements AuthRepository {
  @override
  Future<AuthSession> login({
    required String email,
    required String password,
    required SessionDeviceMetadata deviceMetadata,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<AuthSession> refreshSession({
    required String refreshToken,
    required SessionDeviceMetadata deviceMetadata,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<void> logout() async {}

  @override
  Future<void> logoutAll() async {}

  @override
  Future<List<DeviceSession>> listSessions() async => const [];

  @override
  Future<void> register({
    required String fullName,
    required String phone,
    required String email,
    required String password,
    required bool acceptedTerms,
    required bool acceptedPrivacyPolicy,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<void> resendRegistrationOtp({required String email}) {
    throw UnimplementedError();
  }

  @override
  Future<void> verifyRegistrationOtp({
    required String email,
    required String otp,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<void> requestPasswordResetOtp({required String email}) {
    throw UnimplementedError();
  }

  @override
  Future<void> resendPasswordResetOtp({required String email}) {
    throw UnimplementedError();
  }

  @override
  Future<String> verifyPasswordResetOtp({
    required String email,
    required String otp,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<void> resetPassword({
    required String email,
    required String resetToken,
    required String password,
  }) {
    throw UnimplementedError();
  }
}

SessionManager _sessionManager({AuthUser? user}) {
  final manager = SessionManager(authRepository: _FakeAuthRepository());
  if (user != null) {
    manager.debugSetSession(user: user);
  }
  return manager;
}

Future<void> _pumpProfile(
  WidgetTester tester, {
  required ProfileController controller,
  required SessionManager sessionManager,
}) async {
  await tester.pumpWidget(
    MaterialApp(
      home: ProfileScreen(
        sessionManager: sessionManager,
        profileController: controller,
      ),
    ),
  );
  await tester.pump();
  await tester.pumpAndSettle();
}

Future<void> _tapSave(WidgetTester tester) async {
  final save = find.text('Save profile');
  await tester.ensureVisible(save);
  await tester.tap(save);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('initial form values come from session then profile fetch',
      (tester) async {
    final repo = RecordingProfileRepository(_profile());
    final sessionManager = _sessionManager(user: _sessionUser());
    final controller = ProfileController(repo, sessionManager: sessionManager);

    await tester.pumpWidget(
      MaterialApp(
        home: ProfileScreen(
          sessionManager: sessionManager,
          profileController: controller,
        ),
      ),
    );

    expect(find.text('Session Name'), findsWidgets);

    await tester.pumpAndSettle();
    expect(find.text('Fetched Name'), findsWidgets);
    expect(controller.profile?.fullName, 'Fetched Name');
    expect(find.text('Profile image URL'), findsNothing);
    expect(find.byKey(const ValueKey('profile-avatar')), findsOneWidget);
  });

  testWidgets('full name validation rejects a single character', (tester) async {
    final repo = RecordingProfileRepository(_profile());
    final controller = ProfileController(repo);
    await _pumpProfile(
      tester,
      controller: controller,
      sessionManager: _sessionManager(user: _sessionUser()),
    );

    await tester.enterText(find.widgetWithText(TextFormField, 'Full name'), 'A');
    await _tapSave(tester);
    await tester.pumpAndSettle();

    expect(find.text('Enter your full name.'), findsOneWidget);
    expect(repo.payloads, isEmpty);
  });

  testWidgets('phone validation rejects an invalid number', (tester) async {
    final repo = RecordingProfileRepository(_profile());
    final controller = ProfileController(repo);
    await _pumpProfile(
      tester,
      controller: controller,
      sessionManager: _sessionManager(user: _sessionUser()),
    );

    await tester.enterText(find.widgetWithText(TextFormField, 'Phone'), '123');
    await _tapSave(tester);
    await tester.pumpAndSettle();

    expect(find.text('Enter a valid Myanmar phone number.'), findsOneWidget);
    expect(repo.payloads, isEmpty);
  });

  testWidgets('update shows loading then success', (tester) async {
    final repo = DelayedProfileRepository(_profile());
    final sessionManager = _sessionManager(user: _sessionUser());
    final controller = ProfileController(repo, sessionManager: sessionManager);
    await _pumpProfile(
      tester,
      controller: controller,
      sessionManager: sessionManager,
    );

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Full name'),
      'Updated Name',
    );
    await _tapSave(tester);
    await tester.pump();

    expect(controller.isLoading, isTrue);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    repo.updateCompleter.complete(_profile(fullName: 'Updated Name'));
    await tester.pumpAndSettle();

    expect(controller.isLoading, isFalse);
    expect(find.text('Profile updated successfully.'), findsOneWidget);
  });

  testWidgets('failed update surfaces AppFeedback error and not success',
      (tester) async {
    final repo = FailingProfileRepository(
      AppException('Phone is already used.', code: 'PHONE_ALREADY_IN_USE'),
      current: _profile(),
    );
    final controller = ProfileController(repo);
    await _pumpProfile(
      tester,
      controller: controller,
      sessionManager: _sessionManager(user: _sessionUser()),
    );

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Full name'),
      'Still Valid Name',
    );
    await _tapSave(tester);
    await tester.pumpAndSettle();

    expect(find.text('Phone is already used.'), findsOneWidget);
    expect(find.text('Profile updated successfully.'), findsNothing);
  });

  test('repository payload contains only allowed fields and never userId',
      () async {
    final repo = RecordingProfileRepository(_profile());
    final controller = ProfileController(repo);

    await controller.updateProfile(
      fullName: 'Payload Name',
      phone: '959777000009',
      profileImageUrl: 'https://cdn.example.com/new.png',
    );

    expect(repo.payloads, hasLength(1));
    expect(repo.payloads.single.keys, unorderedEquals([
      'fullName',
      'phone',
      'profileImageUrl',
    ]));
    expect(repo.payloads.single.containsKey('userId'), isFalse);
    expect(repo.payloads.single.containsKey('_id'), isFalse);
    expect(repo.payloads.single.containsKey('role'), isFalse);
  });

  test('successful update refreshes SessionManager display fields only',
      () async {
    final repo = RecordingProfileRepository(_profile());
    final sessionManager = _sessionManager(user: _sessionUser());
    final controller = ProfileController(repo, sessionManager: sessionManager);

    final updated = await controller.updateProfile(
      fullName: 'Synced Name',
      phone: '959777000008',
      profileImageUrl: 'https://cdn.example.com/synced.png',
    );

    expect(updated?.fullName, 'Synced Name');
    expect(sessionManager.currentUser?.fullName, 'Synced Name');
    expect(sessionManager.currentUser?.phone, '959777000008');
    expect(
      sessionManager.currentUser?.profileImageUrl,
      'https://cdn.example.com/synced.png',
    );
    expect(sessionManager.currentUser?.id, _userId);
    expect(sessionManager.currentUser?.email, 'actor@oneplace.test');
    expect(sessionManager.currentUser?.role, 'seller');
    expect(sessionManager.currentUser?.status, 'ACTIVE');
    expect(sessionManager.currentUser?.verifiedEmail, isTrue);
  });

  test('profile update does not construct or mutate MarketplaceController',
      () async {
    final repo = RecordingProfileRepository(_profile());
    final controller = ProfileController(repo);

    await controller.updateProfile(fullName: 'No Marketplace');

    expect(controller.profile?.fullName, 'No Marketplace');
    expect(repo.payloads.single['fullName'], 'No Marketplace');
  });

  test('logout onSessionCleared clears ProfileController profile state',
      () async {
    final repo = RecordingProfileRepository(_profile());
    late ProfileController controller;
    final sessionManager = SessionManager(
      authRepository: _FakeAuthRepository(),
      onSessionCleared: () async {
        controller.clear();
      },
    );
    controller = ProfileController(repo, sessionManager: sessionManager);
    sessionManager.debugSetSession(user: _sessionUser());

    await controller.fetchProfile();
    expect(controller.profile, isNotNull);

    await sessionManager.logout();

    expect(controller.profile, isNull);
    expect(sessionManager.currentUser, isNull);
  });

  testWidgets('picker cancellation does not upload or patch', (tester) async {
    var pickerCalls = 0;
    final repo = RecordingProfileRepository(_profile());
    final sessionManager = _sessionManager(user: _sessionUser());
    final controller = ProfileController(repo, sessionManager: sessionManager);
    await tester.pumpWidget(
      MaterialApp(
        home: ProfileScreen(
          sessionManager: sessionManager,
          profileController: controller,
          pickProfileImage: () async {
            pickerCalls += 1;
            return null;
          },
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('profile-avatar')));
    await tester.pumpAndSettle();

    expect(pickerCalls, 1);
    expect(repo.uploadedPaths, isEmpty);
    expect(repo.payloads, isEmpty);
    expect(
      controller.profile?.profileImageUrl,
      'https://cdn.example.com/fetched.png',
    );
  });

  testWidgets('selected image uploads absolute url then patches profileImageUrl only',
      (tester) async {
    final repo = RecordingProfileRepository(
      _profile(),
      uploadUrl: 'https://api.oneplace.test/uploads/2026-08/avatar.jpg',
    );
    final sessionManager = _sessionManager(user: _sessionUser());
    final controller = ProfileController(repo, sessionManager: sessionManager);
    await tester.pumpWidget(
      MaterialApp(
        home: ProfileScreen(
          sessionManager: sessionManager,
          profileController: controller,
          pickProfileImage: () async => '/tmp/avatar.jpg',
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('profile-avatar')));
    await tester.pumpAndSettle();

    expect(repo.uploadedPaths, ['/tmp/avatar.jpg']);
    expect(repo.payloads, hasLength(1));
    expect(repo.payloads.single, {
      'profileImageUrl':
          'https://api.oneplace.test/uploads/2026-08/avatar.jpg',
    });
    expect(repo.payloads.single.containsKey('userId'), isFalse);
    expect(
      controller.profile?.profileImageUrl,
      'https://api.oneplace.test/uploads/2026-08/avatar.jpg',
    );
    expect(
      sessionManager.currentUser?.profileImageUrl,
      'https://api.oneplace.test/uploads/2026-08/avatar.jpg',
    );
    expect(sessionManager.currentUser?.id, _userId);
    expect(sessionManager.currentUser?.email, 'actor@oneplace.test');
    expect(sessionManager.currentUser?.role, 'seller');
    expect(find.text('Profile photo updated.'), findsOneWidget);

    final avatar = tester.widget<UserAvatar>(find.byType(UserAvatar));
    expect(
      avatar.imageUrl,
      'https://api.oneplace.test/uploads/2026-08/avatar.jpg',
    );
  });

  testWidgets('upload failure shows error and does not patch', (tester) async {
    final repo = RecordingProfileRepository(_profile())
      ..uploadError = AppException(
        'Image upload failed. Please try again.',
        code: 'UPLOAD_ERROR',
      );
    final sessionManager = _sessionManager(user: _sessionUser());
    final controller = ProfileController(repo, sessionManager: sessionManager);
    await tester.pumpWidget(
      MaterialApp(
        home: ProfileScreen(
          sessionManager: sessionManager,
          profileController: controller,
          pickProfileImage: () async => '/tmp/avatar.jpg',
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('profile-avatar')));
    await tester.pumpAndSettle();

    expect(repo.uploadedPaths, ['/tmp/avatar.jpg']);
    expect(repo.payloads, isEmpty);
    expect(find.text('Image upload failed. Please try again.'), findsOneWidget);
    expect(
      sessionManager.currentUser?.profileImageUrl,
      'https://cdn.example.com/session.png',
    );
    expect(sessionManager.currentUser?.id, _userId);
  });

  testWidgets('patch failure after upload keeps previous avatar and identity',
      (tester) async {
    final repo = RecordingProfileRepository(_profile())
      ..updateError = AppException(
        'Unable to save profile photo.',
        code: 'VALIDATION_ERROR',
      );
    final sessionManager = _sessionManager(user: _sessionUser());
    final controller = ProfileController(repo, sessionManager: sessionManager);
    await tester.pumpWidget(
      MaterialApp(
        home: ProfileScreen(
          sessionManager: sessionManager,
          profileController: controller,
          pickProfileImage: () async => '/tmp/avatar.jpg',
        ),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const ValueKey('profile-avatar')));
    await tester.pumpAndSettle();

    expect(repo.uploadedPaths, ['/tmp/avatar.jpg']);
    expect(repo.payloads, isEmpty);
    expect(find.text('Unable to save profile photo.'), findsOneWidget);
    expect(
      controller.profile?.profileImageUrl,
      'https://cdn.example.com/fetched.png',
    );
    expect(sessionManager.currentUser?.id, _userId);
    expect(
      sessionManager.currentUser?.profileImageUrl,
      'https://cdn.example.com/session.png',
    );
    expect(sessionManager.currentUser?.email, 'actor@oneplace.test');
    expect(sessionManager.currentUser?.role, 'seller');
  });

  testWidgets('name and phone save does not send a DiceBear profileImageUrl',
      (tester) async {
    final dicebear =
        'https://api.dicebear.com/9.x/initials/png?seed=Fetched%20Name';
    final repo = RecordingProfileRepository(
      _profile(profileImageUrl: dicebear),
    );
    final controller = ProfileController(repo);
    await _pumpProfile(
      tester,
      controller: controller,
      sessionManager: _sessionManager(
        user: _sessionUser(profileImageUrl: dicebear),
      ),
    );

    await tester.enterText(
      find.widgetWithText(TextFormField, 'Full name'),
      'Renamed User',
    );
    await _tapSave(tester);
    await tester.pumpAndSettle();

    expect(repo.uploadedPaths, isEmpty);
    expect(repo.payloads, hasLength(1));
    expect(repo.payloads.single.containsKey('profileImageUrl'), isFalse);
    expect(repo.payloads.single.containsKey('userId'), isFalse);
    expect(repo.payloads.single['fullName'], 'Renamed User');
  });
}
