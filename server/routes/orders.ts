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
} from '../lib/merchantHelpers.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const ordersRouter = Router();

ordersRouter.use('/orders', requireAuth);

const VALID_ORDER_STATUSES = new Set([
  'draft',
  'pending_payment',
  'confirmed',
  'preparing',
  'out_for_delivery',
  'completed',
  'cancelled',
]);

// GET /api/orders/export — CSV export scoped to merchant (or super_admin)
ordersRouter.get('/orders/export', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    let query = db
      .from('orders')
      .select('order_number, source, status, subtotal_rwf, discount_rwf, delivery_fee_rwf, total_rwf, contact_phone, created_at')
      .order('created_at', { ascending: false })
      .limit(1000);

    if (isSuperAdmin(auth)) {
      const mId = sanitizeOptionalString(req.query.merchantId, 60);
      if (mId) query = query.eq('merchant_id', assertUuid(mId, 'merchant ID'));
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requirePermission: 'orders:read',
      });
      query = query.eq('owner_type', 'merchant').eq('merchant_id', access.merchantId);
    }

    const { data, error } = await query;
    if (error) throw mapDbError(error, 'Failed to export orders.');

    const header = [
      'Order Number',
      'Source',
      'Status',
      'Subtotal (RWF)',
      'Discount (RWF)',
      'Delivery Fee (RWF)',
      'Total (RWF)',
      'Phone',
      'Created At',
    ].join(',');
    const lines = (data ?? []).map((row) =>
      [
        row.order_number,
        row.source,
        row.status,
        row.subtotal_rwf,
        row.discount_rwf,
        row.delivery_fee_rwf,
        row.total_rwf,
        row.contact_phone ?? '',
        row.created_at,
      ]
        .map(sanitizeCsvCell)
        .join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="eduka-orders.csv"');
    res.send([header, ...lines].join('\n'));
  } catch (err) {
    next(err);
  }
});

