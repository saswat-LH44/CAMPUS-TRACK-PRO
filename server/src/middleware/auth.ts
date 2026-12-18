import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';

export type UserRole = 'STUDENT' | 'DRIVER' | 'ADMIN';

export const VALID_ROLES: UserRole[] = ['STUDENT', 'DRIVER', 'ADMIN'];

export interface AuthRequest extends Request {
  user?: {
    id: string;
    name: string;
    email?: string;
    role: UserRole;
  };
}

export const authenticateJWT = (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const allowDemoAuth = process.env.ALLOW_DEMO_AUTH !== 'false';

  if (!authHeader) {
    if (allowDemoAuth) {
      req.user = { id: 'demo-user', name: 'Campus Demo User', role: 'ADMIN' };
      return next();
    }
    return res.status(401).json({ error: 'Authorization header is required' });
  }

  if (!authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Invalid Authorization format. Expected: Bearer <token>' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing JWT token' });
  }

  try {
    const secret = process.env.JWT_SECRET || 'campustrack_pro_super_secret_jwt_key_2026';
    const decoded = jwt.verify(token, secret) as Partial<NonNullable<AuthRequest['user']>>;

    if (!decoded || typeof decoded.id !== 'string' || !decoded.role || !VALID_ROLES.includes(decoded.role)) {
      return res.status(403).json({ error: 'Malformed JWT payload' });
    }

    req.user = {
      id: decoded.id,
      name: typeof decoded.name === 'string' ? decoded.name : 'Campus User',
      email: typeof decoded.email === 'string' ? decoded.email : undefined,
      role: decoded.role
    };
    next();
  } catch {
    return res.status(403).json({ error: 'Invalid or expired JWT token' });
  }
};

export const requireRole = (roles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden: Insufficient RBAC role permissions' });
    }
    next();
  };
};
