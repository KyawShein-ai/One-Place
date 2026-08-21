import { Types } from 'mongoose';
import type { ProductWithSeller } from '../products/product.repository';
import { ListingWatchModel, type ListingWatchDocument } from './listing-watch.model';

export class ListingWatchRepository {
  async findByUserAndProduct(userId: string, productId: string): Promise<ListingWatchDocument | null> {
    return ListingWatchModel.findOne({
      userId: new Types.ObjectId(userId),
      productId: new Types.ObjectId(productId),
    }).exec();
  }

  async countByUser(userId: string): Promise<number> {
    return ListingWatchModel.countDocuments({ userId: new Types.ObjectId(userId) }).exec();
  }

  async create(input: {
    userId: string;
    productId: string;
    lastEffectivePrice: number;
    lastPurchasable: boolean;
  }): Promise<ListingWatchDocument> {
    return ListingWatchModel.create({
      userId: new Types.ObjectId(input.userId),
      productId: new Types.ObjectId(input.productId),
      lastEffectivePrice: input.lastEffectivePrice,
      lastPurchasable: input.lastPurchasable,
      restockGeneration: 0,
    });
  }

  async delete(userId: string, productId: string): Promise<boolean> {
    const result = await ListingWatchModel.deleteOne({
      userId: new Types.ObjectId(userId),
      productId: new Types.ObjectId(productId),
    }).exec();
    return result.deletedCount > 0;
  }

  async findProductsByUserId(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: ProductWithSeller[]; total: number }> {
    const skip = (page - 1) * limit;
    const userObjectId = new Types.ObjectId(userId);

    const [result] = await ListingWatchModel.aggregate<{
      items: ProductWithSeller[];
      total: Array<{ count: number }>;
    }>([
      { $match: { userId: userObjectId } },
      { $sort: { createdAt: -1 } },
      {
        $lookup: {
          from: 'products',
          localField: 'productId',
          foreignField: '_id',
          as: 'product',
        },
      },
      { $unwind: '$product' },
      { $match: { 'product.status': { $ne: 'deleted' } } },
      {
        $lookup: {
          from: 'users',
          localField: 'product.sellerId',
          foreignField: '_id',
          as: 'seller',
        },
      },
      { $unwind: '$seller' },
      {
        $facet: {
          total: [{ $count: 'count' }],
          items: [
            { $skip: skip },
            { $limit: limit },
            {
              $project: {
                _id: '$product._id',
                title: '$product.title',
                description: '$product.description',
                price: '$product.price',
                category: '$product.category',
                condition: '$product.condition',
                images: '$product.images',
                location: '$product.location',
                address: '$product.address',
                city: '$product.city',
                status: '$product.status',
                quantity: '$product.quantity',
                soldQuantity: '$product.soldQuantity',
                optionGroups: '$product.optionGroups',
                variants: '$product.variants',
                viewCount: '$product.viewCount',
                favoritesCount: '$product.favoritesCount',
                tags: '$product.tags',
                createdAt: '$product.createdAt',
                updatedAt: '$product.updatedAt',
                sellerId: {
                  _id: '$seller._id',
                  fullName: '$seller.fullName',
                  profileImageUrl: '$seller.profileImageUrl',
                  sellerVerification: '$seller.sellerVerification',
                },
              },
            },
          ],
        },
      },
    ]);

    return {
      items: (result?.items ?? []) as ProductWithSeller[],
      total: result?.total?.[0]?.count ?? 0,
    };
  }
}
