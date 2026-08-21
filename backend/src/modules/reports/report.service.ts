import { AppError } from '../../common/errors/app-error';
import { logger } from '../../config/logger';
import { isHexObjectId } from '../../common/utils/object-id';
import { resolveRefId } from '../../common/utils/resolve-ref-id';
import { ProductRepository } from '../products/product.repository';
import { ReportRepository } from './report.repository';
import type { BuyerProductReportReason } from './report.schemas';

const REPORTABLE_PRODUCT_STATUSES = new Set(['active', 'sold', 'paused']);

export interface ProductReportDto {
  id: string;
  productId: string;
  reason: BuyerProductReportReason;
  details?: string;
  status: 'open';
  createdAt: string;
}

function isDuplicateKeyError(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      'code' in error &&
      (error as { code?: unknown }).code === 11000,
  );
}

export class ReportService {
  constructor(
    private readonly reportRepository: ReportRepository,
    private readonly productRepository: ProductRepository,
  ) {}

  async createProductReport(
    reporterId: string,
    productId: string,
    reason: BuyerProductReportReason,
    details?: string,
  ): Promise<ProductReportDto> {
    if (!isHexObjectId(productId)) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const product = await this.productRepository.findById(productId);
    if (!product || product.status === 'deleted' || !REPORTABLE_PRODUCT_STATUSES.has(product.status)) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const sellerId = resolveRefId(product.sellerId, 'PRODUCT_NOT_FOUND');
    if (sellerId === reporterId) {
      throw new AppError('You cannot report your own listing.', 403, 'REPORT_OWN_LISTING');
    }

    const trimmedDetails = details?.trim() ?? '';
    if (reason === 'other' && trimmedDetails.length < 10) {
      throw new AppError(
        'Please describe the issue in at least 10 characters.',
        400,
        'REPORT_DETAILS_REQUIRED',
      );
    }

    const storedDetails = trimmedDetails.length > 0 ? trimmedDetails : undefined;

    try {
      const created = await this.reportRepository.create({
        reporterId,
        targetType: 'product',
        targetId: productId,
        reason,
        details: storedDetails,
      });
      logger.info('Product report created.', { reporterId, productId });
      return {
        id: String(created._id),
        productId,
        reason,
        details: storedDetails,
        status: 'open',
        createdAt: created.createdAt.toISOString(),
      };
    } catch (error: unknown) {
      if (isDuplicateKeyError(error)) {
        throw new AppError('You already reported this listing.', 409, 'REPORT_ALREADY_EXISTS');
      }
      throw error;
    }
  }
}
