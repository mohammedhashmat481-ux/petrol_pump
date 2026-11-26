import { Request, Response, NextFunction } from 'express';
import { ForbiddenError } from '../core/errors.js';

export function requireRole(...allowedRoles: ('OWNER' | 'MANAGER' | 'WORKER')[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new ForbiddenError('User context not found'));
    }

    // OWNER always has full privileges
    if (req.user.role === 'OWNER') {
      return next();
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ForbiddenError(
          `Action requires one of the following roles: [${allowedRoles.join(', ')}]. Current role: ${req.user.role}`
        )
      );
    }

    next();
  };
}
