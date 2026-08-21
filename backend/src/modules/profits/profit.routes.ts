import { Router } from 'express';
import {
  authenticate,
  authorize,
  requireActiveAccount,
  requireVerifiedEmail,
} from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { ProfitController } from './profit.controller';
import { ProfitRepository } from './profit.repository';
import { profitSummaryQuerySchema } from './profit.schemas';
import { ProfitService } from './profit.service';

const profitRepository = new ProfitRepository();
const profitService = new ProfitService(profitRepository);
const profitController = new ProfitController(profitService);

export const profitRouter = Router();

const sellerGuard = [
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  authorize(['seller', 'admin']),
] as const;

profitRouter.get(
  '/summary',
  ...sellerGuard,
  validate(profitSummaryQuerySchema),
  profitController.getSummary,
);
