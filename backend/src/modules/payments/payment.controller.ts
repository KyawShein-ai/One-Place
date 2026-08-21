import type { Request, Response } from 'express';
import type { PaymentProcessInput } from './providers/payment-provider';
import { PaymentService } from './payment.service';
import type { PaymentMethod } from './payment.model';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  initialize = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as {
      checkoutSessionId: string;
      method: PaymentMethod;
      idempotencyKey: string;
    };
    const data = await this.paymentService.initialize(
      userId,
      body.checkoutSessionId,
      body.method,
      body.idempotencyKey,
    );
    res.status(201).json({ success: true, data });
  };

  process = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const input = req.body as PaymentProcessInput;
    const data = await this.paymentService.process(userId, String(req.params.paymentId), input);
    const status = data.payment.status === 'succeeded' ? 200 : 200;
    res.status(status).json({ success: true, data });
  };

  cancel = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.paymentService.cancel(userId, String(req.params.paymentId));
    res.status(200).json({ success: true, data });
  };

  status = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.paymentService.getStatus(userId, String(req.params.paymentId));
    res.status(200).json({ success: true, data });
  };

  receipt = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.paymentService.getReceipt(userId, String(req.params.paymentId));
    res.status(200).json({ success: true, data });
  };
}
