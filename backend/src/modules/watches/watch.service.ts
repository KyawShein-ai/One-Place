import { AppError } from '../../common/errors/app-error';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { isHexObjectId } from '../../common/utils/object-id';
import { resolveRefId } from '../../common/utils/resolve-ref-id';
import { findActiveFlashDropMap } from '../flash-drops/flash-drop-pricing';
import { isPurchasable } from '../products/product-inventory';
import { mapProduct, type PaginatedProductsDto, type ProductDto } from '../products/product.service';
import { ProductRepository } from '../products/product.repository';
import { getWatchEffectivePrice } from './watch-effective-price';
import { ListingWatchRepository } from './listing-watch.repository';

export class WatchService {
  constructor(
    private readonly watchRepository: ListingWatchRepository,
    private readonly productRepository: ProductRepository,
  ) {}

  async listWatches(userId: string, page: number, limit: number): Promise<PaginatedProductsDto> {
    const { items, total } = await this.watchRepository.findProductsByUserId(userId, page, limit);
    const mapped = items.map((product) => mapProduct(product, undefined, true));
    const overlay = await findActiveFlashDropMap(mapped.map((item) => item.id));
    return {
      items: mapped.map((item) => {
        const flashDrop = overlay.get(item.id);
        return flashDrop ? { ...item, flashDrop } : item;
      }),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 0,
      limit,
    };
  }

  async addWatch(userId: string, productId: string): Promise<ProductDto> {
    if (!isHexObjectId(productId)) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const product = await this.productRepository.findById(productId);
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const sellerId = resolveRefId(product.sellerId, 'PRODUCT_NOT_FOUND');
    if (sellerId === userId) {
      throw new AppError('You cannot watch your own listing.', 403, 'WATCH_OWN_LISTING');
    }

    const existing = await this.watchRepository.findByUserAndProduct(userId, productId);
    if (existing) {
      return this.toWatchedProduct(productId);
    }

    const count = await this.watchRepository.countByUser(userId);
    if (count >= env.WATCH_MAX_PER_USER) {
      throw new AppError(
        `You can watch at most ${env.WATCH_MAX_PER_USER} listings.`,
        400,
        'WATCH_LIMIT_REACHED',
      );
    }

    const lastEffectivePrice = await getWatchEffectivePrice(product);
    const lastPurchasable = isPurchasable(product);

    try {
      await this.watchRepository.create({
        userId,
        productId,
        lastEffectivePrice,
        lastPurchasable,
      });
      logger.info('Listing watch created.', { userId, productId });
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code !== 11000) {
        throw error;
      }
    }

    return this.toWatchedProduct(productId);
  }

  async removeWatch(userId: string, productId: string): Promise<void> {
    if (!isHexObjectId(productId)) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }
    const removed = await this.watchRepository.delete(userId, productId);
    if (removed) {
      logger.info('Listing watch removed.', { userId, productId });
    }
  }

  private async toWatchedProduct(productId: string): Promise<ProductDto> {
    const refreshed = await this.productRepository.findById(productId);
    if (!refreshed || refreshed.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }
    const mapped = mapProduct(refreshed, undefined, true);
    const overlay = await findActiveFlashDropMap([mapped.id]);
    const flashDrop = overlay.get(mapped.id);
    return flashDrop ? { ...mapped, flashDrop } : mapped;
  }
}
