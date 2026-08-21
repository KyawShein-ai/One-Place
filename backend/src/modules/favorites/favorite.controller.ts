import type { Request, Response } from 'express';
import { FavoriteService } from './favorite.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class FavoriteController {
  constructor(private readonly favoriteService: FavoriteService) {}

  listFavorites = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const q = req.query as Record<string, string | undefined>;
    const page = q.page ? Number(q.page) : 1;
    const limit = q.limit ? Number(q.limit) : 20;

    const data = await this.favoriteService.listFavorites(userId, page, limit);
    res.status(200).json({ success: true, data });
  };

  addFavorite = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const productId = String(req.params.productId);
    const data = await this.favoriteService.addFavorite(userId, productId);
    res.status(200).json({ success: true, data });
  };

  removeFavorite = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const productId = String(req.params.productId);
    await this.favoriteService.removeFavorite(userId, productId);
    res.status(200).json({ success: true, message: 'Favorite removed.' });
  };
}
