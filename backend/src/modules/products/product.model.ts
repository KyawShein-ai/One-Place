import mongoose, { Schema, Types } from 'mongoose';
import type { ProductOptionGroup } from './product-options';
import type { ProductVariant } from './product-variants';

export type ProductCondition = 'new' | 'like_new' | 'used';
export type ProductStatus = 'active' | 'sold' | 'paused' | 'deleted';
export type { ProductOptionGroup, ProductVariant };

export interface ProductDocument extends mongoose.Document {
  title: string;
  description: string;
  price: number;
  category: string;
  condition: ProductCondition;
  images: string[];
  sellerId: Types.ObjectId;
  location?: {
    type: 'Point';
    coordinates: [number, number]; // [longitude, latitude]
  };
  address?: string;
  city?: string;
  status: ProductStatus;
  /** Remaining stock. Source of truth for purchase availability. */
  quantity: number;
  /** Cumulative units sold. Not seller-editable. */
  soldQuantity: number;
  /** Seller-defined option groups. Empty means no variant selection. */
  optionGroups: ProductOptionGroup[];
  /** Embedded stock identity per option combination. Empty means legacy single SKU. */
  variants: ProductVariant[];
  viewCount: number;
  favoritesCount: number;
  tags: string[];
  createdAt: Date;
  updatedAt: Date;
}

const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true },
  },
  { _id: false },
);

const productSchema = new Schema<ProductDocument>(
  {
    title: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
    description: { type: String, required: true, trim: true, minlength: 10, maxlength: 3000 },
    price: { type: Number, required: true, min: 0 },
    category: { type: String, required: true, trim: true, lowercase: true },
    condition: { type: String, enum: ['new', 'like_new', 'used'], required: true },
    images: [{ type: String, trim: true }],
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    location: { type: pointSchema, required: false },
    address: { type: String, trim: true, maxlength: 300 },
    city: { type: String, trim: true, maxlength: 100, index: true },
    status: { type: String, enum: ['active', 'sold', 'paused', 'deleted'], default: 'active', index: true },
    quantity: { type: Number, required: true, min: 0, max: 9999, default: 1 },
    soldQuantity: { type: Number, required: true, min: 0, default: 0 },
    optionGroups: {
      type: [
        new Schema(
          {
            name: { type: String, required: true, trim: true, maxlength: 40 },
            values: [{ type: String, trim: true, maxlength: 80 }],
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    variants: {
      type: [
        new Schema(
          {
            variantKey: { type: String, required: true, trim: true, maxlength: 500 },
            selectedOptions: {
              type: [
                new Schema(
                  {
                    name: { type: String, required: true, trim: true, maxlength: 40 },
                    value: { type: String, required: true, trim: true, maxlength: 80 },
                  },
                  { _id: false },
                ),
              ],
              default: [],
            },
            quantity: { type: Number, required: true, min: 0, max: 9999, default: 0 },
            soldQuantity: { type: Number, required: true, min: 0, default: 0 },
            retired: { type: Boolean, default: false },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    viewCount: { type: Number, default: 0, min: 0 },
    favoritesCount: { type: Number, default: 0, min: 0 },
    tags: [{ type: String, trim: true, lowercase: true }],
  },
  { timestamps: true, versionKey: false },
);

// Geospatial index — sparse so products without location are excluded
productSchema.index({ location: '2dsphere' }, { sparse: true });
// Text search with weighted fields
productSchema.index(
  { title: 'text', description: 'text', tags: 'text' },
  { weights: { title: 10, tags: 5, description: 1 }, name: 'product_text_search' },
);
// Compound indexes for common filter patterns
productSchema.index({ status: 1, createdAt: -1 });
productSchema.index({ category: 1, status: 1, createdAt: -1 });
productSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
productSchema.index({ status: 1, price: 1 });
productSchema.index({ status: 1, city: 1 });

export const ProductModel = mongoose.model<ProductDocument>('Product', productSchema);
