import { Router } from 'express';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/auth.js';

export const meRouter = Router();

meRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const auth = req.auth!;
  res.json({
    user: {
      id: auth.userId,
      email: auth.email,
    },
    profile: auth.profile,
    role: auth.primaryRole,
    roles: auth.roles,
    merchantIds: auth.merchantIds,
    merchants: auth.merchants,
    schemaReady: auth.schemaReady,
  });
});
