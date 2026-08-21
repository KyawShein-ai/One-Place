import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { ProductRepository } from '../products/product.repository';
import { ReportController } from './report.controller';
import { ReportRepository } from './report.repository';
import { createProductReportSchema } from './report.schemas';
import { ReportService } from './report.service';

const reportRepository = new ReportRepository();
const productRepository = new ProductRepository();
const reportService = new ReportService(reportRepository, productRepository);
const reportController = new ReportController(reportService);

export const reportRouter = Router();

reportRouter.post(
  '/products/:productId',
  authenticate,
  requireActiveAccount,
  requireVerifiedEmail,
  validate(createProductReportSchema),
  reportController.createProductReport,
);
