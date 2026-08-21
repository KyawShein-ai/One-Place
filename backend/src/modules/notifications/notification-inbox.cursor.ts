import { Types } from 'mongoose';
import { AppError } from '../../common/errors/app-error';
import { isHexObjectId } from '../../common/utils/object-id';

export type InboxCursor = {
  createdAt: Date;
  id: Types.ObjectId;
};

export function encodeInboxCursor(createdAt: Date, id: Types.ObjectId | string): string {
  const payload = `${createdAt.toISOString()}_${String(id)}`;
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeInboxCursor(cursor: string): InboxCursor {
  let decoded: string;
  try {
    decoded = Buffer.from(cursor, 'base64url').toString('utf8');
  } catch {
    throw new AppError('Invalid notification cursor.', 400, 'INVALID_CURSOR');
  }

  const separator = decoded.lastIndexOf('_');
  if (separator <= 0 || separator === decoded.length - 1) {
    throw new AppError('Invalid notification cursor.', 400, 'INVALID_CURSOR');
  }

  const createdAt = new Date(decoded.slice(0, separator));
  const id = decoded.slice(separator + 1);
  if (Number.isNaN(createdAt.getTime()) || !isHexObjectId(id)) {
    throw new AppError('Invalid notification cursor.', 400, 'INVALID_CURSOR');
  }

  return { createdAt, id: new Types.ObjectId(id) };
}
