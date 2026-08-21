import { Router } from 'express';
import {
  authenticate,
  authorize,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { PaymentRepository } from '../payments/payment.repository';
import { OrderController } from './order.controller';
import { OrderRepository } from './order.repository';
import {
  listOrdersSchema,
  orderIdParamSchema,
  updateSellerOrderStatusSchema,
} from './order.schemas';
import { OrderService } from './order.service';

const orderRepository = new OrderRepository();
const paymentRepository = new PaymentRepository();
export const orderService = new OrderService(orderRepository, paymentRepository);
const orderController = new OrderController(orderService);

export const orderRouter = Router();
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;

orderRouter.get('/', ...guard, validate(listOrdersSchema), orderController.listMine);
orderRouter.get(
  '/seller',
  ...guard,
  authorize(['seller', 'admin']),
  validate(listOrdersSchema),
  orderController.listSeller,
);
orderRouter.get(
  '/seller/:orderId',
  ...guard,
  authorize(['seller', 'admin']),
  validate(orderIdParamSchema),
  orderController.getSeller,
);
orderRouter.patch(
  '/seller/:orderId/status',
  ...guard,
  authorize(['seller', 'admin']),
  validate(updateSellerOrderStatusSchema),
  orderController.updateSellerStatus,
);
orderRouter.post(
  '/:orderId/cancel',
  ...guard,
  validate(orderIdParamSchema),
  orderController.cancelMine,
);
orderRouter.get(
  '/:orderId/receipt',
  ...guard,
  validate(orderIdParamSchema),
  orderController.receipt,
);
orderRouter.get('/:orderId', ...guard, validate(orderIdParamSchema), orderController.getMine);

export { orderRepository };
