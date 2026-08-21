import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { ProductRepository } from '../products/product.repository';
import { FavoriteController } from './favorite.controller';
import { FavoriteRepository } from './favorite.repository';
import { favoriteProductParamSchema, listFavoritesSchema } from './favorite.schemas';
import { FavoriteService } from './favorite.service';

const favoriteRepository = new FavoriteRepository();
const productRepository = new ProductRepository();
const favoriteService = new FavoriteService(favoriteRepository, productRepository);
const favoriteController = new FavoriteController(favoriteService);

export const favoriteRouter = Router();

favoriteRouter.get(
  '/',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(listFavoritesSchema),
  favoriteController.listFavorites,
);

favoriteRouter.post(
  '/:productId',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(favoriteProductParamSchema),
  favoriteController.addFavorite,
);

favoriteRouter.delete(
  '/:productId',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(favoriteProductParamSchema),
  favoriteController.removeFavorite,
);
