import { Request, Response, NextFunction } from 'express';
import { AppError } from '../core/errors.js';
import { sendError } from '../core/response.js';

export function errorHandler(
  err: any,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const path = req.originalUrl || req.url;

  if (err instanceof AppError) {
    return sendError(res, err.statusCode, err.code, err.message, err.details, path);
  }

  // Prisma unique constraint violation
  if (err.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'field';
    return sendError(
      res,
      409,
      'CONFLICT',
      `A record with this ${target} already exists.`,
      err.meta,
      path
    );
  }

  // Prisma foreign key constraint violation
  if (err.code === 'P2003') {
    return sendError(
      res,
      400,
      'FOREIGN_KEY_VIOLATION',
      'Operation failed due to an associated entity dependency.',
      err.meta,
      path
    );
  }

  // Fallback internal server error
  console.error('Unhandled Server Error:', err);
  return sendError(
    res,
    500,
    'INTERNAL_SERVER_ERROR',
    process.env.NODE_ENV === 'development' ? err.message : 'An unexpected error occurred on the server.',
    undefined,
    path
  );
}
