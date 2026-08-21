import type { Request, Response } from 'express';
import type { PaymentProcessInput, PaymentProviderMethod } from '../payments/providers/payment-provider';
import { FlashDropService } from './flash-drop.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class FlashDropController {
  constructor(private readonly service = new FlashDropService()) {}

  listPackages = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.service.listPackages();
    res.status(200).json({ success: true, data });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const body = req.body as { productId: string; packageId: string; discountPercent: number };
    const data = await this.service.create(userId, body.productId, body.packageId, body.discountPercent);
    res.status(201).json({ success: true, data });
  };

  listMine = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const q = req.query as Record<string, string | undefined>;
    const page = q.page ? Math.max(1, Number(q.page) || 1) : 1;
    const limit = Math.min(Math.max(1, q.limit ? Number(q.limit) || 20 : 20), 50);
    const data = await this.service.listMine(userId, page, limit);
    res.status(200).json({ success: true, data });
  };

  getMine = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const data = await this.service.getMine(userId, String(req.params.id));
    res.status(200).json({ success: true, data });
  };

  receipt = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const data = await this.service.getReceipt(userId, String(req.params.id));
    res.status(200).json({ success: true, data });
  };

  cancel = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const data = await this.service.cancel(userId, String(req.params.id));
    res.status(200).json({ success: true, data });
  };

  initPayment = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const body = req.body as { method: PaymentProviderMethod; idempotencyKey: string };
    const data = await this.service.initializePayment(
      userId,
      String(req.params.id),
      body.method,
      body.idempotencyKey,
    );
    res.status(200).json({ success: true, data });
  };

  processPayment = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const body = req.body as { paymentId: string } & PaymentProcessInput;
    const { paymentId, ...input } = body;
    const data = await this.service.processPayment(userId, paymentId, input as PaymentProcessInput);
    res.status(200).json({ success: true, data });
  };

  activeFeed = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as { limit?: number };
    const data = await this.service.listActiveForFeed(q.limit ?? 20);
    res.status(200).json({ success: true, data });
  };
}
