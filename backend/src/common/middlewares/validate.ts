import type { NextFunction, Request, Response } from 'express';
import type { ZodObject } from 'zod';

function assignRequestProperty(req: Request, key: 'params' | 'query', value: unknown): void {
  try {
    // Express 5 / some platforms expose query as a getter-only property.
    Object.defineProperty(req, key, {
      value,
      writable: true,
      configurable: true,
      enumerable: true,
    });
  } catch {
    // Fallback: mutate in place when possible.
    const target = req[key] as Record<string, unknown>;
    if (target && typeof target === 'object' && value && typeof value === 'object') {
      for (const existingKey of Object.keys(target)) {
        delete target[existingKey];
      }
      Object.assign(target, value);
    }
  }
}

export function validate(schema: ZodObject) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const result = schema.safeParse({
      body: req.body ?? {},
      params: req.params ?? {},
      query: req.query ?? {},
    });

    if (!result.success) {
      next(result.error);
      return;
    }

    req.body = result.data.body;
    assignRequestProperty(req, 'params', result.data.params);
    assignRequestProperty(req, 'query', result.data.query);
    next();
  };
}
