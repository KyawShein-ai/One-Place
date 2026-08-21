import type { Request, Response } from 'express';
import type { ProfitRangeKey } from './profit.range';
import { ProfitService } from './profit.service';

export class ProfitController {
  constructor(private readonly profitService: ProfitService) {}

  getSummary = async (req: Request, res: Response): Promise<void> => {
    const sellerId = req.user?.sub;
    if (!sellerId) {
      res.status(401).json({
        success: false,
        error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
      });
      return;
    }

    const range = (req.query as { range?: ProfitRangeKey }).range ?? 'thisMonth';
    const data = await this.profitService.getSummary(sellerId, range);
    res.status(200).json({ success: true, data });
  };
}
