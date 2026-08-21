import type { Request, Response } from 'express';
import type { ReviewReaction } from './review.model';
import { ReviewService } from './review.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class ReviewController {
  constructor(private readonly service = new ReviewService()) {}

  listForProduct = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, string | undefined>;
    const data = await this.service.getProductReviews(
      String(req.params.productId),
      req.user?.sub,
      q.page ? Number(q.page) : 1,
      q.limit ? Number(q.limit) : 20,
    );
    res.status(200).json({ success: true, data });
  };

  setReaction = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const body = req.body as { reaction: ReviewReaction | null };
    const data = await this.service.setReaction(userId, String(req.params.productId), body.reaction);
    res.status(200).json({ success: true, data });
  };

  addComment = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const body = req.body as { comment: string };
    const data = await this.service.addComment(userId, String(req.params.productId), body.comment);
    res.status(201).json({ success: true, data });
  };
}
