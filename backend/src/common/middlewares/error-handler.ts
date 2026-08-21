import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { ZodError, type ZodIssue } from 'zod';
import { logger } from '../../config/logger';
import { AppError } from '../errors/app-error';

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  description: 'Description',
  price: 'Price',
  category: 'Category',
  condition: 'Condition',
  images: 'Images',
  city: 'City',
  address: 'Address',
  location: 'Location',
  'location.latitude': 'Latitude',
  'location.longitude': 'Longitude',
  latitude: 'Latitude',
  longitude: 'Longitude',
  tags: 'Tags',
  status: 'Status',
  id: 'Product id',
};

function cleanPath(path: ZodIssue['path']): string {
  return path
    .filter((segment) => segment !== 'body' && segment !== 'params' && segment !== 'query')
    .map(String)
    .join('.');
}

function labelForPath(path: string): string {
  return FIELD_LABELS[path] ?? path;
}

function humanizeZodIssue(issue: ZodIssue): string {
  const message = issue.message?.trim();
  if (message && message !== 'Invalid input' && message !== 'Invalid input: expected string, received undefined') {
    // Prefer schema-provided messages; lightly rewrite common Zod defaults.
    if (message.toLowerCase().includes('received undefined') || message === 'Required') {
      return 'This field is required.';
    }
    return message;
  }

  switch (issue.code) {
    case 'invalid_type':
      return 'This field has an invalid type.';
    case 'too_small':
      return 'Value is too small.';
    case 'too_big':
      return 'Value is too large.';
    case 'invalid_value':
      return 'Invalid value.';
    default:
      return message || 'Invalid value.';
  }
}

export function formatZodValidation(error: ZodError): {
  message: string;
  details: { fields: Record<string, string>; issues: string[] };
} {
  const fields: Record<string, string> = {};
  const issues: string[] = [];

  for (const issue of error.issues) {
    const path = cleanPath(issue.path);
    const message = humanizeZodIssue(issue);
    if (path) {
      fields[path] ??= message;
      issues.push(`${labelForPath(path)}: ${message}`);
    } else {
      issues.push(message);
    }
  }

  return {
    message: issues[0] ?? 'Please fix the form errors and try again.',
    details: { fields, issues },
  };
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) {
      logger.error('Application error', { code: error.code, message: error.message, details: error.details });
    }

    res.status(error.statusCode).json({
      success: false,
      error: {
        code: error.code,
        message: error.message,
        details: error.details,
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    const formatted = formatZodValidation(error);
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: formatted.message,
        details: formatted.details,
      },
    });
    return;
  }

  if (error instanceof mongoose.Error.ValidationError) {
    const fields: Record<string, string> = {};
    const issues: string[] = [];
    for (const item of Object.values(error.errors)) {
      const path = item.path || 'form';
      fields[path] = item.message;
      issues.push(`${labelForPath(path)}: ${item.message}`);
    }
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: issues[0] ?? 'Please fix the form errors and try again.',
        details: { fields, issues },
      },
    });
    return;
  }

  if (error instanceof mongoose.Error && 'code' in error && error.code === 11000) {
    const keyPattern = (error as mongoose.Error & { keyPattern?: Record<string, unknown> }).keyPattern;
    const keys = keyPattern ? Object.keys(keyPattern) : [];
    const message = keys.includes('email') || keys.includes('phone')
      ? 'Unable to create account.'
      : keys.includes('slug')
        ? 'A category with this slug already exists.'
        : keys.includes('productId') || keys.includes('userId')
          ? 'This item is already in your favorites.'
          : 'A duplicate record already exists.';

    const code = keys.includes('email') || keys.includes('phone')
      ? 'REGISTRATION_FAILED'
      : 'DUPLICATE_RECORD';

    res.status(409).json({
      success: false,
      error: {
        code,
        message,
      },
    });
    return;
  }

  if (error instanceof mongoose.Error.CastError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_ID',
        message: 'Invalid identifier format.',
      },
    });
    return;
  }

  if (error instanceof Error && error.name === 'MulterError') {
    const multerError = error as Error & { code?: string };
    const message =
      multerError.code === 'LIMIT_FILE_SIZE'
        ? 'Image must be 5 MB or smaller.'
        : 'Invalid upload request.';
    res.status(400).json({
      success: false,
      error: {
        code: multerError.code === 'LIMIT_FILE_SIZE' ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR',
        message,
      },
    });
    return;
  }

  if (error instanceof Error && error.message === 'INVALID_FILE_TYPE') {
    res.status(400).json({
      success: false,
      error: {
        code: 'INVALID_FILE_TYPE',
        message: 'Only JPEG, PNG, and WebP images are allowed.',
      },
    });
    return;
  }

  logger.error('Unhandled error', {
    message: error instanceof Error ? error.message : 'Unknown error',
    stack: error instanceof Error ? error.stack : undefined,
  });

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred.',
    },
  });
}
