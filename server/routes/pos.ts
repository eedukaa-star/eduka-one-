import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  isSuperAdmin,
  mapDbError,
  resolveMerchantAccess,
  sanitizeNonNegativeNumber,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const posRouter = Router();

posRouter.use('/pos', requireAuth);

const VALID_METHODS = new Set(['manual_cash', 'manual_bank', 'mtn_momo', 'airtel_money']);

// GET /api/pos/sales — list POS sales scoped to merchant
posRouter.get('/pos/sales', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    let query = db
      .from('orders')
      .select('*')
      .eq('source', 'pos')
      .order('created_at', { ascending: false })
      .limit(100);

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
    if (error) throw mapDbError(error, 'Failed to load POS sales.');

    res.json({
      sales: (data ?? []).map((s) => ({
        ...s,
        subtotal_rwf: Number(s.subtotal_rwf ?? 0),
        discount_rwf: Number(s.discount_rwf ?? 0),
        total_rwf: Number(s.total_rwf ?? 0),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/pos/sales — atomic POS checkout using PostgreSQL transaction RPC
// Mobile Money (mtn_momo / airtel_money) is ALWAYS recorded as 'awaiting_confirmation', NEVER 'paid'.
posRouter.post('/pos/sales', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const shopId = assertUuid(req.body?.shopId, 'shop ID');
    const createDebt = Boolean(req.body?.createDebt);
    const access = resolveMerchantAccess(auth, req.body?.merchantId, {
      requireApproved: true,
      requirePermission: 'orders:write',
    });
    if (createDebt) {
      resolveMerchantAccess(auth, access.merchantId, {
        requireApproved: true,
        requirePermission: 'debts:write',
      });
    }

    const paymentMethod = sanitizeString(req.body?.paymentMethod, 30);
    if (!VALID_METHODS.has(paymentMethod)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported payment method.');
    }

    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) {
      throw new AppError(400, 'EMPTY_CART', 'Add at least one product to record a sale.');
    }

    const items = rawItems.slice(0, 100).map((item: unknown) => {
      const obj = (item ?? {}) as { productId?: unknown; quantity?: unknown };
      const productId = assertUuid(obj.productId, 'product ID');
      const qty = Math.floor(Number(obj.quantity));
      if (!Number.isFinite(qty) || qty <= 0) {
        throw new AppError(400, 'INVALID_QUANTITY', 'Each item quantity must be at least 1.');
      }
      return { productId, quantity: qty };
    });

    const discountRwf =
      req.body?.discountRwf !== undefined
        ? sanitizeNonNegativeNumber(req.body.discountRwf, 'Discount (RWF)')
        : 0;
    const idempotencyKey = sanitizeOptionalString(req.body?.idempotencyKey, 120);
    const customerId = req.body?.customerId ? assertUuid(req.body.customerId, 'customer ID') : null;
    const customerName = sanitizeOptionalString(req.body?.customerName, 140);
    const customerPhone = sanitizeOptionalString(req.body?.customerPhone, 40);
    const paidNowRwf =
      createDebt && req.body?.paidNowRwf !== undefined
        ? sanitizeNonNegativeNumber(req.body.paidNowRwf, 'Amount paid now (RWF)')
        : null;
    const debtDueDate = sanitizeOptionalString(req.body?.debtDueDate, 20);
    const payerPhone = sanitizeOptionalString(req.body?.payerPhone, 40);
    const providerRef = sanitizeOptionalString(req.body?.providerRef, 100);
    const notes = sanitizeString(req.body?.notes, 500);

    if (createDebt && !customerId && !customerName) {
      throw new AppError(400, 'CUSTOMER_REQUIRED', 'Select or enter a customer name to record a credit sale.');
    }

    const { data, error } = await db.rpc('create_pos_sale', {
      p_merchant_id: access.merchantId,
      p_shop_id: shopId,
      p_actor_user_id: auth.userId,
      p_items: items,
      p_payment_method: paymentMethod,
      p_discount_rwf: discountRwf,
      p_idempotency_key: idempotencyKey,
      p_customer_id: customerId,
      p_customer_name: customerName,
      p_customer_phone: customerPhone,
      p_create_debt: createDebt,
      p_paid_now_rwf: paidNowRwf,
      p_debt_due_date: debtDueDate,
      p_payer_phone: payerPhone,
      p_provider_ref: providerRef,
      p_notes: notes,
    });

    if (error) throw mapDbError(error, 'Failed to record POS sale.');

    // Fetch created order & items for receipt rendering
    const saleResult = data as { order_id?: string; duplicate?: boolean };
    let receipt: Record<string, unknown> | null = null;
    if (saleResult?.order_id) {
      const [ordRes, itemsRes] = await Promise.all([
        db.from('orders').select('*').eq('id', saleResult.order_id).maybeSingle(),
        db.from('order_items').select('*').eq('order_id', saleResult.order_id),
      ]);
      receipt = {
        order: ordRes.data,
        items: itemsRes.data ?? [],
      };
    }

    res.status(saleResult?.duplicate ? 200 : 201).json({
      sale: data,
      receipt,
    });
  } catch (err) {
    next(err);
  }
});
