import crypto from 'node:crypto';
import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  getPublicProductImageUrl,
  mapDbError,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import {
  buildSellerPaymentSnapshot,
  detectPaymentSnapshotColumn,
  readPaymentSnapshot,
  resolveAuthoritativeShopPayment,
  savePaymentSnapshot,
  type PaymentMethod,
  type SellerPaymentSnapshot,
} from '../lib/paymentRouting.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const customerRouter = Router();

customerRouter.use('/customer', requireAuth);

const VALID_PAYMENT_METHODS = new Set(['manual_cash', 'mtn_momo', 'airtel_money', 'manual_bank']);
const VALID_SUPPORT_CATEGORIES = new Set([
  'general',
  'order_complaint',
  'payment',
  'delivery',
  'account',
  'merchant_report',
]);
const VALID_REPORT_REASONS = new Set(['spam', 'harassment', 'misleading', 'inappropriate', 'other']);

function generateTicketNumber(): string {
  const now = new Date();
  const stamp = `${String(now.getUTCFullYear()).slice(-2)}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(now.getUTCDate()).padStart(2, '0')}`;
  return `SUP-${stamp}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function ensureUserCart(db: ReturnType<typeof getDbClient>, userId: string): Promise<string> {
  const { data: existing } = await db
    .from('carts')
    .select('id')
    .eq('user_id', userId)
    .maybeSingle();
  if (existing?.id) return String(existing.id);

  const { data: created, error } = await db
    .from('carts')
    .insert({ user_id: userId, currency: 'RWF' })
    .select('id')
    .single();
  if (error) {
    // Handle concurrent creation race gracefully
    const { data: retry } = await db.from('carts').select('id').eq('user_id', userId).maybeSingle();
    if (retry?.id) return String(retry.id);
    throw mapDbError(error, 'Failed to initialize shopping cart.');
  }
  return String(created.id);
}

async function lookupDeliveryFee(
  db: ReturnType<typeof getDbClient>,
  district: string | null | undefined,
  sellerSubtotal: number
): Promise<{ feeRwf: number; thresholdRwf: number | null; estimatedHours: number }> {
  const cleanDistrict = (district ?? '').trim();
  const { data: zones, error } = await db
    .from('delivery_fee_zones')
    .select('district, base_fee_rwf, free_delivery_threshold_rwf, estimated_hours')
    .eq('is_active', true);

  let baseFee = 3500;
  let threshold: number | null = 200000;
  let estHours = 48;

  if (!error && Array.isArray(zones) && zones.length > 0) {
    const matched =
      zones.find((z) => String(z.district).toLowerCase() === cleanDistrict.toLowerCase()) ??
      zones.find((z) => String(z.district).toLowerCase() === 'default');
    if (matched) {
      baseFee = Number(matched.base_fee_rwf ?? 3500);
      threshold =
        matched.free_delivery_threshold_rwf !== null
          ? Number(matched.free_delivery_threshold_rwf)
          : null;
      estHours = Number(matched.estimated_hours ?? 48);
    }
  } else if (['gasabo', 'kicukiro', 'nyarugenge'].includes(cleanDistrict.toLowerCase())) {
    baseFee = 1500;
    threshold = 100000;
    estHours = 6;
  }

  const feeRwf = threshold !== null && sellerSubtotal >= threshold ? 0 : baseFee;
  return { feeRwf, thresholdRwf: threshold, estimatedHours: estHours };
}

function getPaymentInstructions(method: string, reference: string, amountRwf: number): string {
  const amt = Math.round(amountRwf).toLocaleString('en-RW');
  if (method === 'mtn_momo') {
    return `Pay ${amt} RWF via MTN MoMo using reference ${reference}. Your order stays awaiting confirmation until verified by an authorized provider callback or E-Duka operator.`;
  }
  if (method === 'airtel_money') {
    return `Pay ${amt} RWF via Airtel Money using reference ${reference}. Your order stays awaiting confirmation until verified by an authorized provider callback or E-Duka operator.`;
  }
  if (method === 'manual_bank') {
    return `Transfer ${amt} RWF and include payment reference ${reference}. Orders remain awaiting confirmation until payment receipt is verified.`;
  }
  return `Cash on Delivery: prepare ${amt} RWF when your E-Duka Delivery rider arrives. Reference: ${reference}.`;
}

// ---------------------------------------------------------------------------
// 1. Summary Dashboard & Profile Management
// ---------------------------------------------------------------------------

// GET /api/customer/summary
customerRouter.get('/customer/summary', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const [cartRes, ordersRes, unreadRes, favProdRes, custRowsRes] = await Promise.all([
      db.from('carts').select('id').eq('user_id', auth.userId).maybeSingle(),
      db.from('orders').select('id, status').eq('user_id', auth.userId),
      db
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', auth.userId)
        .eq('is_read', false),
      db
        .from('favorite_products')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', auth.userId),
      db.from('customers').select('id').eq('user_id', auth.userId),
    ]);

    let cartItemsCount = 0;
    if (cartRes.data?.id) {
      const { data: ciData } = await db
        .from('cart_items')
        .select('quantity')
        .eq('cart_id', String(cartRes.data.id));
      cartItemsCount = (ciData ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);
    }

    const orders = ordersRes.data ?? [];
    const activeOrdersCount = orders.filter(
      (o) => !['completed', 'cancelled', 'draft'].includes(String(o.status))
    ).length;

    let activeDeliveriesCount = 0;
    if (orders.length > 0) {
      const { count } = await db
        .from('deliveries')
        .select('id', { count: 'exact', head: true })
        .in('order_id', orders.map((o) => String(o.id)))
        .in('status', ['pending_assignment', 'assigned', 'picked_up', 'in_transit']);
      activeDeliveriesCount = count ?? 0;
    }

    let outstandingDebtsRwf = 0;
    const customerIds = (custRowsRes.data ?? []).map((c) => String(c.id));
    if (customerIds.length > 0) {
      const { data: debtData } = await db
        .from('customer_debts')
        .select('outstanding_balance_rwf, status')
        .in('customer_id', customerIds);
      outstandingDebtsRwf = (debtData ?? [])
        .filter((d) => d.status !== 'settled')
        .reduce((sum, d) => sum + Number(d.outstanding_balance_rwf ?? 0), 0);
    }

    res.json({
      summary: {
        cartItemsCount,
        totalOrdersCount: orders.length,
        activeOrdersCount,
        activeDeliveriesCount,
        outstandingDebtsRwf,
        unreadNotificationsCount: unreadRes.error ? 0 : unreadRes.count ?? 0,
        favoritesCount: favProdRes.error ? 0 : favProdRes.count ?? 0,
      },
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/customer/profile
customerRouter.get('/customer/profile', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const { data, error } = await db
      .from('profiles')
      .select('id, email, full_name, phone, preferred_language, avatar_url, is_active, created_at, updated_at')
      .eq('id', auth.userId)
      .maybeSingle();

    if (error) throw mapDbError(error, 'Failed to load profile.');

    res.json({
      profile: data
        ? {
            ...data,
            avatar_public_url:
              typeof data.avatar_url === 'string' && data.avatar_url.startsWith('http')
                ? data.avatar_url
                : getPublicProductImageUrl(data.avatar_url as string | null),
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/customer/profile
customerRouter.patch('/customer/profile', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const patch: Record<string, unknown> = {};
    if (req.body?.fullName !== undefined) {
      const fullName = sanitizeString(req.body.fullName, 140);
      if (!fullName) throw new AppError(400, 'VALIDATION_ERROR', 'Full name cannot be empty.');
      patch.full_name = fullName;
    }
    if (req.body?.phone !== undefined) {
      patch.phone = sanitizeOptionalString(req.body.phone, 40);
    }
    if (req.body?.preferredLanguage !== undefined) {
      const lang = sanitizeString(req.body.preferredLanguage, 10);
      if (lang !== 'en' && lang !== 'rw') {
        throw new AppError(400, 'VALIDATION_ERROR', 'Language must be en or rw.');
      }
      patch.preferred_language = lang;
    }
    if (req.body?.avatarUrl !== undefined) {
      const rawUrl = sanitizeOptionalString(req.body.avatarUrl, 500);
      if (rawUrl && /^javascript:|^data:/i.test(rawUrl)) {
        throw new AppError(400, 'INVALID_URL', 'Invalid profile photo reference.');
      }
      patch.avatar_url = rawUrl;
    }

    if (Object.keys(patch).length === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'No profile fields provided to update.');
    }

    const { data, error } = await db
      .from('profiles')
      .update(patch)
      .eq('id', auth.userId)
      .select('id, email, full_name, phone, preferred_language, avatar_url, is_active, created_at, updated_at')
      .single();

    if (error) throw mapDbError(error, 'Failed to update profile.');

    res.json({
      profile: {
        ...data,
        avatar_public_url:
          typeof data.avatar_url === 'string' && data.avatar_url.startsWith('http')
            ? data.avatar_url
            : getPublicProductImageUrl(data.avatar_url as string | null),
      },
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 2. Customer Delivery Addresses
// ---------------------------------------------------------------------------

// GET /api/customer/addresses
customerRouter.get('/customer/addresses', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const { data, error } = await db
      .from('customer_addresses')
      .select('*')
      .eq('user_id', auth.userId)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) throw mapDbError(error, 'Failed to load addresses.');
    res.json({ addresses: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/addresses
customerRouter.post('/customer/addresses', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const label = sanitizeString(req.body?.label, 60) || 'Home';
    const recipientName = sanitizeString(req.body?.recipientName, 140);
    const phone = sanitizeString(req.body?.phone, 40);
    const province = sanitizeString(req.body?.province, 80);
    const district = sanitizeString(req.body?.district, 80);
    const sector = sanitizeString(req.body?.sector, 80);
    const cell = sanitizeString(req.body?.cell, 80);
    const village = sanitizeString(req.body?.village, 80);
    const streetLandmark = sanitizeString(req.body?.streetLandmark, 200);
    const directions = sanitizeString(req.body?.directions, 400);
    const requestedDefault = Boolean(req.body?.isDefault);

    if (!recipientName || !phone || !province || !district) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Recipient name, phone number, province, and district are required.'
      );
    }

    const { count } = await db
      .from('customer_addresses')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', auth.userId);

    const shouldBeDefault = requestedDefault || (count ?? 0) === 0;
    if (shouldBeDefault) {
      await db
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('user_id', auth.userId)
        .eq('is_default', true);
    }

    const { data, error } = await db
      .from('customer_addresses')
      .insert({
        user_id: auth.userId,
        label,
        recipient_name: recipientName,
        phone,
        province,
        district,
        sector,
        cell,
        village,
        street_landmark: streetLandmark,
        directions,
        is_default: shouldBeDefault,
      })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to save address.');
    res.status(201).json({ address: data });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/customer/addresses/:id
customerRouter.patch('/customer/addresses/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const addressId = assertUuid(req.params.id, 'address ID');
    const db = getDbClient(auth);

    const { data: existing } = await db
      .from('customer_addresses')
      .select('id, user_id')
      .eq('id', addressId)
      .maybeSingle();

    if (!existing || String(existing.user_id) !== auth.userId) {
      throw new AppError(404, 'NOT_FOUND', 'Address not found.');
    }

    const patch: Record<string, unknown> = {};
    if (req.body?.label !== undefined) patch.label = sanitizeString(req.body.label, 60) || 'Home';
    if (req.body?.recipientName !== undefined) {
      const val = sanitizeString(req.body.recipientName, 140);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Recipient name is required.');
      patch.recipient_name = val;
    }
    if (req.body?.phone !== undefined) {
      const val = sanitizeString(req.body.phone, 40);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Phone number is required.');
      patch.phone = val;
    }
    if (req.body?.province !== undefined) {
      const val = sanitizeString(req.body.province, 80);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Province is required.');
      patch.province = val;
    }
    if (req.body?.district !== undefined) {
      const val = sanitizeString(req.body.district, 80);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'District is required.');
      patch.district = val;
    }
    if (req.body?.sector !== undefined) patch.sector = sanitizeString(req.body.sector, 80);
    if (req.body?.cell !== undefined) patch.cell = sanitizeString(req.body.cell, 80);
    if (req.body?.village !== undefined) patch.village = sanitizeString(req.body.village, 80);
    if (req.body?.streetLandmark !== undefined) patch.street_landmark = sanitizeString(req.body.streetLandmark, 200);
    if (req.body?.directions !== undefined) patch.directions = sanitizeString(req.body.directions, 400);

    if (req.body?.isDefault === true) {
      await db
        .from('customer_addresses')
        .update({ is_default: false })
        .eq('user_id', auth.userId)
        .eq('is_default', true);
      patch.is_default = true;
    }

    const { data, error } = await db
      .from('customer_addresses')
      .update(patch)
      .eq('id', addressId)
      .eq('user_id', auth.userId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to update address.');
    res.json({ address: data });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/addresses/:id/default
customerRouter.post('/customer/addresses/:id/default', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const addressId = assertUuid(req.params.id, 'address ID');
    const db = getDbClient(auth);

    const { data: existing } = await db
      .from('customer_addresses')
      .select('id, user_id')
      .eq('id', addressId)
      .maybeSingle();

    if (!existing || String(existing.user_id) !== auth.userId) {
      throw new AppError(404, 'NOT_FOUND', 'Address not found.');
    }

    await db
      .from('customer_addresses')
      .update({ is_default: false })
      .eq('user_id', auth.userId)
      .eq('is_default', true);

    const { data, error } = await db
      .from('customer_addresses')
      .update({ is_default: true })
      .eq('id', addressId)
      .eq('user_id', auth.userId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to set default address.');
    res.json({ address: data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/customer/addresses/:id
customerRouter.delete('/customer/addresses/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const addressId = assertUuid(req.params.id, 'address ID');
    const db = getDbClient(auth);

    const { data: existing } = await db
      .from('customer_addresses')
      .select('id, user_id, is_default')
      .eq('id', addressId)
      .maybeSingle();

    if (!existing || String(existing.user_id) !== auth.userId) {
      throw new AppError(404, 'NOT_FOUND', 'Address not found.');
    }

    const { error } = await db
      .from('customer_addresses')
      .delete()
      .eq('id', addressId)
      .eq('user_id', auth.userId);

    if (error) throw mapDbError(error, 'Failed to delete address.');

    if (existing.is_default) {
      const { data: nextAddr } = await db
        .from('customer_addresses')
        .select('id')
        .eq('user_id', auth.userId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (nextAddr?.id) {
        await db
          .from('customer_addresses')
          .update({ is_default: true })
          .eq('id', String(nextAddr.id))
          .eq('user_id', auth.userId);
      }
    }

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 3. Shopping Cart (Multi-merchant aware, server-calculated totals)
// ---------------------------------------------------------------------------

// GET /api/customer/cart
customerRouter.get('/customer/cart', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const previewDistrict = sanitizeOptionalString(req.query.district, 80);

    const cartId = await ensureUserCart(db, auth.userId);

    const { data: rawItems, error } = await db
      .from('cart_items')
      .select('id, product_id, quantity, created_at, updated_at')
      .eq('cart_id', cartId)
      .order('created_at', { ascending: true });

    if (error) throw mapDbError(error, 'Failed to load shopping cart.');

    const items = rawItems ?? [];
    if (items.length === 0) {
      res.json({
        cart: {
          id: cartId,
          items: [],
          groups: [],
          subtotalRwf: 0,
          deliveryFeeRwf: 0,
          totalRwf: 0,
          itemCount: 0,
          hasIssues: false,
          sellerCount: 0,
        },
      });
      return;
    }

    const productIds = items.map((i) => String(i.product_id));
    const [prodRes, imgRes] = await Promise.all([
      db
        .from('products')
        .select('id, owner_type, merchant_id, shop_id, name, price_rwf, stock_quantity, is_active, is_archived')
        .in('id', productIds),
      db
        .from('product_images')
        .select('product_id, storage_path, is_primary, sort_order')
        .in('product_id', productIds)
        .order('is_primary', { ascending: false })
        .order('sort_order', { ascending: true }),
    ]);

    const prodMap = new Map<string, Record<string, unknown>>();
    for (const p of (prodRes.data ?? []) as Array<Record<string, unknown>>) {
      prodMap.set(String(p.id), p);
    }

    const merchantIds = Array.from(
      new Set(
        Array.from(prodMap.values())
          .map((p) => (p.merchant_id ? String(p.merchant_id) : ''))
          .filter(Boolean)
      )
    );
    const { data: merchants } =
      merchantIds.length > 0
        ? await db.from('merchants').select('id, business_name, status').in('id', merchantIds)
        : { data: [] };

    const merchantMap = new Map<string, { business_name: string; status: string }>();
    for (const m of merchants ?? []) {
      merchantMap.set(String(m.id), {
        business_name: String(m.business_name ?? ''),
        status: String(m.status ?? 'pending'),
      });
    }

    const primaryImg = new Map<string, string | null>();
    for (const img of (imgRes.data ?? []) as Array<{ product_id: string; storage_path: string }>) {
      const pid = String(img.product_id);
      if (!primaryImg.has(pid)) {
        primaryImg.set(pid, getPublicProductImageUrl(img.storage_path));
      }
    }

    let subtotalRwf = 0;
    let itemCount = 0;
    let hasIssues = false;

    const groupMap = new Map<
      string,
      {
        sellerKey: string;
        ownerType: 'official_store' | 'merchant';
        merchantId: string | null;
        primaryShopId: string | null;
        sellerName: string;
        subtotalRwf: number;
        deliveryFeeRwf: number;
        freeDeliveryThresholdRwf: number | null;
        items: Array<Record<string, unknown>>;
      }
    >();

    const enrichedItems = items.map((ci) => {
      const pid = String(ci.product_id);
      const qty = Number(ci.quantity ?? 0);
      const prod = prodMap.get(pid);
      const merchant = prod?.merchant_id ? merchantMap.get(String(prod.merchant_id)) ?? null : null;
      const isAvailable =
        Boolean(prod) &&
        Boolean(prod?.is_active) &&
        !prod?.is_archived &&
        (prod?.owner_type === 'official_store' || merchant?.status === 'approved');
      const stock = Number(prod?.stock_quantity ?? 0);
      const unitPrice = Number(prod?.price_rwf ?? 0);
      const lineTotal = isAvailable ? unitPrice * qty : 0;
      const insufficientStock = isAvailable && qty > stock;

      if (!isAvailable || insufficientStock) hasIssues = true;
      itemCount += qty;
      subtotalRwf += lineTotal;

      const ownerType: 'official_store' | 'merchant' =
        prod?.owner_type === 'official_store' ? 'official_store' : 'merchant';
      const merchantId = ownerType === 'merchant' && prod?.merchant_id ? String(prod.merchant_id) : null;
      const shopId = prod?.shop_id ? String(prod.shop_id) : null;
      const sellerKey = ownerType === 'official_store' ? 'official_store' : `merchant:${merchantId}`;
      const sellerName =
        ownerType === 'official_store'
          ? 'E-Duka Official Store'
          : merchant?.business_name ?? 'Independent Merchant';

      const itemObj = {
        id: String(ci.id),
        product_id: pid,
        quantity: qty,
        name: (prod?.name as string | undefined) ?? 'Unavailable Product',
        owner_type: ownerType,
        merchant_id: merchantId,
        shop_id: shopId,
        seller_name: sellerName,
        unit_price_rwf: unitPrice,
        line_total_rwf: lineTotal,
        stock_quantity: stock,
        is_available: isAvailable,
        insufficient_stock: insufficientStock,
        image_url: primaryImg.get(pid) ?? null,
      };

      const g = groupMap.get(sellerKey) ?? {
        sellerKey,
        ownerType,
        merchantId,
        primaryShopId: shopId,
        sellerName,
        subtotalRwf: 0,
        deliveryFeeRwf: 0,
        freeDeliveryThresholdRwf: null,
        items: [],
      };
      if (!g.primaryShopId && shopId) g.primaryShopId = shopId;
      g.subtotalRwf += lineTotal;
      g.items.push(itemObj);
      groupMap.set(sellerKey, g);

      return itemObj;
    });

    let deliveryFeeRwf = 0;
    const groups = [];
    for (const g of groupMap.values()) {
      const [feeInfo, payResolved] = await Promise.all([
        lookupDeliveryFee(db, previewDistrict, g.subtotalRwf),
        resolveAuthoritativeShopPayment(db, {
          ownerType: g.ownerType,
          merchantId: g.merchantId,
          shopId: g.primaryShopId,
        }),
      ]);
      g.deliveryFeeRwf = g.subtotalRwf > 0 ? feeInfo.feeRwf : 0;
      g.freeDeliveryThresholdRwf = feeInfo.thresholdRwf;
      deliveryFeeRwf += g.deliveryFeeRwf;

      const mtnConfigured = Boolean(payResolved.details.mtnMomoPhone || payResolved.details.mtnMomoCode);
      const airtelConfigured = Boolean(
        payResolved.details.airtelMoneyPhone || payResolved.details.airtelMoneyCode
      );
      const displaySellerName = payResolved.sellerName || g.sellerName;
      const paymentInfo = {
        ownerType: g.ownerType,
        merchantId: g.ownerType === 'official_store' ? null : g.merchantId,
        shopId: payResolved.shopId,
        shopName: payResolved.shopName,
        sellerName: displaySellerName,
        ownershipValid: payResolved.ownershipValid,
        mtnMomoPhone: payResolved.details.mtnMomoPhone,
        mtnMomoCode: payResolved.details.mtnMomoCode,
        airtelMoneyPhone: payResolved.details.airtelMoneyPhone,
        airtelMoneyCode: payResolved.details.airtelMoneyCode,
        mtnConfigured,
        airtelConfigured,
        mtnWarning: mtnConfigured
          ? null
          : `${displaySellerName} has not configured MTN MoMo payment details yet. Do NOT send money to the shop hotline phone number.`,
        airtelWarning: airtelConfigured
          ? null
          : `${displaySellerName} has not configured Airtel Money payment details yet. Do NOT send money to the shop hotline phone number.`,
      };

      const { primaryShopId: _omitShopId, ...publicGroup } = g;
      groups.push({ ...publicGroup, paymentInfo });
    }

    res.json({
      cart: {
        id: cartId,
        items: enrichedItems,
        groups,
        subtotalRwf,
        deliveryFeeRwf,
        totalRwf: subtotalRwf + deliveryFeeRwf,
        itemCount,
        hasIssues,
        sellerCount: groups.length,
        previewDistrict: previewDistrict || 'Default',
      },
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/cart/items — add item or increment existing (no duplicates!)
customerRouter.post('/customer/cart/items', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const productId = assertUuid(req.body?.productId, 'product ID');
    const quantity = Math.floor(Number(req.body?.quantity ?? 1));

    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 500) {
      throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be between 1 and 500.');
    }

    const { data: prod, error: prodErr } = await db
      .from('products')
      .select('id, name, owner_type, merchant_id, stock_quantity, is_active, is_archived')
      .eq('id', productId)
      .maybeSingle();

    if (prodErr) throw mapDbError(prodErr);
    if (!prod || !prod.is_active || prod.is_archived) {
      throw new AppError(404, 'PRODUCT_UNAVAILABLE', 'This product is not currently available.');
    }

    if (prod.owner_type === 'merchant') {
      const { data: mer } = await db
        .from('merchants')
        .select('status')
        .eq('id', String(prod.merchant_id))
        .maybeSingle();
      if (!mer || mer.status !== 'approved') {
        throw new AppError(400, 'PRODUCT_UNAVAILABLE', 'This merchant is not currently active.');
      }
    }

    const cartId = await ensureUserCart(db, auth.userId);
    const { data: existing } = await db
      .from('cart_items')
      .select('id, quantity')
      .eq('cart_id', cartId)
      .eq('product_id', productId)
      .maybeSingle();

    const targetQty = (existing ? Number(existing.quantity) : 0) + quantity;
    if (targetQty > Number(prod.stock_quantity ?? 0)) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `Only ${prod.stock_quantity} unit(s) of "${prod.name}" are currently in stock.`
      );
    }

    if (existing) {
      const { data: updated, error } = await db
        .from('cart_items')
        .update({ quantity: targetQty })
        .eq('id', String(existing.id))
        .select('*')
        .single();
      if (error) throw mapDbError(error, 'Failed to update cart item.');
      res.status(200).json({ item: updated });
      return;
    }

    const { data: inserted, error } = await db
      .from('cart_items')
      .insert({ cart_id: cartId, product_id: productId, quantity: targetQty })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to add product to cart.');
    res.status(201).json({ item: inserted });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/customer/cart/items/:id
customerRouter.patch('/customer/cart/items/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const itemId = assertUuid(req.params.id, 'cart item ID');
    const quantity = Math.floor(Number(req.body?.quantity));

    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 500) {
      throw new AppError(400, 'INVALID_QUANTITY', 'Quantity must be between 1 and 500.');
    }

    const cartId = await ensureUserCart(db, auth.userId);
    const { data: existing } = await db
      .from('cart_items')
      .select('id, cart_id, product_id')
      .eq('id', itemId)
      .eq('cart_id', cartId)
      .maybeSingle();

    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', 'Cart item not found.');
    }

    const { data: prod } = await db
      .from('products')
      .select('name, stock_quantity, is_active, is_archived')
      .eq('id', String(existing.product_id))
      .maybeSingle();

    if (!prod || !prod.is_active || prod.is_archived) {
      throw new AppError(409, 'PRODUCT_UNAVAILABLE', 'This product is no longer available.');
    }
    if (quantity > Number(prod.stock_quantity ?? 0)) {
      throw new AppError(
        409,
        'INSUFFICIENT_STOCK',
        `Only ${prod.stock_quantity} unit(s) of "${prod.name}" are currently in stock.`
      );
    }

    const { data: updated, error } = await db
      .from('cart_items')
      .update({ quantity })
      .eq('id', itemId)
      .eq('cart_id', cartId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to update cart quantity.');
    res.json({ item: updated });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/customer/cart/items/:id
customerRouter.delete('/customer/cart/items/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const itemId = assertUuid(req.params.id, 'cart item ID');
    const cartId = await ensureUserCart(db, auth.userId);

    const { error } = await db
      .from('cart_items')
      .delete()
      .eq('id', itemId)
      .eq('cart_id', cartId);

    if (error) throw mapDbError(error, 'Failed to remove cart item.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/customer/cart — clear entire cart
customerRouter.delete('/customer/cart', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const cartId = await ensureUserCart(db, auth.userId);

    const { error } = await db.from('cart_items').delete().eq('cart_id', cartId);
    if (error) throw mapDbError(error, 'Failed to clear cart.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 4. Checkout & Customer Orders (Atomic multi-merchant checkout)
// ---------------------------------------------------------------------------

// POST /api/customer/checkout — NEVER accepts client prices, totals, or payment status
customerRouter.post('/customer/checkout', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const paymentMethod = sanitizeString(req.body?.paymentMethod, 30);
    if (!VALID_PAYMENT_METHODS.has(paymentMethod)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported payment method.');
    }

    const idempotencyKey = sanitizeOptionalString(req.body?.idempotencyKey, 120);
    if (!idempotencyKey) {
      throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Checkout request key is required.');
    }

    const payerPhone = sanitizeOptionalString(req.body?.payerPhone, 40);
    const notes = sanitizeString(req.body?.notes, 500);
    let deliveryDistrict = sanitizeString(req.body?.deliveryDistrict, 80);
    let deliveryAddress = sanitizeString(req.body?.deliveryAddress, 300);
    let contactPhone = sanitizeString(req.body?.contactPhone, 40);

    if (req.body?.addressId) {
      const addressId = assertUuid(req.body.addressId, 'address ID');
      const { data: addr, error: addrErr } = await db
        .from('customer_addresses')
        .select('*')
        .eq('id', addressId)
        .eq('user_id', auth.userId)
        .maybeSingle();
      if (addrErr) throw mapDbError(addrErr);
      if (!addr) {
        throw new AppError(404, 'NOT_FOUND', 'Selected delivery address was not found.');
      }
      deliveryDistrict = String(addr.district);
      deliveryAddress = [
        addr.street_landmark,
        addr.village,
        addr.cell,
        addr.sector,
        addr.district,
        addr.province,
        addr.directions ? `(${addr.directions})` : '',
      ]
        .filter(Boolean)
        .join(', ');
      if (!contactPhone) contactPhone = String(addr.phone);
    }

    if (!deliveryDistrict || !deliveryAddress) {
      throw new AppError(400, 'ADDRESS_REQUIRED', 'Please select or enter a delivery address.');
    }
    if (!contactPhone) {
      throw new AppError(400, 'PHONE_REQUIRED', 'A contact phone number is required.');
    }

    const { data, error } = await db.rpc('place_customer_checkout', {
      p_user_id: auth.userId,
      p_payment_method: paymentMethod,
      p_idempotency_key: idempotencyKey,
      p_delivery_district: deliveryDistrict,
      p_delivery_address: deliveryAddress,
      p_contact_phone: contactPhone,
      p_payer_phone: payerPhone,
      p_notes: notes,
    });

    if (error) throw mapDbError(error, 'Failed to place order.');

    const result = data as {
      duplicate?: boolean;
      checkout_reference?: string;
      total_rwf?: number;
      payment_method?: string;
      payment_status?: string;
      orders?: Array<{
        order_id?: string;
        order_number?: string;
        owner_type?: string;
        merchant_id?: string | null;
        payment_reference?: string;
        total_rwf?: number;
      }>;
    };

    // Build and persist immutable per-seller payment snapshots strictly from DB state
    const paymentSnapshots: Array<
      SellerPaymentSnapshot & {
        orderId: string | null;
        orderNumber: string | null;
        paymentStatus: string;
      }
    > = [];

    const createdOrderIds = (result.orders ?? [])
      .map((o) => (o.order_id ? String(o.order_id) : ''))
      .filter(Boolean);

    if (createdOrderIds.length > 0) {
      const [hasSnapshotCol, ordersDbRes, paymentsDbRes, orderItemsDbRes] = await Promise.all([
        detectPaymentSnapshotColumn(db),
        db
          .from('orders')
          .select('id, order_number, owner_type, merchant_id, total_rwf')
          .in('id', createdOrderIds)
          .eq('user_id', auth.userId),
        db
          .from('payments')
          .select('*')
          .in('order_id', createdOrderIds)
          .eq('user_id', auth.userId),
        db
          .from('order_items')
          .select('order_id, product_id')
          .in('order_id', createdOrderIds),
      ]);

      const orderDbMap = new Map<string, Record<string, unknown>>();
      for (const ord of (ordersDbRes.data ?? []) as Array<Record<string, unknown>>) {
        orderDbMap.set(String(ord.id), ord);
      }
      const payDbMap = new Map<string, Record<string, unknown>>();
      for (const pay of (paymentsDbRes.data ?? []) as Array<Record<string, unknown>>) {
        if (pay.order_id) payDbMap.set(String(pay.order_id), pay);
      }
      const firstProductByOrder = new Map<string, string>();
      for (const oi of (orderItemsDbRes.data ?? []) as Array<{ order_id: string; product_id: string | null }>) {
        const oid = String(oi.order_id);
        if (!firstProductByOrder.has(oid) && oi.product_id) {
          firstProductByOrder.set(oid, String(oi.product_id));
        }
      }

      const productIdsForShop = Array.from(new Set(firstProductByOrder.values()));
      const { data: prodShops } =
        productIdsForShop.length > 0
          ? await db.from('products').select('id, shop_id').in('id', productIdsForShop)
          : { data: [] };
      const prodShopMap = new Map<string, string | null>();
      for (const ps of (prodShops ?? []) as Array<{ id: string; shop_id: string | null }>) {
        prodShopMap.set(String(ps.id), ps.shop_id ? String(ps.shop_id) : null);
      }

      for (const o of result.orders ?? []) {
        const oid = o.order_id ? String(o.order_id) : null;
        const dbOrd = oid ? orderDbMap.get(oid) : undefined;
        const dbPay = oid ? payDbMap.get(oid) : undefined;
        if (!dbOrd) continue;

        const existingSnapshot = readPaymentSnapshot(dbPay);
        if (existingSnapshot) {
          paymentSnapshots.push({
            ...existingSnapshot,
            orderId: oid,
            orderNumber: String(dbOrd.order_number ?? o.order_number ?? ''),
            paymentStatus: String(dbPay?.status ?? result.payment_status ?? 'pending'),
          });
          continue;
        }

        const ownerType: 'official_store' | 'merchant' =
          dbOrd.owner_type === 'official_store' ? 'official_store' : 'merchant';
        const merchantId =
          ownerType === 'merchant' && dbOrd.merchant_id ? String(dbOrd.merchant_id) : null;
        const firstProdId = oid ? firstProductByOrder.get(oid) : undefined;
        const shopId = firstProdId ? prodShopMap.get(firstProdId) ?? null : null;

        const authoritative = await resolveAuthoritativeShopPayment(db, {
          ownerType,
          merchantId,
          shopId,
        });

        const payRef = String(
          dbPay?.payment_reference ?? o.payment_reference ?? result.checkout_reference ?? ''
        );
        const amountRwf = Number(dbOrd.total_rwf ?? o.total_rwf ?? 0);
        const effectiveMethod = (
          VALID_PAYMENT_METHODS.has(String(dbPay?.method ?? paymentMethod))
            ? String(dbPay?.method ?? paymentMethod)
            : paymentMethod
        ) as PaymentMethod;

        const snapshot = buildSellerPaymentSnapshot({
          ownerType,
          merchantId,
          shopId: authoritative.shopId,
          sellerName: authoritative.sellerName,
          shopName: authoritative.shopName,
          details: authoritative.details,
          method: effectiveMethod,
          paymentReference: payRef,
          amountRwf,
        });

        if (dbPay?.id) {
          await savePaymentSnapshot(db, String(dbPay.id), snapshot, hasSnapshotCol);
        }

        paymentSnapshots.push({
          ...snapshot,
          orderId: oid,
          orderNumber: String(dbOrd.order_number ?? o.order_number ?? ''),
          paymentStatus: String(dbPay?.status ?? result.payment_status ?? 'pending'),
        });
      }
    }

    const instructions =
      paymentSnapshots.length > 0
        ? paymentSnapshots.map((s) => s.summaryText)
        : (result.orders ?? []).map((o) =>
            getPaymentInstructions(
              paymentMethod,
              o.payment_reference ?? result.checkout_reference ?? '',
              Number(o.total_rwf ?? result.total_rwf ?? 0)
            )
          );

    res.status(result.duplicate ? 200 : 201).json({
      checkout: result,
      instructions,
      paymentSnapshots,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/customer/orders — customer's own order history
customerRouter.get('/customer/orders', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const statusFilter = sanitizeString(req.query.status, 30);

    let query = db
      .from('orders')
      .select('*')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(150);

    if (
      ['pending_payment', 'confirmed', 'preparing', 'out_for_delivery', 'completed', 'cancelled'].includes(
        statusFilter
      )
    ) {
      query = query.eq('status', statusFilter);
    }

    const { data: orders, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load orders.');

    const rows = orders ?? [];
    const orderIds = rows.map((o) => String(o.id));
    const merchantIds = Array.from(
      new Set(rows.map((o) => (o.merchant_id ? String(o.merchant_id) : '')).filter(Boolean))
    );

    const [itemsRes, payRes, delRes, merRes] =
      orderIds.length > 0
        ? await Promise.all([
            db.from('order_items').select('order_id, quantity').in('order_id', orderIds),
            db
              .from('payments')
              .select('id, order_id, method, status, amount_rwf, payment_reference, verified_at')
              .in('order_id', orderIds),
            db
              .from('deliveries')
              .select('id, order_id, status, driver_id, fee_rwf, delivered_at, picked_up_at, customer_confirmed_at')
              .in('order_id', orderIds),
            merchantIds.length > 0
              ? db.from('merchants').select('id, business_name').in('id', merchantIds)
              : Promise.resolve({ data: [] }),
          ])
        : [{ data: [] }, { data: [] }, { data: [] }, { data: [] }];

    const itemCounts = new Map<string, number>();
    for (const i of itemsRes.data ?? []) {
      const oid = String(i.order_id);
      itemCounts.set(oid, (itemCounts.get(oid) ?? 0) + Number(i.quantity ?? 0));
    }
    const payMap = new Map<string, Record<string, unknown>>();
    for (const p of payRes.data ?? []) {
      if (p.order_id) payMap.set(String(p.order_id), p as Record<string, unknown>);
    }
    const delMap = new Map<string, Record<string, unknown>>();
    for (const d of delRes.data ?? []) {
      delMap.set(String(d.order_id), d as Record<string, unknown>);
    }
    const merMap = new Map<string, string>();
    for (const m of merRes.data ?? []) {
      merMap.set(String(m.id), String(m.business_name ?? ''));
    }

    res.json({
      orders: rows.map((o) => ({
        ...o,
        subtotal_rwf: Number(o.subtotal_rwf ?? 0),
        delivery_fee_rwf: Number(o.delivery_fee_rwf ?? 0),
        discount_rwf: Number(o.discount_rwf ?? 0),
        total_rwf: Number(o.total_rwf ?? 0),
        item_count: itemCounts.get(String(o.id)) ?? 0,
        seller_name:
          o.owner_type === 'official_store'
            ? 'E-Duka Official Store'
            : merMap.get(String(o.merchant_id)) ?? 'Merchant',
        payment: payMap.get(String(o.id)) ?? null,
        delivery: delMap.get(String(o.id)) ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/customer/orders/:id — single order detail with payment instructions & delivery tracking
customerRouter.get('/customer/orders/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const orderId = assertUuid(req.params.id, 'order ID');

    const { data: order, error } = await db
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (error) throw mapDbError(error);
    if (!order) throw new AppError(404, 'NOT_FOUND', 'Order not found.');

    const [itemsRes, payRes, delRes, merRes] = await Promise.all([
      db.from('order_items').select('*').eq('order_id', orderId),
      db.from('payments').select('*').eq('order_id', orderId).order('created_at', { ascending: false }),
      db.from('deliveries').select('*').eq('order_id', orderId).maybeSingle(),
      order.merchant_id
        ? db.from('merchants').select('id, business_name, phone, district').eq('id', String(order.merchant_id)).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    let rider: Record<string, unknown> | null = null;
    let latestLocation: Record<string, unknown> | null = null;
    if (delRes.data?.driver_id) {
      const { data: drv } = await db
        .from('delivery_drivers')
        .select('id, user_id, vehicle_type, plate_number, phone')
        .eq('id', String(delRes.data.driver_id))
        .maybeSingle();
      if (drv) {
        const { data: drvProfile } = await db
          .from('profiles')
          .select('full_name')
          .eq('id', String(drv.user_id))
          .maybeSingle();
        rider = {
          full_name: drvProfile?.full_name || 'E-Duka Rider',
          phone: drv.phone,
          vehicle_type: drv.vehicle_type,
          plate_number: drv.plate_number,
        };
      }
    }

    if (delRes.data?.id && ['assigned', 'picked_up', 'in_transit'].includes(String(delRes.data.status))) {
      const { data: loc } = await db
        .from('rider_locations')
        .select('latitude, longitude, heading, recorded_at')
        .eq('delivery_id', String(delRes.data.id))
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (loc) latestLocation = loc as Record<string, unknown>;
    }

    // Strictly serve the immutable payment snapshot captured at checkout so later shop edits never alter historical orders.
    const payments = (payRes.data ?? []).map((p) => {
      const snap = readPaymentSnapshot(p as Record<string, unknown>);
      return {
        ...p,
        raw_status:
          typeof p.raw_status === 'string' && p.raw_status.startsWith('eduka_snapshot:')
            ? null
            : p.raw_status,
        amount_rwf: Number(p.amount_rwf ?? 0),
        payment_snapshot: snap,
        instructions:
          snap?.summaryText ??
          getPaymentInstructions(
            String(p.method),
            String(p.payment_reference),
            Number(p.amount_rwf ?? 0)
          ),
      };
    });

    res.json({
      order: {
        ...order,
        subtotal_rwf: Number(order.subtotal_rwf ?? 0),
        delivery_fee_rwf: Number(order.delivery_fee_rwf ?? 0),
        discount_rwf: Number(order.discount_rwf ?? 0),
        total_rwf: Number(order.total_rwf ?? 0),
        seller_name:
          order.owner_type === 'official_store'
            ? 'E-Duka Official Store'
            : merRes.data?.business_name ?? 'Merchant',
      },
      merchant: merRes.data ?? null,
      items: (itemsRes.data ?? []).map((i) => ({
        ...i,
        unit_price_rwf: Number(i.unit_price_rwf ?? 0),
        line_total_rwf: Number(i.line_total_rwf ?? 0),
      })),
      payments,
      delivery: delRes.data
        ? {
            ...delRes.data,
            fee_rwf: Number(delRes.data.fee_rwf ?? 0),
            rider,
            latest_location: latestLocation,
          }
        : null,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/orders/:id/cancel
customerRouter.post('/customer/orders/:id/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const orderId = assertUuid(req.params.id, 'order ID');
    const reason = sanitizeString(req.body?.reason, 300) || 'Cancelled by customer';

    const { data, error } = await db.rpc('cancel_customer_order', {
      p_order_id: orderId,
      p_user_id: auth.userId,
      p_reason: reason,
    });

    if (error) throw mapDbError(error, 'Failed to cancel order.');
    res.json({ result: data });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 5. Deliveries & Live Tracking (NEVER fabricates GPS coordinates!)
// ---------------------------------------------------------------------------

// GET /api/customer/deliveries
customerRouter.get('/customer/deliveries', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const { data: orders, error: ordErr } = await db
      .from('orders')
      .select('id, order_number, status, owner_type, merchant_id, total_rwf, created_at')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(150);

    if (ordErr) throw mapDbError(ordErr, 'Failed to load deliveries.');
    const orderIds = (orders ?? []).map((o) => String(o.id));
    if (orderIds.length === 0) {
      res.json({ deliveries: [] });
      return;
    }

    const { data: deliveries, error: delErr } = await db
      .from('deliveries')
      .select('*')
      .in('order_id', orderIds)
      .order('created_at', { ascending: false });

    if (delErr) throw mapDbError(delErr, 'Failed to load deliveries.');

    const driverIds = Array.from(
      new Set((deliveries ?? []).map((d) => (d.driver_id ? String(d.driver_id) : '')).filter(Boolean))
    );
    const { data: drivers } =
      driverIds.length > 0
        ? await db.from('delivery_drivers').select('id, user_id, vehicle_type, plate_number, phone').in('id', driverIds)
        : { data: [] };

    const drvUserIds = (drivers ?? []).map((d) => String(d.user_id));
    const { data: drvProfiles } =
      drvUserIds.length > 0
        ? await db.from('profiles').select('id, full_name').in('id', drvUserIds)
        : { data: [] };

    const profMap = new Map<string, string>();
    for (const p of drvProfiles ?? []) profMap.set(String(p.id), String(p.full_name ?? ''));

    const drvMap = new Map<string, Record<string, unknown>>();
    for (const d of drivers ?? []) {
      drvMap.set(String(d.id), {
        full_name: profMap.get(String(d.user_id)) || 'E-Duka Rider',
        phone: d.phone,
        vehicle_type: d.vehicle_type,
        plate_number: d.plate_number,
      });
    }

    const orderMap = new Map<string, Record<string, unknown>>();
    for (const o of orders ?? []) orderMap.set(String(o.id), o as Record<string, unknown>);

    const activeDeliveryIds = (deliveries ?? [])
      .filter((d) => ['assigned', 'picked_up', 'in_transit'].includes(String(d.status)))
      .map((d) => String(d.id));

    const locMap = new Map<string, Record<string, unknown>>();
    if (activeDeliveryIds.length > 0) {
      const { data: locs } = await db
        .from('rider_locations')
        .select('delivery_id, latitude, longitude, heading, recorded_at')
        .in('delivery_id', activeDeliveryIds)
        .order('recorded_at', { ascending: false });
      for (const loc of locs ?? []) {
        const did = String(loc.delivery_id);
        if (!locMap.has(did)) locMap.set(did, loc as Record<string, unknown>);
      }
    }

    res.json({
      deliveries: (deliveries ?? []).map((d) => ({
        ...d,
        fee_rwf: Number(d.fee_rwf ?? 0),
        order: orderMap.get(String(d.order_id)) ?? null,
        rider: d.driver_id ? drvMap.get(String(d.driver_id)) ?? null : null,
        latest_location: locMap.get(String(d.id)) ?? null,
      })),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/deliveries/:id/confirm — customer confirms delivery receipt
customerRouter.post('/customer/deliveries/:id/confirm', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const deliveryId = assertUuid(req.params.id, 'delivery ID');

    const { data: delivery } = await db
      .from('deliveries')
      .select('id, order_id, status, customer_confirmed_at')
      .eq('id', deliveryId)
      .maybeSingle();

    if (!delivery) throw new AppError(404, 'NOT_FOUND', 'Delivery not found.');

    const { data: order } = await db
      .from('orders')
      .select('id, user_id, order_number')
      .eq('id', String(delivery.order_id))
      .maybeSingle();

    if (!order || String(order.user_id) !== auth.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only confirm receipt for your own orders.');
    }
    if (delivery.status !== 'delivered') {
      throw new AppError(
        409,
        'NOT_DELIVERED',
        'You can only confirm receipt after the rider marks the delivery as delivered.'
      );
    }

    const nowIso = new Date().toISOString();
    const { data: updated, error } = await db
      .from('deliveries')
      .update({ customer_confirmed_at: delivery.customer_confirmed_at ?? nowIso })
      .eq('id', deliveryId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to confirm delivery.');
    res.json({ delivery: updated });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 6. Payments & Customer Debts (Read-only debts; initiated payments await confirmation)
// ---------------------------------------------------------------------------

// GET /api/customer/payments
customerRouter.get('/customer/payments', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const { data: payments, error } = await db
      .from('payments')
      .select('*')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) throw mapDbError(error, 'Failed to load payment history.');

    const rows = payments ?? [];
    const orderIds = Array.from(
      new Set(rows.map((p) => (p.order_id ? String(p.order_id) : '')).filter(Boolean))
    );
    const { data: orders } =
      orderIds.length > 0
        ? await db.from('orders').select('id, order_number, owner_type, merchant_id').in('id', orderIds)
        : { data: [] };

    const orderMetaMap = new Map<string, { order_number: string; owner_type: string; merchant_id: string | null }>();
    const merchantIds = new Set<string>();
    for (const o of orders ?? []) {
      orderMetaMap.set(String(o.id), {
        order_number: String(o.order_number),
        owner_type: String(o.owner_type ?? 'merchant'),
        merchant_id: o.merchant_id ? String(o.merchant_id) : null,
      });
      if (o.merchant_id) merchantIds.add(String(o.merchant_id));
    }

    const { data: merchants } =
      merchantIds.size > 0
        ? await db.from('merchants').select('id, business_name').in('id', Array.from(merchantIds))
        : { data: [] };
    const merchantNameMap = new Map<string, string>();
    for (const m of merchants ?? []) {
      merchantNameMap.set(String(m.id), String(m.business_name ?? ''));
    }

    res.json({
      payments: rows.map((p) => {
        const snap = readPaymentSnapshot(p as Record<string, unknown>);
        const ordMeta = p.order_id ? orderMetaMap.get(String(p.order_id)) : undefined;
        const fallbackSellerName =
          ordMeta?.owner_type === 'official_store'
            ? 'E-Duka Official Store'
            : ordMeta?.merchant_id
            ? merchantNameMap.get(ordMeta.merchant_id) ?? 'Merchant'
            : null;
        return {
          ...p,
          raw_status:
            typeof p.raw_status === 'string' && p.raw_status.startsWith('eduka_snapshot:')
              ? null
              : p.raw_status,
          amount_rwf: Number(p.amount_rwf ?? 0),
          order_number: ordMeta?.order_number ?? null,
          seller_name: snap?.sellerName ?? fallbackSellerName,
          payment_snapshot: snap,
          instructions:
            snap?.summaryText ??
            getPaymentInstructions(
              String(p.method),
              String(p.payment_reference),
              Number(p.amount_rwf ?? 0)
            ),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/customer/debts — strictly scoped to customer's linked user_id
customerRouter.get('/customer/debts', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const { data: customerRecords } = await db
      .from('customers')
      .select('id, merchant_id')
      .eq('user_id', auth.userId);

    const customerIds = (customerRecords ?? []).map((c) => String(c.id));
    if (customerIds.length === 0) {
      res.json({ debts: [], totalOutstandingRwf: 0 });
      return;
    }

    const { data: debts, error } = await db
      .from('customer_debts')
      .select('*')
      .in('customer_id', customerIds)
      .order('created_at', { ascending: false });

    if (error) throw mapDbError(error, 'Failed to load debts.');

    const debtRows = debts ?? [];
    const debtIds = debtRows.map((d) => String(d.id));
    const merchantIds = Array.from(
      new Set(debtRows.map((d) => (d.merchant_id ? String(d.merchant_id) : '')).filter(Boolean))
    );

    const [merRes, dpRes] =
      debtIds.length > 0
        ? await Promise.all([
            merchantIds.length > 0
              ? db.from('merchants').select('id, business_name, phone').in('id', merchantIds)
              : Promise.resolve({ data: [] }),
            db
              .from('debt_payments')
              .select('*')
              .in('debt_id', debtIds)
              .order('created_at', { ascending: false }),
          ])
        : [{ data: [] }, { data: [] }];

    const merMap = new Map<string, { business_name: string; phone: string | null }>();
    for (const m of merRes.data ?? []) {
      merMap.set(String(m.id), {
        business_name: String(m.business_name ?? ''),
        phone: (m.phone as string | null) ?? null,
      });
    }

    const dpByDebt = new Map<string, Array<Record<string, unknown>>>();
    for (const dp of (dpRes.data ?? []) as Array<Record<string, unknown>>) {
      const did = String(dp.debt_id);
      const list = dpByDebt.get(did) ?? [];
      list.push({ ...dp, amount_rwf: Number(dp.amount_rwf ?? 0) });
      dpByDebt.set(did, list);
    }

    const today = new Date().toISOString().slice(0, 10);
    const enriched = debtRows.map((d) => ({
      ...d,
      total_amount_rwf: Number(d.total_amount_rwf ?? 0),
      paid_amount_rwf: Number(d.paid_amount_rwf ?? 0),
      outstanding_balance_rwf: Number(d.outstanding_balance_rwf ?? 0),
      is_overdue: d.status !== 'settled' && Boolean(d.due_date && String(d.due_date) < today),
      merchant: d.merchant_id ? merMap.get(String(d.merchant_id)) ?? null : null,
      payments: dpByDebt.get(String(d.id)) ?? [],
    }));

    const totalOutstandingRwf = enriched
      .filter((d) => d.status !== 'settled')
      .reduce((sum, d) => sum + d.outstanding_balance_rwf, 0);

    res.json({ debts: enriched, totalOutstandingRwf });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/debts/:id/pay — submits payment as awaiting_confirmation ONLY
customerRouter.post('/customer/debts/:id/pay', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const debtId = assertUuid(req.params.id, 'debt ID');
    const amountRwf = Number(req.body?.amountRwf);
    const method = sanitizeString(req.body?.method, 30);
    const payerPhone = sanitizeOptionalString(req.body?.payerPhone, 40);
    const reference = sanitizeString(req.body?.reference, 100);
    const notes = sanitizeString(req.body?.notes, 300);

    if (!Number.isFinite(amountRwf) || amountRwf <= 0) {
      throw new AppError(400, 'INVALID_AMOUNT', 'Payment amount must be greater than zero.');
    }
    if (!VALID_PAYMENT_METHODS.has(method)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported payment method.');
    }

    const { data, error } = await db.rpc('initiate_customer_debt_payment', {
      p_debt_id: debtId,
      p_user_id: auth.userId,
      p_amount_rwf: amountRwf,
      p_method: method,
      p_payer_phone: payerPhone,
      p_reference: reference,
      p_notes: notes,
    });

    if (error) throw mapDbError(error, 'Failed to submit debt payment.');

    const payload = data as { payment_reference?: string };
    res.status(201).json({
      payment: data,
      instructions: getPaymentInstructions(method, payload?.payment_reference ?? '', amountRwf),
    });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 7. Favorites (Products & Shops)
// ---------------------------------------------------------------------------

// GET /api/customer/favorites
customerRouter.get('/customer/favorites', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const [favProdRes, favShopRes] = await Promise.all([
      db
        .from('favorite_products')
        .select('id, product_id, created_at')
        .eq('user_id', auth.userId)
        .order('created_at', { ascending: false }),
      db
        .from('favorite_shops')
        .select('id, shop_id, created_at')
        .eq('user_id', auth.userId)
        .order('created_at', { ascending: false }),
    ]);

    if (favProdRes.error) throw mapDbError(favProdRes.error, 'Failed to load favorites.');

    const prodIds = (favProdRes.data ?? []).map((f) => String(f.product_id));
    const shopIds = (favShopRes.data ?? []).map((f) => String(f.shop_id));

    const [prodRes, imgRes, shopRes] = await Promise.all([
      prodIds.length > 0
        ? db
            .from('products')
            .select('id, owner_type, merchant_id, shop_id, name, price_rwf, compare_at_price_rwf, stock_quantity, is_active, is_archived')
            .in('id', prodIds)
        : Promise.resolve({ data: [] }),
      prodIds.length > 0
        ? db
            .from('product_images')
            .select('product_id, storage_path, is_primary, sort_order')
            .in('product_id', prodIds)
            .order('is_primary', { ascending: false })
        : Promise.resolve({ data: [] }),
      shopIds.length > 0
        ? db
            .from('shops')
            .select('id, merchant_id, is_official, name, district, logo_path, is_open, is_active')
            .in('id', shopIds)
        : Promise.resolve({ data: [] }),
    ]);

    const imgMap = new Map<string, string | null>();
    for (const img of (imgRes.data ?? []) as Array<{ product_id: string; storage_path: string }>) {
      if (!imgMap.has(String(img.product_id))) {
        imgMap.set(String(img.product_id), getPublicProductImageUrl(img.storage_path));
      }
    }

    const products = (prodRes.data ?? []).map((p) => ({
      ...p,
      price_rwf: Number(p.price_rwf ?? 0),
      compare_at_price_rwf:
        p.compare_at_price_rwf !== null ? Number(p.compare_at_price_rwf) : null,
      primary_image_url: imgMap.get(String(p.id)) ?? null,
    }));

    const shops = (shopRes.data ?? []).map((s) => ({
      ...s,
      logo_url: getPublicProductImageUrl(s.logo_path as string | null),
    }));

    res.json({
      favoriteProductIds: prodIds,
      favoriteShopIds: shopIds,
      products,
      shops,
    });
  } catch (err) {
    next(err);
  }
});

customerRouter.post('/customer/favorites/products/:productId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const productId = assertUuid(req.params.productId, 'product ID');

    const { error } = await db
      .from('favorite_products')
      .upsert({ user_id: auth.userId, product_id: productId }, { onConflict: 'user_id,product_id' });

    if (error) throw mapDbError(error, 'Failed to save favorite product.');
    res.status(201).json({ ok: true, productId });
  } catch (err) {
    next(err);
  }
});

customerRouter.delete('/customer/favorites/products/:productId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const productId = assertUuid(req.params.productId, 'product ID');

    const { error } = await db
      .from('favorite_products')
      .delete()
      .eq('user_id', auth.userId)
      .eq('product_id', productId);

    if (error) throw mapDbError(error, 'Failed to remove favorite product.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

customerRouter.post('/customer/favorites/shops/:shopId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const shopId = assertUuid(req.params.shopId, 'shop ID');

    const { error } = await db
      .from('favorite_shops')
      .upsert({ user_id: auth.userId, shop_id: shopId }, { onConflict: 'user_id,shop_id' });

    if (error) throw mapDbError(error, 'Failed to save favorite shop.');
    res.status(201).json({ ok: true, shopId });
  } catch (err) {
    next(err);
  }
});

customerRouter.delete('/customer/favorites/shops/:shopId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const shopId = assertUuid(req.params.shopId, 'shop ID');

    const { error } = await db
      .from('favorite_shops')
      .delete()
      .eq('user_id', auth.userId)
      .eq('shop_id', shopId);

    if (error) throw mapDbError(error, 'Failed to remove favorite shop.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 8. Verified-Purchase Product Reviews & Review Reports
// ---------------------------------------------------------------------------

// POST /api/customer/products/:productId/reviews
customerRouter.post('/customer/products/:productId/reviews', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const productId = assertUuid(req.params.productId, 'product ID');
    const rating = Math.floor(Number(req.body?.rating));
    const title = sanitizeString(req.body?.title, 140);
    const comment = sanitizeString(req.body?.comment, 1200);

    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Rating must be between 1 and 5 stars.');
    }
    if (!comment) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please write a short review comment.');
    }

    // Verify customer actually completed/received an order containing this product
    const { data: userOrders } = await db
      .from('orders')
      .select('id, status')
      .eq('user_id', auth.userId)
      .eq('status', 'completed');

    const completedOrderIds = (userOrders ?? []).map((o) => String(o.id));
    if (completedOrderIds.length === 0) {
      throw new AppError(
        403,
        'PURCHASE_REQUIRED',
        'Only customers with a completed purchase of this product can submit a review.'
      );
    }

    const { data: matchingItem } = await db
      .from('order_items')
      .select('id, order_id')
      .in('order_id', completedOrderIds)
      .eq('product_id', productId)
      .limit(1)
      .maybeSingle();

    if (!matchingItem) {
      throw new AppError(
        403,
        'PURCHASE_REQUIRED',
        'Only customers who have purchased and received this product can submit a review.'
      );
    }

    const { data: review, error } = await db
      .from('product_reviews')
      .insert({
        product_id: productId,
        user_id: auth.userId,
        order_id: String(matchingItem.order_id),
        order_item_id: String(matchingItem.id),
        rating,
        title,
        comment,
        is_verified_purchase: true,
        is_hidden: false,
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new AppError(409, 'DUPLICATE_REVIEW', 'You have already reviewed this product.');
      }
      throw mapDbError(error, 'Failed to submit review.');
    }

    res.status(201).json({ review });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/customer/reviews/:id
customerRouter.delete('/customer/reviews/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const reviewId = assertUuid(req.params.id, 'review ID');

    const { error } = await db
      .from('product_reviews')
      .delete()
      .eq('id', reviewId)
      .eq('user_id', auth.userId);

    if (error) throw mapDbError(error, 'Failed to delete review.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/reviews/:id/report
customerRouter.post('/customer/reviews/:id/report', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const reviewId = assertUuid(req.params.id, 'review ID');
    const reason = sanitizeString(req.body?.reason, 30);
    const details = sanitizeString(req.body?.details, 500);

    if (!VALID_REPORT_REASONS.has(reason)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Please choose a valid report reason.');
    }

    const { data: review } = await db
      .from('product_reviews')
      .select('id, user_id')
      .eq('id', reviewId)
      .maybeSingle();

    if (!review) throw new AppError(404, 'NOT_FOUND', 'Review not found.');

    const { data: report, error } = await db
      .from('review_reports')
      .insert({
        review_id: reviewId,
        reporter_user_id: auth.userId,
        reason,
        details,
        status: 'open',
      })
      .select('*')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new AppError(409, 'ALREADY_REPORTED', 'You have already reported this review.');
      }
      throw mapDbError(error, 'Failed to report review.');
    }

    res.status(201).json({ report });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 9. Customer Notification Preferences
// ---------------------------------------------------------------------------

// GET /api/customer/notification-preferences
customerRouter.get('/customer/notification-preferences', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const { data, error } = await db
      .from('notification_preferences')
      .select('*')
      .eq('user_id', auth.userId)
      .maybeSingle();

    if (error) throw mapDbError(error, 'Failed to load notification preferences.');

    res.json({
      preferences: data ?? {
        user_id: auth.userId,
        notify_orders: true,
        notify_payments: true,
        notify_deliveries: true,
        notify_debts: true,
        notify_promotions: false,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/customer/notification-preferences
customerRouter.patch('/customer/notification-preferences', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const payload = {
      user_id: auth.userId,
      notify_orders: req.body?.notifyOrders !== undefined ? Boolean(req.body.notifyOrders) : true,
      notify_payments: req.body?.notifyPayments !== undefined ? Boolean(req.body.notifyPayments) : true,
      notify_deliveries: req.body?.notifyDeliveries !== undefined ? Boolean(req.body.notifyDeliveries) : true,
      notify_debts: req.body?.notifyDebts !== undefined ? Boolean(req.body.notifyDebts) : true,
      notify_promotions: req.body?.notifyPromotions !== undefined ? Boolean(req.body.notifyPromotions) : false,
    };

    const { data, error } = await db
      .from('notification_preferences')
      .upsert(payload, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to save notification preferences.');
    res.json({ preferences: data });
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// 10. Customer Support Requests
// ---------------------------------------------------------------------------

// GET /api/customer/support
customerRouter.get('/customer/support', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const { data, error } = await db
      .from('support_requests')
      .select('*')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw mapDbError(error, 'Failed to load support requests.');
    res.json({ requests: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/customer/support
customerRouter.post('/customer/support', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const category = sanitizeString(req.body?.category, 40) || 'general';
    if (!VALID_SUPPORT_CATEGORIES.has(category)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Unsupported support category.');
    }

    const subject = sanitizeString(req.body?.subject, 160);
    const message = sanitizeString(req.body?.message, 2000);
    if (!subject || !message) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Subject and message are required.');
    }

    let orderId: string | null = null;
    if (req.body?.orderId) {
      orderId = assertUuid(req.body.orderId, 'order ID');
      const { data: ord } = await db
        .from('orders')
        .select('id, user_id')
        .eq('id', orderId)
        .maybeSingle();
      if (!ord || String(ord.user_id) !== auth.userId) {
        throw new AppError(403, 'FORBIDDEN', 'Referenced order does not belong to your account.');
      }
    }

    const { data: requestRow, error } = await db
      .from('support_requests')
      .insert({
        ticket_number: generateTicketNumber(),
        user_id: auth.userId,
        order_id: orderId,
        category,
        subject,
        message,
        status: 'open',
      })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to submit support request.');
    res.status(201).json({ request: requestRow });
  } catch (err) {
    next(err);
  }
});
