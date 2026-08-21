import type { Request, Response } from 'express';
import type { OrderStatus } from './order.model';
import { OrderService } from './order.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class OrderController {
  constructor(private readonly orderService: OrderService) {}

  listMine = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const q = req.query as Record<string, string | undefined>;
    const page = q.page ? Number(q.page) : 1;
    const limit = q.limit ? Number(q.limit) : 20;
    const status = q.status as
      | OrderStatus
      | 'active'
      | 'delivered_history'
      | undefined;
    const data = await this.orderService.listBuyerOrders(userId, page, limit, status);
    res.status(200).json({ success: true, data });
  };

  getMine = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.orderService.getForBuyer(userId, String(req.params.orderId));
    res.status(200).json({ success: true, data });
  };

  receipt = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.orderService.getReceiptForBuyer(userId, String(req.params.orderId));
    res.status(200).json({ success: true, data });
  };

  listSeller = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const q = req.query as Record<string, string | undefined>;
    const page = q.page ? Number(q.page) : 1;
    const limit = q.limit ? Number(q.limit) : 20;
    const data = await this.orderService.listSellerOrders(userId, page, limit);
    res.status(200).json({ success: true, data });
  };

  getSeller = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.orderService.getForSeller(userId, String(req.params.orderId));
    res.status(200).json({ success: true, data });
  };

  updateSellerStatus = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const status = (req.body as { status: OrderStatus }).status;
    const data = await this.orderService.updateSellerStatus(
      userId,
      String(req.params.orderId),
      status,
    );
    res.status(200).json({ success: true, data });
  };

  cancelMine = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.orderService.cancelByBuyer(userId, String(req.params.orderId));
    res.status(200).json({ success: true, data });
  };
}
