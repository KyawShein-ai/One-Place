import type { Request, Response } from 'express';
import { AlertService } from './alert.service';

function unauthorized(res: Response): void {
  res.status(401).json({
    success: false,
    error: { code: 'UNAUTHORIZED', message: 'Unauthorized request.' },
  });
}

export class AlertController {
  constructor(private readonly alertService: AlertService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.alertService.listAlerts(userId);
    res.status(200).json({ success: true, data });
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const data = await this.alertService.getAlert(userId, String(req.params.id));
    res.status(200).json({ success: true, data });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as Record<string, unknown>;
    const location = body.location as { longitude?: number; latitude?: number } | undefined;
    const data = await this.alertService.createAlert(userId, {
      name: String(body.name),
      query: String(body.query),
      category: body.category ? String(body.category) : undefined,
      minPrice: body.minPrice !== undefined ? Number(body.minPrice) : undefined,
      maxPrice: body.maxPrice !== undefined ? Number(body.maxPrice) : undefined,
      location: location
        ? { longitude: Number(location.longitude), latitude: Number(location.latitude) }
        : undefined,
      maxDistanceMeters: body.maxDistanceMeters !== undefined ? Number(body.maxDistanceMeters) : undefined,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
      notifyEnabled: body.notifyEnabled !== undefined ? Boolean(body.notifyEnabled) : undefined,
    });
    res.status(201).json({ success: true, data });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    const body = req.body as Record<string, unknown>;
    const data = await this.alertService.updateAlert(userId, String(req.params.id), {
      name: body.name !== undefined ? String(body.name) : undefined,
      query: body.query !== undefined ? String(body.query) : undefined,
      category: body.category === null ? null : body.category !== undefined ? String(body.category) : undefined,
      minPrice: body.minPrice === null ? null : body.minPrice !== undefined ? Number(body.minPrice) : undefined,
      maxPrice: body.maxPrice === null ? null : body.maxPrice !== undefined ? Number(body.maxPrice) : undefined,
      location:
        body.location === null
          ? null
          : body.location !== undefined
            ? {
                longitude: Number((body.location as { longitude: number }).longitude),
                latitude: Number((body.location as { latitude: number }).latitude),
              }
            : undefined,
      maxDistanceMeters:
        body.maxDistanceMeters !== undefined ? Number(body.maxDistanceMeters) : undefined,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : undefined,
      notifyEnabled: body.notifyEnabled !== undefined ? Boolean(body.notifyEnabled) : undefined,
    });
    res.status(200).json({ success: true, data });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const userId = req.user?.sub;
    if (!userId) {
      unauthorized(res);
      return;
    }
    await this.alertService.deleteAlert(userId, String(req.params.id));
    res.status(200).json({ success: true, message: 'Alert deleted.' });
  };
}
