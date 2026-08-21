import { Router } from 'express';
import { authenticate, requireActiveAccount, requireVerifiedEmail } from '../../common/middlewares/auth';
import { validate } from '../../common/middlewares/validate';
import { OrderRepository } from '../orders/order.repository';
import { ProductRepository } from '../products/product.repository';
import { ChatController } from './chat.controller';
import { ChatRepository } from './chat.repository';
import {
  conversationIdParamSchema,
  listConversationsSchema,
  listMessagesSchema,
  openConversationSchema,
  sendImageMessageSchema,
  sendMediaMessageSchema,
  sendTextMessageSchema,
} from './chat.schemas';
import { ChatService } from './chat.service';

const chatRepository = new ChatRepository();
const productRepository = new ProductRepository();
const orderRepository = new OrderRepository();
export const chatService = new ChatService(chatRepository, productRepository, orderRepository);
const chatController = new ChatController(chatService);

export const chatRouter = Router();
const guard = [authenticate, requireActiveAccount, requireVerifiedEmail] as const;

chatRouter.post('/conversations', ...guard, validate(openConversationSchema), chatController.open);
chatRouter.get('/conversations', ...guard, validate(listConversationsSchema), chatController.list);
chatRouter.get(
  '/conversations/:conversationId',
  ...guard,
  validate(conversationIdParamSchema),
  chatController.get,
);
chatRouter.get(
  '/conversations/:conversationId/messages',
  ...guard,
  validate(listMessagesSchema),
  chatController.listMessages,
);
chatRouter.post(
  '/conversations/:conversationId/messages',
  ...guard,
  validate(sendTextMessageSchema),
  chatController.sendText,
);
chatRouter.post(
  '/conversations/:conversationId/messages/image',
  ...guard,
  validate(sendImageMessageSchema),
  chatController.sendImage,
);
chatRouter.post(
  '/conversations/:conversationId/messages/media',
  ...guard,
  validate(sendMediaMessageSchema),
  chatController.sendMedia,
);
