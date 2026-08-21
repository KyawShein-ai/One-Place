import { Types } from 'mongoose';
import { ReportModel, type ReportDocument } from './report.model';
import type { BuyerProductReportReason } from './report.schemas';

export class ReportRepository {
  async create(input: {
    reporterId: string;
    targetType: 'product';
    targetId: string;
    reason: BuyerProductReportReason;
    details?: string;
  }): Promise<ReportDocument> {
    return ReportModel.create({
      reporterId: new Types.ObjectId(input.reporterId),
      targetType: input.targetType,
      targetId: new Types.ObjectId(input.targetId),
      reason: input.reason,
      details: input.details,
      status: 'open',
    });
  }
}
