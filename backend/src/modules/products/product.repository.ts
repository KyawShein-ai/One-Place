import { Types, type ClientSession } from 'mongoose';
import type { PipelineStage } from 'mongoose';
import { isHexObjectId } from '../../common/utils/object-id';
import type { ProductCondition, ProductDocument, ProductStatus } from './product.model';
import type { ProductOptionGroup } from './product-options';
import type { ProductVariant } from './product-variants';
import { ProductModel } from './product.model';

type FilterQuery = Record<string, unknown>;
type SortOrder = 1 | -1;

export interface PopulatedSeller {
  _id: Types.ObjectId;
  fullName: string;
  profileImageUrl?: string;
  sellerVerification: { status: string };
}

export interface ProductWithSeller extends Omit<ProductDocument, 'sellerId'> {
  sellerId: PopulatedSeller;
}

export interface CreateProductData {
  title: string;
  description: string;
  price: number;
  category: string;
  condition: ProductCondition;
  images: string[];
  sellerId: Types.ObjectId;
  location?: { type: 'Point'; coordinates: [number, number] };
  address?: string;
  city?: string;
  tags: string[];
  quantity: number;
  soldQuantity?: number;
  optionGroups?: ProductOptionGroup[];
  variants?: ProductVariant[];
  status?: ProductStatus;
}

export interface UpdateProductData {
  title?: string;
  description?: string;
  price?: number;
  category?: string;
  condition?: ProductCondition;
  images?: string[];
  location?: { type: 'Point'; coordinates: [number, number] } | null;
  address?: string;
  city?: string;
  status?: ProductStatus;
  tags?: string[];
  quantity?: number;
  soldQuantity?: number;
  optionGroups?: ProductOptionGroup[];
  variants?: ProductVariant[];
}

export interface FindManyFilter {
  page: number;
  limit: number;
  search?: string;
  category?: string;
  condition?: string;
  minPrice?: number;
  maxPrice?: number;
  city?: string;
  status?: string;
  sellerId?: string;
  excludeProductId?: string;
  excludeSellerId?: string;
  sortBy?: string;
  sortOrder?: string;
}

export interface FindManyResult {
  items: ProductWithSeller[];
  total: number;
  page: number;
  totalPages: number;
  limit: number;
}

export interface ProductCandidatesForAlertFilter {
  alertUserId: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  location?: { longitude: number; latitude: number };
  maxDistanceMeters?: number;
  limit: number;
}

const SELLER_POPULATE_SELECT = 'fullName profileImageUrl sellerVerification';

export class ProductRepository {
  async create(input: CreateProductData, session?: ClientSession): Promise<ProductDocument> {
    return new ProductModel(input).save({ session });
  }

  async findById(id: string): Promise<ProductWithSeller | null> {
    const product = await ProductModel.findById(id)
      .populate<{ sellerId: PopulatedSeller }>('sellerId', SELLER_POPULATE_SELECT)
      .lean()
      .exec();
    if (!product) {
      return null;
    }

    // When the seller user doc is missing, populate nulls sellerId. Restore the raw id
    // so ownership and purchase checks remain authoritative.
    if (!product.sellerId) {
      const raw = await ProductModel.findById(id).select('sellerId').lean().exec();
      if (raw?.sellerId) {
        (product as { sellerId: unknown }).sellerId = { _id: raw.sellerId };
      }
    }

    return product as unknown as ProductWithSeller | null;
  }

