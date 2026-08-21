import mongoose, { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { logger } from '../../config/logger';
import { normalizeAvatarUrl } from '../../common/utils/default-avatar';
import { isHexObjectId } from '../../common/utils/object-id';
import { assertPublicProductImages } from '../../common/utils/public-upload-path';
import { resolveRefId } from '../../common/utils/resolve-ref-id';
import { CategoryRepository } from '../categories/category.repository';
import { FavoriteModel } from '../favorites/favorite.model';
import { ListingWatchModel } from '../watches/listing-watch.model';
import { enqueueWatchProductEval } from '../watches/watch-queue';
import { queueService } from '../queue/queue.service';
import type { ProductCondition, ProductStatus } from './product.model';
import type { FindManyFilter, FindManyResult, PopulatedSeller, ProductWithSeller } from './product.repository';
import { ProductRepository } from './product.repository';
import { findActiveFlashDropMap, type ActiveFlashDropOverlay } from '../flash-drops/flash-drop-pricing';
import { listingStatusForQuantity, remainingQuantity, soldQuantityOf } from './product-inventory';
import { normalizeOptionGroups, optionGroupsOf, type ProductOptionGroup } from './product-options';
import {
  hasConfiguredVariants,
  mapVariant,
  sumActiveRemaining,
  sumVariantSold,
  syncProductVariants,
  variantsOf,
  type ProductVariant,
} from './product-variants';

// ─── DTOs ────────────────────────────────────────────────────────────────────

export interface SellerDto {
  id: string;
  fullName: string;
  profileImageUrl?: string;
  isVerifiedSeller: boolean;
}

export interface ProductDto {
  id: string;
  title: string;
  description: string;
  price: number;
  category: string;
  condition: ProductCondition;
  images: string[];
  seller: SellerDto;
  location?: { longitude: number; latitude: number };
  address?: string;
  city?: string;
  status: ProductStatus;
  quantity: number;
  soldQuantity: number;
  soldOut: boolean;
  optionGroups: ProductOptionGroup[];
  variants: ProductVariant[];
  variantsConfigured: boolean;
  viewCount: number;
  favoritesCount: number;
  tags: string[];
  isFavorited?: boolean;
  isWatched?: boolean;
  flashDrop?: ActiveFlashDropOverlay;
  /** Present on Nearby responses — metres from query point (Mongo $geoNear). */
  distanceMeters?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedProductsDto {
  items: ProductDto[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
}

// ─── Input types ─────────────────────────────────────────────────────────────

export interface CreateProductInput {
  title: string;
  description: string;
  price: number;
  category: string;
  condition: ProductCondition;
  images?: string[];
  location?: { longitude: number; latitude: number };
  address?: string;
  city?: string;
  tags?: string[];
  quantity?: number;
  optionGroups?: unknown;
  variants?: unknown;
}

export interface UpdateProductInput {
  title?: string;
  description?: string;
  price?: number;
  category?: string;
  condition?: ProductCondition;
  images?: string[];
  location?: { longitude: number; latitude: number } | null;
  address?: string;
  city?: string;
  status?: ProductStatus;
  tags?: string[];
  quantity?: number;
  optionGroups?: unknown;
  variants?: unknown;
}

export interface NearbySellerDto {
  id: string;
  fullName: string;
  profileImageUrl?: string;
  isVerifiedSeller: boolean;
  city?: string;
  activeProductCount: number;
  /** Metres from query point to nearest active listing (Mongo $geoNear). */
  distanceMeters?: number;
}

export interface NearbyFilter {
  longitude: number;
  latitude: number;
  maxDistance?: number;
  limit?: number;
}

export interface ProductAlternativesDto {
  similar: ProductDto[];
  nearby: ProductDto[];
}

const ALTERNATIVES_LIMIT = 8;
const ALTERNATIVES_NEARBY_METERS = 50_000;

// ─── Mapper ──────────────────────────────────────────────────────────────────

export function mapProduct(
  product: ProductWithSeller & { distanceMeters?: number },
  isFavorited?: boolean,
  isWatched?: boolean,
): ProductDto {
  const seller = product.sellerId as PopulatedSeller | null | undefined;
  const distanceMeters =
    typeof product.distanceMeters === 'number' && Number.isFinite(product.distanceMeters)
      ? Math.round(product.distanceMeters)
      : undefined;
  return {
    id: String(product._id),
    title: product.title,
    description: product.description,
    price: product.price,
    category: product.category,
    condition: product.condition,
    images: product.images,
    seller: {
      id: seller?._id?.toString?.() ?? '',
      fullName: seller?.fullName ?? 'Unknown seller',
      profileImageUrl: normalizeAvatarUrl(seller?.profileImageUrl),
      isVerifiedSeller: seller?.sellerVerification?.status === 'verified',
    },
    location: product.location
      ? { longitude: product.location.coordinates[0], latitude: product.location.coordinates[1] }
      : undefined,
    address: product.address,
    city: product.city,
    status: product.status,
    quantity: remainingQuantity(product),
    soldQuantity: soldQuantityOf(product),
    soldOut: remainingQuantity(product) <= 0,
    optionGroups: optionGroupsOf(product),
    variants: variantsOf(product).map(mapVariant),
    variantsConfigured: hasConfiguredVariants(product),
    viewCount: product.viewCount ?? 0,
    favoritesCount: product.favoritesCount ?? 0,
    tags: product.tags ?? [],
    isFavorited,
    isWatched,
    distanceMeters,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

async function attachFlashDrops(items: ProductDto[]): Promise<ProductDto[]> {
  if (!items.length) return items;
  const overlay = await findActiveFlashDropMap(items.map((item) => item.id));
  return items.map((item) => {
    const flashDrop = overlay.get(item.id);
    return flashDrop ? { ...item, flashDrop } : item;
  });
}

// ─── Service ─────────────────────────────────────────────────────────────────

export class ProductService {
  private readonly categoryRepository = new CategoryRepository();

  constructor(private readonly productRepository: ProductRepository) {}

  private async assertValidCategory(categorySlug: string): Promise<string> {
    const slug = categorySlug.toLowerCase().trim();
    const category = await this.categoryRepository.findBySlug(slug);
    if (!category || category.isActive === false) {
      throw new AppError('Selected category is invalid.', 400, 'INVALID_CATEGORY');
    }
    return slug;
  }

  async createProduct(sellerId: string, input: CreateProductInput): Promise<ProductDto> {
    assertPublicProductImages(input.images);
    const optionGroups = normalizeOptionGroups(input.optionGroups);
    const variants = syncProductVariants(optionGroups, input.variants, []);
    const quantity = optionGroups.length
      ? sumActiveRemaining(variants)
      : input.quantity;
    if (!Number.isInteger(quantity) || (quantity ?? 0) < (optionGroups.length ? 0 : 1) || (quantity ?? 0) > 9999) {
      throw new AppError(
        optionGroups.length
          ? 'Variant quantity must be a whole number of at least 0.'
          : 'Quantity must be a whole number of at least 1.',
        400,
        'INVALID_QUANTITY',
      );
    }
    const category = await this.assertValidCategory(input.category);
    const locationData = input.location
      ? { type: 'Point' as const, coordinates: [input.location.longitude, input.location.latitude] as [number, number] }
      : undefined;

    const created = await mongoose.connection.transaction(async (session) => {
      const document = await this.productRepository.create({
        title: input.title,
        description: input.description,
        price: input.price,
        category,
        condition: input.condition,
        images: input.images ?? [],
        sellerId: new Types.ObjectId(sellerId),
        location: locationData,
        address: input.address,
        city: input.city,
        tags: input.tags ?? [],
        quantity: quantity ?? 0,
        soldQuantity: 0,
        optionGroups,
        variants,
        status: listingStatusForQuantity(quantity ?? 0),
      }, session);
      await queueService.enqueueProductMatch(document._id.toString(), { session });
      return document;
    });
    if (!created) throw new Error('Product transaction did not return a document.');

    logger.info('Product created.', { productId: created._id.toString(), sellerId });

    const populated = await this.productRepository.findById(created._id.toString());
    if (!populated) {
      throw new AppError('Failed to retrieve created product.', 500, 'INTERNAL_SERVER_ERROR');
    }

    return mapProduct(populated);
  }

  async listProducts(filter: FindManyFilter, requestUserId?: string): Promise<PaginatedProductsDto> {
    const result: FindManyResult = await this.productRepository.findMany(filter);

    let favoritedSet = new Set<string>();
    if (requestUserId && result.items.length > 0) {
      const productIds = result.items.map((p) => String(p._id));
      const favorites = await FavoriteModel.find({
        userId: new Types.ObjectId(requestUserId),
        productId: { $in: productIds.map((id) => new Types.ObjectId(id)) },
      })
        .select('productId')
        .lean()
        .exec();
      favoritedSet = new Set(favorites.map((f) => (f.productId as Types.ObjectId).toString()));
    }

    return {
      items: await attachFlashDrops(
        result.items.map((p) => mapProduct(p, favoritedSet.has(String(p._id)))),
      ),
      total: result.total,
      page: result.page,
      totalPages: result.totalPages,
      limit: result.limit,
    };
  }

  async getProductDetail(id: string, requestUserId?: string): Promise<ProductDto> {
    const product = await this.productRepository.findById(id);
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    // Increment view count asynchronously (best-effort, does not fail the request)
    void this.productRepository.incrementViewCount(id).catch((err: unknown) => {
      logger.warn('Failed to increment view count.', { productId: id, error: String(err) });
    });

    let isFavorited: boolean | undefined;
    let isWatched: boolean | undefined;
    if (requestUserId) {
      const [favorite, watched] = await Promise.all([
        FavoriteModel.exists({
          userId: new Types.ObjectId(requestUserId),
          productId: new Types.ObjectId(id),
        }),
        ListingWatchModel.exists({
          userId: new Types.ObjectId(requestUserId),
          productId: new Types.ObjectId(id),
        }),
      ]);
      isFavorited = favorite !== null;
      isWatched = watched !== null;
    }

    const [mapped] = await attachFlashDrops([mapProduct(product, isFavorited, isWatched)]);
    return mapped;
  }

  async getProductAlternatives(id: string, requestUserId?: string): Promise<ProductAlternativesDto> {
    const product = await this.productRepository.findById(id);
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const productId = String(product._id);
    const sellerId = resolveRefId(product.sellerId);
    const listPrice = Number(product.price);
    const minPrice = listPrice * 0.8;
    const maxPrice = listPrice * 1.2;

    const similarResult = await this.productRepository.findMany({
      page: 1,
      limit: ALTERNATIVES_LIMIT,
      category: product.category,
      minPrice,
      maxPrice,
      excludeProductId: productId,
      excludeSellerId: sellerId,
      sortBy: 'createdAt',
      sortOrder: 'desc',
    });

    const similarItems = similarResult.items
      .filter((candidate) => this.isSimilarCandidate(candidate, productId, sellerId, product.category, minPrice, maxPrice))
      .slice(0, ALTERNATIVES_LIMIT);

    let nearbyItems: Array<ProductWithSeller & { distanceMeters?: number }> = [];
    const coords = product.location?.coordinates;
    if (
      Array.isArray(coords) &&
      coords.length >= 2 &&
      Number.isFinite(coords[0]) &&
      Number.isFinite(coords[1])
    ) {
      nearbyItems = (await this.productRepository.findNearby(
        coords[0],
        coords[1],
        ALTERNATIVES_NEARBY_METERS,
        ALTERNATIVES_LIMIT,
        sellerId,
        productId,
      )).filter((candidate) => this.isNearbyCandidate(candidate, productId, sellerId))
        .slice(0, ALTERNATIVES_LIMIT);
    }

    const favoritedSet = await this.favoritedProductIds(
      requestUserId,
      [...similarItems, ...nearbyItems].map((item) => String(item._id)),
    );

    return {
      similar: await attachFlashDrops(
        similarItems.map((item) => mapProduct(item, favoritedSet.has(String(item._id)))),
      ),
      nearby: await attachFlashDrops(
        nearbyItems.map((item) => mapProduct(item, favoritedSet.has(String(item._id)))),
      ),
    };
  }

  private isSimilarCandidate(
    candidate: ProductWithSeller,
    productId: string,
    sellerId: string,
    category: string,
    minPrice: number,
    maxPrice: number,
  ): boolean {
    if (String(candidate._id) === productId) return false;
    if (this.candidateSellerId(candidate) === sellerId) return false;
    if ((candidate.category ?? '').toLowerCase() !== category.toLowerCase()) return false;
    if (candidate.status !== 'active' && candidate.status !== 'sold') return false;
    if (!Number.isFinite(candidate.price) || candidate.price < minPrice || candidate.price > maxPrice) {
      return false;
    }
    return true;
  }

  private isNearbyCandidate(
    candidate: ProductWithSeller & { distanceMeters?: number },
    productId: string,
    sellerId: string,
  ): boolean {
    if (String(candidate._id) === productId) return false;
    if (this.candidateSellerId(candidate) === sellerId) return false;
    if (candidate.status !== 'active' && candidate.status !== 'sold') return false;
    if (
      typeof candidate.distanceMeters === 'number' &&
      candidate.distanceMeters > ALTERNATIVES_NEARBY_METERS
    ) {
      return false;
    }
    return true;
  }

  private candidateSellerId(candidate: ProductWithSeller): string {
    try {
      return resolveRefId(candidate.sellerId);
    } catch {
      return '';
    }
  }

  private async favoritedProductIds(requestUserId: string | undefined, productIds: string[]): Promise<Set<string>> {
    if (!requestUserId || productIds.length === 0) return new Set();
    const favorites = await FavoriteModel.find({
      userId: new Types.ObjectId(requestUserId),
      productId: { $in: productIds.map((id) => new Types.ObjectId(id)) },
    })
      .select('productId')
      .lean()
      .exec();
    return new Set(favorites.map((row) => (row.productId as Types.ObjectId).toString()));
  }

  async updateProduct(productId: string, sellerId: string, input: UpdateProductInput): Promise<ProductDto> {
    assertPublicProductImages(input.images);
    const product = await this.productRepository.findById(productId);
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const ownerSellerId = (product.sellerId as PopulatedSeller)._id.toString();
    if (ownerSellerId !== sellerId) {
      throw new AppError('You are not allowed to edit this listing.', 403, 'FORBIDDEN');
    }

    let locationData: { type: 'Point'; coordinates: [number, number] } | null | undefined;
    if (input.location === null) {
      locationData = null;
    } else if (input.location) {
      locationData = {
        type: 'Point',
        coordinates: [input.location.longitude, input.location.latitude],
      };
    }

    const nextGroups =
      input.optionGroups !== undefined ? normalizeOptionGroups(input.optionGroups) : optionGroupsOf(product);
    const existingVariants = variantsOf(product);
    let nextVariants = existingVariants;
    let nextQuantity = remainingQuantity(product);
    let nextSoldQuantity: number | undefined;

    if (input.optionGroups !== undefined || input.variants !== undefined) {
      if (nextGroups.length > 0) {
        if (input.variants === undefined) {
          throw new AppError(
            'Set remaining stock for every option combination.',
            400,
            'VARIANT_REQUIRED',
          );
        }
        nextVariants = syncProductVariants(nextGroups, input.variants, existingVariants);
        nextQuantity = sumActiveRemaining(nextVariants);
        nextSoldQuantity = Math.max(soldQuantityOf(product), sumVariantSold(nextVariants));
      } else {
        nextVariants = syncProductVariants([], undefined, existingVariants);
        if (input.quantity === undefined) {
          throw new AppError('Quantity must be a whole number of at least 0.', 400, 'INVALID_QUANTITY');
        }
        if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 9999) {
          throw new AppError('Quantity must be a whole number of at least 0.', 400, 'INVALID_QUANTITY');
        }
        nextQuantity = input.quantity;
      }
    } else if (nextGroups.length === 0 && input.quantity !== undefined) {
      if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 9999) {
        throw new AppError('Quantity must be a whole number of at least 0.', 400, 'INVALID_QUANTITY');
      }
      nextQuantity = input.quantity;
    }

    const nextStatus = listingStatusForQuantity(
      nextQuantity,
      product.status,
      input.status,
    );
    const updateData = {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.price !== undefined && { price: input.price }),
      ...(input.category !== undefined && { category: await this.assertValidCategory(input.category) }),
      ...(input.condition !== undefined && { condition: input.condition }),
      ...(input.images !== undefined && { images: input.images }),
      ...(locationData !== undefined && { location: locationData }),
      ...(input.address !== undefined && { address: input.address }),
      ...(input.city !== undefined && { city: input.city }),
      ...(input.tags !== undefined && { tags: input.tags }),
      quantity: nextQuantity,
      ...(nextSoldQuantity !== undefined && { soldQuantity: nextSoldQuantity }),
      ...(input.optionGroups !== undefined && { optionGroups: nextGroups }),
      ...((input.optionGroups !== undefined || input.variants !== undefined) && { variants: nextVariants }),
      status: nextStatus,
    };
    const matchingCriteriaChanged = [
      'title',
      'description',
      'price',
      'category',
      'location',
      'status',
      'quantity',
    ].some((field) => Object.prototype.hasOwnProperty.call(input, field));

    const updated = await mongoose.connection.transaction(async (session) => {
      const document = await this.productRepository.findByIdAndUpdate(
        productId,
        updateData,
        session,
      );
      if (!document) {
        throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
      }
      if (matchingCriteriaChanged && document.status === 'active') {
        await queueService.enqueueProductMatch(productId, {
          trigger: `product-update:${document.updatedAt.getTime()}`,
          session,
        });
      }
      return document;
    });
    if (!updated) throw new Error('Product transaction did not return a document.');

    logger.info('Product updated.', { productId, sellerId });
    enqueueWatchProductEval(productId);

    const repopulated = await this.productRepository.findById(productId);
    if (!repopulated) {
      throw new AppError('Failed to retrieve updated product.', 500, 'INTERNAL_SERVER_ERROR');
    }

    const [mapped] = await attachFlashDrops([mapProduct(repopulated)]);
    return mapped;
  }

  async deleteProduct(productId: string, sellerId: string, role: string): Promise<void> {
    const product = await this.productRepository.findById(productId);
    if (!product || product.status === 'deleted') {
      throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
    }

    const ownerSellerId = (product.sellerId as PopulatedSeller)._id.toString();
    if (role !== 'admin' && ownerSellerId !== sellerId) {
      throw new AppError('You are not allowed to delete this listing.', 403, 'FORBIDDEN');
    }

    await this.productRepository.findByIdAndDelete(productId);
    logger.info('Product deleted.', { productId, deletedBy: sellerId, role });
  }

  async getNearbyProducts(filter: NearbyFilter, requestUserId?: string): Promise<ProductDto[]> {
    const maxDistance = filter.maxDistance ?? 50_000; // default 50 km in metres
    const limit = filter.limit ?? 20;

    const products = await this.productRepository.findNearby(
      filter.longitude,
      filter.latitude,
      maxDistance,
      limit,
      requestUserId,
    );

    let favoritedSet = new Set<string>();
    if (requestUserId && products.length > 0) {
      const productIds = products.map((p) => String(p._id));
      const favorites = await FavoriteModel.find({
        userId: new Types.ObjectId(requestUserId),
        productId: { $in: productIds.map((id) => new Types.ObjectId(id)) },
      })
        .select('productId')
        .lean()
        .exec();
      favoritedSet = new Set(favorites.map((f) => (f.productId as Types.ObjectId).toString()));
    }

    return attachFlashDrops(products.map((p) => mapProduct(p, favoritedSet.has(String(p._id)))));
  }

  async getNearbySellers(filter: NearbyFilter, requestUserId?: string): Promise<NearbySellerDto[]> {
    const maxDistance = filter.maxDistance ?? 50_000;
    const limit = filter.limit ?? 20;

    const sellers = await this.productRepository.findNearbySellers(
      filter.longitude,
      filter.latitude,
      maxDistance,
      limit,
      requestUserId,
    );

    return sellers.map((s) => ({
      id: s._id.toString(),
      fullName: s.fullName,
      profileImageUrl: normalizeAvatarUrl(s.profileImageUrl),
      isVerifiedSeller: s.sellerVerification?.status === 'verified',
      city: s.city,
      activeProductCount: s.activeProductCount,
      distanceMeters:
        typeof s.distanceMeters === 'number' && Number.isFinite(s.distanceMeters)
          ? Math.round(s.distanceMeters)
          : undefined,
    }));
  }

  async getMyProducts(
    sellerId: string,
    page: number,
    limit: number,
    status?: string,
  ): Promise<PaginatedProductsDto> {
    const { items, total } = await this.productRepository.findBySellerId(sellerId, status, page, limit);

    return {
      items: await attachFlashDrops(items.map((p) => mapProduct(p, undefined))),
      total,
      page,
      totalPages: Math.ceil(total / limit),
      limit,
    };
  }
}
