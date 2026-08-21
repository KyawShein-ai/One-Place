import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { OrderModel } from '../orders/order.model';
import { ProductModel } from '../products/product.model';
import { UserModel } from '../users/user.model';
import { BusinessProfileModel } from '../business/business-profile.model';
import { ReviewModel, type ReviewReaction } from './review.model';

async function assertPurchased(userId: string, productId: string): Promise<void> {
  const order = await OrderModel.findOne({
    buyerId: new Types.ObjectId(userId),
    paymentStatus: 'succeeded',
    status: { $ne: 'cancelled' },
    'items.productId': new Types.ObjectId(productId),
  })
    .select('_id')
    .lean()
    .exec();
  if (!order) {
    throw new AppError(
      'Only buyers who purchased this product can review it.',
      403,
      'REVIEW_PURCHASE_REQUIRED',
    );
  }
}

async function loadVisibleProduct(productId: string): Promise<{ sellerId: Types.ObjectId; status: string }> {
  if (!Types.ObjectId.isValid(productId)) {
    throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
  }
  const product = await ProductModel.findById(productId).select('status sellerId').lean().exec();
  if (!product || product.status === 'deleted') {
    throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
  }
  return product;
}

const qualifyingPurchaseFilter = {
  paymentStatus: 'succeeded' as const,
  status: { $ne: 'cancelled' as const },
};

async function findPurchaserIds(productId: string, userIds: Types.ObjectId[]): Promise<Set<string>> {
  const unique = [...new Map(userIds.filter((id) => Types.ObjectId.isValid(String(id))).map((id) => [String(id), id])).values()];
  if (!unique.length) {
    return new Set();
  }
  const rows = await OrderModel.distinct('buyerId', {
    buyerId: { $in: unique },
    ...qualifyingPurchaseFilter,
    'items.productId': new Types.ObjectId(productId),
  }).exec();
  return new Set(rows.map((id) => String(id)));
}

async function findPurchaserProductKeys(
  pairs: Array<{ buyerId: string; productId: string }>,
): Promise<Set<string>> {
  const buyerIds = [...new Set(pairs.map((row) => row.buyerId).filter((id) => Types.ObjectId.isValid(id)))];
  const productIds = [...new Set(pairs.map((row) => row.productId).filter((id) => Types.ObjectId.isValid(id)))];
  if (!buyerIds.length || !productIds.length) {
    return new Set();
  }
  const orders = await OrderModel.find({
    buyerId: { $in: buyerIds.map((id) => new Types.ObjectId(id)) },
    ...qualifyingPurchaseFilter,
    'items.productId': { $in: productIds.map((id) => new Types.ObjectId(id)) },
  })
    .select('buyerId items.productId')
    .lean()
    .exec();

  const keys = new Set<string>();
  const wanted = new Set(pairs.map((row) => `${row.buyerId}:${row.productId}`));
  for (const order of orders) {
    const buyerId = String(order.buyerId);
    for (const item of order.items ?? []) {
      const key = `${buyerId}:${String(item.productId)}`;
      if (wanted.has(key)) {
        keys.add(key);
      }
    }
  }
  return keys;
}

function purchaseKey(buyerId: string, productId: string): string {
  return `${buyerId}:${productId}`;
}

function buildReviewSummary(input: {
  likeCount: number;
  unlikeCount: number;
  commentCount: number;
  verifiedCommentCount: number;
  ownerReplyCount: number;
}): {
  likeCount: number;
  unlikeCount: number;
  commentCount: number;
  verifiedCommentCount: number;
  ownerReplyCount: number;
  reactionTotal: number;
  positiveShare: number | null;
} {
  const reactionTotal = input.likeCount + input.unlikeCount;
  return {
    likeCount: input.likeCount,
    unlikeCount: input.unlikeCount,
    commentCount: input.commentCount,
    verifiedCommentCount: input.verifiedCommentCount,
    ownerReplyCount: input.ownerReplyCount,
    reactionTotal,
    positiveShare: reactionTotal > 0 ? Number((input.likeCount / reactionTotal).toFixed(2)) : null,
  };
}

