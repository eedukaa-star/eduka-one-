import { Router } from 'express';
import { isServerSupabaseConfigured, isServiceRoleConfigured } from '../supabase.js';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'eduka-api',
    timestamp: new Date().toISOString(),
    supabase: {
      publicClientConfigured: isServerSupabaseConfigured(),
      serviceRoleConfigured: isServiceRoleConfigured(),
    },
  });
});
