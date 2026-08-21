import '../../features/alerts/data/datasources/alert_remote_data_source.dart';
import '../../features/alerts/data/repositories/alert_repository_impl.dart';
import '../../features/alerts/domain/repositories/alert_repository.dart';
import '../../features/alerts/presentation/controllers/alerts_controller.dart';
import '../../features/alerts/presentation/services/push_notification_service.dart';
import '../../features/notifications/data/datasources/notification_remote_data_source.dart';
import '../../features/notifications/data/repositories/notification_repository_impl.dart';
import '../../features/notifications/domain/repositories/notification_repository.dart';
import '../../features/notifications/presentation/controllers/notification_inbox_controller.dart';
import '../../features/auth/data/datasources/auth_remote_data_source.dart';
import '../../features/auth/data/repositories/auth_repository_impl.dart';
import '../../features/auth/domain/repositories/auth_repository.dart';
import '../../features/cart/data/datasources/cart_remote_data_source.dart';
import '../../features/cart/data/repositories/cart_repository_impl.dart';
import '../../features/cart/domain/repositories/cart_repository.dart';
import '../../features/cart/presentation/controllers/cart_controller.dart';
import '../../features/chat/data/datasources/chat_remote_data_source.dart';
import '../../features/chat/data/datasources/chat_socket_service.dart';
import '../../features/chat/data/repositories/chat_repository_impl.dart';
import '../../features/chat/domain/repositories/chat_repository.dart';
import '../../features/chat/presentation/controllers/chat_thread_controller.dart';
import '../../features/chat/presentation/controllers/conversations_controller.dart';
import '../../features/checkout/data/datasources/checkout_remote_data_source.dart';
import '../../features/checkout/data/repositories/checkout_repository_impl.dart';
import '../../features/checkout/domain/repositories/checkout_repository.dart';
import '../../features/checkout/presentation/controllers/checkout_controller.dart';
import '../../features/favorites/data/datasources/favorite_remote_data_source.dart';
import '../../features/favorites/data/repositories/favorite_repository_impl.dart';
import '../../features/favorites/domain/repositories/favorite_repository.dart';
import '../../features/favorites/presentation/controllers/favorites_controller.dart';
import '../../features/watches/data/datasources/watch_remote_data_source.dart';
import '../../features/watches/data/repositories/watch_repository_impl.dart';
import '../../features/watches/domain/repositories/watch_repository.dart';
import '../../features/reports/data/datasources/report_remote_data_source.dart';
import '../../features/reports/data/repositories/report_repository_impl.dart';
import '../../features/reports/domain/repositories/report_repository.dart';
import '../../features/marketplace/data/datasources/category_remote_data_source.dart';
import '../../features/marketplace/data/datasources/product_remote_data_source.dart';
import '../../features/marketplace/data/repositories/category_repository_impl.dart';
import '../../features/marketplace/data/repositories/product_repository_impl.dart';
import '../../features/marketplace/domain/repositories/category_repository.dart';
import '../../features/marketplace/domain/repositories/product_repository.dart';
import '../../features/marketplace/presentation/controllers/marketplace_controller.dart';
import '../../features/marketplace/presentation/controllers/compare_controller.dart';
import '../../features/orders/data/datasources/order_remote_data_source.dart';
import '../../features/orders/data/repositories/order_repository_impl.dart';
import '../../features/orders/domain/repositories/order_repository.dart';
import '../../features/orders/presentation/controllers/orders_controller.dart';
import '../../features/orders/presentation/controllers/seller_orders_controller.dart';
import '../../features/payments/data/datasources/payment_remote_data_source.dart';
import '../../features/payments/data/repositories/payment_repository_impl.dart';
import '../../features/payments/domain/repositories/payment_repository.dart';
import '../../features/payments/presentation/controllers/payment_controller.dart';
import '../../features/profile/data/datasources/profile_remote_data_source.dart';
import '../../features/profile/data/repositories/profile_repository_impl.dart';
import '../../features/profile/domain/repositories/profile_repository.dart';
import '../../features/profile/presentation/controllers/profile_controller.dart';
import '../../features/profit/data/datasources/profit_remote_data_source.dart';
import '../../features/profit/data/repositories/profit_repository_impl.dart';
import '../../features/profit/domain/repositories/profit_repository.dart';
import '../../features/profit/presentation/controllers/profit_controller.dart';
import '../../features/verification/data/datasources/verification_remote_data_source.dart';
import '../../features/verification/data/repositories/verification_repository_impl.dart';
import '../../features/verification/domain/repositories/verification_repository.dart';
import '../network/api_client.dart';
import '../network/image_upload_client.dart';
import '../session/session_manager.dart';

class AppDependencies {
  AppDependencies._();

  static final ApiClient _apiClient = ApiClient();
  static ApiClient get apiClient => _apiClient;
  static final AuthRepository _authRepository =
      AuthRepositoryImpl(AuthRemoteDataSource(_apiClient));
  static final SessionManager sessionManager =
      SessionManager(authRepository: _authRepository);
  static final ImageUploadClient _imageUploadClient =
      ImageUploadClient(_apiClient, sessionManager);
  static final ProfileRepository _profileRepository =
      ProfileRepositoryImpl(ProfileRemoteDataSource(_apiClient, _imageUploadClient));
  static final ProfileController profileController =
      ProfileController(_profileRepository, sessionManager: sessionManager);
  static final ProfitRepository _profitRepository =
      ProfitRepositoryImpl(ProfitRemoteDataSource(_apiClient));
  static final ProfitController profitController =
      ProfitController(_profitRepository);
  static final VerificationRepository _verificationRepository =
      VerificationRepositoryImpl(
    VerificationRemoteDataSource(_apiClient),
  );

