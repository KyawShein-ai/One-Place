import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { CartRepository } from '../cart/cart.repository';
import { ProductRepository } from '../products/product.repository';
import { CheckoutController } from './checkout.controller';
import { CheckoutRepository } from './checkout.repository';
import {
  createBuyNowCheckoutSchema,
  createCartCheckoutSchema,
  getCheckoutSchema,
} from './checkout.schemas';
import { CheckoutService } from './checkout.service';

const checkoutRepository = new CheckoutRepository();
const productRepository = new ProductRepository();
const cartRepository = new CartRepository();
export const checkoutService = new CheckoutService(
  checkoutRepository,
  productRepository,
  cartRepository,
);
const checkoutController = new CheckoutController(checkoutService);

export const checkoutRouter = Router();
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;

checkoutRouter.post(
  '/buy-now',
  ...guard,
  validate(createBuyNowCheckoutSchema),
  checkoutController.buyNow,
);
checkoutRouter.post(
  '/cart',
  ...guard,
  validate(createCartCheckoutSchema),
  checkoutController.fromCart,
);
checkoutRouter.get(
  '/:checkoutId',
  ...guard,
  validate(getCheckoutSchema),
  checkoutController.get,
);

export { checkoutRepository };
