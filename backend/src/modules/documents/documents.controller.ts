import type { Request, Response } from 'express';
import { DocumentsService } from './documents.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class DocumentsController {
  constructor(private readonly service = new DocumentsService()) {}

  get = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    const role = req.currentUserDoc?.role ?? req.user?.role;
    if (!userId || !role) return unauthorized(res);
    const requestedPath = String((req.query as { path?: string }).path ?? '');
    const bytes = await this.service.readAuthorizedFile(userId, role, requestedPath);
    this.service.sendBytes(req, res, bytes, this.service.mimeForPath(requestedPath), 'private');
  };
}
