import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { prisma } from '../../core/prisma.js';
import { config } from '../../config/index.js';
import { sendSuccess } from '../../core/response.js';
import { UnauthorizedError, NotFoundError } from '../../core/errors.js';
import { authMiddleware } from '../../middlewares/auth.middleware.js';
import { validate } from '../../middlewares/validate.middleware.js';

const router = Router();

const loginSchema = z.object({
  body: z.object({
    identifier: z.string().min(1, 'Email or Phone is required'),
    password: z.string().min(1, 'Password is required')
  })
});

const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(6, 'New password must be at least 6 characters')
  })
});

// POST /api/v1/auth/login
router.post(
  '/login',
  validate(loginSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { identifier, password } = req.body;

      // Find by email or phone
      const user = await prisma.user.findFirst({
        where: {
          OR: [
            { email: { equals: identifier, mode: 'insensitive' } },
            { phone: identifier }
          ]
        }
      });

      if (!user) {
        throw new UnauthorizedError('Invalid credentials. User not found.');
      }

      if (user.status !== 'ACTIVE') {
        throw new UnauthorizedError('Your account has been deactivated. Please contact the administrator.');
      }

      const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
      if (!isPasswordValid) {
        throw new UnauthorizedError('Invalid credentials. Password incorrect.');
      }

      const token = jwt.sign(
        { userId: user.id, role: user.role },
        config.jwt.secret,
        { expiresIn: config.jwt.expiresIn as any }
      );

      const userResponse = {
        id: user.id,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
        role: user.role,
        designation: user.designation,
        status: user.status
      };

      return sendSuccess(
        res,
        { token, user: userResponse },
        'Login successful'
      );
    } catch (error) {
      next(error);
    }
  }
);

// GET /api/v1/auth/me
router.get(
  '/me',
  authMiddleware,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const user = await prisma.user.findUnique({
        where: { id: req.user!.id },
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

      if (!user) {
        throw new NotFoundError('User profile not found');
      }

      return sendSuccess(res, user, 'Profile retrieved');
    } catch (error) {
      next(error);
    }
  }
);

// POST /api/v1/auth/change-password
router.post(
  '/change-password',
  authMiddleware,
  validate(changePasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { currentPassword, newPassword } = req.body;
      const user = await prisma.user.findUnique({
        where: { id: req.user!.id }
      });

      if (!user) {
        throw new NotFoundError('User not found');
      }

      const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isValid) {
        throw new UnauthorizedError('Current password is incorrect');
      }

      const salt = await bcrypt.genSalt(10);
      const newHash = await bcrypt.hash(newPassword, salt);

      await prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash }
      });

      return sendSuccess(res, null, 'Password updated successfully');
    } catch (error) {
      next(error);
    }
  }
);

export const authRouter = router;
