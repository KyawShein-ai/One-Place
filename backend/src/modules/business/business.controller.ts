import type { Request, Response } from 'express';
import { BusinessService } from './business.service';
import { DocumentsService } from '../documents/documents.service';
import type { BusinessVerificationStatus } from './business-profile.model';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class BusinessController {
  constructor(
    private readonly service = new BusinessService(),
    private readonly documents = new DocumentsService(),
  ) {}

  getMine = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const data = await this.service.getMine(userId);
    res.status(200).json({ success: true, data });
  };

  upsert = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const data = await this.service.upsertDraft(userId, req.body);
    res.status(200).json({ success: true, data });
  };

  submit = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) return unauthorized(res);
    const data = await this.service.submit(userId);
    res.status(200).json({ success: true, data });
  };

  adminList = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, string | undefined>;
    const data = await this.service.listForAdmin(
      q.status as BusinessVerificationStatus | undefined,
      q.page ? Number(q.page) : 1,
      q.limit ? Number(q.limit) : 20,
    );
    res.status(200).json({ success: true, data });
  };

  adminReview = async (req: Request, res: Response): Promise<void> => {
    const adminId = req.user?.sub;
    if (!adminId) return unauthorized(res);
    const body = req.body as { decision: 'approved' | 'rejected'; note?: string };
    const data = await this.service.review(
      adminId,
      String(req.params.id),
      body.decision,
      body.note,
    );
    res.status(200).json({ success: true, data });
  };

  listStores = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, string | number | undefined>;
    const data = await this.service.listPublicStores({
      page: q.page !== undefined ? Number(q.page) : 1,
      limit: q.limit !== undefined ? Number(q.limit) : 20,
      category: typeof q.category === 'string' ? q.category : undefined,
      city: typeof q.city === 'string' ? q.city : undefined,
      verifiedOnly: q.verified === 'true',
    });
    res.status(200).json({ success: true, data });
  };

  getStorePhoto = async (req: Request, res: Response): Promise<void> => {
    const photo = await this.service.resolvePublicStorePhoto(String(req.params.sellerId));
    this.documents.sendBytes(req, res, photo.body, photo.contentType, 'public');
  };
}
