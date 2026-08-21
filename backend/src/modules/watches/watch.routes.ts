import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { ProductRepository } from '../products/product.repository';
import { ListingWatchRepository } from './listing-watch.repository';
import { WatchController } from './watch.controller';
import { listWatchesSchema, watchProductParamSchema } from './watch.schemas';
import { WatchService } from './watch.service';

const watchRepository = new ListingWatchRepository();
const productRepository = new ProductRepository();
const watchService = new WatchService(watchRepository, productRepository);
const watchController = new WatchController(watchService);

export const watchRouter = Router();

watchRouter.get(
  '/',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(listWatchesSchema),
  watchController.listWatches,
);

watchRouter.post(
  '/:productId',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(watchProductParamSchema),
  watchController.addWatch,
);

watchRouter.delete(
  '/:productId',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(watchProductParamSchema),
  watchController.removeWatch,
);
