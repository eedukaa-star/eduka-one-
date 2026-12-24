import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  getPublicProductImageUrl,
  logAdminActivity,
  mapDbError,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { supabaseAdmin } from '../supabase.js';

export const adminMerchantsRouter = Router();

// Strictly Super Admin only
adminMerchantsRouter.use('/admin/merchants', requireAuth, requireRole('super_admin'));

// GET /api/admin/merchants — list/search/filter all merchant applications and shops
adminMerchantsRouter.get('/admin/merchants', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = getDbClient(req.auth!);
    const statusFilter = sanitizeString(req.query.status, 30);
    const search = sanitizeString(req.query.search, 120).toLowerCase();

    let query = db.from('merchants').select('*').order('created_at', { ascending: false });
    if (['pending', 'approved', 'rejected', 'suspended'].includes(statusFilter)) {
      query = query.eq('status', statusFilter);
    }

    const { data: merchants, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load merchants.');

    const rows = merchants ?? [];
    const merchantIds = rows.map((m) => String(m.id));
    const ownerIds = Array.from(new Set(rows.map((m) => String(m.owner_user_id))));

    const [profilesRes, shopsRes, productsRes, staffRes] = await Promise.all([
      ownerIds.length > 0
        ? db.from('profiles').select('id, full_name, email, phone').in('id', ownerIds)
        : Promise.resolve({ data: [] }),
      merchantIds.length > 0
        ? db.from('shops').select('merchant_id').in('merchant_id', merchantIds)
        : Promise.resolve({ data: [] }),
      merchantIds.length > 0
        ? db.from('products').select('merchant_id').eq('owner_type', 'merchant').in('merchant_id', merchantIds)
        : Promise.resolve({ data: [] }),
      merchantIds.length > 0
        ? db.from('merchant_staff').select('merchant_id').eq('is_active', true).in('merchant_id', merchantIds)
        : Promise.resolve({ data: [] }),
    ]);

    const profileMap = new Map<string, { id: string; full_name: string; email: string | null; phone: string | null }>();
    for (const p of profilesRes.data ?? []) {
      profileMap.set(String(p.id), {
        id: String(p.id),
        full_name: String(p.full_name ?? ''),
        email: (p.email as string | null) ?? null,
        phone: (p.phone as string | null) ?? null,
      });
    }

    const countBy = (arr: Array<{ merchant_id: unknown }>) => {
      const map = new Map<string, number>();
      for (const r of arr) {
        const id = String(r.merchant_id ?? '');
        map.set(id, (map.get(id) ?? 0) + 1);
      }
      return map;
    };

    const shopCounts = countBy((shopsRes.data ?? []) as Array<{ merchant_id: unknown }>);
    const productCounts = countBy((productsRes.data ?? []) as Array<{ merchant_id: unknown }>);
    const staffCounts = countBy((staffRes.data ?? []) as Array<{ merchant_id: unknown }>);

    let enriched = rows.map((row) => ({
      ...row,
      logo_url: getPublicProductImageUrl(row.logo_path as string | null),
      documents: Array.isArray(row.documents) ? row.documents : [],
      owner_profile: profileMap.get(String(row.owner_user_id)) ?? null,
      shop_count: shopCounts.get(String(row.id)) ?? 0,
      product_count: productCounts.get(String(row.id)) ?? 0,
      staff_count: staffCounts.get(String(row.id)) ?? 0,
    }));

    if (search) {
      enriched = enriched.filter((m) => {
        const hay = `${m.business_name} ${m.business_category} ${m.district} ${m.owner_profile?.full_name ?? ''} ${m.owner_profile?.email ?? ''}`.toLowerCase();
        return hay.includes(search);
      });
    }

    res.json({ merchants: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/merchants/:id — full merchant details + shops + products + staff + activity logs
adminMerchantsRouter.get('/admin/merchants/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const merchantId = assertUuid(req.params.id, 'merchant ID');
    const db = getDbClient(req.auth!);

    const { data: merchant, error } = await db
      .from('merchants')
      .select('*')
      .eq('id', merchantId)
      .single();

    if (error || !merchant) throw mapDbError(error ?? { code: 'PGRST116' }, 'Merchant not found.');

    const [ownerRes, shopsRes, productsRes, staffRes, logsRes] = await Promise.all([
      db
        .from('profiles')
        .select('id, full_name, email, phone')
        .eq('id', String(merchant.owner_user_id))
        .maybeSingle(),
      db.from('shops').select('*').eq('merchant_id', merchantId).order('created_at', { ascending: false }),
      db
        .from('products')
        .select('id, sku, name, price_rwf, stock_quantity, is_active, shop_id, created_at')
        .eq('owner_type', 'merchant')
        .eq('merchant_id', merchantId)
        .order('created_at', { ascending: false }),
      db
        .from('merchant_staff')
        .select('id, user_id, title, permissions, is_active, created_at')
        .eq('merchant_id', merchantId)
        .order('created_at', { ascending: false }),
      db
        .from('admin_activity_logs')
        .select('id, actor_user_id, action, entity_type, entity_id, summary, created_at')
        .eq('entity_type', 'merchant')
        .eq('entity_id', merchantId)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    const { data: merchantLogs } = await db
      .from('merchant_activity_logs')
      .select('id, actor_user_id, action, entity_type, entity_id, summary, created_at')
      .eq('merchant_id', merchantId)
      .order('created_at', { ascending: false })
      .limit(30);

    const staffUserIds = (staffRes.data ?? []).map((s) => String(s.user_id));
    const { data: staffProfiles } =
      staffUserIds.length > 0
        ? await db.from('profiles').select('id, full_name, email, phone').in('id', staffUserIds)
        : { data: [] };

    const staffProfileMap = new Map<string, { full_name: string; email: string | null; phone: string | null }>();
    for (const p of staffProfiles ?? []) {
      staffProfileMap.set(String(p.id), {
        full_name: String(p.full_name ?? ''),
        email: (p.email as string | null) ?? null,
        phone: (p.phone as string | null) ?? null,
      });
    }

    // Generate short-lived signed URLs for private business documents
    const rawDocs = Array.isArray(merchant.documents) ? merchant.documents : [];
    const signedDocs = await Promise.all(
      rawDocs.map(async (doc: Record<string, unknown>) => {
        const path = typeof doc.path === 'string' ? doc.path : '';
        let signedUrl: string | null = null;
        if (path && supabaseAdmin) {
          const { data: signed } = await supabaseAdmin.storage
            .from('eduka-merchant-docs')
            .createSignedUrl(path, 300);
          signedUrl = signed?.signedUrl ?? null;
        }
        return {
          name: String(doc.name ?? 'Document'),
          path,
          mimeType: String(doc.mimeType ?? ''),
          sizeBytes: Number(doc.sizeBytes ?? 0),
          signedUrl,
        };
      })
    );

    res.json({
      merchant: {
        ...merchant,
        logo_url: getPublicProductImageUrl(merchant.logo_path as string | null),
        documents: signedDocs,
        owner_profile: ownerRes.data ?? null,
      },
      shops: (shopsRes.data ?? []).map((s) => ({
        ...s,
        logo_url: getPublicProductImageUrl(s.logo_path as string | null),
      })),
      products: productsRes.data ?? [],
      staff: (staffRes.data ?? []).map((s) => ({
        ...s,
        profile: staffProfileMap.get(String(s.user_id)) ?? null,
      })),
      activityLogs: logsRes.data ?? [],
      merchantActivityLogs: merchantLogs ?? [],
    });
  } catch (err) {
    next(err);
  }
});

// Helper for admin state transitions
async function notifyMerchantOwner(
  db: ReturnType<typeof getDbClient>,
  ownerUserId: string,
  title: string,
  body: string,
  merchantId: string
): Promise<void> {
  await db.from('notifications').insert({
    user_id: ownerUserId,
    channel: 'in_app',
    title,
    body,
    metadata: { merchant_id: merchantId },
  });
}

// POST /api/admin/merchants/:id/approve
adminMerchantsRouter.post('/admin/merchants/:id/approve', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const merchantId = assertUuid(req.params.id, 'merchant ID');
    const db = getDbClient(auth);

    const { data: merchant, error } = await db
      .from('merchants')
      .update({
        status: 'approved',
        approved_at: new Date().toISOString(),
        approved_by: auth.userId,
        reviewed_at: new Date().toISOString(),
        reviewed_by: auth.userId,
        rejection_reason: null,
        suspended_reason: null,
      })
      .eq('id', merchantId)
      .select('*')
      .single();

    if (error || !merchant) throw mapDbError(error ?? { code: 'PGRST116' }, 'Failed to approve merchant.');

    // Grant merchant role idempotently (never removes existing higher role)
    await db
      .from('user_roles')
      .upsert(
        {
          user_id: merchant.owner_user_id,
          role: 'merchant',
          assigned_by: auth.userId,
        },
        { onConflict: 'user_id,role' }
      );

    await logAdminActivity(db, {
      actorUserId: auth.userId,
      action: 'merchant.approved',
      entityType: 'merchant',
      entityId: merchantId,
      summary: `Approved merchant "${merchant.business_name}".`,
    });

    await notifyMerchantOwner(
      db,
      String(merchant.owner_user_id),
      'Merchant application approved',
      `Your shop "${merchant.business_name}" is now approved on E-Duka. You can manage your shops, staff, and products.`,
      merchantId
    );

    res.json({ merchant });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/merchants/:id/reject
adminMerchantsRouter.post('/admin/merchants/:id/reject', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const merchantId = assertUuid(req.params.id, 'merchant ID');
    const reason = sanitizeOptionalString(req.body?.reason, 500);
    if (!reason) throw new AppError(400, 'REASON_REQUIRED', 'Please provide a reason for rejection.');
    const db = getDbClient(auth);

    const { data: merchant, error } = await db
      .from('merchants')
      .update({
        status: 'rejected',
        rejection_reason: reason,
        reviewed_at: new Date().toISOString(),
        reviewed_by: auth.userId,
      })
      .eq('id', merchantId)
      .select('*')
      .single();

    if (error || !merchant) throw mapDbError(error ?? { code: 'PGRST116' }, 'Failed to reject merchant.');

    await logAdminActivity(db, {
      actorUserId: auth.userId,
      action: 'merchant.rejected',
      entityType: 'merchant',
      entityId: merchantId,
      summary: `Rejected merchant "${merchant.business_name}".`,
      metadata: { reason },
    });

    await notifyMerchantOwner(
      db,
      String(merchant.owner_user_id),
      'Merchant application rejected',
      `Your application for "${merchant.business_name}" was not approved: ${reason}`,
      merchantId
    );

    res.json({ merchant });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/merchants/:id/suspend
adminMerchantsRouter.post('/admin/merchants/:id/suspend', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const merchantId = assertUuid(req.params.id, 'merchant ID');
    const reason = sanitizeOptionalString(req.body?.reason, 500);
    if (!reason) throw new AppError(400, 'REASON_REQUIRED', 'Please provide a reason for suspension.');
    const db = getDbClient(auth);

    const { data: merchant, error } = await db
      .from('merchants')
      .update({
        status: 'suspended',
        suspended_reason: reason,
        reviewed_at: new Date().toISOString(),
        reviewed_by: auth.userId,
      })
      .eq('id', merchantId)
      .select('*')
      .single();

    if (error || !merchant) throw mapDbError(error ?? { code: 'PGRST116' }, 'Failed to suspend merchant.');

    await logAdminActivity(db, {
      actorUserId: auth.userId,
      action: 'merchant.suspended',
      entityType: 'merchant',
      entityId: merchantId,
      summary: `Suspended merchant "${merchant.business_name}".`,
      metadata: { reason },
    });

    await notifyMerchantOwner(
      db,
      String(merchant.owner_user_id),
      'Merchant account suspended',
      `Your merchant "${merchant.business_name}" has been suspended: ${reason}`,
      merchantId
    );

    res.json({ merchant });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/merchants/:id/reactivate
adminMerchantsRouter.post('/admin/merchants/:id/reactivate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const merchantId = assertUuid(req.params.id, 'merchant ID');
    const db = getDbClient(auth);

    const { data: merchant, error } = await db
      .from('merchants')
      .update({
        status: 'approved',
        suspended_reason: null,
        reviewed_at: new Date().toISOString(),
        reviewed_by: auth.userId,
      })
      .eq('id', merchantId)
      .select('*')
      .single();

    if (error || !merchant) throw mapDbError(error ?? { code: 'PGRST116' }, 'Failed to reactivate merchant.');

    await db
      .from('user_roles')
      .upsert(
        {
          user_id: merchant.owner_user_id,
          role: 'merchant',
          assigned_by: auth.userId,
        },
        { onConflict: 'user_id,role' }
      );

    await logAdminActivity(db, {
      actorUserId: auth.userId,
      action: 'merchant.reactivated',
      entityType: 'merchant',
      entityId: merchantId,
      summary: `Reactivated merchant "${merchant.business_name}".`,
    });

    await notifyMerchantOwner(
      db,
      String(merchant.owner_user_id),
      'Merchant account reactivated',
      `Your merchant "${merchant.business_name}" has been reactivated on E-Duka.`,
      merchantId
    );

    res.json({ merchant });
  } catch (err) {
    next(err);
  }
});
