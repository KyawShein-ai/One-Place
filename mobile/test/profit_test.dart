import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:one_place_mobile/core/error/app_exception.dart';
import 'package:one_place_mobile/core/session/device_metadata_resolver.dart';
import 'package:one_place_mobile/core/session/session_manager.dart';
import 'package:one_place_mobile/features/auth/domain/entities/auth_user.dart';
import 'package:one_place_mobile/features/auth/domain/entities/device_session.dart';
import 'package:one_place_mobile/features/auth/domain/repositories/auth_repository.dart';
import 'package:one_place_mobile/features/profile/domain/entities/user_profile.dart';
import 'package:one_place_mobile/features/profile/domain/repositories/profile_repository.dart';
import 'package:one_place_mobile/features/profile/presentation/controllers/profile_controller.dart';
import 'package:one_place_mobile/features/profile/presentation/screens/profile_screen.dart';
import 'package:one_place_mobile/features/profit/domain/entities/profit_summary.dart';
import 'package:one_place_mobile/features/profit/domain/repositories/profit_repository.dart';
import 'package:one_place_mobile/features/profit/presentation/controllers/profit_controller.dart';
import 'package:one_place_mobile/features/profit/presentation/screens/profit_screen.dart';
import 'package:one_place_mobile/features/profit/presentation/widgets/daily_sales_chart.dart';

const _userId = '64b0000000000000000000aa';

AuthUser _authUser({String role = 'seller'}) {
  return AuthUser(
    id: _userId,
    fullName: 'Seller A',
    email: 'seller-a@oneplace.test',
    role: role,
    status: 'ACTIVE',
    verifiedEmail: true,
    nrcStatus: 'verified',
    sellerStatus: role == 'buyer' ? 'unverified' : 'verified',
  );
}

UserProfile _profile({String role = 'seller'}) {
  return UserProfile(
    id: _userId,
    fullName: 'Seller A',
    email: 'seller-a@oneplace.test',
    role: role,
    status: 'ACTIVE',
    verifiedEmail: true,
    nrcStatus: 'verified',
    sellerStatus: role == 'buyer' ? 'unverified' : 'verified',
  );
}

