import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { logger } from '../../config/logger';
import { findActiveFlashDropMap } from '../flash-drops/flash-drop-pricing';
import { mapProduct, type PaginatedProductsDto, type ProductDto } from '../products/product.service';
import { ProductRepository } from '../products/product.repository';
import { FavoriteRepository } from './favorite.repository';

export class FavoriteService {
  constructor(
    private readonly favoriteRepository: FavoriteRepository,
    private readonly productRepository: ProductRepository,
  ) {}

  async listFavorites(userId: string, page: number, limit: number): Promise<PaginatedProductsDto> {
    const { items, total } = await this.favoriteRepository.findProductsByUserId(userId, page, limit);

    const mapped = items.map((product) => mapProduct(product, true));
    const overlay = await findActiveFlashDropMap(mapped.map((item) => item.id));
    return {
      items: mapped.map((item) => {
        const flashDrop = overlay.get(item.id);
        return flashDrop ? { ...item, flashDrop } : item;
      }),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      limit,
    };
  }

  async addFavorite(userId: string, productId: string): Promise<ProductDto> {
    if (!Types.ObjectId.isValid(productId)) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const product = await this.productRepository.findById(productId);
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const existing = await this.favoriteRepository.findByUserAndProduct(userId, productId);
    if (!existing) {
      try {
        await this.favoriteRepository.create(userId, productId);
        await this.productRepository.updateFavoritesCount(productId, 1);
        logger.info('Favorite added.', { userId, productId });
      } catch (error: unknown) {
        const code = (error as { code?: number })?.code;
        if (code !== 11000) {
          throw error;
        }
      }
    }

    const refreshed = await this.productRepository.findById(productId);
    if (!refreshed) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }
    const mapped = mapProduct(refreshed, true);
    const overlay = await findActiveFlashDropMap([mapped.id]);
    const flashDrop = overlay.get(mapped.id);
    return flashDrop ? { ...mapped, flashDrop } : mapped;
  }

  async removeFavorite(userId: string, productId: string): Promise<void> {
    if (!Types.ObjectId.isValid(productId)) {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const removed = await this.favoriteRepository.delete(userId, productId);
    if (removed) {
      await this.productRepository.updateFavoritesCount(productId, -1);
      logger.info('Favorite removed.', { userId, productId });
    }
  }
}
