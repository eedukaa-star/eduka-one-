import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  isSuperAdmin,
  mapDbError,
  resolveMerchantAccess,
  sanitizeCsvCell,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';

export const customersReportsRouter = Router();

customersReportsRouter.use('/customers', requireAuth);
customersReportsRouter.use('/reports', requireAuth);

// GET /api/customers — legitimate merchant-scoped customers only
customersReportsRouter.get('/customers', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const search = sanitizeString(req.query.search, 120).toLowerCase();

    let query = db
      .from('customers')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);

    if (isSuperAdmin(auth)) {
      const mId = sanitizeOptionalString(req.query.merchantId, 60);
      if (mId) query = query.eq('merchant_id', assertUuid(mId, 'merchant ID'));
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requirePermission: 'debts:read',
      });
      query = query.eq('merchant_id', access.merchantId);
    }

    const { data: customers, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load customers.');

    const rows = customers ?? [];
    const ids = rows.map((c) => String(c.id));

    const [ordersRes, debtsRes] = await Promise.all([
      ids.length > 0
        ? db.from('orders').select('customer_id, total_rwf, status').in('customer_id', ids)
        : Promise.resolve({ data: [] }),
      ids.length > 0
        ? db.from('customer_debts').select('customer_id, outstanding_balance_rwf, status').in('customer_id', ids)
        : Promise.resolve({ data: [] }),
    ]);

    const spendMap = new Map<string, { count: number; total: number }>();
    for (const o of ordersRes.data ?? []) {
      const cid = String(o.customer_id);
      const curr = spendMap.get(cid) ?? { count: 0, total: 0 };
      curr.count += 1;
      if (o.status !== 'cancelled') curr.total += Number(o.total_rwf ?? 0);
      spendMap.set(cid, curr);
    }

    const debtMap = new Map<string, number>();
    for (const d of debtsRes.data ?? []) {
      if (d.status === 'settled') continue;
      const cid = String(d.customer_id);
      debtMap.set(cid, (debtMap.get(cid) ?? 0) + Number(d.outstanding_balance_rwf ?? 0));
    }

    let enriched = rows.map((c) => {
      const s = spendMap.get(String(c.id)) ?? { count: 0, total: 0 };
      return {
        ...c,
        order_count: s.count,
        total_spent_rwf: s.total,
        outstanding_debt_rwf: debtMap.get(String(c.id)) ?? 0,
      };
    });

    if (search) {
      enriched = enriched.filter((c) =>
        `${c.full_name} ${c.phone ?? ''} ${c.email ?? ''}`.toLowerCase().includes(search)
      );
    }

    res.json({ customers: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/customers/:id — purchase history and debt ledger for one customer
customersReportsRouter.get('/customers/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const customerId = assertUuid(req.params.id, 'customer ID');
    const db = getDbClient(auth);

    const { data: customer, error } = await db
      .from('customers')
      .select('*')
      .eq('id', customerId)
      .maybeSingle();

    if (error) throw mapDbError(error);
    if (!customer) throw new AppError(404, 'NOT_FOUND', 'Customer not found.');

    if (!isSuperAdmin(auth)) {
      if (!customer.merchant_id) throw new AppError(403, 'FORBIDDEN', 'Access denied.');
      resolveMerchantAccess(auth, customer.merchant_id, {
        requireApproved: true,
        requirePermission: 'debts:read',
      });
    }

    const [ordersRes, debtsRes] = await Promise.all([
      db
        .from('orders')
        .select('id, order_number, source, status, total_rwf, created_at')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false })
        .limit(50),
      db
        .from('customer_debts')
        .select('id, reference_code, total_amount_rwf, paid_amount_rwf, outstanding_balance_rwf, status, due_date, created_at')
        .eq('customer_id', customerId)
        .order('created_at', { ascending: false }),
    ]);

    res.json({
      customer,
      orders: (ordersRes.data ?? []).map((o) => ({ ...o, total_rwf: Number(o.total_rwf ?? 0) })),
      debts: (debtsRes.data ?? []).map((d) => ({
        ...d,
        total_amount_rwf: Number(d.total_amount_rwf ?? 0),
        paid_amount_rwf: Number(d.paid_amount_rwf ?? 0),
        outstanding_balance_rwf: Number(d.outstanding_balance_rwf ?? 0),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// Helper to parse report date bounds
function parseDateBounds(reqQuery: Record<string, unknown>): { startIso: string; endIso: string } {
  const period = sanitizeString(reqQuery.period, 20) || 'month';
  const now = new Date();
  const end = new Date(now);
  end.setUTCHours(23, 59, 59, 999);

  if (period === 'custom') {
    const from = sanitizeOptionalString(reqQuery.from, 25);
    const to = sanitizeOptionalString(reqQuery.to, 25);
    const fromDate = from ? new Date(from) : new Date(now.getTime() - 30 * 86400000);
    const toDate = to ? new Date(to) : end;
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      throw new AppError(400, 'INVALID_DATE', 'Invalid custom date range.');
    }
    toDate.setUTCHours(23, 59, 59, 999);
    return { startIso: fromDate.toISOString(), endIso: toDate.toISOString() };
  }

  const start = new Date(now);
  if (period === 'day') {
    start.setUTCHours(0, 0, 0, 0);
  } else if (period === 'week') {
    start.setUTCDate(start.getUTCDate() - 6);
    start.setUTCHours(0, 0, 0, 0);
  } else {
    start.setUTCDate(start.getUTCDate() - 29);
    start.setUTCHours(0, 0, 0, 0);
  }
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

// GET /api/reports/summary — real sales, best sellers, inventory, orders, debts & commission summary
customersReportsRouter.get('/reports/summary', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const { startIso, endIso } = parseDateBounds(req.query as Record<string, unknown>);

    let merchantId: string | null = null;
    let commissionRate = 0;

    let ordersQuery = db
      .from('orders')
      .select('id, status, source, total_rwf, discount_rwf, created_at')
      .gte('created_at', startIso)
      .lte('created_at', endIso)
      .order('created_at', { ascending: true });

    let productsQuery = db
      .from('products')
      .select('id, name, sku, price_rwf, cost_price_rwf, stock_quantity, low_stock_threshold, is_active, is_archived');

    let debtsQuery = db
      .from('customer_debts')
      .select('id, total_amount_rwf, paid_amount_rwf, outstanding_balance_rwf, status, due_date');

    if (isSuperAdmin(auth)) {
      const mId = sanitizeOptionalString(req.query.merchantId, 60);
      if (mId) {
        merchantId = assertUuid(mId, 'merchant ID');
        ordersQuery = ordersQuery.eq('merchant_id', merchantId);
        productsQuery = productsQuery.eq('merchant_id', merchantId);
        debtsQuery = debtsQuery.eq('merchant_id', merchantId);
      }
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requirePermission: 'reports:read',
      });
      merchantId = access.merchantId;
      ordersQuery = ordersQuery.eq('owner_type', 'merchant').eq('merchant_id', access.merchantId);
      productsQuery = productsQuery.eq('owner_type', 'merchant').eq('merchant_id', access.merchantId);
      debtsQuery = debtsQuery.eq('merchant_id', access.merchantId);
    }

    if (merchantId) {
      const { data: mRow } = await db
        .from('merchants')
        .select('commission_rate')
        .eq('id', merchantId)
        .maybeSingle();
      commissionRate = Number(mRow?.commission_rate ?? 5);
    }

    const [ordersRes, productsRes, debtsRes] = await Promise.all([ordersQuery, productsQuery, debtsQuery]);
    if (ordersRes.error) throw mapDbError(ordersRes.error);
    if (productsRes.error) throw mapDbError(productsRes.error);
    if (debtsRes.error) throw mapDbError(debtsRes.error);

    const orders = ordersRes.data ?? [];
    const products = productsRes.data ?? [];
    const debts = debtsRes.data ?? [];

    const completedOrders = orders.filter((o) => o.status === 'completed');
    const grossRevenueRwf = completedOrders.reduce((s, o) => s + Number(o.total_rwf ?? 0), 0);
    const totalDiscountsRwf = completedOrders.reduce((s, o) => s + Number(o.discount_rwf ?? 0), 0);
    const estimatedCommissionRwf = Math.round((grossRevenueRwf * commissionRate) / 100);
    const netEarningsRwf = Math.max(grossRevenueRwf - estimatedCommissionRwf, 0);

    // Daily trend
    const dailyMap = new Map<string, { date: string; revenueRwf: number; orders: number }>();
    for (const o of orders) {
      const day = String(o.created_at).slice(0, 10);
      const entry = dailyMap.get(day) ?? { date: day, revenueRwf: 0, orders: 0 };
      entry.orders += 1;
      if (o.status === 'completed') entry.revenueRwf += Number(o.total_rwf ?? 0);
      dailyMap.set(day, entry);
    }

    // Best-selling products from completed order_items
    const completedIds = completedOrders.map((o) => String(o.id));
    const bestMap = new Map<string, { productName: string; quantitySold: number; revenueRwf: number }>();
    if (completedIds.length > 0) {
      const { data: items } = await db
        .from('order_items')
        .select('product_id, product_name_snapshot, quantity, line_total_rwf')
        .in('order_id', completedIds);

      for (const item of items ?? []) {
        const key = String(item.product_id ?? item.product_name_snapshot);
        const curr = bestMap.get(key) ?? {
          productName: String(item.product_name_snapshot ?? 'Product'),
          quantitySold: 0,
          revenueRwf: 0,
        };
        curr.quantitySold += Number(item.quantity ?? 0);
        curr.revenueRwf += Number(item.line_total_rwf ?? 0);
        bestMap.set(key, curr);
      }
    }

    const activeProducts = products.filter((p) => !p.is_archived);
    const lowStockProducts = activeProducts.filter(
      (p) => Number(p.stock_quantity) > 0 && Number(p.stock_quantity) <= Number(p.low_stock_threshold)
    );
    const outOfStockProducts = activeProducts.filter((p) => Number(p.stock_quantity) <= 0);
    const inventoryRetailValueRwf = activeProducts.reduce(
      (s, p) => s + Number(p.price_rwf ?? 0) * Number(p.stock_quantity ?? 0),
      0
    );

    const today = new Date().toISOString().slice(0, 10);
    const openDebts = debts.filter((d) => d.status !== 'settled');
    const overdueDebts = openDebts.filter((d) => d.due_date && String(d.due_date) < today);
    const totalOutstandingDebtRwf = openDebts.reduce(
      (s, d) => s + Number(d.outstanding_balance_rwf ?? 0),
      0
    );

    res.json({
      range: { startIso, endIso },
      sales: {
        grossRevenueRwf,
        totalDiscountsRwf,
        commissionRate,
        estimatedCommissionRwf,
        netEarningsRwf,
        orderCount: orders.length,
        completedCount: completedOrders.length,
        cancelledCount: orders.filter((o) => o.status === 'cancelled').length,
        posCount: orders.filter((o) => o.source === 'pos').length,
        onlineCount: orders.filter((o) => o.source === 'online').length,
      },
      trend: Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date)),
      bestSellers: Array.from(bestMap.values())
        .sort((a, b) => b.revenueRwf - a.revenueRwf)
        .slice(0, 10),
      inventory: {
        totalProducts: activeProducts.length,
        lowStockCount: lowStockProducts.length,
        outOfStockCount: outOfStockProducts.length,
        inventoryRetailValueRwf,
        lowStockItems: lowStockProducts.slice(0, 15),
      },
      debts: {
        openDebtCount: openDebts.length,
        overdueCount: overdueDebts.length,
        totalOutstandingDebtRwf,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/reports/export — CSV export of sales summary
customersReportsRouter.get('/reports/export', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const { startIso, endIso } = parseDateBounds(req.query as Record<string, unknown>);

    let query = db
      .from('orders')
      .select('order_number, source, status, subtotal_rwf, discount_rwf, total_rwf, created_at')
      .gte('created_at', startIso)
      .lte('created_at', endIso)
      .order('created_at', { ascending: false });

    if (isSuperAdmin(auth)) {
      const mId = sanitizeOptionalString(req.query.merchantId, 60);
      if (mId) query = query.eq('merchant_id', assertUuid(mId, 'merchant ID'));
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requirePermission: 'reports:read',
      });
      query = query.eq('owner_type', 'merchant').eq('merchant_id', access.merchantId);
    }

    const { data, error } = await query;
    if (error) throw mapDbError(error);

    const header = 'Order Number,Source,Status,Subtotal (RWF),Discount (RWF),Total (RWF),Date';
    const lines = (data ?? []).map((r) =>
      [r.order_number, r.source, r.status, r.subtotal_rwf, r.discount_rwf, r.total_rwf, r.created_at]
        .map(sanitizeCsvCell)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="eduka-sales-report.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    next(err);
  }
});