ProfitSummary _summary({
  String range = profitRangeThisMonth,
  double totalSales = 100000,
  int orderCount = 4,
  int unitsSold = 5,
  double averageOrderValue = 25000,
  int cancelledOrderCount = 1,
  double cancelledAmount = 50000,
  List<DailySalesPoint>? dailySales,
  List<ProductSalesRow>? productSales,
  List<ProfitRecentOrder>? recentOrders,
}) {
  return ProfitSummary(
    range: range,
    timezone: 'Asia/Yangon',
    currency: 'MMK',
    totalSales: totalSales,
    orderCount: orderCount,
    unitsSold: unitsSold,
    averageOrderValue: averageOrderValue,
    cancelledOrderCount: cancelledOrderCount,
    cancelledAmount: cancelledAmount,
    dailySales: dailySales ??
        const [
          DailySalesPoint(date: '2026-08-19', sales: 40000),
          DailySalesPoint(date: '2026-08-20', sales: 60000),
        ],
    productSales: productSales ??
        const [
          ProductSalesRow(
            productId: '64b0000000000000000000p1',
            title: 'Snapshotted Phone',
            unitsSold: 3,
            salesAmount: 70000,
          ),
        ],
    recentOrders: recentOrders ??
        [
          ProfitRecentOrder(
            id: '64b0000000000000000000o1',
            orderNumber: 'OP-1001',
            total: 60000,
            currency: 'MMK',
            status: 'delivered',
            createdAt: DateTime.parse('2026-08-20T04:00:00.000Z'),
          ),
        ],
  );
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

class _StubProfileRepository implements ProfileRepository {
  _StubProfileRepository(this.current);

  final UserProfile current;

  @override
  Future<UserProfile> fetchProfile() async => current;

  @override
  Future<UserProfile> updateProfile({
    String? fullName,
    String? phone,
    String? profileImageUrl,
  }) async =>
      current;

  @override
  Future<String> uploadImage(String filePath) async =>
      'https://cdn.example.com/x.png';
}

class RecordingProfitRepository implements ProfitRepository {
  RecordingProfitRepository(this.summary);

  ProfitSummary summary;
  Object? error;
  final List<String> ranges = [];

  @override
  Future<ProfitSummary> fetchSummary({required String range}) async {
    ranges.add(range);
    if (error != null) {
      throw error!;
    }
    return ProfitSummary(
      range: range,
      timezone: summary.timezone,
      currency: summary.currency,
      totalSales: summary.totalSales,
      orderCount: summary.orderCount,
      unitsSold: summary.unitsSold,
      averageOrderValue: summary.averageOrderValue,
      cancelledOrderCount: summary.cancelledOrderCount,
      cancelledAmount: summary.cancelledAmount,
      dailySales: summary.dailySales,
      productSales: summary.productSales,
      recentOrders: summary.recentOrders,
    );
  }
}

SessionManager _session({String role = 'seller'}) {
  final manager = SessionManager(authRepository: _FakeAuthRepository());
  manager.debugSetSession(user: _authUser(role: role));
  return manager;
}

Future<void> _pumpProfile(
  WidgetTester tester, {
  required String role,
}) async {
  final profile = _profile(role: role);
  final controller = ProfileController(_StubProfileRepository(profile));
  await tester.pumpWidget(
    MaterialApp(
      home: ProfileScreen(
        sessionManager: _session(role: role),
        profileController: controller,
      ),
    ),
  );
  await tester.pump();
  await tester.pumpAndSettle();
}

Future<void> _pumpProfit(
  WidgetTester tester,
  ProfitController controller,
) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      home: ProfitScreen(profitController: controller),
    ),
  );
  await tester.pump();
  await tester.pumpAndSettle();
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('seller sees Profit entry and buyer does not', (tester) async {
    await _pumpProfile(tester, role: 'seller');
    expect(find.text('Profit'), findsOneWidget);

    await tester.pumpWidget(const SizedBox.shrink());
    await tester.pump();

    await _pumpProfile(tester, role: 'buyer');
    expect(find.text('Profit'), findsNothing);
    expect(find.text('My listings'), findsNothing);
  });

  testWidgets('Profit screen loads summary metrics, chart, products, and orders',
      (tester) async {
    final repo = RecordingProfitRepository(_summary());
    final controller = ProfitController(repo);
    await _pumpProfit(tester, controller);

    expect(find.text('Profit'), findsOneWidget);
    expect(
      find.text('Your sales performance for the selected period.'),
      findsOneWidget,
    );
    expect(find.text('Total Sales'), findsOneWidget);
    expect(find.text('100,000 MMK'), findsOneWidget);
    expect(find.text('Orders'), findsOneWidget);
    expect(find.text('4'), findsOneWidget);
    expect(find.text('Units Sold'), findsOneWidget);
    expect(find.text('5'), findsOneWidget);
    expect(find.text('Average Order Value'), findsOneWidget);
    expect(find.text('25,000 MMK'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Cancelled Orders'), 400);
    expect(find.textContaining('1 cancelled'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Snapshotted Phone'), 400);
    expect(find.text('Snapshotted Phone'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('OP-1001'), 400);
    expect(find.text('OP-1001'), findsOneWidget);
    expect(find.byType(DailySalesChart), findsOneWidget);
    expect(repo.ranges, ['thisMonth']);
  });

  testWidgets('date range change reloads summary', (tester) async {
    final repo = RecordingProfitRepository(_summary());
    final controller = ProfitController(repo);
    await _pumpProfit(tester, controller);

    await tester.tap(find.text('Last 7 Days'));
    await tester.pumpAndSettle();
    expect(repo.ranges, ['thisMonth', 'last7Days']);
    expect(controller.range, profitRangeLast7Days);

    await tester.tap(find.text('Last 30 Days'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('All Time'));
    await tester.pumpAndSettle();
    expect(repo.ranges.last, 'allTime');
  });

  testWidgets('empty paid-sales state still shows cancelled totals', (tester) async {
    final repo = RecordingProfitRepository(
      _summary(
        totalSales: 0,
        orderCount: 0,
        unitsSold: 0,
        averageOrderValue: 0,
        cancelledOrderCount: 2,
        cancelledAmount: 8000,
        dailySales: const [],
        productSales: const [],
        recentOrders: const [],
      ),
    );
    await _pumpProfit(tester, ProfitController(repo));
    expect(find.text('No paid sales in this period.'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Cancelled Orders'), 400);
    expect(find.textContaining('2 cancelled'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('No product sales in this period.'), 400);
    expect(find.text('No product sales in this period.'), findsOneWidget);
  });

  testWidgets('API error shows retry and recovers', (tester) async {
    final repo = RecordingProfitRepository(_summary());
    repo.error = AppException('Unable to reach the server.', code: 'NETWORK_ERROR');
    final controller = ProfitController(repo);
    await _pumpProfit(tester, controller);

    expect(find.text('Unable to reach the server.'), findsOneWidget);
    expect(find.text('Retry'), findsOneWidget);

    repo.error = null;
    await tester.tap(find.text('Retry'));
    await tester.pumpAndSettle();
    expect(find.text('Total Sales'), findsOneWidget);
    expect(find.text('100,000 MMK'), findsOneWidget);
  });

  testWidgets('logout clears ProfitController so the next account cannot see prior sales',
      (tester) async {
    final repo = RecordingProfitRepository(_summary());
    final controller = ProfitController(repo);
    final session = SessionManager(authRepository: _FakeAuthRepository());
    session.onSessionCleared = () async {
      controller.clear();
    };
    session.debugSetSession(user: _authUser());
    await controller.load(force: true);
    expect(controller.summary?.totalSales, 100000);

    await session.onSessionCleared!.call();
    expect(controller.summary, isNull);
    expect(controller.errorMessage, isNull);
    expect(controller.range, profitRangeThisMonth);
  });

  test('ProfitController does not keep stale data after clear', () {
    final controller = ProfitController(RecordingProfitRepository(_summary()));
    controller.summary = _summary();
    controller.errorMessage = 'old';
    controller.range = profitRangeAllTime;
    controller.clear();
    expect(controller.summary, isNull);
    expect(controller.errorMessage, isNull);
    expect(controller.range, profitRangeThisMonth);
  });
}
