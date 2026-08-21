import type { Request, Response } from 'express';
import type { PaymentProviderMethod } from '../payments/providers/payment-provider';
import type { PaymentProcessInput } from '../payments/providers/payment-provider';
import { SubscriptionService } from './subscription.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class SubscriptionController {
  constructor(private readonly service = new SubscriptionService()) {}

  listPlans = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.service.listPlans();
    res.status(200).json({ success: true, data });
  };

  start = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const planId = String((req.body as { planId: string }).planId);
    const data = await this.service.startCheckout(userId, planId);
    res.status(200).json({ success: true, data });
  };

  listMine = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const q = req.query as Record<string, string | undefined>;
    const data = await this.service.listMine(
      userId,
      q.page ? Number(q.page) : 1,
      q.limit ? Number(q.limit) : 20,
    );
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
    const body = req.body as {
      method: PaymentProviderMethod;
      idempotencyKey: string;
    };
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
}