export class ReviewService {
  async getProductReviews(productId: string, requestUserId?: string, page = 1, limit = 20) {
    const product = await loadVisibleProduct(productId);
    const productObjectId = new Types.ObjectId(productId);
    const ownerId = String(product.sellerId);
    const isOwner = Boolean(requestUserId && requestUserId === ownerId);

    const [likeCount, unlikeCount, commentDocs, canReview, myReview, authorTotals] = await Promise.all([
      ReviewModel.countDocuments({ productId: productObjectId, reaction: 'like' }).exec(),
      ReviewModel.countDocuments({ productId: productObjectId, reaction: 'unlike' }).exec(),
      ReviewModel.find({ productId: productObjectId, 'comments.0': { $exists: true } })
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      requestUserId ? this.hasPurchased(requestUserId, productId) : Promise.resolve(false),
      requestUserId
        ? ReviewModel.findOne({ productId: productObjectId, userId: new Types.ObjectId(requestUserId) })
            .lean()
            .exec()
        : Promise.resolve(null),
      ReviewModel.aggregate<{ userId: Types.ObjectId; n: number }>([
        { $match: { productId: productObjectId } },
        { $project: { userId: 1, n: { $size: { $ifNull: ['$comments', []] } } } },
        { $match: { n: { $gt: 0 } } },
      ]),
    ]);

    const reviewerIds = commentDocs.map((row) => row.userId);
    const summaryCandidateIds = authorTotals
      .map((row) => row.userId)
      .filter((id) => String(id) !== ownerId);
    const [reviewers, purchaserIds] = await Promise.all([
      reviewerIds.length
        ? UserModel.find({ _id: { $in: reviewerIds } }).select('fullName').lean().exec()
        : Promise.resolve([]),
      findPurchaserIds(productId, [...reviewerIds, ...summaryCandidateIds]),
    ]);
    const nameById = new Map(reviewers.map((user) => [String(user._id), user.fullName]));

    const comments = commentDocs.flatMap((row) => {
      const isCommentOwner = String(row.userId) === ownerId;
      const verifiedPurchase = !isCommentOwner && purchaserIds.has(String(row.userId));
      return (row.comments ?? []).map((comment) => ({
        id: String(comment._id),
        reviewId: String(row._id),
        userId: String(row.userId),
        reviewerName: nameById.get(String(row.userId)) || (isCommentOwner ? 'Owner' : 'Buyer'),
        isOwner: isCommentOwner,
        verifiedPurchase,
        body: comment.body,
        createdAt: comment.createdAt?.toISOString?.() ?? new Date(comment.createdAt).toISOString(),
        updatedAt: comment.updatedAt?.toISOString?.() ?? new Date(comment.updatedAt).toISOString(),
      }));
    });

    const commentCount = authorTotals.reduce((sum, row) => sum + row.n, 0);
    let verifiedCommentCount = 0;
    let ownerReplyCount = 0;
    for (const row of authorTotals) {
      if (String(row.userId) === ownerId) {
        ownerReplyCount += row.n;
      } else if (purchaserIds.has(String(row.userId))) {
        verifiedCommentCount += row.n;
      }
    }

    return {
      productId,
      likeCount,
      unlikeCount,
      commentCount,
      canReview,
      canComment: canReview || isOwner,
      isOwner,
      summary: buildReviewSummary({
        likeCount,
        unlikeCount,
        commentCount,
        verifiedCommentCount,
        ownerReplyCount,
      }),
      myReview: myReview
        ? {
            reaction: myReview.reaction ?? null,
            comments: (myReview.comments ?? []).map((comment) => ({
              id: String(comment._id),
              body: comment.body,
              createdAt: comment.createdAt?.toISOString?.() ?? new Date(comment.createdAt).toISOString(),
              updatedAt: comment.updatedAt?.toISOString?.() ?? new Date(comment.updatedAt).toISOString(),
            })),
          }
        : null,
      comments,
      page,
      limit,
    };
  }

  async setReaction(userId: string, productId: string, reaction: ReviewReaction | null) {
    await loadVisibleProduct(productId);
    await assertPurchased(userId, productId);

    const filter = {
      productId: new Types.ObjectId(productId),
      userId: new Types.ObjectId(userId),
    };

    if (reaction) {
      await ReviewModel.findOneAndUpdate(
        filter,
        {
          $set: { reaction },
          $setOnInsert: { comments: [] },
        },
        { upsert: true, runValidators: true },
      ).exec();
    } else {
      await ReviewModel.findOneAndUpdate(filter, { $unset: { reaction: 1 } }).exec();
    }

    const mine = await ReviewModel.findOne(filter).lean().exec();
    const [likeCount, unlikeCount] = await Promise.all([
      ReviewModel.countDocuments({ productId: filter.productId, reaction: 'like' }).exec(),
      ReviewModel.countDocuments({ productId: filter.productId, reaction: 'unlike' }).exec(),
    ]);

    return {
      productId,
      reaction: mine?.reaction ?? null,
      likeCount,
      unlikeCount,
    };
  }

  async addComment(userId: string, productId: string, comment: string) {
    const product = await loadVisibleProduct(productId);
    const isOwner = String(product.sellerId) === userId;
    if (!isOwner) {
      await assertPurchased(userId, productId);
    }
    const body = comment.trim();
    if (!body) {
      throw new AppError('Comment cannot be empty.', 400, 'INVALID_COMMENT');
    }

    const now = new Date();
    const review = await ReviewModel.findOneAndUpdate(
      {
        productId: new Types.ObjectId(productId),
        userId: new Types.ObjectId(userId),
      },
      {
        $push: { comments: { body, createdAt: now, updatedAt: now } },
        $setOnInsert: {
          productId: new Types.ObjectId(productId),
          userId: new Types.ObjectId(userId),
        },
      },
      { upsert: true, returnDocument: 'after', runValidators: true },
    ).exec();

    const added = review?.comments?.[review.comments.length - 1];
    const verifiedPurchase = !isOwner;
    return {
      productId,
      isOwner,
      verifiedPurchase,
      comment: added
        ? {
            id: String(added._id),
            body: added.body,
            isOwner,
            verifiedPurchase,
            createdAt: added.createdAt.toISOString(),
            updatedAt: added.updatedAt.toISOString(),
          }
        : { body, isOwner, verifiedPurchase, createdAt: now.toISOString(), updatedAt: now.toISOString() },
    };
  }

