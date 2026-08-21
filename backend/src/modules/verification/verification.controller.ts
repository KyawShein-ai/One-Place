import type { Request, Response } from 'express';
import { extractIpAddress, resolveAuditDevice } from '../../common/utils/request-context';
import { VerificationService } from './verification.service';

export class VerificationController {
  constructor(private readonly verificationService: VerificationService) {}

  submitNrc = async (req: Request, res: Response): Promise<void> => {
    const data = await this.verificationService.submitNrc(
      req.user!.sub,
      {
        userId: req.user!.sub,
        ipAddress: extractIpAddress(req),
        device: resolveAuditDevice(req),
      },
      req.body.nrcImagePath,
    );
    res.status(202).json({ success: true, data });
  };

  reviewNrc = async (req: Request, res: Response): Promise<void> => {
    await this.verificationService.reviewNrc(req.body.userId, req.body.approved, req.body.note, {
      userId: req.user!.sub,
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(200).json({ success: true, message: 'NRC verification review completed.' });
  };

  requestSellerVerification = async (req: Request, res: Response): Promise<void> => {
    await this.verificationService.requestSellerVerification(
      req.user!.sub,
      {
        userId: req.user!.sub,
        ipAddress: extractIpAddress(req),
        device: resolveAuditDevice(req),
      },
      req.body,
    );
    res.status(202).json({ success: true, message: 'Seller verification request submitted.' });
  };

  reviewSellerVerification = async (req: Request, res: Response): Promise<void> => {
    await this.verificationService.reviewSellerVerification(req.body.userId, req.body.approved, req.body.note, {
      userId: req.user!.sub,
      ipAddress: extractIpAddress(req),
      device: resolveAuditDevice(req),
    });
    res.status(200).json({ success: true, message: 'Seller verification review completed.' });
  };

  status = async (req: Request, res: Response): Promise<void> => {
    const data = await this.verificationService.getVerificationStatus(req.user!.sub);
    res.status(200).json({ success: true, data });
  };
}
