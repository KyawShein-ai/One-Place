import { Router } from 'express';
import {
  authenticate,
  optionalAuthenticate,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { ReviewController } from './review.controller';
import { addCommentSchema, productParamSchema, setReactionSchema } from './review.schemas';

const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;
const controller = new ReviewController();

export const reviewRouter = Router();

reviewRouter.get(
  '/products/:productId',
  optionalAuthenticate,
  validate(productParamSchema),
  controller.listForProduct,
);

reviewRouter.put(
  '/products/:productId/reaction',
  ...guard,
  validate(setReactionSchema),
  controller.setReaction,
);

reviewRouter.post(
  '/products/:productId/comments',
  ...guard,
  validate(addCommentSchema),
  controller.addComment,
);
