import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config/index.js';
import { UnauthorizedError } from '../core/errors.js';
import { prisma } from '../core/prisma.js';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
  phone: string;
  fullName: string;
  role: 'OWNER' | 'MANAGER' | 'WORKER';
  designation?: string | null;
  status?: 'ACTIVE' | 'INACTIVE';
  createdAt?: Date;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

const AUTH_CACHE_TTL_MS = 10_000;
const authUserCache = new Map<string, { user: AuthenticatedUser; expiresAt: number }>();

export function invalidateAuthUserCache(userId?: string): void {
  if (userId) {
    authUserCache.delete(userId);
  } else {
    authUserCache.clear();
  }
}

export async function authMiddleware(req: Request, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Authentication token missing or invalid');
    }

    const token = authHeader.split(' ')[1];
    let decoded: any;
    try {
      decoded = jwt.verify(token, config.jwt.secret);
    } catch (err: any) {
      throw new UnauthorizedError('Token expired or invalid signature');
    }

    const userId = decoded.userId as string;
    const now = Date.now();
    const useCache = process.env.NODE_ENV !== 'test';
    const cached = useCache ? authUserCache.get(userId) : undefined;

    if (cached && cached.expiresAt > now) {
      req.user = cached.user;
      return next();
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        fullName: true,
        role: true,
        designation: true,
        status: true,
        createdAt: true
      }
    });

    if (!user || user.status !== 'ACTIVE') {
      authUserCache.delete(userId);
      throw new UnauthorizedError('User account is inactive or not found');
    }

    const authUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
      designation: user.designation,
      status: user.status,
      createdAt: user.createdAt
    };

    if (useCache) {
      if (authUserCache.size > 500) authUserCache.clear();
      authUserCache.set(userId, { user: authUser, expiresAt: now + AUTH_CACHE_TTL_MS });
    }

    req.user = authUser;
    next();
  } catch (error) {
    next(error);
  }
}
