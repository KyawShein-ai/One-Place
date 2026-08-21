import type { Request, Response } from 'express';
import { WatchService } from './watch.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class WatchController {
  constructor(private readonly watchService: WatchService) {}

  listWatches = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const q = req.query as Record<string, string | undefined>;
    const page = q.page ? Number(q.page) : 1;
    const limit = q.limit ? Number(q.limit) : 20;

    const data = await this.watchService.listWatches(userId, page, limit);
    res.status(200).json({ success: true, data });
  };

  addWatch = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const productId = String(req.params.productId);
    const data = await this.watchService.addWatch(userId, productId);
    res.status(200).json({ success: true, data });
  };

  removeWatch = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const productId = String(req.params.productId);
    await this.watchService.removeWatch(userId, productId);
    res.status(200).json({ success: true, message: 'Watch removed.' });
  };
}
