import mongoose, { Schema, Types } from 'mongoose';
import type { SelectedOption } from '../products/product-options';

export interface CartItem {
  productId: Types.ObjectId;
  quantity: number;
  variantKey: string;
  selectedOptions: SelectedOption[];
  addedAt: Date;
}

export interface CartDocument extends mongoose.Document {
  buyerId: Types.ObjectId;
  items: CartItem[];
  createdAt: Date;
  updatedAt: Date;
}

const cartItemSchema = new Schema<CartItem>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    quantity: { type: Number, required: true, min: 1, max: 99 },
    variantKey: { type: String, trim: true, default: '', maxlength: 500 },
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
    addedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const cartSchema = new Schema<CartDocument>(
  {
    buyerId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    items: { type: [cartItemSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

export const CartModel = mongoose.model<CartDocument>('Cart', cartSchema);
