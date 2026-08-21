import mongoose, { Schema, Types } from 'mongoose';
import type { SelectedOption } from '../products/product-options';

export type CheckoutSource = 'buy_now' | 'cart';
export type CheckoutStatus = 'open' | 'completed' | 'expired' | 'cancelled';

export interface DeliverySnapshot {
  fullName: string;
  phone: string;
  address: string;
  city: string;
  township?: string;
  notes?: string;
}

export interface CheckoutLineItem {
  productId: Types.ObjectId;
  sellerId: Types.ObjectId;
  title: string;
  image?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  variantKey?: string;
  selectedOptions?: SelectedOption[];
}

export interface CheckoutSessionDocument extends mongoose.Document {
  buyerId: Types.ObjectId;
  source: CheckoutSource;
  items: CheckoutLineItem[];
  delivery: DeliverySnapshot;
  sellerId: Types.ObjectId;
  subtotal: number;
  total: number;
  currency: string;
  status: CheckoutStatus;
  expiresAt: Date;
  idempotencyKey?: string;
  paymentId?: Types.ObjectId;
  orderId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const deliverySchema = new Schema<DeliverySnapshot>(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    township: { type: String, trim: true, maxlength: 100 },
    notes: { type: String, trim: true, maxlength: 500 },
  },
  { _id: false },
);

const lineItemSchema = new Schema<CheckoutLineItem>(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    image: { type: String, trim: true },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1, max: 99 },
    lineTotal: { type: Number, required: true, min: 0 },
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
  },
  { _id: false },
);

const checkoutSessionSchema = new Schema<CheckoutSessionDocument>(
  {
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    source: { type: String, enum: ['buy_now', 'cart'], required: true },
    items: { type: [lineItemSchema], required: true },
    delivery: { type: deliverySchema, required: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    subtotal: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'MMK', trim: true },
    status: {
      type: String,
      enum: ['open', 'completed', 'expired', 'cancelled'],
      default: 'open',
      index: true,
    },
    expiresAt: { type: Date, required: true, index: true },
    idempotencyKey: { type: String, trim: true, sparse: true },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment' },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order' },
  },
  { timestamps: true, versionKey: false },
);

checkoutSessionSchema.index({ buyerId: 1, createdAt: -1 });
checkoutSessionSchema.index(
  { buyerId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export const CheckoutSessionModel = mongoose.model<CheckoutSessionDocument>(
  'CheckoutSession',
  checkoutSessionSchema,
);
