import type { Request, Response } from 'express';
import { NotificationService, notificationSettingsDto } from './notification.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  registerToken = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as {
      token: string;
      platform?: string;
      deviceId?: string;
      appVersion?: string;
    };
    await this.notificationService.registerToken({
      userId,
      token: body.token,
      platform: body.platform,
      deviceId: body.deviceId,
      appVersion: body.appVersion,
    });
    res.status(200).json({ success: true, message: 'Device token registered.' });
  };

  unregisterToken = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as { token: string };
    await this.notificationService.unregisterToken(userId, body.token);
    res.status(200).json({ success: true, message: 'Device token removed.' });
  };

  settings = async (_req: Request, res: Response): Promise<void> => {
    res.status(200).json({ success: true, data: notificationSettingsDto() });
  };

  listReceipts = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const limit = req.query.limit ? Number(req.query.limit) : 30;
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    const page = await this.notificationService.listInbox(userId, { limit, cursor });
    res.status(200).json({
      success: true,
      data: page,
    });
  };

  markRead = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const item = await this.notificationService.markRead(userId, String(req.params.id));
    res.status(200).json({ success: true, data: item });
  };

  markAllRead = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const result = await this.notificationService.markAllRead(userId);
    res.status(200).json({ success: true, data: result });
  };
}
