import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { normalizeAvatarUrl } from '../../common/utils/default-avatar';
import { resolveRefId } from '../../common/utils/resolve-ref-id';
import { ProductModel } from '../products/product.model';
import { ProductRepository } from '../products/product.repository';
import { OrderRepository } from '../orders/order.repository';
import { UserModel } from '../users/user.model';
import type { ConversationDocument, MessageDocument } from './chat.model';
import { ChatRepository } from './chat.repository';

export interface ChatUserPublicDto {
  id: string;
  fullName: string;
  profileImageUrl?: string;
  role: string;
  isVerifiedSeller: boolean;
}

export interface ChatProductContextDto {
  id: string;
  title: string;
  image?: string;
}

export interface ConversationDto {
  id: string;
  buyerId: string;
  sellerId: string;
  productId?: string;
  orderId?: string;
  buyer?: ChatUserPublicDto;
  seller?: ChatUserPublicDto;
  product?: ChatProductContextDto;
  lastMessageAt?: string;
  lastMessagePreview?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  type: 'text' | 'image';
  text?: string;
  imagePath?: string;
  imagePaths?: string[];
  clientMessageId?: string;
  createdAt: string;
}

function mapMessage(doc: MessageDocument): MessageDto {
  const paths =
    Array.isArray(doc.imagePaths) && doc.imagePaths.length > 0
      ? doc.imagePaths
      : doc.imagePath
        ? [doc.imagePath]
        : undefined;
  return {
    id: doc._id.toString(),
    conversationId: doc.conversationId.toString(),
    senderId: doc.senderId.toString(),
    type: doc.type,
    text: doc.text,
    imagePath: paths?.[0] ?? doc.imagePath,
    imagePaths: paths,
    clientMessageId: doc.clientMessageId,
    createdAt: doc.createdAt.toISOString(),
  };
}

function mapUserPublic(user: {
  _id: Types.ObjectId;
  fullName: string;
  profileImageUrl?: string;
  role?: string;
  sellerVerification?: { status?: string };
}): ChatUserPublicDto {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    profileImageUrl: normalizeAvatarUrl(user.profileImageUrl),
    role: user.role ?? 'buyer',
    isVerifiedSeller: user.sellerVerification?.status === 'verified',
  };
}

type MessageEmitter = (conversationId: string, message: MessageDto) => void;

export function assertSafeUploadPath(imagePath: string): void {
  if (!imagePath.startsWith('/uploads/')) {
    throw new AppError('Invalid image path.', 400, 'INVALID_IMAGE_PATH');
  }
  if (imagePath.includes('..') || imagePath.includes('\\')) {
    throw new AppError('Invalid image path.', 400, 'INVALID_IMAGE_PATH');
  }
  // Chat must never reference private identity/document uploads.
  if (imagePath.startsWith('/uploads/private/') || imagePath.startsWith('/uploads/private')) {
    throw new AppError(
      'Private document paths cannot be used in chat messages.',
      400,
      'PRIVATE_PATH_NOT_ALLOWED',
    );
  }
}

export class ChatService {
  private emitMessage: MessageEmitter = () => undefined;

  constructor(
    private readonly chatRepository: ChatRepository,
    private readonly productRepository: ProductRepository,
    private readonly orderRepository: OrderRepository,
  ) {}

  setMessageEmitter(emitter: MessageEmitter): void {
    this.emitMessage = emitter;
  }