  async findByIds(ids: string[]): Promise<Map<string, ProductWithSeller>> {
    const unique = [...new Set(ids.filter((id) => Types.ObjectId.isValid(id)))];
    const result = new Map<string, ProductWithSeller>();
    if (!unique.length) {
      return result;
    }

    const products = await ProductModel.find({
      _id: { $in: unique.map((id) => new Types.ObjectId(id)) },
    })
      .populate<{ sellerId: PopulatedSeller }>('sellerId', SELLER_POPULATE_SELECT)
      .lean()
      .exec();

    const missingSellerIds = products
      .filter((product) => !product.sellerId)
      .map((product) => product._id);
    const rawSellers = missingSellerIds.length
      ? await ProductModel.find({ _id: { $in: missingSellerIds } }).select('sellerId').lean().exec()
      : [];
    const rawSellerById = new Map(rawSellers.map((row) => [String(row._id), row.sellerId]));

    for (const product of products) {
      if (!product.sellerId) {
        const raw = rawSellerById.get(String(product._id));
        if (raw) {
          (product as { sellerId: unknown }).sellerId = { _id: raw };
        }
      }
      result.set(String(product._id), product as unknown as ProductWithSeller);
    }

    return result;
  }

  async findMany(filter: FindManyFilter): Promise<FindManyResult> {
    const query: FilterQuery = {};

    // Browse keeps sold-out listings visible. status=sold means remaining stock is 0.
    query.status = filter.status ?? { $in: ['active', 'sold'] };

    if (filter.category) {
      query.category = filter.category.toLowerCase();
    }
    if (filter.condition) {
      query.condition = filter.condition;
    }
    if (filter.city) {
      const escapedCity = filter.city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.city = { $regex: escapedCity, $options: 'i' };
    }
    if (filter.sellerId) {
      if (!isHexObjectId(filter.sellerId)) {
        return {
          items: [],
          total: 0,
          page: filter.page,
          totalPages: 0,
          limit: filter.limit,
        };
      }
      query.sellerId = new Types.ObjectId(filter.sellerId);
    }
    if (filter.excludeSellerId && isHexObjectId(filter.excludeSellerId)) {
      query.sellerId = { $ne: new Types.ObjectId(filter.excludeSellerId) };
    }
    if (filter.excludeProductId && isHexObjectId(filter.excludeProductId)) {
      query._id = { $ne: new Types.ObjectId(filter.excludeProductId) };
    }

    if (filter.minPrice !== undefined || filter.maxPrice !== undefined) {
      const priceQuery: { $gte?: number; $lte?: number } = {};
      if (filter.minPrice !== undefined) priceQuery.$gte = filter.minPrice;
      if (filter.maxPrice !== undefined) priceQuery.$lte = filter.maxPrice;
      query.price = priceQuery;
    }

    // Partial-word search via regex only.
    // Do NOT combine $text with $or — MongoDB ANDs sibling operators, which
    // over-constrains results and can return empty sets for partial queries.
    if (filter.search) {
      const escapedSearch = filter.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const searchRegex = new RegExp(escapedSearch, 'i');
      query.$or = [
        { title: searchRegex },
        { description: searchRegex },
        { tags: searchRegex },
      ];
    }

    const sortBy = filter.sortBy ?? 'createdAt';
    const sortDirection: SortOrder = filter.sortOrder === 'asc' ? 1 : -1;
    const skip = (filter.page - 1) * filter.limit;

    if (sortBy === 'popularity') {
      const page = Number.isFinite(filter.page) && filter.page >= 1 ? Math.trunc(filter.page) : 1;
      const limit =
        Number.isFinite(filter.limit) && filter.limit >= 1
          ? Math.min(100, Math.trunc(filter.limit))
          : 20;
      const popularitySkip = (page - 1) * limit;
      const pipeline: PipelineStage[] = [
        { $match: query },
        {
          $addFields: {
            _popularity: {
              $add: [
                { $max: [0, { $ifNull: ['$viewCount', 0] }] },
                { $max: [0, { $ifNull: ['$favoritesCount', 0] }] },
              ],
            },
          },
        },
        { $sort: { _popularity: sortDirection, createdAt: -1, _id: 1 } },
        { $skip: popularitySkip },
        { $limit: limit },
        {
          $lookup: {
            from: 'users',
            localField: 'sellerId',
            foreignField: '_id',
            pipeline: [
              {
                $project: {
                  fullName: 1,
                  profileImageUrl: 1,
                  'sellerVerification.status': 1,
                },
              },
            ],
            as: 'sellerDocs',
          },
        },
        { $unwind: { path: '$sellerDocs', preserveNullAndEmptyArrays: true } },
        {
          $addFields: {
            sellerId: {
              _id: '$sellerDocs._id',
              fullName: '$sellerDocs.fullName',
              profileImageUrl: '$sellerDocs.profileImageUrl',
              sellerVerification: '$sellerDocs.sellerVerification',
            },
          },
        },
        { $project: { sellerDocs: 0, _popularity: 0 } },
      ];
      const [items, total] = await Promise.all([
        ProductModel.aggregate(pipeline).exec(),
        ProductModel.countDocuments(query).exec(),
      ]);
      return {
        items: items as unknown as ProductWithSeller[],
        total,
        page,
        totalPages: Math.ceil(total / limit) || 0,
        limit,
      };
    }

    const sort: Record<string, SortOrder> = {
      [sortBy]: sortDirection,
    };

    const [items, total] = await Promise.all([
      ProductModel.find(query)
        .sort(sort)
        .skip(skip)
        .limit(filter.limit)
        .populate<{ sellerId: PopulatedSeller }>('sellerId', SELLER_POPULATE_SELECT)
        .lean()
        .exec(),
      ProductModel.countDocuments(query).exec(),
    ]);

    return {
      items: items as unknown as ProductWithSeller[],
      total,
      page: filter.page,
      totalPages: Math.ceil(total / filter.limit),
      limit: filter.limit,
    };
  }

