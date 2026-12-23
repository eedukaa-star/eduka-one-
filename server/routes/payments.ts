import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  isSuperAdmin,
  mapDbError,
  resolveMerchantAccess,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.ts';
import { requireAuth, requireRole, type AuthenticatedRequest } from '../middleware/auth.ts';

export const paymentsRouter = Router();

paymentsRouter.use('/payments', requireAuth);
paymentsRouter.use('/commissions', requireAuth);

// GET /api/payments — read-only payments view strictly scoped to merchant (never lets merchants mark external payments as paid)
paymentsRouter.get('/payments', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const statusFilter = sanitizeString(req.query.status, 30);
    const methodFilter = sanitizeString(req.query.method, 30);

    let merchantId: string | null = null;
    let commissionRate = 0;

    let query = db
      .from('payments')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (isSuperAdmin(auth)) {
      const mId = sanitizeOptionalString(req.query.merchantId, 60);
      if (mId) {
        merchantId = assertUuid(mId, 'merchant ID');
        query = query.eq('merchant_id', merchantId);
        const { data: mRow } = await db
          .from('merchants')
          .select('commission_rate')
          .eq('id', merchantId)
          .maybeSingle();
        commissionRate = Number(mRow?.commission_rate ?? 0);
      }
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requireOwner: false,
      });
      merchantId = access.merchantId;
      query = query.eq('merchant_id', access.merchantId);
      const { data: mRow } = await db
        .from('merchants')
        .select('commission_rate')
        .eq('id', access.merchantId)
        .maybeSingle();
      commissionRate = Number(mRow?.commission_rate ?? 5);
    }

    if (['pending', 'awaiting_confirmation', 'paid', 'failed', 'refunded'].includes(statusFilter)) {
      query = query.eq('status', statusFilter);
    }
    if (['mtn_momo', 'airtel_money', 'manual_cash', 'manual_bank'].includes(methodFilter)) {
      query = query.eq('method', methodFilter);
    }

    const { data, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load payments.');

    const rows = (data ?? []).map((p) => ({
      ...p,
      amount_rwf: Number(p.amount_rwf ?? 0),
    }));

    const paidTotal = rows
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount_rwf, 0);
    const pendingTotal = rows
      .filter((p) => p.status === 'pending' || p.status === 'awaiting_confirmation')
      .reduce((sum, p) => sum + p.amount_rwf, 0);
    const estimatedCommissionRwf = Math.round((paidTotal * commissionRate) / 100);
    const netMerchantEarningsRwf = Math.max(paidTotal - estimatedCommissionRwf, 0);

    res.json({
      payments: rows,
      summary: {
        paidTotalRwf: paidTotal,
        pendingTotalRwf: pendingTotal,
        commissionRate,
        estimatedCommissionRwf,
        netMerchantEarningsRwf,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/commissions — Super Admin platform-wide commission breakdown (separates official store vs third-party merchants)
paymentsRouter.get(
  '/commissions',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = getDbClient(req.auth!);
      const [merchantsRes, ordersRes] = await Promise.all([
        db.from('merchants').select('id, business_name, status, commission_rate'),
        db
          .from('orders')
          .select('id, owner_type, merchant_id, status, total_rwf')
          .eq('status', 'completed'),
      ]);

      if (merchantsRes.error) throw mapDbError(merchantsRes.error);
      if (ordersRes.error) throw mapDbError(ordersRes.error);

      const merchantMap = new Map<
        string,
        { id: string; businessName: string; commissionRate: number; grossSalesRwf: number; commissionRwf: number; netEarningsRwf: number; orderCount: number }
      >();
      for (const m of merchantsRes.data ?? []) {
        merchantMap.set(String(m.id), {
          id: String(m.id),
          businessName: String(m.business_name ?? ''),
          commissionRate: Number(m.commission_rate ?? 5),
          grossSalesRwf: 0,
          commissionRwf: 0,
          netEarningsRwf: 0,
          orderCount: 0,
        });
      }

      let officialStoreSalesRwf = 0;
      let officialStoreOrders = 0;
      let merchantGrossSalesRwf = 0;
      let totalCommissionsRwf = 0;

      for (const ord of ordersRes.data ?? []) {
        const amt = Number(ord.total_rwf ?? 0);
        if (ord.owner_type === 'official_store' || !ord.merchant_id) {
          officialStoreSalesRwf += amt;
          officialStoreOrders += 1;
          continue;
        }
        const entry = merchantMap.get(String(ord.merchant_id));
        if (!entry) continue;
        const comm = Math.round((amt * entry.commissionRate) / 100);
        entry.grossSalesRwf += amt;
        entry.commissionRwf += comm;
        entry.netEarningsRwf += amt - comm;
        entry.orderCount += 1;
        merchantGrossSalesRwf += amt;
        totalCommissionsRwf += comm;
      }

      res.json({
        officialStoreSalesRwf,
        officialStoreOrders,
        merchantGrossSalesRwf,
        totalCommissionsRwf,
        merchants: Array.from(merchantMap.values()).sort(
          (a, b) => b.grossSalesRwf - a.grossSalesRwf
        ),
      });
    } catch (err) {
      next(err);
    }
  }
);
