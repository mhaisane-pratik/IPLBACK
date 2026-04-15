import { NextFunction, Request, Response } from 'express';

export const requireRole = (roles: Array<'admin' | 'team_owner'>) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Unauthorized.' });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden for your role.' });
    }

    return next();
  };
};