// GET /api/orders — list orders belonging to caller's approved merchant (or all for super_admin)
ordersRouter.get('/orders', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const statusFilter = sanitizeString(req.query.status, 30);
    const sourceFilter = sanitizeString(req.query.source, 20);
    const shopFilter = sanitizeOptionalString(req.query.shopId, 60);
    const search = sanitizeString(req.query.search, 120).toLowerCase();

    let query = db
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

    if (isSuperAdmin(auth)) {
      const mId = sanitizeOptionalString(req.query.merchantId, 60);
      if (mId) query = query.eq('merchant_id', assertUuid(mId, 'merchant ID'));
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requirePermission: 'orders:read',
      });
      query = query.eq('owner_type', 'merchant').eq('merchant_id', access.merchantId);
    }

    if (VALID_ORDER_STATUSES.has(statusFilter)) query = query.eq('status', statusFilter);
    if (sourceFilter === 'online' || sourceFilter === 'pos') query = query.eq('source', sourceFilter);
    if (shopFilter) query = query.eq('shop_id', assertUuid(shopFilter, 'shop ID'));

    const { data: orders, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load orders.');

    const rows = orders ?? [];
    const orderIds = rows.map((o) => String(o.id));
    const customerIds = Array.from(
      new Set(rows.map((o) => (o.customer_id ? String(o.customer_id) : '')).filter(Boolean))
    );

    const [itemsRes, paymentsRes, deliveriesRes, customersRes] = await Promise.all([
      orderIds.length > 0
        ? db.from('order_items').select('*').in('order_id', orderIds)
        : Promise.resolve({ data: [] }),
      orderIds.length > 0
        ? db
            .from('payments')
            .select('id, order_id, method, status, amount_rwf, payment_reference, provider_transaction_id, verified_at')
            .in('order_id', orderIds)
        : Promise.resolve({ data: [] }),
      orderIds.length > 0
        ? db
            .from('deliveries')
            .select('id, order_id, status, driver_id, fee_rwf, delivered_at, picked_up_at')
            .in('order_id', orderIds)
        : Promise.resolve({ data: [] }),
      customerIds.length > 0
        ? db.from('customers').select('id, full_name, phone, email').in('id', customerIds)
        : Promise.resolve({ data: [] }),
    ]);

    const itemCountMap = new Map<string, number>();
    for (const item of itemsRes.data ?? []) {
      const oid = String(item.order_id);
      itemCountMap.set(oid, (itemCountMap.get(oid) ?? 0) + Number(item.quantity ?? 0));
    }

    const paymentByOrder = new Map<string, Record<string, unknown>>();
    for (const p of paymentsRes.data ?? []) {
      if (p.order_id) paymentByOrder.set(String(p.order_id), p as Record<string, unknown>);
    }

    const deliveryByOrder = new Map<string, Record<string, unknown>>();
    for (const d of deliveriesRes.data ?? []) {
      if (d.order_id) deliveryByOrder.set(String(d.order_id), d as Record<string, unknown>);
    }

    const customerMap = new Map<string, { full_name: string; phone: string | null; email: string | null }>();
    for (const c of customersRes.data ?? []) {
      customerMap.set(String(c.id), {
        full_name: String(c.full_name ?? ''),
        phone: (c.phone as string | null) ?? null,
        email: (c.email as string | null) ?? null,
      });
    }

    let enriched = rows.map((o) => {
      const oid = String(o.id);
      return {
        ...o,
        subtotal_rwf: Number(o.subtotal_rwf ?? 0),
        delivery_fee_rwf: Number(o.delivery_fee_rwf ?? 0),
        discount_rwf: Number(o.discount_rwf ?? 0),
        total_rwf: Number(o.total_rwf ?? 0),
        item_count: itemCountMap.get(oid) ?? 0,
        customer: o.customer_id ? customerMap.get(String(o.customer_id)) ?? null : null,
        payment: paymentByOrder.get(oid) ?? null,
        delivery: deliveryByOrder.get(oid) ?? null,
      };
    });

    if (search) {
      enriched = enriched.filter((o) =>
        `${o.order_number} ${o.contact_phone ?? ''} ${o.customer?.full_name ?? ''}`
          .toLowerCase()
          .includes(search)
      );
    }

    res.json({ orders: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/orders/:id — full order detail with items, payment, delivery, and customer
ordersRouter.get('/orders/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const orderId = assertUuid(req.params.id, 'order ID');
    const db = getDbClient(auth);

    const { data: order, error } = await db
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (error) throw mapDbError(error);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Order not found.');

    if (!isSuperAdmin(auth)) {
      if (order.owner_type !== 'merchant' || !order.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot access E-Duka Official Store orders.');
      }
      resolveMerchantAccess(auth, order.merchant_id, {
        requireApproved: true,
        requirePermission: 'orders:read',
      });
    }

    const [itemsRes, paymentsRes, deliveryRes, customerRes, debtRes] = await Promise.all([
      db.from('order_items').select('*').eq('order_id', orderId),
      db.from('payments').select('*').eq('order_id', orderId).order('created_at', { ascending: false }),
      db.from('deliveries').select('*').eq('order_id', orderId).maybeSingle(),
      order.customer_id
        ? db.from('customers').select('*').eq('id', String(order.customer_id)).maybeSingle()
        : Promise.resolve({ data: null }),
      db.from('customer_debts').select('*').eq('order_id', orderId).maybeSingle(),
    ]);

    res.json({
      order: {
        ...order,
        subtotal_rwf: Number(order.subtotal_rwf ?? 0),
        delivery_fee_rwf: Number(order.delivery_fee_rwf ?? 0),
        discount_rwf: Number(order.discount_rwf ?? 0),
        total_rwf: Number(order.total_rwf ?? 0),
      },
      items: (itemsRes.data ?? []).map((i) => ({
        ...i,
        unit_price_rwf: Number(i.unit_price_rwf ?? 0),
        line_total_rwf: Number(i.line_total_rwf ?? 0),
      })),
      payments: (paymentsRes.data ?? []).map((p) => ({
        ...p,
        amount_rwf: Number(p.amount_rwf ?? 0),
      })),
      delivery: deliveryRes.data ?? null,
      customer: customerRes.data ?? null,
      debt: debtRes.data
        ? {
            ...debtRes.data,
            total_amount_rwf: Number(debtRes.data.total_amount_rwf ?? 0),
            paid_amount_rwf: Number(debtRes.data.paid_amount_rwf ?? 0),
            outstanding_balance_rwf: Number(debtRes.data.outstanding_balance_rwf ?? 0),
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/orders/:id/transition — atomic status change with stock restore & notifications
ordersRouter.post('/orders/:id/transition', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const orderId = assertUuid(req.params.id, 'order ID');
    const nextStatus = sanitizeString(req.body?.status, 30);
    const reason = sanitizeOptionalString(req.body?.reason, 500);

    if (!VALID_ORDER_STATUSES.has(nextStatus)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid target order status.');
    }
    if (nextStatus === 'cancelled' && !reason) {
      throw new AppError(400, 'REASON_REQUIRED', 'Please provide a reason for rejecting or cancelling this order.');
    }

    const db = getDbClient(auth);
    const { data: order, error: findErr } = await db
      .from('orders')
      .select('id, owner_type, merchant_id')
      .eq('id', orderId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Order not found.');

    if (!isSuperAdmin(auth)) {
      if (order.owner_type !== 'merchant' || !order.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Independent merchants cannot modify official store orders.');
      }
      resolveMerchantAccess(auth, order.merchant_id, {
        requireApproved: true,
        requirePermission: 'orders:write',
      });
    }

    const { data, error } = await db.rpc('transition_merchant_order_status', {
      p_order_id: orderId,
      p_next_status: nextStatus,
      p_reason: reason,
      p_actor_user_id: auth.userId,
    });

    if (error) throw mapDbError(error, 'Failed to update order status.');
    res.json({ result: data });
  } catch (err) {
    next(err);
  }
});