  async findByIdAndUpdate(
    id: string,
    update: UpdateProductData,
    session?: ClientSession,
  ): Promise<ProductDocument | null> {
    return ProductModel.findByIdAndUpdate(
      id,
      { $set: update },
      { returnDocument: 'after', runValidators: true, session },
    ).exec();
  }

  async findByIdAndDelete(id: string): Promise<void> {
    await ProductModel.findByIdAndUpdate(
      id,
      { $set: { status: 'deleted' } },
      { runValidators: true },
    ).exec();
  }

  async findNearby(
    longitude: number,
    latitude: number,
    maxDistance: number,
    limit: number,
    excludeSellerId?: string,
    excludeProductId?: string,
  ): Promise<Array<ProductWithSeller & { distanceMeters: number }>> {
    // $geoNear returns authoritative spherical distance in metres (GeoJSON [lng, lat]).
    const nearbyQuery: Record<string, unknown> = { status: { $in: ['active', 'sold'] } };
    if (excludeSellerId && Types.ObjectId.isValid(excludeSellerId)) {
      nearbyQuery.sellerId = { $ne: new Types.ObjectId(excludeSellerId) };
    }
    if (excludeProductId && isHexObjectId(excludeProductId)) {
      nearbyQuery._id = { $ne: new Types.ObjectId(excludeProductId) };
    }
    const pipeline: PipelineStage[] = [
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [longitude, latitude] },
          distanceField: 'distanceMeters',
          maxDistance,
          spherical: true,
          query: nearbyQuery,
        },
      },
      { $limit: limit },
      {
        $lookup: {
          from: 'users',
          localField: 'sellerId',
          foreignField: '_id',
          as: 'sellerDocs',
        },
      },
      { $unwind: { path: '$sellerDocs', preserveNullAndEmptyArrays: true } },
      {
        $addFields: {
          sellerId: {
            _id: '$sellerDocs._id',
            fullName: '$sellerDocs.fullName',
            profileImageUrl: '$sellerDocs.profileImageUrl',
            sellerVerification: '$sellerDocs.sellerVerification',
          },
        },
      },
      { $project: { sellerDocs: 0 } },
    ];

    const products = await ProductModel.aggregate(pipeline).exec();
    return products as unknown as Array<ProductWithSeller & { distanceMeters: number }>;
  }

  async findNearbySellers(
    longitude: number,
    latitude: number,
    maxDistance: number,
    limit: number,
    excludeSellerId?: string,
  ): Promise<Array<PopulatedSeller & { city?: string; activeProductCount: number; distanceMeters: number }>> {
    const nearbyQuery: Record<string, unknown> = { status: 'active' };
    if (excludeSellerId && Types.ObjectId.isValid(excludeSellerId)) {
      nearbyQuery.sellerId = { $ne: new Types.ObjectId(excludeSellerId) };
    }
    const pipeline: PipelineStage[] = [
      {
        $geoNear: {
          near: { type: 'Point', coordinates: [longitude, latitude] },
          distanceField: 'distance',
          maxDistance,
          spherical: true,
          query: nearbyQuery,
        },
      },
      {
        $group: {
          _id: '$sellerId',
          distanceMeters: { $min: '$distance' },
          activeProductCount: { $sum: 1 },
          city: { $first: '$city' },
        },
      },
      { $sort: { distanceMeters: 1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'users',
          localField: '_id',
          foreignField: '_id',
          as: 'seller',
        },
      },
      { $unwind: '$seller' },
      {
        $project: {
          _id: '$seller._id',
          fullName: '$seller.fullName',
          profileImageUrl: '$seller.profileImageUrl',
          sellerVerification: '$seller.sellerVerification',
          city: 1,
          activeProductCount: 1,
          distanceMeters: 1,
        },
      },
    ];

    const results = await ProductModel.aggregate<{
      _id: Types.ObjectId;
      fullName: string;
      profileImageUrl?: string;
      sellerVerification: { status: string };
      city?: string;
      activeProductCount: number;
      distanceMeters: number;
    }>(pipeline);
    return results as Array<PopulatedSeller & { city?: string; activeProductCount: number; distanceMeters: number }>;
  }

  async incrementViewCount(id: string): Promise<void> {
    await ProductModel.findByIdAndUpdate(id, { $inc: { viewCount: 1 } }).exec();
  }

  async updateFavoritesCount(id: string, delta: number): Promise<void> {
    if (delta < 0) {
      await ProductModel.updateOne(
        { _id: id, favoritesCount: { $gte: Math.abs(delta) } },
        { $inc: { favoritesCount: delta } },
      ).exec();
      return;
    }

    await ProductModel.findByIdAndUpdate(id, { $inc: { favoritesCount: delta } }).exec();
  }

  async findBySellerId(
    sellerId: string,
    status: string | undefined,
    page: number,
    limit: number,
  ): Promise<{ items: ProductWithSeller[]; total: number }> {
    const query: FilterQuery = {
      sellerId: new Types.ObjectId(sellerId),
      status: { $ne: 'deleted' },
    };
    if (status) {
      query.status = status;
    }

    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      ProductModel.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate<{ sellerId: PopulatedSeller }>('sellerId', SELLER_POPULATE_SELECT)
        .lean()
        .exec(),
      ProductModel.countDocuments(query).exec(),
    ]);

    return { items: items as unknown as ProductWithSeller[], total };
  }

  /**
   * MongoDB product pre-filter used when a new/updated alert must evaluate
   * listings that already exist. Semantic AI is deliberately not involved here.
   */
  async findCandidateIdsForAlert(filter: ProductCandidatesForAlertFilter): Promise<string[]> {
    const query: FilterQuery = {
      status: 'active',
      sellerId: { $ne: new Types.ObjectId(filter.alertUserId) },
    };
    if (filter.category) query.category = filter.category;
    if (filter.minPrice !== undefined || filter.maxPrice !== undefined) {
      query.price = {
        ...(filter.minPrice !== undefined && { $gte: filter.minPrice }),
        ...(filter.maxPrice !== undefined && { $lte: filter.maxPrice }),
      };
    }
    if (filter.location) {
      query.location = {
        $nearSphere: {
          $geometry: {
            type: 'Point',
            coordinates: [filter.location.longitude, filter.location.latitude],
          },
          $maxDistance: filter.maxDistanceMeters ?? 25_000,
        },
      };
    }

    const products = await ProductModel.find(query)
      .select('_id')
      .limit(filter.limit)
      .lean()
      .exec();
    return products.map((product) => String(product._id));
  }
}
