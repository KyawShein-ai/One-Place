import type { Request, Response } from 'express';
import type { BuyerProductReportReason } from './report.schemas';
import { ReportService } from './report.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class ReportController {
  constructor(private readonly reportService: ReportService) {}

  createProductReport = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }

    const productId = String(req.params.productId);
    const body = req.body as { reason: BuyerProductReportReason; details?: string };
    const data = await this.reportService.createProductReport(
      userId,
      productId,
      body.reason,
      body.details,
    );
    res.status(200).json({ success: true, data });
  };
}
