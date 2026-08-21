import { Router } from 'express';
import { validate } from '../../common/middlewares/validate';
import {
  authenticate,
  authorize,
  optionalAuthenticate,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { ProductController } from './product.controller';
import { ProductRepository } from './product.repository';
import { ProductService } from './product.service';
import {
  createProductSchema,
  getProductSchema,
  listProductsSchema,
  myProductsSchema,
  nearbySchema,
  updateProductSchema,
} from './product.schemas';

const productRepository = new ProductRepository();
const productService = new ProductService(productRepository);
const productController = new ProductController(productService);

export const productRouter = Router();

// Public routes (optional auth populates isFavorited for logged-in users)
productRouter.get('/', optionalAuthenticate, validate(listProductsSchema), productController.listProducts);
productRouter.get('/nearby', optionalAuthenticate, validate(nearbySchema), productController.nearbyProducts);
productRouter.get(
  '/nearby-sellers',
  optionalAuthenticate,
  validate(nearbySchema),
  productController.nearbySellers,
);

// Seller's own listings — must be registered BEFORE /:id
productRouter.get(
  '/my',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(myProductsSchema),
  productController.myProducts,
);

productRouter.get(
  '/:id/alternatives',
  optionalAuthenticate,
  validate(getProductSchema),
  productController.getAlternatives,
);
productRouter.get('/:id', optionalAuthenticate, validate(getProductSchema), productController.getProduct);

// Authenticated routes for sellers/admins
productRouter.post(
  '/',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['seller', 'admin']),
  validate(createProductSchema),
  productController.createProduct,
);

productRouter.patch(
  '/:id',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['seller', 'admin']),
  validate(updateProductSchema),
  productController.updateProduct,
);

productRouter.delete(
  '/:id',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['seller', 'admin']),
  validate(getProductSchema),
  productController.deleteProduct,
);
