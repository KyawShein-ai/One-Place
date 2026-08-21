import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { ProductRepository } from '../products/product.repository';
import { CartController } from './cart.controller';
import { CartRepository } from './cart.repository';
import {
  addCartItemSchema,
  clearCartSchema,
  listCartSchema,
  removeCartItemSchema,
  updateCartItemSchema,
} from './cart.schemas';
import { CartService } from './cart.service';

const cartRepository = new CartRepository();
const productRepository = new ProductRepository();
const cartService = new CartService(cartRepository, productRepository);
const cartController = new CartController(cartService);

export const cartRouter = Router();

const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;

cartRouter.get('/', ...guard, validate(listCartSchema), cartController.getCart);
cartRouter.post('/items', ...guard, validate(addCartItemSchema), cartController.addItem);
cartRouter.patch(
  '/items/:productId',
  ...guard,
  validate(updateCartItemSchema),
  cartController.updateItem,
);
cartRouter.delete(
  '/items/:productId',
  ...guard,
  validate(removeCartItemSchema),
  cartController.removeItem,
);
cartRouter.delete('/', ...guard, validate(clearCartSchema), cartController.clear);

export { cartService, cartRepository };
