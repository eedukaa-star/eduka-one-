import { Router } from 'express';
import { supabaseEnvDiagnostics } from '../config.js';
import {
  isServerSupabaseConfigured,
  isServiceRoleConfigured,
  supabaseAdmin,
} from '../supabase.js';

export const healthRouter = Router();

function sanitizeProbeText(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw) return null;
  return raw
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}/g, '[jwt]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\b(sb_secret_|sb_publishable_|sbp_|sk-|eyJ)[A-Za-z0-9_-]+/g, '[redacted]')
    .slice(0, 200);
}

healthRouter.get('/health', async (req, res) => {
  const basePayload = {
    status: 'ok',
    service: 'eduka-api',
    timestamp: new Date().toISOString(),
    supabase: {
      publicClientConfigured: isServerSupabaseConfigured(),
      serviceRoleConfigured: isServiceRoleConfigured(),
    },
  };

  if (req.query.probe !== '1') {
    res.json(basePayload);
    return;
  }

  let productCategoriesProbe: {
    clientUsed: 'service_role' | 'none';
    ok: boolean;
    status: number | null;
    code: string | null;
    message: string | null;
    hint: string | null;
    rowCount: number;
  };

  if (!supabaseAdmin) {
    productCategoriesProbe = {
      clientUsed: 'none',
      ok: false,
      status: null,
      code: 'SERVICE_ROLE_MISSING',
      message: 'Service role client is not configured.',
      hint: null,
      rowCount: 0,
    };
  } else {
    try {
      const result = await supabaseAdmin
        .from('product_categories')
        .select('id')
        .limit(1);

      productCategoriesProbe = {
        clientUsed: 'service_role',
        ok: !result.error,
        status: result.status ?? null,
        code: result.error?.code ?? null,
        message: sanitizeProbeText(result.error?.message),
        hint: sanitizeProbeText(result.error?.hint),
        rowCount: Array.isArray(result.data) ? result.data.length : 0,
      };
    } catch (err) {
      productCategoriesProbe = {
        clientUsed: 'service_role',
        ok: false,
        status: null,
        code: 'PROBE_EXCEPTION',
        message: sanitizeProbeText(err instanceof Error ? err.message : 'Unknown error'),
        hint: null,
        rowCount: 0,
      };
    }
  }

  res.json({
    ...basePayload,
    diagnostics: {
      config: supabaseEnvDiagnostics,
      productCategoriesProbe,
    },
  });
});
