import '../modules/ai/ai-cache.model';
import '../modules/alerts/alert.model';
import '../modules/audit/audit-log.model';
import '../modules/auth/auth-throttle.model';
import '../modules/auth/pending-registration.model';
import '../modules/auth/session.model';
import '../modules/business/business-profile.model';
import '../modules/cart/cart.model';
import '../modules/categories/category.model';
import '../modules/chat/chat.model';
import '../modules/checkout/checkout.model';
import '../modules/favorites/favorite.model';
import '../modules/watches/listing-watch.model';
import '../modules/flash-drops/flash-drop-package.model';
import '../modules/flash-drops/flash-drop.model';
import '../modules/notifications/device-token.model';
import '../modules/notifications/notification-receipt.model';
import '../modules/orders/order.model';
import '../modules/payments/payment.model';
import '../modules/payments/platform-payment.model';
import '../modules/products/product.model';
import '../modules/queue/job.model';
import '../modules/reports/report.model';
import '../modules/reviews/review.model';
import '../modules/revenue/revenue.model';
import '../modules/subscriptions/subscription-plan.model';
import '../modules/subscriptions/subscription.model';
import '../modules/users/password-reset.model';
import '../modules/users/user.model';

/**
 * Every mongoose.model() name defined under src/modules.
 * Keep in sync when adding a new *.model.ts file.
 */
export const EXPECTED_MONGOOSE_MODELS = [
  'AiMatchCache',
  'AuditLog',
  'AuthThrottle',
  'BusinessProfile',
  'BuyerAlert',
  'Cart',
  'Category',
  'CheckoutSession',
  'Conversation',
  'DeviceToken',
  'Favorite',
  'ListingWatch',
  'FlashDrop',
  'FlashDropPackage',
  'Message',
  'NotificationReceipt',
  'Order',
  'PasswordResetToken',
  'Payment',
  'PendingRegistration',
  'PlatformPayment',
  'Product',
  'QueueJob',
  'Report',
  'RevenueTransaction',
  'Review',
  'Subscription',
  'SubscriptionPlan',
  'User',
  'UserSession',
] as const;

/** Side-effect imports above register schemas. Call before createIndexes(). */
export function registerMongooseModels(): void {
  // Registration happens at module load. This function documents the contract
  // for bootstrap and tests.
}