  async listForAdmin(page = 1, limit = 20) {
    const filter = {};
    const [items, total] = await Promise.all([
      ReviewModel.find(filter)
        .sort({ updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      ReviewModel.countDocuments(filter).exec(),
    ]);

    const productIds = items.map((row) => row.productId);
    const reviewerIds = items.map((row) => row.userId);
    const [products, reviewers] = await Promise.all([
      productIds.length
        ? ProductModel.find({ _id: { $in: productIds } }).select('title sellerId').lean().exec()
        : [],
      reviewerIds.length
        ? UserModel.find({ _id: { $in: reviewerIds } }).select('fullName').lean().exec()
        : [],
    ]);

    const ownerIds = products.map((product) => product.sellerId);
    const uniqueProductIds = [...new Set(productIds.map((id) => String(id)))];
    const [owners, profiles, reactionTotals] = await Promise.all([
      ownerIds.length
        ? UserModel.find({ _id: { $in: ownerIds } }).select('fullName').lean().exec()
        : [],
      ownerIds.length
        ? BusinessProfileModel.find({ userId: { $in: ownerIds } }).select('userId storeName').lean().exec()
        : [],
      uniqueProductIds.length
        ? ReviewModel.aggregate<{ _id: Types.ObjectId; likes: number; unlikes: number }>([
            { $match: { productId: { $in: uniqueProductIds.map((id) => new Types.ObjectId(id)) } } },
            {
              $group: {
                _id: '$productId',
                likes: { $sum: { $cond: [{ $eq: ['$reaction', 'like'] }, 1, 0] } },
                unlikes: { $sum: { $cond: [{ $eq: ['$reaction', 'unlike'] }, 1, 0] } },
              },
            },
          ])
        : Promise.resolve([]),
    ]);

    const productById = new Map(products.map((product) => [String(product._id), product]));
    const reviewerById = new Map(reviewers.map((user) => [String(user._id), user.fullName]));
    const ownerById = new Map(owners.map((user) => [String(user._id), user.fullName]));
    const storeByOwnerId = new Map(profiles.map((profile) => [String(profile.userId), profile.storeName]));
    const totalsByProduct = new Map(
      reactionTotals.map((row) => [String(row._id), { likes: row.likes, unlikes: row.unlikes }]),
    );

    const purchasePairs = items
      .map((row) => {
        const product = productById.get(String(row.productId));
        const ownerId = product ? String(product.sellerId) : '';
        if (!product || String(row.userId) === ownerId) {
          return null;
        }
        return { buyerId: String(row.userId), productId: String(row.productId) };
      })
      .filter((row): row is { buyerId: string; productId: string } => row !== null);
    const purchaserKeys = await findPurchaserProductKeys(purchasePairs);

    return {
      items: items.map((row) => {
        const product = productById.get(String(row.productId));
        const ownerId = product ? String(product.sellerId) : '';
        const totals = totalsByProduct.get(String(row.productId)) ?? { likes: 0, unlikes: 0 };
        const reviewerIsOwner = String(row.userId) === ownerId;
        const verifiedPurchase =
          !reviewerIsOwner && purchaserKeys.has(purchaseKey(String(row.userId), String(row.productId)));
        return {
          id: String(row._id),
          productId: String(row.productId),
          productName: product?.title || '—',
          ownerName: ownerById.get(ownerId) || '—',
          storeName: storeByOwnerId.get(ownerId) || '—',
          reviewerName: reviewerById.get(String(row.userId)) || '—',
          reviewerId: String(row.userId),
          reviewerIsOwner,
          reviewerVerifiedPurchase: verifiedPurchase,
          reaction: row.reaction ?? null,
          likeCount: totals.likes,
          unlikeCount: totals.unlikes,
          comments: (row.comments ?? []).map((comment) => ({
            id: String(comment._id),
            body: comment.body,
            isOwner: reviewerIsOwner,
            verifiedPurchase,
            createdAt: comment.createdAt,
            updatedAt: comment.updatedAt,
          })),
          updatedAt: row.updatedAt,
        };
      }),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  private async hasPurchased(userId: string, productId: string): Promise<boolean> {
    const order = await OrderModel.exists({
      buyerId: new Types.ObjectId(userId),
      paymentStatus: 'succeeded',
      status: { $ne: 'cancelled' },
      'items.productId': new Types.ObjectId(productId),
    });
    return Boolean(order);
  }
}
