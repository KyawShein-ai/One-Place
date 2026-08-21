import { Types } from 'mongoose';
import { AuditLogModel, type AuditAction, type AuditStatus } from './audit-log.model';

interface CreateAuditLogInput {
  userId?: string;
  device: string;
  ipAddress: string;
  action: AuditAction;
  status: AuditStatus;
}

export class AuditLogRepository {
  async create(input: CreateAuditLogInput): Promise<void> {
    await AuditLogModel.create({
      timestamp: new Date(),
      userId: input.userId ? new Types.ObjectId(input.userId) : undefined,
      device: input.device,
      ipAddress: input.ipAddress,
      action: input.action,
      status: input.status,
    });
  }
}
