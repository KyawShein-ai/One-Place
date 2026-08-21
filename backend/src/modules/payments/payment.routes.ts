import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { CartRepository } from '../cart/cart.repository';
import { checkoutRepository, checkoutService } from '../checkout/checkout.routes';
import { OrderRepository } from '../orders/order.repository';
import { PaymentController } from './payment.controller';
import { PaymentRepository } from './payment.repository';
import {
  initializePaymentSchema,
  paymentIdParamSchema,
  processPaymentSchema,
} from './payment.schemas';
import { PaymentService } from './payment.service';
import { createCheckoutPaymentProvider } from './providers/create-payment-provider';

const paymentRepository = new PaymentRepository();
const orderRepository = new OrderRepository();
const cartRepository = new CartRepository();
export const paymentService = new PaymentService(
  paymentRepository,
  checkoutService,
  checkoutRepository,
  orderRepository,
  cartRepository,
  createCheckoutPaymentProvider(),
);
const paymentController = new PaymentController(paymentService);

export const paymentRouter = Router();
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;

paymentRouter.post(
  '/initialize',
  ...guard,
  validate(initializePaymentSchema),
  paymentController.initialize,
);
paymentRouter.post(
  '/:paymentId/process',
  ...guard,
  validate(processPaymentSchema),
  paymentController.process,
);
paymentRouter.post(
  '/:paymentId/cancel',
  ...guard,
  validate(paymentIdParamSchema),
  paymentController.cancel,
);
paymentRouter.get(
  '/:paymentId',
  ...guard,
  validate(paymentIdParamSchema),
  paymentController.status,
);
paymentRouter.get(
  '/:paymentId/receipt',
  ...guard,
  validate(paymentIdParamSchema),
  paymentController.receipt,
);

export { paymentRepository, orderRepository };
