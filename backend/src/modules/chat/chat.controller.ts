import type { Request, Response } from 'express';
import { ChatService } from './chat.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  open = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.chatService.openConversation(userId, req.body);
    res.status(200).json({ success: true, data });
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const q = req.query as Record<string, string | undefined>;
    const page = q.page ? Number(q.page) : 1;
    const limit = q.limit ? Number(q.limit) : 20;
    const data = await this.chatService.listConversations(userId, page, limit);
    res.status(200).json({ success: true, data });
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.chatService.getConversation(
      userId,
      String(req.params.conversationId),
    );
    res.status(200).json({ success: true, data });
  };

  listMessages = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const q = req.query as Record<string, string | undefined>;
    const data = await this.chatService.listMessages(userId, String(req.params.conversationId), {
      before: q.before,
      limit: q.limit ? Number(q.limit) : 50,
    });
    res.status(200).json({ success: true, data });
  };

  sendText = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as { text: string; clientMessageId?: string };
    const data = await this.chatService.sendTextMessage(
      userId,
      String(req.params.conversationId),
      body.text,
      body.clientMessageId,
    );
    res.status(201).json({ success: true, data });
  };

  sendImage = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as {
      imagePath: string;
      caption?: string;
      clientMessageId?: string;
    };
    const data = await this.chatService.sendImageMessage(
      userId,
      String(req.params.conversationId),
      body.imagePath,
      body.clientMessageId,
      body.caption,
    );
    res.status(201).json({ success: true, data });
  };

  sendMedia = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as {
      text?: string;
      imagePaths: string[];
      clientMessageId?: string;
    };
    const data = await this.chatService.sendMediaMessage(
      userId,
      String(req.params.conversationId),
      body,
    );
    res.status(201).json({ success: true, data });
  };
}
