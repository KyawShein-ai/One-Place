import { Types } from 'mongoose';
import { AppError } from '../errors/app-error';

/** Extract a stable seller/user id from populated or raw ObjectId fields. */
export function resolveRefId(value: unknown, code = 'INVALID_REFERENCE'): string {
  if (value == null) {
    throw new AppError('Referenced resource is unavailable.', 409, code);
  }
  if (typeof value === 'string') {
    if (!Types.ObjectId.isValid(value)) {
      throw new AppError('Referenced resource is unavailable.', 409, code);
    }
    return value;
  }
  if (value instanceof Types.ObjectId) {
    return value.toString();
  }
  if (typeof value === 'object' && value !== null && '_id' in value) {
    return resolveRefId((value as { _id: unknown })._id, code);
  }
  throw new AppError('Referenced resource is unavailable.', 409, code);
}
