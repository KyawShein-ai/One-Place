import mongoose, { Schema, Types } from 'mongoose';

export interface ConversationDocument extends mongoose.Document {
  buyerId: Types.ObjectId;
  sellerId: Types.ObjectId;
  productId?: Types.ObjectId;
  orderId?: Types.ObjectId;
  participantIds: Types.ObjectId[];
  lastMessageAt?: Date;
  lastMessagePreview?: string;
  createdAt: Date;
  updatedAt: Date;
}

export type MessageType = 'text' | 'image';

export interface MessageDocument extends mongoose.Document {
  conversationId: Types.ObjectId;
  senderId: Types.ObjectId;
  type: MessageType;
  text?: string;
  imagePath?: string;
  imagePaths?: string[];
  clientMessageId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const conversationSchema = new Schema<ConversationDocument>(
  {
    buyerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sellerId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', index: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', index: true },
    participantIds: {
      type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
      required: true,
      validate: {
        validator: (v: Types.ObjectId[]) => Array.isArray(v) && v.length === 2,
        message: 'Conversation must have exactly two participants.',
      },
    },
    lastMessageAt: { type: Date, index: true },
    lastMessagePreview: { type: String, trim: true, maxlength: 200 },
  },
  { timestamps: true, versionKey: false },
);

conversationSchema.index({ participantIds: 1, updatedAt: -1 });
conversationSchema.index({ buyerId: 1, sellerId: 1, productId: 1 }, { unique: true });

const messageSchema = new Schema<MessageDocument>(
  {
    conversationId: {
      type: Schema.Types.ObjectId,
      ref: 'Conversation',
      required: true,
      index: true,
    },
    senderId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['text', 'image'], required: true },
    text: { type: String, trim: true, maxlength: 2000 },
    imagePath: { type: String, trim: true, maxlength: 500 },
    imagePaths: [{ type: String, trim: true, maxlength: 500 }],
    clientMessageId: { type: String, trim: true, maxlength: 80 },
  },
  { timestamps: true, versionKey: false },
);

messageSchema.index({ conversationId: 1, createdAt: -1 });
messageSchema.index(
  { conversationId: 1, clientMessageId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageId: { $type: 'string' } },
  },
);

export const ConversationModel = mongoose.model<ConversationDocument>(
  'Conversation',
  conversationSchema,
);
export const MessageModel = mongoose.model<MessageDocument>('Message', messageSchema);
