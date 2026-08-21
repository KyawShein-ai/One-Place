import mongoose from 'mongoose';
import { env } from '../../config/env';
import { AppError } from '../../common/errors/app-error';
import { CategoryRepository } from '../categories/category.repository';
import { queueService } from '../queue/queue.service';
import { mapAlert, type AlertDto } from './alert.dto';
import { AlertRepository, normalizeAlertQuery, type CreateAlertInput, type UpdateAlertInput } from './alert.repository';
import { BuyerAlertModel } from './alert.model';

export class AlertService {
  private readonly categoryRepository = new CategoryRepository();

  constructor(private readonly alertRepository: AlertRepository) {}

  async listAlerts(userId: string): Promise<AlertDto[]> {
    const items = await this.alertRepository.listByUser(userId);
    return items.map(mapAlert);
  }

  async getAlert(userId: string, id: string): Promise<AlertDto> {
    const alert = await this.alertRepository.findByIdForUser(id, userId);
    if (!alert) {
      throw new AppError('Alert not found.', 404, 'ALERT_NOT_FOUND');
    }
    return mapAlert(alert);
  }

  async createAlert(
    userId: string,
    input: {
      name: string;
      query: string;
      category?: string;
      minPrice?: number;
      maxPrice?: number;
      location?: { longitude: number; latitude: number };
      maxDistanceMeters?: number;
      isActive?: boolean;
      notifyEnabled?: boolean;
    },
  ): Promise<AlertDto> {
    const count = await this.alertRepository.countByUser(userId);
    if (count >= env.ALERT_MAX_PER_USER) {
      throw new AppError(
        `You can create at most ${env.ALERT_MAX_PER_USER} alerts.`,
        400,
        'ALERT_LIMIT_REACHED',
      );
    }

    let category: string | undefined;
    if (input.category) {
      category = await this.assertCategory(input.category);
    }

    const duplicate = await BuyerAlertModel.findOne({
      userId,
      queryNormalized: normalizeAlertQuery(input.query),
      category: category ?? null,
    }).exec();
    if (duplicate) {
      throw new AppError('An identical alert already exists.', 409, 'DUPLICATE_ALERT');
    }

    const payload: CreateAlertInput = {
      userId,
      name: input.name,
      query: input.query,
      category,
      minPrice: input.minPrice,
      maxPrice: input.maxPrice,
      longitude: input.location?.longitude,
      latitude: input.location?.latitude,
      maxDistanceMeters: input.maxDistanceMeters,
      isActive: input.isActive,
      notifyEnabled: input.notifyEnabled,
    };

    try {
      const created = await mongoose.connection.transaction(async (session) => {
        const document = await this.alertRepository.create(payload, session);
        if (document.isActive && document.notifyEnabled) {
          await queueService.enqueueAlertMatch(
            String(document._id),
            document.updatedAt.getTime(),
            session,
          );
        }
        return document;
      });
      if (!created) throw new Error('Alert transaction did not return a document.');
      return mapAlert(created);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        throw new AppError('An identical alert already exists.', 409, 'DUPLICATE_ALERT');
      }
      throw error;
    }
  }

  async updateAlert(
    userId: string,
    id: string,
    input: {
      name?: string;
      query?: string;
      category?: string | null;
      minPrice?: number | null;
      maxPrice?: number | null;
      location?: { longitude: number; latitude: number } | null;
      maxDistanceMeters?: number;
      isActive?: boolean;
      notifyEnabled?: boolean;
    },
  ): Promise<AlertDto> {
    const existing = await this.alertRepository.findByIdForUser(id, userId);
    if (!existing) {
      throw new AppError('Alert not found.', 404, 'ALERT_NOT_FOUND');
    }

    const effectiveMinPrice =
      input.minPrice === null ? undefined : (input.minPrice ?? existing.minPrice ?? undefined);
    const effectiveMaxPrice =
      input.maxPrice === null ? undefined : (input.maxPrice ?? existing.maxPrice ?? undefined);
    if (
      effectiveMinPrice !== undefined &&
      effectiveMaxPrice !== undefined &&
      effectiveMinPrice > effectiveMaxPrice
    ) {
      throw new AppError(
        'Minimum price cannot be greater than maximum price.',
        400,
        'INVALID_PRICE_RANGE',
      );
    }

    const update: UpdateAlertInput = {};
    if (input.name !== undefined) update.name = input.name;
    if (input.query !== undefined) update.query = input.query;
    if (input.category !== undefined) {
      update.category = input.category === null || input.category === '' ? '' : await this.assertCategory(input.category);
    }
    if (input.minPrice !== undefined) update.minPrice = input.minPrice;
    if (input.maxPrice !== undefined) update.maxPrice = input.maxPrice;
    if (input.maxDistanceMeters !== undefined) update.maxDistanceMeters = input.maxDistanceMeters;
    if (input.isActive !== undefined) update.isActive = input.isActive;
    if (input.notifyEnabled !== undefined) update.notifyEnabled = input.notifyEnabled;
    if (input.location === null) {
      update.clearLocation = true;
    } else if (input.location) {
      update.longitude = input.location.longitude;
      update.latitude = input.location.latitude;
    }

    const matchingCriteriaChanged = [
      'query',
      'category',
      'minPrice',
      'maxPrice',
      'location',
      'maxDistanceMeters',
      'isActive',
      'notifyEnabled',
    ].some((field) => Object.prototype.hasOwnProperty.call(input, field));

    try {
      const updated = await mongoose.connection.transaction(async (session) => {
        const document = await this.alertRepository.update(id, userId, update, session);
        if (!document) {
          throw new AppError('Alert not found.', 404, 'ALERT_NOT_FOUND');
        }
        if (matchingCriteriaChanged && document.isActive && document.notifyEnabled) {
          await queueService.enqueueAlertMatch(
            String(document._id),
            document.updatedAt.getTime(),
            session,
          );
        }
        return document;
      });
      if (!updated) throw new Error('Alert transaction did not return a document.');
      return mapAlert(updated);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && error.code === 11000) {
        throw new AppError('An identical alert already exists.', 409, 'DUPLICATE_ALERT');
      }
      throw error;
    }
  }

  async deleteAlert(userId: string, id: string): Promise<void> {
    const deleted = await this.alertRepository.delete(id, userId);
    if (!deleted) {
      throw new AppError('Alert not found.', 404, 'ALERT_NOT_FOUND');
    }
  }

  private async assertCategory(slug: string): Promise<string> {
    const normalized = slug.toLowerCase().trim();
    const category = await this.categoryRepository.findBySlug(normalized);
    if (!category || category.isActive === false) {
      throw new AppError('Selected category is invalid.', 400, 'INVALID_CATEGORY');
    }
    return normalized;
  }
}
