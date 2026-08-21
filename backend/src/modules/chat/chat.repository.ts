import { Types } from 'mongoose';
import type { ConversationDocument, MessageDocument } from './chat.model';
import { ConversationModel, MessageModel } from './chat.model';

export class ChatRepository {
  async findConversationById(id: string): Promise<ConversationDocument | null> {
    if (!Types.ObjectId.isValid(id)) return null;
    return ConversationModel.findById(id).exec();
  }

  async findConversation(
    buyerId: string,
    sellerId: string,
    productId?: string,
  ): Promise<ConversationDocument | null> {
    const filter: Record<string, unknown> = {
      buyerId: new Types.ObjectId(buyerId),
      sellerId: new Types.ObjectId(sellerId),
    };
    if (productId) {
      filter.productId = new Types.ObjectId(productId);
    } else {
      filter.productId = { $exists: false };
    }
    return ConversationModel.findOne(filter).exec();
  }

  async createConversation(data: {
    buyerId: string;
    sellerId: string;
    productId?: string;
    orderId?: string;
  }): Promise<ConversationDocument> {
    return ConversationModel.create({
      buyerId: new Types.ObjectId(data.buyerId),
      sellerId: new Types.ObjectId(data.sellerId),
      productId: data.productId ? new Types.ObjectId(data.productId) : undefined,
      orderId: data.orderId ? new Types.ObjectId(data.orderId) : undefined,
      participantIds: [new Types.ObjectId(data.buyerId), new Types.ObjectId(data.sellerId)],
    });
  }

  async listConversationsForUser(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: ConversationDocument[]; total: number }> {
    const filter = { participantIds: new Types.ObjectId(userId) };
    const [items, total] = await Promise.all([
      ConversationModel.find(filter)
        .sort({ lastMessageAt: -1, updatedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      ConversationModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }

  async saveConversation(doc: ConversationDocument): Promise<ConversationDocument> {
    return doc.save();
  }

  async createMessage(data: {
    conversationId: string;
    senderId: string;
    type: 'text' | 'image';
    text?: string;
    imagePath?: string;
    imagePaths?: string[];
    clientMessageId?: string;
  }): Promise<MessageDocument> {
    return MessageModel.create({
      conversationId: new Types.ObjectId(data.conversationId),
      senderId: new Types.ObjectId(data.senderId),
      type: data.type,
      text: data.text,
      imagePath: data.imagePath,
      imagePaths: data.imagePaths,
      clientMessageId: data.clientMessageId,
    });
  }

  async findMessageByClientId(
    conversationId: string,
    clientMessageId: string,
  ): Promise<MessageDocument | null> {
    return MessageModel.findOne({
      conversationId: new Types.ObjectId(conversationId),
      clientMessageId,
    }).exec();
  }

  async listMessages(
    conversationId: string,
    options: { before?: Date; limit: number },
  ): Promise<MessageDocument[]> {
    const filter: Record<string, unknown> = {
      conversationId: new Types.ObjectId(conversationId),
    };
    if (options.before) {
      filter.createdAt = { $lt: options.before };
    }
    return MessageModel.find(filter)
      .sort({ createdAt: -1 })
      .limit(options.limit)
      .exec();
  }
}
