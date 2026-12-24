import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  getPublicProductImageUrl,
  mapDbError,
  resolveMerchantAccess,
  sanitizeOptionalString,
  sanitizeString,
  slugify,
} from '../lib/merchantHelpers.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const merchantsRouter = Router();

// All merchant routes require verified Supabase JWT
merchantsRouter.use('/merchants', requireAuth);

// GET /api/merchants/my — list caller's own merchant applications and staff memberships
merchantsRouter.get('/merchants/my', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    if (auth.merchantIds.length === 0) {
      res.json({ merchants: [], memberships: [] });
      return;
    }

    const { data, error } = await db
      .from('merchants')
      .select('*')
      .in('id', auth.merchantIds)
      .order('created_at', { ascending: false });

    if (error) throw mapDbError(error, 'Failed to load merchant records.');

    const enriched = (data ?? []).map((row) => ({
      ...row,
      logo_url: getPublicProductImageUrl(row.logo_path as string | null),
      documents: Array.isArray(row.documents) ? row.documents : [],
    }));

    res.json({
      merchants: enriched,
      memberships: auth.merchants,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/merchants/apply — authenticated customer submits a merchant application
// Always forces status = 'pending' and owner_user_id = auth.userId. Never grants merchant role!
merchantsRouter.post('/merchants/apply', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const businessName = sanitizeString(req.body?.businessName, 140);
    const businessDescription = sanitizeString(req.body?.businessDescription, 1500);
    const businessCategory = sanitizeString(req.body?.businessCategory, 100);
    const phone = sanitizeString(req.body?.phone, 40);
    const email = sanitizeOptionalString(req.body?.email, 160);
    const addressLine = sanitizeString(req.body?.addressLine, 240);
    const district = sanitizeString(req.body?.district, 80);
    const sector = sanitizeString(req.body?.sector, 80);
    const cell = sanitizeString(req.body?.cell, 80);
    const tinNumber = sanitizeOptionalString(req.body?.tinNumber, 40);
    const logoPath = sanitizeOptionalString(req.body?.logoPath, 300);

    if (!businessName) throw new AppError(400, 'VALIDATION_ERROR', 'Business name is required.');
    if (!businessCategory) throw new AppError(400, 'VALIDATION_ERROR', 'Business category is required.');
    if (!phone) throw new AppError(400, 'VALIDATION_ERROR', 'Business phone number is required.');
    if (!district) throw new AppError(400, 'VALIDATION_ERROR', 'District is required.');
    if (!addressLine) throw new AppError(400, 'VALIDATION_ERROR', 'Business address is required.');

    // Validate uploaded logo path belongs to caller
    if (logoPath && !logoPath.startsWith(`${auth.userId}/`)) {
      throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid business logo path.');
    }

    const rawDocs = Array.isArray(req.body?.documents) ? req.body.documents : [];
    const safeDocs = rawDocs
      .slice(0, 5)
      .filter(
        (d: unknown): d is { name: string; path: string; mimeType: string; sizeBytes: number } =>
          typeof d === 'object' &&
          d !== null &&
          typeof (d as { path?: unknown }).path === 'string' &&
          (d as { path: string }).path.startsWith(`${auth.userId}/`)
      )
      .map((d: { name: string; path: string; mimeType: string; sizeBytes: number }) => ({
        name: sanitizeString(d.name, 140),
        path: sanitizeString(d.path, 300),
        mimeType: sanitizeString(d.mimeType, 80),
        sizeBytes: Math.max(0, Number(d.sizeBytes) || 0),
      }));

    // Prevent duplicate pending/approved application for same owner
    const { data: existing, error: existingErr } = await db
      .from('merchants')
      .select('id, status')
      .eq('owner_user_id', auth.userId)
      .in('status', ['pending', 'approved'])
      .limit(1);

    if (existingErr) throw mapDbError(existingErr, 'Failed to check existing applications.');
    if (existing && existing.length > 0) {
      throw new AppError(
        409,
        'APPLICATION_EXISTS',
        `You already have a merchant record with status "${existing[0].status}".`
      );
    }

    const { data, error } = await db
      .from('merchants')
      .insert({
        owner_user_id: auth.userId,
        business_name: businessName,
        slug: slugify(businessName),
        business_description: businessDescription,
        business_category: businessCategory,
        phone,
        email,
        tin_number: tinNumber,
        address_line: addressLine,
        district,
        sector,
        cell,
        logo_path: logoPath,
        documents: safeDocs,
        status: 'pending',
      })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to submit merchant application.');

    res.status(201).json({
      merchant: {
        ...data,
        logo_url: getPublicProductImageUrl(data.logo_path as string | null),
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/merchants/my/:id — owner edits their business details (cannot alter status/commission/owner)
merchantsRouter.patch('/merchants/my/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const merchantId = assertUuid(req.params.id, 'merchant ID');
    const access = resolveMerchantAccess(auth, merchantId, {
      requireApproved: false,
      requireOwner: true,
    });

    const db = getDbClient(auth);
    const updates: Record<string, unknown> = {};

    if (req.body?.businessName !== undefined) {
      const val = sanitizeString(req.body.businessName, 140);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Business name cannot be empty.');
      updates.business_name = val;
    }
    if (req.body?.businessDescription !== undefined) {
      updates.business_description = sanitizeString(req.body.businessDescription, 1500);
    }
    if (req.body?.businessCategory !== undefined) {
      updates.business_category = sanitizeString(req.body.businessCategory, 100);
    }
    if (req.body?.phone !== undefined) {
      updates.phone = sanitizeString(req.body.phone, 40);
    }
    if (req.body?.email !== undefined) {
      updates.email = sanitizeOptionalString(req.body.email, 160);
    }
    if (req.body?.tinNumber !== undefined) {
      updates.tin_number = sanitizeOptionalString(req.body.tinNumber, 40);
    }
    if (req.body?.addressLine !== undefined) {
      updates.address_line = sanitizeString(req.body.addressLine, 240);
    }
    if (req.body?.district !== undefined) {
      updates.district = sanitizeString(req.body.district, 80);
    }
    if (req.body?.sector !== undefined) {
      updates.sector = sanitizeString(req.body.sector, 80);
    }
    if (req.body?.cell !== undefined) {
      updates.cell = sanitizeString(req.body.cell, 80);
    }
    if (req.body?.logoPath !== undefined) {
      const lp = sanitizeOptionalString(req.body.logoPath, 300);
      if (lp && !lp.startsWith(`${auth.userId}/`) && !lp.startsWith(`${merchantId}/`)) {
        throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid business logo path.');
      }
      updates.logo_path = lp;
    }

    // Allow resubmission if previously rejected
    if (req.body?.resubmit === true && access.status === 'rejected') {
      updates.status = 'pending';
      updates.rejection_reason = null;
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'NO_CHANGES', 'No valid fields provided for update.');
    }

    const { data, error } = await db
      .from('merchants')
      .update(updates)
      .eq('id', merchantId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to update merchant profile.');

    res.json({
      merchant: {
        ...data,
        logo_url: getPublicProductImageUrl(data.logo_path as string | null),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/merchants/dashboard — strictly approved merchant owner or active staff; REAL DB stats only
merchantsRouter.get('/merchants/dashboard', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const access = resolveMerchantAccess(auth, req.query.merchantId, {
      requireApproved: true,
    });
    const db = getDbClient(auth);
    const merchantId = access.merchantId;

    const [merchantRes, productsRes, ordersRes, debtsRes, shopsRes, staffRes, paymentsRes] =
      await Promise.all([
        db.from('merchants').select('commission_rate').eq('id', merchantId).maybeSingle(),
        db
          .from('products')
          .select('id, name, is_active, is_archived, stock_quantity, low_stock_threshold')
          .eq('owner_type', 'merchant')
          .eq('merchant_id', merchantId),
        db
          .from('orders')
          .select('id, order_number, source, status, total_rwf, created_at')
          .eq('merchant_id', merchantId)
          .order('created_at', { ascending: false }),
        db
          .from('customer_debts')
          .select('id, outstanding_balance_rwf, status')
          .eq('merchant_id', merchantId),
        db
          .from('shops')
          .select('id', { count: 'exact', head: true })
          .eq('merchant_id', merchantId),
        db
          .from('merchant_staff')
          .select('id', { count: 'exact', head: true })
          .eq('merchant_id', merchantId)
          .eq('is_active', true),
        db
          .from('payments')
          .select('id, payment_reference, method, status, amount_rwf, created_at')
          .eq('merchant_id', merchantId)
          .order('created_at', { ascending: false })
          .limit(8),
      ]);

    if (productsRes.error) throw mapDbError(productsRes.error);
    if (ordersRes.error) throw mapDbError(ordersRes.error);
    if (debtsRes.error) throw mapDbError(debtsRes.error);

    const commissionRate = Number(merchantRes.data?.commission_rate ?? 5);
    const allProducts = productsRes.data ?? [];
    const products = allProducts.filter((p) => !p.is_archived);
    const orders = ordersRes.data ?? [];
    const debts = debtsRes.data ?? [];

    const totalProducts = products.length;
    const activeProducts = products.filter((p) => Boolean(p.is_active)).length;
    const archivedProducts = allProducts.filter((p) => Boolean(p.is_archived)).length;
    const outOfStockProducts = products.filter((p) => Number(p.stock_quantity) <= 0).length;
    const lowStockProducts = products.filter(
      (p) =>
        Number(p.stock_quantity) > 0 &&
        Number(p.stock_quantity) <= Number(p.low_stock_threshold ?? 5)
    ).length;

    const totalOrders = orders.length;
    const pendingOrders = orders.filter((o) => String(o.status) === 'pending_payment').length;
    const processingOrders = orders.filter((o) =>
      ['confirmed', 'preparing', 'out_for_delivery'].includes(String(o.status))
    ).length;
    const completedOrders = orders.filter((o) => String(o.status) === 'completed').length;
    const cancelledOrders = orders.filter((o) => String(o.status) === 'cancelled').length;
    const salesRevenueRwf = orders
      .filter((o) => String(o.status) === 'completed')
      .reduce((sum, o) => sum + (Number(o.total_rwf) || 0), 0);
    const estimatedCommissionRwf = Math.round((salesRevenueRwf * commissionRate) / 100);
    const netEarningsRwf = Math.max(salesRevenueRwf - estimatedCommissionRwf, 0);

    const outstandingDebtsRwf = debts
      .filter((d) => String(d.status) !== 'settled')
      .reduce((sum, d) => sum + (Number(d.outstanding_balance_rwf) || 0), 0);

    // 14-day real sales trend from completed orders
    const trendMap = new Map<string, { date: string; revenueRwf: number; orders: number }>();
    const cutoff = new Date();
    cutoff.setUTCDate(cutoff.getUTCDate() - 13);
    cutoff.setUTCHours(0, 0, 0, 0);
    for (let i = 0; i < 14; i++) {
      const d = new Date(cutoff.getTime() + i * 86400000).toISOString().slice(0, 10);
      trendMap.set(d, { date: d, revenueRwf: 0, orders: 0 });
    }
    for (const o of orders) {
      const key = String(o.created_at).slice(0, 10);
      const bucket = trendMap.get(key);
      if (!bucket) continue;
      bucket.orders += 1;
      if (String(o.status) === 'completed') bucket.revenueRwf += Number(o.total_rwf) || 0;
    }

    res.json({
      stats: {
        merchantId,
        businessName: access.businessName,
        totalProducts,
        activeProducts,
        archivedProducts,
        lowStockProducts,
        outOfStockProducts,
        totalOrders,
        pendingOrders,
        processingOrders,
        completedOrders,
        cancelledOrders,
        salesRevenueRwf,
        commissionRate,
        estimatedCommissionRwf,
        netEarningsRwf,
        outstandingDebtsRwf,
        shopCount: shopsRes.count ?? 0,
        staffCount: staffRes.count ?? 0,
        recentOrders: orders.slice(0, 6).map((o) => ({
          ...o,
          total_rwf: Number(o.total_rwf ?? 0),
        })),
        recentTransactions: (paymentsRes.data ?? []).map((p) => ({
          ...p,
          amount_rwf: Number(p.amount_rwf ?? 0),
        })),
        salesTrend: Array.from(trendMap.values()),
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/merchants/settings — notification & receipt settings
merchantsRouter.get('/merchants/settings', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const access = resolveMerchantAccess(auth, req.query.merchantId, {
      requireApproved: true,
    });
    const db = getDbClient(auth);

    const { data, error } = await db
      .from('merchant_settings')
      .select('*')
      .eq('merchant_id', access.merchantId)
      .maybeSingle();

    if (error) throw mapDbError(error, 'Failed to load merchant settings.');

    res.json({
      settings: data ?? {
        merchant_id: access.merchantId,
        notify_new_orders: true,
        notify_low_stock: true,
        notify_debts: true,
        notify_deliveries: true,
        notify_payments: true,
        default_pos_receipt_note: 'Murakoze kugura natwe! / Thank you for shopping with us!',
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/merchants/settings — owner-only update
merchantsRouter.patch('/merchants/settings', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const access = resolveMerchantAccess(auth, req.body?.merchantId, {
      requireApproved: true,
      requireOwner: true,
    });
    const db = getDbClient(auth);

    const payload = {
      merchant_id: access.merchantId,
      notify_new_orders: req.body?.notifyNewOrders !== false,
      notify_low_stock: req.body?.notifyLowStock !== false,
      notify_debts: req.body?.notifyDebts !== false,
      notify_deliveries: req.body?.notifyDeliveries !== false,
      notify_payments: req.body?.notifyPayments !== false,
      default_pos_receipt_note:
        sanitizeString(req.body?.defaultPosReceiptNote, 300) ||
        'Murakoze kugura natwe! / Thank you for shopping with us!',
    };

    const { data, error } = await db
      .from('merchant_settings')
      .upsert(payload, { onConflict: 'merchant_id' })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to save merchant settings.');
    res.json({ settings: data });
  } catch (err) {
    next(err);
  }
});

// GET /api/merchants/activity — owner-only staff & store activity log
merchantsRouter.get('/merchants/activity', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const access = resolveMerchantAccess(auth, req.query.merchantId, {
      requireApproved: true,
      requireOwner: true,
    });
    const db = getDbClient(auth);

    const { data, error } = await db
      .from('merchant_activity_logs')
      .select('*')
      .eq('merchant_id', access.merchantId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw mapDbError(error, 'Failed to load activity log.');
    res.json({ logs: data ?? [] });
  } catch (err) {
    next(err);
  }
});