  async openConversation(
    userId: string,
    input: { sellerId?: string; productId?: string; orderId?: string },
  ): Promise<ConversationDto> {
    let buyerId = userId;
    let sellerId = input.sellerId;
    let productId = input.productId;
    let orderId = input.orderId;

    if (orderId) {
      const order = await this.orderRepository.findById(orderId);
      if (!order) {
        throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
      }
      if (String(order.buyerId) !== userId && String(order.sellerId) !== userId) {
        throw new AppError('Order not found.', 404, 'ORDER_NOT_FOUND');
      }
      buyerId = String(order.buyerId);
      sellerId = String(order.sellerId);
      productId = order.items[0] ? String(order.items[0].productId) : productId;
      orderId = String(order._id);
    } else if (productId) {
      const product = await this.productRepository.findById(productId);
      if (!product || product.status === 'deleted') {
        throw new AppError('Product not found.', 404, 'PRODUCT_NOT_FOUND');
      }
      sellerId = resolveRefId(product.sellerId, 'PRODUCT_UNAVAILABLE');
      if (sellerId === userId) {
        throw new AppError('Sellers cannot start a chat with themselves.', 400, 'INVALID_CHAT');
      }
      buyerId = userId;
    }

    if (!sellerId) {
      throw new AppError('Seller is required to start a conversation.', 400, 'SELLER_REQUIRED');
    }
    if (sellerId === buyerId) {
      throw new AppError('Invalid conversation participants.', 400, 'INVALID_CHAT');
    }
    if (userId !== buyerId && userId !== sellerId) {
      throw new AppError('Not allowed to open this conversation.', 403, 'FORBIDDEN');
    }

    let conversation = await this.chatRepository.findConversation(buyerId, sellerId, productId);
    if (!conversation) {
      try {
        conversation = await this.chatRepository.createConversation({
          buyerId,
          sellerId,
          productId,
          orderId,
        });
      } catch (error: unknown) {
        const code = (error as { code?: number })?.code;
        if (code === 11000) {
          conversation = await this.chatRepository.findConversation(buyerId, sellerId, productId);
        } else {
          throw error;
        }
      }
    }

    if (!conversation) {
      throw new AppError('Unable to open conversation.', 500, 'CHAT_OPEN_FAILED');
    }

    if (orderId && !conversation.orderId) {
      conversation.orderId = new Types.ObjectId(orderId);
      await this.chatRepository.saveConversation(conversation);
    }

    const [enriched] = await this.enrichConversations([conversation]);
    return enriched;
  }

  async getConversation(userId: string, conversationId: string): Promise<ConversationDto> {
    const conversation = await this.requireMember(userId, conversationId);
    const [enriched] = await this.enrichConversations([conversation]);
    return enriched;
  }

