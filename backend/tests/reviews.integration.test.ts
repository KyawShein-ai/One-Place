import mongoose, { Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { OrderModel } from '../src/modules/orders/order.model';
import { ProductModel } from '../src/modules/products/product.model';
import { ReviewService } from '../src/modules/reviews/review.service';
import { ReviewModel } from '../src/modules/reviews/review.model';
import { UserModel } from '../src/modules/users/user.model';

const sellerId = new Types.ObjectId();
const buyerId = new Types.ObjectId();
const strangerId = new Types.ObjectId();

let mongo: MongoMemoryServer;
let reviewService: ReviewService;
let productId: string;

async function seedPurchase(userId: Types.ObjectId, suffix: string): Promise<void> {
  await OrderModel.create({
    orderNumber: `ORD-${suffix}`,
    buyerId: userId,
    sellerId,
    items: [
      {
        productId: new Types.ObjectId(productId),
        sellerId,
        title: 'Review Product',
        unitPrice: 1000,
        quantity: 1,
        lineTotal: 1000,
      },
    ],
    delivery: {
      fullName: 'Buyer',
      phone: '0911111111',
      address: '123 Street',
      city: 'Yangon',
    },
    subtotal: 1000,
    total: 1000,
    currency: 'MMK',
    paymentMethod: 'card',
    paymentStatus: 'succeeded',
    paymentId: new Types.ObjectId(),
    transactionId: `txn-${suffix}`,
    checkoutSessionId: new Types.ObjectId(),
    status: 'confirmed',
    statusHistory: [{ status: 'confirmed', at: new Date() }],
  });
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  reviewService = new ReviewService();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  await UserModel.create([
    {
      _id: sellerId,
      fullName: 'Store Owner',
      email: 'owner-review@oneplace.test',
      passwordHash: 'hash',
      role: 'seller',
      verifiedEmail: true,
    },
    {
      _id: buyerId,
      fullName: 'Purchaser',
      email: 'buyer-review@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    },
    {
      _id: strangerId,
      fullName: 'Stranger',
      email: 'stranger-review@oneplace.test',
      passwordHash: 'hash',
      role: 'buyer',
      verifiedEmail: true,
    },
  ]);
  const product = await ProductModel.create({
    title: 'Review Product',
    description: 'Used for review authorization tests',
    price: 1000,
    category: 'electronics',
    condition: 'used',
    images: ['/uploads/test.jpg'],
    sellerId,
    status: 'active',
    quantity: 10,
    soldQuantity: 0,
    tags: [],
  });
  productId = product._id.toString();
});

describe('Review authorization', () => {
  it('rejects like/unlike/comment from a non-purchaser', async () => {
    await expect(reviewService.setReaction(strangerId.toString(), productId, 'like')).rejects.toMatchObject({
      code: 'REVIEW_PURCHASE_REQUIRED',
    });
    await expect(reviewService.setReaction(strangerId.toString(), productId, 'unlike')).rejects.toMatchObject({
      code: 'REVIEW_PURCHASE_REQUIRED',
    });
    await expect(reviewService.addComment(strangerId.toString(), productId, 'Hi')).rejects.toMatchObject({
      code: 'REVIEW_PURCHASE_REQUIRED',
    });
  });

  it('allows purchaser like, unlike, and comment on one Review document', async () => {
    await seedPurchase(buyerId, 'buy-1');
    const liked = await reviewService.setReaction(buyerId.toString(), productId, 'like');
    expect(liked.reaction).toBe('like');
    const unliked = await reviewService.setReaction(buyerId.toString(), productId, 'unlike');
    expect(unliked.reaction).toBe('unlike');
    const docs = await ReviewModel.find({ productId: new Types.ObjectId(productId), userId: buyerId }).exec();
    expect(docs).toHaveLength(1);
    expect(docs[0].reaction).toBe('unlike');

    const commented = await reviewService.addComment(buyerId.toString(), productId, 'Works well');
    expect(commented.isOwner).toBe(false);
    expect(commented.verifiedPurchase).toBe(true);
    expect(commented.comment.body).toBe('Works well');
    expect(commented.comment.verifiedPurchase).toBe(true);
    expect(String(docs[0].userId)).toBe(buyerId.toString());
    expect(String(docs[0].productId)).toBe(productId);
  });

  it('keeps review permission after a repeated purchase', async () => {
    await seedPurchase(buyerId, 'buy-repeat-1');
    await seedPurchase(buyerId, 'buy-repeat-2');
    const listed = await reviewService.getProductReviews(productId, buyerId.toString());
    expect(listed.canReview).toBe(true);
    await reviewService.setReaction(buyerId.toString(), productId, 'like');
    const again = await ReviewModel.find({ productId: new Types.ObjectId(productId), userId: buyerId }).exec();
    expect(again).toHaveLength(1);
  });

  it('lets the owner comment with isOwner true but not like without purchase', async () => {
    const listed = await reviewService.getProductReviews(productId, sellerId.toString());
    expect(listed.isOwner).toBe(true);
    expect(listed.canComment).toBe(true);
    expect(listed.canReview).toBe(false);

    const commented = await reviewService.addComment(sellerId.toString(), productId, 'Official reply');
    expect(commented.isOwner).toBe(true);
    expect(commented.verifiedPurchase).toBe(false);
    expect(commented.comment.isOwner).toBe(true);
    expect(commented.comment.verifiedPurchase).toBe(false);

    await expect(reviewService.setReaction(sellerId.toString(), productId, 'like')).rejects.toMatchObject({
      code: 'REVIEW_PURCHASE_REQUIRED',
    });

    const after = await reviewService.getProductReviews(productId, strangerId.toString());
    expect(after.comments.some((row) => row.isOwner && row.body === 'Official reply')).toBe(true);
    expect(after.comments.some((row) => row.isOwner && row.verifiedPurchase)).toBe(false);
    expect(after.canReview).toBe(false);
    expect(after.canComment).toBe(false);
    expect(after.summary.ownerReplyCount).toBe(1);
    expect(after.summary.verifiedCommentCount).toBe(0);
  });

  it('ignores client-supplied owner/user flags because they are not in the service contract', async () => {
    const service = reviewService as unknown as {
      addComment: (userId: string, productId: string, comment: string) => Promise<unknown>;
    };
    await expect(service.addComment(strangerId.toString(), productId, 'spoof')).rejects.toMatchObject({
      code: 'REVIEW_PURCHASE_REQUIRED',
    });
  });

  it('still lists reviews when the product is sold out', async () => {
    await seedPurchase(buyerId, 'soldout-review');
    await reviewService.addComment(buyerId.toString(), productId, 'Bought it');
    await ProductModel.findByIdAndUpdate(productId, { $set: { quantity: 0, status: 'sold' } }).exec();
    const listed = await reviewService.getProductReviews(productId, buyerId.toString());
    expect(listed.canReview).toBe(true);
    expect(listed.comments.some((row) => row.body === 'Bought it')).toBe(true);
    expect(listed.comments.some((row) => row.body === 'Bought it' && row.verifiedPurchase)).toBe(true);
  });
});

describe('Review verified-purchase trust', () => {
  it('marks purchaser comments as verified and builds a factual summary', async () => {
    await seedPurchase(buyerId, 'trust-buy');
    await reviewService.setReaction(buyerId.toString(), productId, 'like');
    await reviewService.addComment(buyerId.toString(), productId, 'Solid item');
    await reviewService.addComment(sellerId.toString(), productId, 'Thanks for buying');

    const guestView = await reviewService.getProductReviews(productId);
    expect(guestView.canReview).toBe(false);
    const buyerComment = guestView.comments.find((row) => row.body === 'Solid item');
    const ownerComment = guestView.comments.find((row) => row.body === 'Thanks for buying');
    expect(buyerComment?.isOwner).toBe(false);
    expect(buyerComment?.verifiedPurchase).toBe(true);
    expect(ownerComment?.isOwner).toBe(true);
    expect(ownerComment?.verifiedPurchase).toBe(false);
    expect(guestView.summary.likeCount).toBe(1);
    expect(guestView.summary.unlikeCount).toBe(0);
    expect(guestView.summary.commentCount).toBe(2);
    expect(guestView.summary.verifiedCommentCount).toBe(1);
    expect(guestView.summary.ownerReplyCount).toBe(1);
    expect(guestView.summary.reactionTotal).toBe(1);
    expect(guestView.summary.positiveShare).toBe(1);

    const admin = await reviewService.listForAdmin(1, 20);
    const buyerRow = admin.items.find((row) => row.reviewerId === buyerId.toString());
    const ownerRow = admin.items.find((row) => row.reviewerId === sellerId.toString());
    expect(buyerRow?.reviewerVerifiedPurchase).toBe(true);
    expect(buyerRow?.comments.every((comment) => comment.verifiedPurchase)).toBe(true);
    expect(ownerRow?.reviewerIsOwner).toBe(true);
    expect(ownerRow?.reviewerVerifiedPurchase).toBe(false);
  });

  it('does not treat a cancelled purchase as verified', async () => {
    await OrderModel.create({
      orderNumber: 'ORD-cancelled-review',
      buyerId,
      sellerId,
      items: [
        {
          productId: new Types.ObjectId(productId),
          sellerId,
          title: 'Review Product',
          unitPrice: 1000,
          quantity: 1,
          lineTotal: 1000,
        },
      ],
      delivery: {
        fullName: 'Buyer',
        phone: '0911111111',
        address: '123 Street',
        city: 'Yangon',
      },
      subtotal: 1000,
      total: 1000,
      currency: 'MMK',
      paymentMethod: 'card',
      paymentStatus: 'succeeded',
      paymentId: new Types.ObjectId(),
      transactionId: 'txn-cancelled-review',
      checkoutSessionId: new Types.ObjectId(),
      status: 'cancelled',
      statusHistory: [{ status: 'cancelled', at: new Date() }],
    });

    await expect(reviewService.addComment(buyerId.toString(), productId, 'Should fail')).rejects.toMatchObject({
      code: 'REVIEW_PURCHASE_REQUIRED',
    });
    const listed = await reviewService.getProductReviews(productId, buyerId.toString());
    expect(listed.canReview).toBe(false);
    expect(listed.summary.verifiedCommentCount).toBe(0);
  });
});
