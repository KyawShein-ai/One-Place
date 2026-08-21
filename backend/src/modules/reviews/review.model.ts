import mongoose, { Schema, Types } from 'mongoose';

export type ReviewReaction = 'like' | 'unlike';

export interface ReviewComment {
  _id: Types.ObjectId;
  body: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewDocument extends mongoose.Document {
  productId: Types.ObjectId;
  userId: Types.ObjectId;
  reaction?: ReviewReaction;
  comments: ReviewComment[];
  createdAt: Date;
  updatedAt: Date;
}

const commentSchema = new Schema<ReviewComment>(
  {
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 1000 },
  },
  { timestamps: true },
);

const reviewSchema = new Schema<ReviewDocument>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reaction: { type: String, enum: ['like', 'unlike'] },
    comments: { type: [commentSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

reviewSchema.index({ productId: 1, userId: 1 }, { unique: true, name: 'review_one_per_user_product' });
reviewSchema.index({ productId: 1, reaction: 1 });

export const ReviewModel = mongoose.model<ReviewDocument>('Review', reviewSchema);
