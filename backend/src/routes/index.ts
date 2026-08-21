import { Router } from 'express';
import { readyHandler } from '../common/health/readiness';
import { authRouter } from '../modules/auth/auth.routes';
import { userRouter } from '../modules/users/user.routes';
import { verificationRouter } from '../modules/verification/verification.routes';
import { uploadRouter } from '../modules/upload/upload.routes';
import { productRouter } from '../modules/products/product.routes';
import { categoryRouter } from '../modules/categories/category.routes';
import { favoriteRouter } from '../modules/favorites/favorite.routes';
import { watchRouter } from '../modules/watches/watch.routes';
import { alertRouter } from '../modules/alerts/alert.routes';
import { notificationRouter } from '../modules/notifications/notification.routes';
import { cartRouter } from '../modules/cart/cart.routes';
import { checkoutRouter } from '../modules/checkout/checkout.routes';
import { paymentRouter } from '../modules/payments/payment.routes';
import { orderRouter } from '../modules/orders/order.routes';
import { chatRouter } from '../modules/chat/chat.routes';
import { subscriptionRouter } from '../modules/subscriptions/subscription.routes';
import { flashDropRouter } from '../modules/flash-drops/flash-drop.routes';
import { businessRouter } from '../modules/business/business.routes';
import { adminRouter } from '../modules/admin/admin.routes';
import { documentsRouter } from '../modules/documents/documents.routes';
import { reviewRouter } from '../modules/reviews/review.routes';
import { reportRouter } from '../modules/reports/report.routes';
import { profitRouter } from '../modules/profits/profit.routes';

export const apiRouter = Router();

/** Liveness — process is up (does not check MongoDB). */
apiRouter.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    },
  });
});

/** Readiness — MongoDB connected. Use this for Railway readiness / traffic routing. */
apiRouter.get('/ready', readyHandler);

apiRouter.use('/auth', authRouter);
apiRouter.use('/users', userRouter);
apiRouter.use('/verification', verificationRouter);
apiRouter.use('/products', productRouter);
apiRouter.use('/categories', categoryRouter);
apiRouter.use('/favorites', favoriteRouter);
apiRouter.use('/watches', watchRouter);
apiRouter.use('/alerts', alertRouter);
apiRouter.use('/notifications', notificationRouter);
apiRouter.use('/upload', uploadRouter);
apiRouter.use('/documents', documentsRouter);
apiRouter.use('/cart', cartRouter);
apiRouter.use('/checkout', checkoutRouter);
apiRouter.use('/payments', paymentRouter);
apiRouter.use('/orders', orderRouter);
apiRouter.use('/chat', chatRouter);
apiRouter.use('/subscriptions', subscriptionRouter);
apiRouter.use('/flash-drops', flashDropRouter);
apiRouter.use('/reviews', reviewRouter);
apiRouter.use('/reports', reportRouter);
apiRouter.use('/business', businessRouter);
apiRouter.use('/seller/profits', profitRouter);
apiRouter.use('/admin', adminRouter);