  async listConversations(userId: string, page: number, limit: number) {
    const { items, total } = await this.chatRepository.listConversationsForUser(
      userId,
      page,
      limit,
    );
    const enriched = await this.enrichConversations(items);
    return {
      items: enriched,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit) || 0,
    };
  }

  async listMessages(
    userId: string,
    conversationId: string,
    options: { before?: string; limit: number },
  ) {
    await this.requireMember(userId, conversationId);
    const before = options.before ? new Date(options.before) : undefined;
    if (before && Number.isNaN(before.getTime())) {
      throw new AppError('Invalid before cursor.', 400, 'INVALID_CURSOR');
    }
    const messages = await this.chatRepository.listMessages(conversationId, {
      before,
      limit: options.limit,
    });
    return {
      items: messages.map(mapMessage).reverse(),
      limit: options.limit,
    };
  }

  async sendTextMessage(
    userId: string,
    conversationId: string,
    text: string,
    clientMessageId?: string,
  ): Promise<MessageDto> {
    await this.requireMember(userId, conversationId);
    return this.persistAndEmit({
      conversationId,
      senderId: userId,
      type: 'text',
      text: text.trim(),
      clientMessageId,
      preview: text.trim().slice(0, 120),
    });
  }

  async sendImageMessage(
    userId: string,
    conversationId: string,
    imagePath: string,
    clientMessageId?: string,
    caption?: string,
  ): Promise<MessageDto> {
    await this.requireMember(userId, conversationId);
    assertSafeUploadPath(imagePath);
    return this.persistAndEmit({
      conversationId,
      senderId: userId,
      type: 'image',
      imagePath,
      imagePaths: [imagePath],
      text: caption?.trim() || undefined,
      clientMessageId,
      preview: caption?.trim().slice(0, 120) || '[Image]',
    });
  }

  async sendMediaMessage(
    userId: string,
    conversationId: string,
    input: { text?: string; imagePaths: string[]; clientMessageId?: string },
  ): Promise<MessageDto> {
    await this.requireMember(userId, conversationId);
    const paths = (input.imagePaths ?? []).map((p) => p.trim()).filter(Boolean);
    if (paths.length < 1 || paths.length > 3) {
      throw new AppError('Select between 1 and 3 images.', 400, 'INVALID_IMAGE_COUNT');
    }
    for (const path of paths) {
      assertSafeUploadPath(path);
    }
    const text = input.text?.trim();
    const preview =
      text && text.length > 0
        ? text.slice(0, 120)
        : paths.length === 1
          ? '[Image]'
          : `[${paths.length} images]`;
    return this.persistAndEmit({
      conversationId,
      senderId: userId,
      type: 'image',
      text: text || undefined,
      imagePath: paths[0],
      imagePaths: paths,
      clientMessageId: input.clientMessageId,
      preview,
    });
  }

  async requireMember(userId: string, conversationId: string): Promise<ConversationDocument> {
    const conversation = await this.chatRepository.findConversationById(conversationId);
    if (!conversation) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }
    const isMember = conversation.participantIds.some((id) => String(id) === userId);
    if (!isMember) {
      throw new AppError('Conversation not found.', 404, 'CONVERSATION_NOT_FOUND');
    }
    return conversation;
  }

  private async enrichConversations(
    conversations: ConversationDocument[],
  ): Promise<ConversationDto[]> {
    if (conversations.length === 0) return [];

    const userIds = new Set<string>();
    const productIds = new Set<string>();
    for (const c of conversations) {
      userIds.add(String(c.buyerId));
      userIds.add(String(c.sellerId));
      if (c.productId) productIds.add(String(c.productId));
    }

    const [users, products] = await Promise.all([
      UserModel.find({ _id: { $in: [...userIds].map((id) => new Types.ObjectId(id)) } })
        .select('fullName profileImageUrl role sellerVerification.status')
        .lean()
        .exec(),
      productIds.size === 0
        ? Promise.resolve([])
        : ProductModel.find({
            _id: { $in: [...productIds].map((id) => new Types.ObjectId(id)) },
          })
            .select('title images')
            .lean()
            .exec(),
    ]);

    const userMap = new Map(users.map((u) => [String(u._id), mapUserPublic(u as never)]));
    const productMap = new Map(
      products.map((p) => [
        String(p._id),
        {
          id: String(p._id),
          title: p.title as string,
          image: Array.isArray(p.images) ? (p.images[0] as string | undefined) : undefined,
        } satisfies ChatProductContextDto,
      ]),
    );

    return conversations.map((doc) => ({
      id: doc._id.toString(),
      buyerId: doc.buyerId.toString(),
      sellerId: doc.sellerId.toString(),
      productId: doc.productId ? doc.productId.toString() : undefined,
      orderId: doc.orderId ? doc.orderId.toString() : undefined,
      buyer: userMap.get(String(doc.buyerId)),
      seller: userMap.get(String(doc.sellerId)),
      product: doc.productId ? productMap.get(String(doc.productId)) : undefined,
      lastMessageAt: doc.lastMessageAt?.toISOString(),
      lastMessagePreview: doc.lastMessagePreview,
      createdAt: doc.createdAt.toISOString(),
      updatedAt: doc.updatedAt.toISOString(),
    }));
  }

  private async persistAndEmit(input: {
    conversationId: string;
    senderId: string;
    type: 'text' | 'image';
    text?: string;
    imagePath?: string;
    imagePaths?: string[];
    clientMessageId?: string;
    preview: string;
  }): Promise<MessageDto> {
    if (input.clientMessageId) {
      const existing = await this.chatRepository.findMessageByClientId(
        input.conversationId,
        input.clientMessageId,
      );
      if (existing) {
        return mapMessage(existing);
      }
    }

    let message: MessageDocument;
    try {
      message = await this.chatRepository.createMessage({
        conversationId: input.conversationId,
        senderId: input.senderId,
        type: input.type,
        text: input.text,
        imagePath: input.imagePath,
        imagePaths: input.imagePaths,
        clientMessageId: input.clientMessageId,
      });
    } catch (error: unknown) {
      const code = (error as { code?: number })?.code;
      if (code === 11000 && input.clientMessageId) {
        const existing = await this.chatRepository.findMessageByClientId(
          input.conversationId,
          input.clientMessageId,
        );
        if (existing) {
          return mapMessage(existing);
        }
      }
      throw error;
    }

    const conversation = await this.chatRepository.findConversationById(input.conversationId);
    if (conversation) {
      conversation.lastMessageAt = message.createdAt;
      conversation.lastMessagePreview = input.preview;
      await this.chatRepository.saveConversation(conversation);
    }

    const dto = mapMessage(message);
    this.emitMessage(input.conversationId, dto);
    return dto;
  }
}

export { mapMessage };
