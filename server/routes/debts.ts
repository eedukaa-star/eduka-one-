import crypto from 'node:crypto';
import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  isSuperAdmin,
  logMerchantActivity,
  mapDbError,
  resolveMerchantAccess,
  sanitizeNonNegativeNumber,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.ts';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.ts';
import { AppError } from '../middleware/errorHandler.ts';

export const debtsRouter = Router();

debtsRouter.use('/debts', requireAuth);

const VALID_METHODS = new Set(['manual_cash', 'manual_bank', 'mtn_momo', 'airtel_money']);

// GET /api/debts — strictly isolated per merchant (or all for super_admin)
debtsRouter.get('/debts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const statusFilter = sanitizeString(req.query.status, 20);
    const search = sanitizeString(req.query.search, 120).toLowerCase();

    let query = db
      .from('customer_debts')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(200);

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

    if (['unpaid', 'partial', 'settled'].includes(statusFilter)) {
      query = query.eq('status', statusFilter);
    }

    const { data: debts, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load customer debts.');

    const rows = debts ?? [];
    const customerIds = Array.from(new Set(rows.map((d) => String(d.customer_id))));
    const { data: customers } =
      customerIds.length > 0
        ? await db.from('customers').select('id, full_name, phone, email').in('id', customerIds)
        : { data: [] };

    const customerMap = new Map<string, { full_name: string; phone: string | null; email: string | null }>();
    for (const c of customers ?? []) {
      customerMap.set(String(c.id), {
        full_name: String(c.full_name ?? ''),
        phone: (c.phone as string | null) ?? null,
        email: (c.email as string | null) ?? null,
      });
    }

    const today = new Date().toISOString().slice(0, 10);
    let enriched = rows.map((d) => {
      const outstanding = Number(d.outstanding_balance_rwf ?? Math.max(Number(d.total_amount_rwf) - Number(d.paid_amount_rwf), 0));
      const isOverdue =
        d.status !== 'settled' &&
        Boolean(d.due_date) &&
        String(d.due_date) < today &&
        outstanding > 0;
      return {
        ...d,
        total_amount_rwf: Number(d.total_amount_rwf ?? 0),
        paid_amount_rwf: Number(d.paid_amount_rwf ?? 0),
        outstanding_balance_rwf: outstanding,
        is_overdue: isOverdue,
        customer: customerMap.get(String(d.customer_id)) ?? null,
      };
    });

    if (statusFilter === 'overdue') {
      enriched = enriched.filter((d) => d.is_overdue);
    }

    if (search) {
      enriched = enriched.filter((d) =>
        `${d.reference_code} ${d.customer?.full_name ?? ''} ${d.customer?.phone ?? ''}`
          .toLowerCase()
          .includes(search)
      );
    }

    res.json({ debts: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/debts/:id — debt statement with payment history
debtsRouter.get('/debts/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const debtId = assertUuid(req.params.id, 'debt ID');
    const db = getDbClient(auth);

    const { data: debt, error } = await db
      .from('customer_debts')
      .select('*')
      .eq('id', debtId)
      .maybeSingle();

    if (error) throw mapDbError(error);
    if (!debt) throw new AppError(404, 'NOT_FOUND', 'Debt record not found.');

    if (!isSuperAdmin(auth)) {
      if (!debt.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'You cannot access this debt record.');
      }
      resolveMerchantAccess(auth, debt.merchant_id, {
        requireApproved: true,
        requirePermission: 'debts:read',
      });
    }

    const [customerRes, paymentsRes] = await Promise.all([
      db.from('customers').select('*').eq('id', String(debt.customer_id)).maybeSingle(),
      db
        .from('debt_payments')
        .select('*')
        .eq('debt_id', debtId)
        .order('created_at', { ascending: false }),
    ]);

    res.json({
      debt: {
        ...debt,
        total_amount_rwf: Number(debt.total_amount_rwf ?? 0),
        paid_amount_rwf: Number(debt.paid_amount_rwf ?? 0),
        outstanding_balance_rwf: Number(debt.outstanding_balance_rwf ?? 0),
      },
      customer: customerRes.data ?? null,
      payments: (paymentsRes.data ?? []).map((p) => ({
        ...p,
        amount_rwf: Number(p.amount_rwf ?? 0),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/debts — manually record a customer debt (strictly merchant-scoped)
debtsRouter.post('/debts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const access = resolveMerchantAccess(auth, req.body?.merchantId, {
      requireApproved: true,
      requirePermission: 'debts:write',
    });

    const totalAmountRwf = sanitizeNonNegativeNumber(req.body?.totalAmountRwf, 'Total amount (RWF)');
    const paidAmountRwf =
      req.body?.paidAmountRwf !== undefined
        ? sanitizeNonNegativeNumber(req.body.paidAmountRwf, 'Paid amount (RWF)')
        : 0;
    const dueDate = sanitizeOptionalString(req.body?.dueDate, 20);
    const notes = sanitizeString(req.body?.notes, 500);
    let customerId = req.body?.customerId ? assertUuid(req.body.customerId, 'customer ID') : null;
    const customerName = sanitizeString(req.body?.customerName, 140);
    const customerPhone = sanitizeOptionalString(req.body?.customerPhone, 40);

    if (totalAmountRwf <= 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Total debt amount must be greater than 0 RWF.');
    }
    if (paidAmountRwf > totalAmountRwf) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Paid amount cannot exceed total amount.');
    }

    if (customerId) {
      const { data: existingCust } = await db
        .from('customers')
        .select('id')
        .eq('id', customerId)
        .eq('merchant_id', access.merchantId)
        .maybeSingle();
      if (!existingCust) {
        throw new AppError(403, 'INVALID_CUSTOMER', 'Customer does not belong to your merchant account.');
      }
    } else {
      if (!customerName) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Customer name is required.');
      }
      const { data: newCust, error: custErr } = await db
        .from('customers')
        .insert({
          merchant_id: access.merchantId,
          full_name: customerName,
          phone: customerPhone,
        })
        .select('id')
        .single();
      if (custErr || !newCust) throw mapDbError(custErr ?? { code: 'DATABASE_ERROR' });
      customerId = String(newCust.id);
    }

    const status =
      paidAmountRwf >= totalAmountRwf ? 'settled' : paidAmountRwf > 0 ? 'partial' : 'unpaid';
    const refCode = `ADN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const { data: debt, error } = await db
      .from('customer_debts')
      .insert({
        reference_code: refCode,
        merchant_id: access.merchantId,
        customer_id: customerId,
        currency: 'RWF',
        total_amount_rwf: totalAmountRwf,
        paid_amount_rwf: paidAmountRwf,
        due_date: dueDate,
        status,
        notes,
        recorded_by: auth.userId,
      })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to record customer debt.');

    await logMerchantActivity(db, {
      merchantId: access.merchantId,
      actorUserId: auth.userId,
      action: 'debt.created',
      entityType: 'customer_debt',
      entityId: String(debt.id),
      summary: `Created debt ${refCode} (${totalAmountRwf} RWF).`,
    });

    res.status(201).json({ debt });
  } catch (err) {
    next(err);
  }
});

// POST /api/debts/:id/payments — atomic partial/full payment using record_debt_payment RPC
debtsRouter.post('/debts/:id/payments', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const debtId = assertUuid(req.params.id, 'debt ID');
    const db = getDbClient(auth);

    const { data: debt, error: findErr } = await db
      .from('customer_debts')
      .select('id, merchant_id')
      .eq('id', debtId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!debt) throw new AppError(404, 'NOT_FOUND', 'Debt record not found.');

    if (!isSuperAdmin(auth)) {
      if (!debt.merchant_id) throw new AppError(403, 'FORBIDDEN', 'Access denied.');
      resolveMerchantAccess(auth, debt.merchant_id, {
        requireApproved: true,
        requirePermission: 'debts:write',
      });
    }

    const amountRwf = sanitizeNonNegativeNumber(req.body?.amountRwf, 'Payment amount (RWF)');
    const method = sanitizeString(req.body?.method, 30);
    if (!VALID_METHODS.has(method)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported payment method.');
    }

    const { data, error } = await db.rpc('record_debt_payment', {
      p_debt_id: debtId,
      p_amount_rwf: amountRwf,
      p_method: method,
      p_reference_code: sanitizeString(req.body?.referenceCode, 100),
      p_notes: sanitizeString(req.body?.notes, 500),
      p_actor_user_id: auth.userId,
    });

    if (error) throw mapDbError(error, 'Failed to record debt payment.');
    res.status(201).json({ payment: data });
  } catch (err) {
    next(err);
  }
});
