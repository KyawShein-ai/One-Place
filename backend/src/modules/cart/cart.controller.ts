import type { Request, Response } from 'express';
import { CartService } from './cart.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class CartController {
  constructor(private readonly cartService: CartService) {}

  getCart = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.cartService.getCart(userId);
    res.status(200).json({ success: true, data });
  };

  addItem = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const { productId, quantity, selectedOptions } = req.body as {
      productId: string;
      quantity: number;
      selectedOptions?: unknown;
    };
    const data = await this.cartService.addItem(userId, productId, quantity, selectedOptions);
    res.status(200).json({ success: true, data });
  };

  updateItem = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const productId = String(req.params.productId);
    const body = req.body as { quantity: number; variantKey?: string };
    const query = req.query as { variantKey?: string };
    const data = await this.cartService.updateQuantity(
      userId,
      productId,
      body.quantity,
      body.variantKey ?? query.variantKey,
    );
    res.status(200).json({ success: true, data });
  };

  removeItem = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const productId = String(req.params.productId);
    const query = req.query as { variantKey?: string };
    const data = await this.cartService.removeItem(userId, productId, query.variantKey);
    res.status(200).json({ success: true, data });
  };

  clear = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.cartService.clear(userId);
    res.status(200).json({ success: true, data });
  };
}
