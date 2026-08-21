import { logger } from '../../config/logger';
import { AuditLogRepository } from './audit-log.repository';
import type { AuditAction, AuditStatus } from './audit-log.model';

export interface AuditContext {
  userId?: string;
  device: string;
  ipAddress: string;
}

export class AuditLogService {
  constructor(private readonly auditLogRepository: AuditLogRepository) {}

  async record(action: AuditAction, status: AuditStatus, context: AuditContext): Promise<void> {
    try {
      await this.auditLogRepository.create({
        userId: context.userId,
        device: context.device,
        ipAddress: context.ipAddress,
        action,
        status,
      });
    } catch (error) {
      logger.error('Audit log write failed', {
        action,
        status,
        message: error instanceof Error ? error.message : 'Unknown audit log error',
      });
    }
  }
}
