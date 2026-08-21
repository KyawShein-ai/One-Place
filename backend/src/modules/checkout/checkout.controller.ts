import type { Request, Response } from 'express';
import { CheckoutService } from './checkout.service';
import type { DeliverySnapshot } from './checkout.model';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class CheckoutController {
  constructor(private readonly checkoutService: CheckoutService) {}

  buyNow = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as {
      productId: string;
      quantity: number;
      delivery: DeliverySnapshot;
      idempotencyKey?: string;
      selectedOptions?: unknown;
    };
    const data = await this.checkoutService.createBuyNow(
      userId,
      body.productId,
      body.quantity,
      body.delivery,
      body.idempotencyKey,
      body.selectedOptions,
    );
    res.status(201).json({ success: true, data });
  };

  fromCart = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as { delivery: DeliverySnapshot; idempotencyKey?: string };
    const data = await this.checkoutService.createFromCart(
      userId,
      body.delivery,
      body.idempotencyKey,
    );
    res.status(201).json({ success: true, data });
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.checkoutService.getCheckout(userId, String(req.params.checkoutId));
    res.status(200).json({ success: true, data });
  };
}
