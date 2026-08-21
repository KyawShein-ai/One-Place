import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { DocumentsController } from './documents.controller';

const controller = new DocumentsController();
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;

export const documentsRouter = Router();

documentsRouter.get(
  '/',
  ...guard,
  validate(
    z.object({
      body: z.object({}),
      params: z.object({}),
      query: z.object({
        path: z.string().trim().min(18).max(500),
      }),
    }),
  ),
  controller.get,
);