  static final ProductRepository _productRepository = ProductRepositoryImpl(
    ProductRemoteDataSource(_apiClient, sessionManager),
  );
  static final CategoryRepository _categoryRepository = CategoryRepositoryImpl(
    CategoryRemoteDataSource(_apiClient),
  );
  static final FavoriteRepository _favoriteRepository = FavoriteRepositoryImpl(
    FavoriteRemoteDataSource(_apiClient),
  );
  static final WatchRepository _watchRepository = WatchRepositoryImpl(
    WatchRemoteDataSource(_apiClient),
  );
  static final ReportRepository _reportRepository = ReportRepositoryImpl(
    ReportRemoteDataSource(_apiClient),
  );
  static final AlertRepository _alertRepository = AlertRepositoryImpl(
    AlertRemoteDataSource(_apiClient),
  );
  static final NotificationRepository _notificationRepository =
      NotificationRepositoryImpl(NotificationRemoteDataSource(_apiClient));
  static final CartRepository _cartRepository = CartRepositoryImpl(
    CartRemoteDataSource(_apiClient),
  );
  static final CheckoutRepository _checkoutRepository = CheckoutRepositoryImpl(
    CheckoutRemoteDataSource(_apiClient),
  );
  static final PaymentRepository _paymentRepository = PaymentRepositoryImpl(
    PaymentRemoteDataSource(_apiClient),
  );
  static final OrderRepository _orderRepository = OrderRepositoryImpl(
    OrderRemoteDataSource(_apiClient),
  );
  static final ChatRepository _chatRepository = ChatRepositoryImpl(
    ChatRemoteDataSource(_apiClient),
  );
  static final ChatSocketService chatSocketService =
      ChatSocketService(sessionManager);

  static final MarketplaceController marketplaceController =
      MarketplaceController(
    _productRepository,
    _categoryRepository,
    favoriteRepository: _favoriteRepository,
    watchRepository: _watchRepository,
  );
  static final CompareController compareController = CompareController();

  static final FavoritesController favoritesController =
      FavoritesController(_favoriteRepository);
  static final AlertsController alertsController =
      AlertsController(_alertRepository);
  static final NotificationInboxController notificationInboxController =
      NotificationInboxController(_notificationRepository);
  static final CartController cartController = CartController(_cartRepository);
  static final ConversationsController conversationsController =
      ConversationsController(_chatRepository);
  static final PushNotificationService pushNotificationService =
      PushNotificationService(
    _alertRepository,
    onAlertMatchReceived: () async {
      await Future.wait([
        alertsController.loadAlerts(refresh: true),
        notificationInboxController.refresh(),
      ]);
    },
  );

  static bool _initialized = false;

  static void initialize() {
    if (_initialized) {
      return;
    }

    _apiClient.attachSessionManager(sessionManager);
    sessionManager.onSessionCleared = () async {
      profileController.clear();
      profitController.clear();
      chatSocketService.disconnect();
      notificationInboxController.reset();
      await pushNotificationService.stop();
    };
    _initialized = true;
  }

  static AuthRepository createAuthRepository() {
    return _authRepository;
  }

  static ProfileRepository createProfileRepository() {
    return _profileRepository;
  }

  static VerificationRepository createVerificationRepository() {
    return _verificationRepository;
  }

  static ProductRepository createProductRepository() {
    return _productRepository;
  }

  static CategoryRepository createCategoryRepository() {
    return _categoryRepository;
  }

  static FavoriteRepository createFavoriteRepository() {
    return _favoriteRepository;
  }

  static ReportRepository createReportRepository() {
    return _reportRepository;
  }

  static AlertRepository createAlertRepository() {
    return _alertRepository;
  }

  static CartRepository createCartRepository() {
    return _cartRepository;
  }

  static CheckoutRepository createCheckoutRepository() {
    return _checkoutRepository;
  }

  static PaymentRepository createPaymentRepository() {
    return _paymentRepository;
  }

  static OrderRepository createOrderRepository() {
    return _orderRepository;
  }

  static ChatRepository createChatRepository() {
    return _chatRepository;
  }

  static CheckoutController createCheckoutController() {
    return CheckoutController(_checkoutRepository);
  }

  static PaymentController createPaymentController() {
    return PaymentController(_paymentRepository);
  }

  static OrdersController createOrdersController() {
    return OrdersController(_orderRepository);
  }

  static SellerOrdersController createSellerOrdersController() {
    return SellerOrdersController(_orderRepository);
  }

  static ChatThreadController createChatThreadController(
    String conversationId,
  ) {
    return ChatThreadController(
      chatRepository: _chatRepository,
      productRepository: _productRepository,
      socketService: chatSocketService,
      conversationId: conversationId,
    );
  }

  static void dispose() {
    pushNotificationService.stop();
    chatSocketService.disconnect();
    _apiClient.dispose();
    profileController.dispose();
    profitController.dispose();
    marketplaceController.dispose();
    compareController.clear();
    favoritesController.dispose();
    alertsController.dispose();
    notificationInboxController.dispose();
    cartController.dispose();
    conversationsController.dispose();
    sessionManager.dispose();
  }
}
