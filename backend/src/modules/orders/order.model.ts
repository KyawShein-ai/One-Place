import mongoose, { Schema, Types } from 'mongoose';
import type { DeliverySnapshot } from '../checkout/checkout.model';
import type { PaymentMethod, PaymentStatus } from '../payments/payment.model';
import type { SelectedOption } from '../products/product-options';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface OrderLineItem {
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

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  at: Date;
  byUserId?: Types.ObjectId;
  note?: string;
}

export interface OrderDocument extends mongoose.Document {
  orderNumber: string;
  buyerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  items: OrderLineItem[];
  delivery: DeliverySnapshot;
  subtotal: number;
  total: number;
  currency: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId: Types.ObjectId;
  transactionId: string;
  checkoutSessionId: Types.ObjectId;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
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

const lineItemSchema = new Schema<OrderLineItem>(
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

const statusHistorySchema = new Schema<OrderStatusHistoryEntry>(
  {
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'],
      required: true,
    },
    at: { type: Date, required: true },
    byUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    note: { type: String, trim: true, maxlength: 300 },
  },
  { _id: false },
);

const orderSchema = new Schema<OrderDocument>(
  {
    orderNumber: { type: String, required: true, unique: true, index: true },
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    items: { type: [lineItemSchema], required: true },
    delivery: { type: deliverySchema, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    total: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'MMK' },
    paymentMethod: { type: String, enum: ['card', 'mobile'], required: true },
    paymentStatus: {
      type: String,
      enum: ['pending', 'processing', 'succeeded', 'failed', 'cancelled', 'expired'],
      required: true,
    },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment', required: true, index: true },
    transactionId: { type: String, required: true, index: true },
    checkoutSessionId: {
      type: Schema.Types.ObjectId,
      ref: 'CheckoutSession',
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'],
      default: 'confirmed',
      index: true,
    },
    statusHistory: { type: [statusHistorySchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

orderSchema.index({ buyerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, createdAt: -1 });
orderSchema.index({ sellerId: 1, status: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ buyerId: 1, paymentStatus: 1, 'items.productId': 1 });

export const OrderModel = mongoose.model<OrderDocument>('Order', orderSchema);
