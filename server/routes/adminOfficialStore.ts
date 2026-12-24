import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  getPublicProductImageUrl,
  logAdminActivity,
  mapDbError,
  sanitizeNonNegativeNumber,
  sanitizeOptionalString,
  sanitizeString,
  slugify,
} from '../lib/merchantHelpers.js';
import {
  detectPaymentColumnsOnShops,
  extractShopPaymentDetails,
  isMissingPaymentColumnError,
  sanitizePaymentCode,
  sanitizePaymentPhone,
  stripInternalOpeningHoursMeta,
} from '../lib/paymentRouting.js';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const adminOfficialStoreRouter = Router();

// Strictly Super Admin only — every operation enforces server-side role verification.
adminOfficialStoreRouter.use('/admin/official-store', requireAuth, requireRole('super_admin'));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === '42703' || err.code === 'PGRST204') return true;
  const msg = (err.message ?? '').toLowerCase();
  return msg.includes('banner_path') || msg.includes('email') || msg.includes('store_type');
}

function isSafeStoragePath(pathValue: string | null): boolean {
  if (!pathValue) return true;
  if (pathValue.includes('..') || pathValue.includes('\\') || pathValue.startsWith('/')) return false;
  if (/^(javascript|data|vbscript|http|https):/i.test(pathValue)) return false;
  return /^[a-zA-Z0-9/_-]+\.[a-zA-Z0-9]+$/.test(pathValue);
}

export function extractOfficialStoreMeta(row: Record<string, unknown>) {
  const rawHours =
    typeof row.opening_hours === 'object' && row.opening_hours !== null
      ? (row.opening_hours as Record<string, unknown>)
      : {};
  const meta =
    typeof rawHours._official_meta === 'object' && rawHours._official_meta !== null
      ? (rawHours._official_meta as Record<string, unknown>)
      : {};

  const bannerPath =
    (typeof row.banner_path === 'string' && row.banner_path.trim()
      ? row.banner_path.trim()
      : null) ??
    (typeof meta.banner_path === 'string' && meta.banner_path.trim()
      ? meta.banner_path.trim()
      : null);

  const email =
    (typeof row.email === 'string' && row.email.trim() ? row.email.trim() : null) ??
    (typeof meta.email === 'string' && meta.email.trim() ? meta.email.trim() : null);

  const cleanHours = stripInternalOpeningHoursMeta(rawHours);

  return {
    bannerPath,
    bannerUrl: getPublicProductImageUrl(bannerPath),
    email,
    cleanHours,
  };
}

function composeOfficialOpeningHours(
  cleanHours: Record<string, unknown>,
  officialMeta: { banner_path: string | null; email: string | null } | null,
  paymentMeta: {
    mtn_momo_phone: string | null;
    mtn_momo_code: string | null;
    airtel_money_phone: string | null;
    airtel_money_code: string | null;
  } | null
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...cleanHours };
  if (officialMeta && (officialMeta.banner_path || officialMeta.email)) {
    out._official_meta = officialMeta;
  }
  if (
    paymentMeta &&
    (paymentMeta.mtn_momo_phone ||
      paymentMeta.mtn_momo_code ||
      paymentMeta.airtel_money_phone ||
      paymentMeta.airtel_money_code)
  ) {
    out._payment_details = paymentMeta;
  }
  return out;
}

function serializeOfficialStore(row: Record<string, unknown>) {
  const { bannerPath, bannerUrl, email, cleanHours } = extractOfficialStoreMeta(row);
  const pay = extractShopPaymentDetails(row);
  return {
    ...row,
    merchant_id: null,
    is_official: true,
    store_type: 'official' as const,
    email,
    banner_path: bannerPath,
    banner_url: bannerUrl,
    logo_url: getPublicProductImageUrl(row.logo_path as string | null),
    opening_hours: cleanHours,
    mtn_momo_phone: pay.mtnMomoPhone,
    mtn_momo_code: pay.mtnMomoCode,
    airtel_money_phone: pay.airtelMoneyPhone,
    airtel_money_code: pay.airtelMoneyCode,
  };
}

function sanitizeOpeningHoursInput(input: unknown): Record<string, unknown> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return {};
  }
  const src = input as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (Array.isArray(src.days)) {
    const allowed = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    out.days = src.days.filter((d): d is string => typeof d === 'string' && allowed.has(d));
  }
  if (typeof src.open === 'string' && /^\d{2}:\d{2}$/.test(src.open.trim())) {
    out.open = src.open.trim();
  }
  if (typeof src.close === 'string' && /^\d{2}:\d{2}$/.test(src.close.trim())) {
    out.close = src.close.trim();
  }
  if (typeof src.note === 'string') {
    const note = src.note.trim().slice(0, 200);
    if (note) out.note = note;
  }
  return out;
}

function sanitizeSpecifications(input: unknown): Record<string, string> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return {};
  const out: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(input as Record<string, unknown>)) {
    const key = sanitizeString(rawKey, 60);
    const val = sanitizeString(rawVal, 240);
    if (key && val) out[key] = val;
  }
  return out;
}

async function detectExtendedShopColumns(
  db: ReturnType<typeof getDbClient>
): Promise<boolean> {
  const { error } = await db.from('shops').select('banner_path, email').limit(1);
  return !error;
}

async function findOfficialStore(db: ReturnType<typeof getDbClient>) {
  const { data, error } = await db
    .from('shops')
    .select('*')
    .eq('is_official', true)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error) throw mapDbError(error, 'Failed to load E-Duka Official Store.', 'admin:official-store:shops');
  return data as Record<string, unknown> | null;
}

// GET /api/admin/official-store — fetch the single Official Store + catalog stats
adminOfficialStoreRouter.get('/admin/official-store', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = getDbClient(req.auth!);
    const [storeRow, schemaFieldsReady, paymentFieldsReady, prodStatsRes] = await Promise.all([
      findOfficialStore(db),
      detectExtendedShopColumns(db),
      detectPaymentColumnsOnShops(db),
      db
        .from('products')
        .select('id, is_active, is_archived, stock_quantity, low_stock_threshold')
        .eq('owner_type', 'official_store'),
    ]);

    if (prodStatsRes.error) {
      throw mapDbError(
        prodStatsRes.error,
        'Failed to load official store product counts.',
        'admin:official-store:products'
      );
    }

    const pRows = (prodStatsRes.data ?? []) as Array<{
      is_active: boolean;
      is_archived: boolean;
      stock_quantity: number;
      low_stock_threshold: number;
    }>;

    const stats = {
      totalProducts: pRows.filter((p) => !p.is_archived).length,
      activeProducts: pRows.filter((p) => p.is_active && !p.is_archived).length,
      archivedProducts: pRows.filter((p) => p.is_archived).length,
      outOfStockProducts: pRows.filter((p) => !p.is_archived && Number(p.stock_quantity) <= 0).length,
      lowStockProducts: pRows.filter(
        (p) =>
          !p.is_archived &&
          Number(p.stock_quantity) > 0 &&
          Number(p.stock_quantity) <= Number(p.low_stock_threshold ?? 5)
      ).length,
    };

    res.json({
      store: storeRow ? serializeOfficialStore(storeRow) : null,
      stats,
      schemaFieldsReady,
      paymentFieldsReady,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/official-store — create the single E-Duka Official Store (never duplicates)
adminOfficialStoreRouter.post('/admin/official-store', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const existing = await findOfficialStore(db);
    if (existing) {
      throw new AppError(
        409,
        'OFFICIAL_STORE_EXISTS',
        'The E-Duka Official Store already exists. Use edit to update it.'
      );
    }

    const name = sanitizeString(req.body?.name, 140);
    const description = sanitizeString(req.body?.description, 1500);
    const phone = sanitizeOptionalString(req.body?.phone, 40);
    const email = sanitizeOptionalString(req.body?.email, 160);
    const district = sanitizeString(req.body?.district, 80);
    const sector = sanitizeOptionalString(req.body?.sector, 80);
    const cell = sanitizeString(req.body?.cell, 80);
    const addressLine = sanitizeString(req.body?.addressLine, 240);
    const category = sanitizeString(req.body?.category, 80);
    const logoPath = sanitizeOptionalString(req.body?.logoPath, 300);
    const bannerPath = sanitizeOptionalString(req.body?.bannerPath, 300);
    const openingHours = sanitizeOpeningHoursInput(req.body?.openingHours);
    const isOpen = req.body?.isOpen !== false;
    const isVisible = req.body?.isVisible !== false;
    const isActive = req.body?.isActive !== false;

    const latitude =
      req.body?.latitude !== undefined && req.body?.latitude !== '' && req.body?.latitude !== null
        ? Number(req.body.latitude)
        : null;
    const longitude =
      req.body?.longitude !== undefined && req.body?.longitude !== '' && req.body?.longitude !== null
        ? Number(req.body.longitude)
        : null;

    if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'Store name is required.');
    if (!district) throw new AppError(400, 'VALIDATION_ERROR', 'District is required.');
    if (email && !EMAIL_RE.test(email)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid contact email address.');
    }
    if (!isSafeStoragePath(logoPath)) {
      throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid store logo path.');
    }
    if (!isSafeStoragePath(bannerPath)) {
      throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid store banner path.');
    }
    if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Latitude must be between -90 and 90.');
    }
    if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Longitude must be between -180 and 180.');
    }

    const basePayload: Record<string, unknown> = {
      merchant_id: null,
      is_official: true,
      name,
      description,
      phone,
      district,
      sector,
      cell,
      address_line: addressLine,
      category: category || 'Official Retail',
      logo_path: logoPath,
      latitude,
      longitude,
      is_open: isOpen,
      is_visible: isVisible,
      is_active: isActive,
      opening_hours: openingHours,
    };

    const mtnMomoPhone = sanitizePaymentPhone(req.body?.mtnMomoPhone, 'MTN MoMo payment phone number');
    const mtnMomoCode = sanitizePaymentCode(req.body?.mtnMomoCode, 'MTN MoMo merchant/payment code');
    const airtelMoneyPhone = sanitizePaymentPhone(
      req.body?.airtelMoneyPhone,
      'Airtel Money payment phone number'
    );
    const airtelMoneyCode = sanitizePaymentCode(
      req.body?.airtelMoneyCode,
      'Airtel Money merchant/payment code'
    );
    const paymentMeta = {
      mtn_momo_phone: mtnMomoPhone,
      mtn_momo_code: mtnMomoCode,
      airtel_money_phone: airtelMoneyPhone,
      airtel_money_code: airtelMoneyCode,
    };
    const officialMeta = { banner_path: bannerPath, email };

    const [hasExtendedCols, hasPaymentCols] = await Promise.all([
      detectExtendedShopColumns(db),
      detectPaymentColumnsOnShops(db),
    ]);
    let schemaFieldsReady = hasExtendedCols;
    let paymentFieldsReady = hasPaymentCols;

    if (hasExtendedCols) {
      basePayload.banner_path = bannerPath;
      basePayload.email = email;
    }
    if (hasPaymentCols) {
      Object.assign(basePayload, paymentMeta);
    }
    basePayload.opening_hours = composeOfficialOpeningHours(
      openingHours,
      hasExtendedCols ? null : officialMeta,
      hasPaymentCols ? null : paymentMeta
    );

    let insertRes = await db.from('shops').insert(basePayload).select('*').single();

    if (
      insertRes.error &&
      ((hasExtendedCols && isMissingColumnError(insertRes.error)) ||
        (hasPaymentCols && isMissingPaymentColumnError(insertRes.error)))
    ) {
      if (isMissingColumnError(insertRes.error)) schemaFieldsReady = false;
      if (isMissingPaymentColumnError(insertRes.error)) paymentFieldsReady = false;
      if (!schemaFieldsReady) {
        delete basePayload.banner_path;
        delete basePayload.email;
      }
      if (!paymentFieldsReady) {
        delete basePayload.mtn_momo_phone;
        delete basePayload.mtn_momo_code;
        delete basePayload.airtel_money_phone;
        delete basePayload.airtel_money_code;
      }
      basePayload.opening_hours = composeOfficialOpeningHours(
        openingHours,
        schemaFieldsReady ? null : officialMeta,
        paymentFieldsReady ? null : paymentMeta
      );
      insertRes = await db.from('shops').insert(basePayload).select('*').single();
    }

    if (insertRes.error) {
      if (insertRes.error.code === '23505') {
        throw new AppError(
          409,
          'OFFICIAL_STORE_EXISTS',
          'The E-Duka Official Store already exists.'
        );
      }
      throw mapDbError(insertRes.error, 'Failed to create E-Duka Official Store.', 'admin:official-store:create');
    }

    const created = insertRes.data as Record<string, unknown>;
    await logAdminActivity(db, {
      actorUserId: auth.userId,
      action: 'official_store.created',
      entityType: 'shop',
      entityId: String(created.id),
      summary: `Created E-Duka Official Store "${name}"`,
      metadata: { store_type: 'official', is_active: isActive },
    });

    res.status(201).json({
      store: serializeOfficialStore(created),
      schemaFieldsReady,
      paymentFieldsReady,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/official-store — update Official Store fields (keeps official ownership immutable)
adminOfficialStoreRouter.patch('/admin/official-store', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const existing = await findOfficialStore(db);
    if (!existing) {
      throw new AppError(
        404,
        'OFFICIAL_STORE_NOT_FOUND',
        'E-Duka Official Store has not been created yet.'
      );
    }

    const currentMeta = extractOfficialStoreMeta(existing);
    const updates: Record<string, unknown> = {
      is_official: true,
      merchant_id: null,
    };

    if (req.body?.name !== undefined) {
      const val = sanitizeString(req.body.name, 140);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Store name cannot be empty.');
      updates.name = val;
    }
    if (req.body?.description !== undefined) {
      updates.description = sanitizeString(req.body.description, 1500);
    }
    if (req.body?.phone !== undefined) {
      updates.phone = sanitizeOptionalString(req.body.phone, 40);
    }
    if (req.body?.district !== undefined) {
      const val = sanitizeString(req.body.district, 80);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'District cannot be empty.');
      updates.district = val;
    }
    if (req.body?.sector !== undefined) updates.sector = sanitizeOptionalString(req.body.sector, 80);
    if (req.body?.cell !== undefined) updates.cell = sanitizeString(req.body.cell, 80);
    if (req.body?.addressLine !== undefined) {
      updates.address_line = sanitizeString(req.body.addressLine, 240);
    }
    if (req.body?.category !== undefined) {
      updates.category = sanitizeString(req.body.category, 80);
    }
    if (req.body?.isOpen !== undefined) updates.is_open = Boolean(req.body.isOpen);
    if (req.body?.isVisible !== undefined) updates.is_visible = Boolean(req.body.isVisible);
    if (req.body?.isActive !== undefined) updates.is_active = Boolean(req.body.isActive);
    if (req.body?.latitude !== undefined) {
      const lat =
        req.body.latitude === '' || req.body.latitude === null ? null : Number(req.body.latitude);
      if (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Latitude must be between -90 and 90.');
      }
      updates.latitude = lat;
    }
    if (req.body?.longitude !== undefined) {
      const lng =
        req.body.longitude === '' || req.body.longitude === null ? null : Number(req.body.longitude);
      if (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Longitude must be between -180 and 180.');
      }
      updates.longitude = lng;
    }
    if (req.body?.logoPath !== undefined) {
      const lp = sanitizeOptionalString(req.body.logoPath, 300);
      if (!isSafeStoragePath(lp)) {
        throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid store logo path.');
      }
      updates.logo_path = lp;
    }

    const nextEmail =
      req.body?.email !== undefined ? sanitizeOptionalString(req.body.email, 160) : currentMeta.email;
    if (nextEmail && !EMAIL_RE.test(nextEmail)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Enter a valid contact email address.');
    }

    const nextBannerPath =
      req.body?.bannerPath !== undefined
        ? sanitizeOptionalString(req.body.bannerPath, 300)
        : currentMeta.bannerPath;
    if (!isSafeStoragePath(nextBannerPath)) {
      throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid store banner path.');
    }

    const nextHours =
      req.body?.openingHours !== undefined
        ? sanitizeOpeningHoursInput(req.body.openingHours)
        : currentMeta.cleanHours;

    const currentPay = extractShopPaymentDetails(existing);
    const nextPayMeta = {
      mtn_momo_phone:
        req.body?.mtnMomoPhone !== undefined
          ? sanitizePaymentPhone(req.body.mtnMomoPhone, 'MTN MoMo payment phone number')
          : currentPay.mtnMomoPhone,
      mtn_momo_code:
        req.body?.mtnMomoCode !== undefined
          ? sanitizePaymentCode(req.body.mtnMomoCode, 'MTN MoMo merchant/payment code')
          : currentPay.mtnMomoCode,
      airtel_money_phone:
        req.body?.airtelMoneyPhone !== undefined
          ? sanitizePaymentPhone(req.body.airtelMoneyPhone, 'Airtel Money payment phone number')
          : currentPay.airtelMoneyPhone,
      airtel_money_code:
        req.body?.airtelMoneyCode !== undefined
          ? sanitizePaymentCode(req.body.airtelMoneyCode, 'Airtel Money merchant/payment code')
          : currentPay.airtelMoneyCode,
    };
    const officialMeta = { banner_path: nextBannerPath, email: nextEmail };

    const [hasExtendedCols, hasPaymentCols] = await Promise.all([
      detectExtendedShopColumns(db),
      detectPaymentColumnsOnShops(db),
    ]);
    let schemaFieldsReady = hasExtendedCols;
    let paymentFieldsReady = hasPaymentCols;

    if (hasExtendedCols) {
      if (req.body?.email !== undefined) updates.email = nextEmail;
      if (req.body?.bannerPath !== undefined) updates.banner_path = nextBannerPath;
    }
    if (hasPaymentCols) {
      if (req.body?.mtnMomoPhone !== undefined) updates.mtn_momo_phone = nextPayMeta.mtn_momo_phone;
      if (req.body?.mtnMomoCode !== undefined) updates.mtn_momo_code = nextPayMeta.mtn_momo_code;
      if (req.body?.airtelMoneyPhone !== undefined) updates.airtel_money_phone = nextPayMeta.airtel_money_phone;
      if (req.body?.airtelMoneyCode !== undefined) updates.airtel_money_code = nextPayMeta.airtel_money_code;
    }
    updates.opening_hours = composeOfficialOpeningHours(
      nextHours,
      hasExtendedCols ? null : officialMeta,
      hasPaymentCols ? null : nextPayMeta
    );

    let updateRes = await db
      .from('shops')
      .update(updates)
      .eq('id', String(existing.id))
      .eq('is_official', true)
      .select('*')
      .single();

    if (
      updateRes.error &&
      ((hasExtendedCols && isMissingColumnError(updateRes.error)) ||
        (hasPaymentCols && isMissingPaymentColumnError(updateRes.error)))
    ) {
      if (isMissingColumnError(updateRes.error)) schemaFieldsReady = false;
      if (isMissingPaymentColumnError(updateRes.error)) paymentFieldsReady = false;
      if (!schemaFieldsReady) {
        delete updates.banner_path;
        delete updates.email;
      }
      if (!paymentFieldsReady) {
        delete updates.mtn_momo_phone;
        delete updates.mtn_momo_code;
        delete updates.airtel_money_phone;
        delete updates.airtel_money_code;
      }
      updates.opening_hours = composeOfficialOpeningHours(
        nextHours,
        schemaFieldsReady ? null : officialMeta,
        paymentFieldsReady ? null : nextPayMeta
      );
      updateRes = await db
        .from('shops')
        .update(updates)
        .eq('id', String(existing.id))
        .eq('is_official', true)
        .select('*')
        .single();
    }

    if (updateRes.error) {
      throw mapDbError(updateRes.error, 'Failed to update E-Duka Official Store.', 'admin:official-store:update');
    }

    const updated = updateRes.data as Record<string, unknown>;
    await logAdminActivity(db, {
      actorUserId: auth.userId,
      action: 'official_store.updated',
      entityType: 'shop',
      entityId: String(updated.id),
      summary: `Updated E-Duka Official Store "${String(updated.name)}"`,
      metadata: { fields: Object.keys(updates).filter((k) => k !== 'is_official' && k !== 'merchant_id') },
    });

    res.json({
      store: serializeOfficialStore(updated),
      schemaFieldsReady,
      paymentFieldsReady,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/admin/official-store/products — strictly official_store products only
adminOfficialStoreRouter.get(
  '/admin/official-store/products',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = getDbClient(req.auth!);
      const search = sanitizeString(req.query.search, 120).toLowerCase();
      const categoryId = sanitizeOptionalString(req.query.categoryId, 60);
      const stockState = sanitizeString(req.query.stockState, 30);
      const includeArchived = req.query.includeArchived === 'true';

      let query = db
        .from('products')
        .select('*')
        .eq('owner_type', 'official_store')
        .is('merchant_id', null)
        .order('created_at', { ascending: false });

      if (!includeArchived) query = query.eq('is_archived', false);
      if (categoryId) query = query.eq('category_id', assertUuid(categoryId, 'category ID'));

      const { data: products, error } = await query;
      if (error) {
        throw mapDbError(error, 'Failed to load official store products.', 'admin:official-store:list-products');
      }

      const rows = (products ?? []) as Array<Record<string, unknown>>;
      const productIds = rows.map((p) => String(p.id));
      const shopIds = Array.from(new Set(rows.map((p) => String(p.shop_id)).filter(Boolean)));
      const catIds = Array.from(
        new Set(rows.map((p) => (p.category_id ? String(p.category_id) : '')).filter(Boolean))
      );

      const [imagesRes, shopsRes, catsRes] = await Promise.all([
        productIds.length > 0
          ? db
              .from('product_images')
              .select('id, product_id, storage_path, alt_text, sort_order, is_primary')
              .in('product_id', productIds)
              .order('is_primary', { ascending: false })
              .order('sort_order', { ascending: true })
          : Promise.resolve({ data: [] }),
        shopIds.length > 0
          ? db.from('shops').select('id, name').in('id', shopIds)
          : Promise.resolve({ data: [] }),
        catIds.length > 0
          ? db.from('product_categories').select('id, name_en, name_rw').in('id', catIds)
          : Promise.resolve({ data: [] }),
      ]);

      const shopMap = new Map<string, string>();
      for (const s of (shopsRes.data ?? []) as Array<{ id: string; name: string }>) {
        shopMap.set(String(s.id), String(s.name ?? ''));
      }

      const catMap = new Map<string, { en: string; rw: string }>();
      for (const c of (catsRes.data ?? []) as Array<{ id: string; name_en: string; name_rw: string }>) {
        catMap.set(String(c.id), { en: String(c.name_en ?? ''), rw: String(c.name_rw ?? '') });
      }

      const imagesByProduct = new Map<string, Array<Record<string, unknown>>>();
      for (const img of (imagesRes.data ?? []) as Array<Record<string, unknown>>) {
        const pid = String(img.product_id);
        const list = imagesByProduct.get(pid) ?? [];
        list.push({
          ...img,
          public_url: getPublicProductImageUrl(img.storage_path as string | null),
        });
        imagesByProduct.set(pid, list);
      }

      let enriched = rows.map((p) => {
        const cat = p.category_id ? catMap.get(String(p.category_id)) : undefined;
        return {
          ...p,
          name: String(p.name ?? ''),
          sku: String(p.sku ?? ''),
          owner_type: 'official_store' as const,
          merchant_id: null,
          price_rwf: Number(p.price_rwf ?? 0),
          cost_price_rwf:
            p.cost_price_rwf !== null && p.cost_price_rwf !== undefined
              ? Number(p.cost_price_rwf)
              : null,
          compare_at_price_rwf:
            p.compare_at_price_rwf !== null && p.compare_at_price_rwf !== undefined
              ? Number(p.compare_at_price_rwf)
              : null,
          stock_quantity: Number(p.stock_quantity ?? 0),
          low_stock_threshold: Number(p.low_stock_threshold ?? 5),
          is_archived: Boolean(p.is_archived),
          specifications:
            typeof p.specifications === 'object' && p.specifications !== null ? p.specifications : {},
          shop_name: shopMap.get(String(p.shop_id)) ?? 'E-Duka Official Store',
          category_name_en: cat?.en ?? null,
          category_name_rw: cat?.rw ?? null,
          images: imagesByProduct.get(String(p.id)) ?? [],
        };
      });

      if (stockState === 'out') {
        enriched = enriched.filter((p) => p.stock_quantity <= 0);
      } else if (stockState === 'low') {
        enriched = enriched.filter(
          (p) => p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold
        );
      } else if (stockState === 'in_stock') {
        enriched = enriched.filter((p) => p.stock_quantity > p.low_stock_threshold);
      }

      if (search) {
        enriched = enriched.filter((p) =>
          `${String(p.name ?? '')} ${String(p.sku ?? '')} ${p.category_name_en ?? ''}`
            .toLowerCase()
            .includes(search)
        );
      }

      res.json({ products: enriched });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/admin/official-store/products — create product strictly owned by E-Duka Official Store
adminOfficialStoreRouter.post(
  '/admin/official-store/products',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const auth = req.auth!;
      const db = getDbClient(auth);

      const store = await findOfficialStore(db);
      if (!store) {
        throw new AppError(
          400,
          'OFFICIAL_STORE_REQUIRED',
          'Create the E-Duka Official Store before adding official products.'
        );
      }

      const name = sanitizeString(req.body?.name, 160);
      const description = sanitizeString(req.body?.description, 2000);
      const skuInput = sanitizeString(req.body?.sku, 60);
      const categoryId = req.body?.categoryId ? assertUuid(req.body.categoryId, 'category ID') : null;
      const priceRwf = sanitizeNonNegativeNumber(req.body?.priceRwf, 'Price (RWF)');
      const compareAtPriceRwf =
        req.body?.compareAtPriceRwf !== undefined &&
        req.body?.compareAtPriceRwf !== '' &&
        req.body?.compareAtPriceRwf !== null
          ? sanitizeNonNegativeNumber(req.body.compareAtPriceRwf, 'Compare-at price (RWF)')
          : null;
      const costPriceRwf =
        req.body?.costPriceRwf !== undefined &&
        req.body?.costPriceRwf !== '' &&
        req.body?.costPriceRwf !== null
          ? sanitizeNonNegativeNumber(req.body.costPriceRwf, 'Cost price (RWF)')
          : null;
      const stockQuantity = Math.floor(
        sanitizeNonNegativeNumber(req.body?.stockQuantity ?? 0, 'Stock quantity')
      );
      const lowStockThreshold =
        req.body?.lowStockThreshold !== undefined
          ? Math.floor(sanitizeNonNegativeNumber(req.body.lowStockThreshold, 'Low stock threshold'))
          : 5;
      const isActive = req.body?.isActive !== false;
      const specifications = sanitizeSpecifications(req.body?.specifications);
      const imagePath = sanitizeOptionalString(req.body?.imagePath, 300);

      if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'Product name is required.');
      if (!isSafeStoragePath(imagePath)) {
        throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid product image path.');
      }

      const finalSku = skuInput || `EDO-${slugify(name).toUpperCase().slice(0, 14)}`;

      const { data: product, error } = await db
        .from('products')
        .insert({
          owner_type: 'official_store',
          merchant_id: null,
          shop_id: String(store.id),
          category_id: categoryId,
          sku: finalSku,
          name,
          slug: slugify(name),
          description,
          currency: 'RWF',
          price_rwf: priceRwf,
          compare_at_price_rwf: compareAtPriceRwf,
          cost_price_rwf: costPriceRwf,
          specifications,
          stock_quantity: stockQuantity,
          low_stock_threshold: lowStockThreshold,
          is_active: isActive,
          is_archived: false,
        })
        .select('*')
        .single();

      if (error) {
        if (error.code === '23505') {
          throw new AppError(409, 'DUPLICATE_SKU', 'A product with that SKU already exists.');
        }
        throw mapDbError(error, 'Failed to create official product.', 'admin:official-store:create-product');
      }

      if (imagePath) {
        await db.from('product_images').insert({
          product_id: product.id,
          storage_path: imagePath,
          alt_text: name,
          sort_order: 0,
          is_primary: true,
        });
      }

      await logAdminActivity(db, {
        actorUserId: auth.userId,
        action: 'official_product.created',
        entityType: 'product',
        entityId: String(product.id),
        summary: `Added official product "${name}" (${finalSku})`,
        metadata: { price_rwf: priceRwf, stock_quantity: stockQuantity },
      });

      res.status(201).json({ product });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/admin/official-store/products/:id — strictly updates official_store products only
adminOfficialStoreRouter.patch(
  '/admin/official-store/products/:id',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const auth = req.auth!;
      const productId = assertUuid(req.params.id, 'product ID');
      const db = getDbClient(auth);

      const { data: existing, error: findErr } = await db
        .from('products')
        .select('id, name, owner_type, merchant_id')
        .eq('id', productId)
        .eq('owner_type', 'official_store')
        .is('merchant_id', null)
        .maybeSingle();

      if (findErr) throw mapDbError(findErr);
      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Official store product not found.');
      }

      const updates: Record<string, unknown> = {
        owner_type: 'official_store',
        merchant_id: null,
      };

      if (req.body?.name !== undefined) {
        const val = sanitizeString(req.body.name, 160);
        if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Product name cannot be empty.');
        updates.name = val;
      }
      if (req.body?.sku !== undefined) {
        const val = sanitizeString(req.body.sku, 60);
        if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'SKU cannot be empty.');
        updates.sku = val;
      }
      if (req.body?.description !== undefined) {
        updates.description = sanitizeString(req.body.description, 2000);
      }
      if (req.body?.categoryId !== undefined) {
        updates.category_id = req.body.categoryId
          ? assertUuid(req.body.categoryId, 'category ID')
          : null;
      }
      if (req.body?.priceRwf !== undefined) {
        updates.price_rwf = sanitizeNonNegativeNumber(req.body.priceRwf, 'Price (RWF)');
      }
      if (req.body?.compareAtPriceRwf !== undefined) {
        updates.compare_at_price_rwf =
          req.body.compareAtPriceRwf === '' || req.body.compareAtPriceRwf === null
            ? null
            : sanitizeNonNegativeNumber(req.body.compareAtPriceRwf, 'Compare-at price (RWF)');
      }
      if (req.body?.costPriceRwf !== undefined) {
        updates.cost_price_rwf =
          req.body.costPriceRwf === '' || req.body.costPriceRwf === null
            ? null
            : sanitizeNonNegativeNumber(req.body.costPriceRwf, 'Cost price (RWF)');
      }
      if (req.body?.stockQuantity !== undefined) {
        updates.stock_quantity = Math.floor(
          sanitizeNonNegativeNumber(req.body.stockQuantity, 'Stock quantity')
        );
      }
      if (req.body?.lowStockThreshold !== undefined) {
        updates.low_stock_threshold = Math.floor(
          sanitizeNonNegativeNumber(req.body.lowStockThreshold, 'Low stock threshold')
        );
      }
      if (req.body?.specifications !== undefined) {
        updates.specifications = sanitizeSpecifications(req.body.specifications);
      }
      if (req.body?.isArchived !== undefined) {
        updates.is_archived = Boolean(req.body.isArchived);
        if (req.body.isArchived) updates.is_active = false;
      }
      if (req.body?.isActive !== undefined && !updates.is_archived) {
        updates.is_active = Boolean(req.body.isActive);
      }

      const { error: updErr } = await db
        .from('products')
        .update(updates)
        .eq('id', productId)
        .eq('owner_type', 'official_store');

      if (updErr) {
        if (updErr.code === '23505') {
          throw new AppError(409, 'DUPLICATE_SKU', 'A product with that SKU already exists.');
        }
        throw mapDbError(updErr, 'Failed to update official product.');
      }

      const imagePath = sanitizeOptionalString(req.body?.imagePath, 300);
      if (imagePath) {
        if (!isSafeStoragePath(imagePath)) {
          throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid product image path.');
        }
        await db.from('product_images').insert({
          product_id: productId,
          storage_path: imagePath,
          alt_text: sanitizeString(req.body?.name, 160) || String(existing.name),
          sort_order: 0,
          is_primary: true,
        });
      }

      const { data: updated, error: refErr } = await db
        .from('products')
        .select('*')
        .eq('id', productId)
        .single();

      if (refErr) throw mapDbError(refErr);

      await logAdminActivity(db, {
        actorUserId: auth.userId,
        action: 'official_product.updated',
        entityType: 'product',
        entityId: productId,
        summary: `Updated official product "${String(updated.name)}"`,
      });

      res.json({ product: updated });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/admin/official-store/products/:id/archive — archive or restore official product
adminOfficialStoreRouter.post(
  '/admin/official-store/products/:id/archive',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const auth = req.auth!;
      const productId = assertUuid(req.params.id, 'product ID');
      const archived = req.body?.archived !== false;
      const db = getDbClient(auth);

      const { data: existing } = await db
        .from('products')
        .select('id, name')
        .eq('id', productId)
        .eq('owner_type', 'official_store')
        .is('merchant_id', null)
        .maybeSingle();

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Official store product not found.');
      }

      const { data, error } = await db
        .from('products')
        .update({
          is_archived: archived,
          is_active: !archived,
        })
        .eq('id', productId)
        .eq('owner_type', 'official_store')
        .select('*')
        .single();

      if (error) throw mapDbError(error, 'Failed to update product archive status.');

      await logAdminActivity(db, {
        actorUserId: auth.userId,
        action: archived ? 'official_product.archived' : 'official_product.restored',
        entityType: 'product',
        entityId: productId,
        summary: `${archived ? 'Archived' : 'Restored'} official product "${String(existing.name)}"`,
      });

      res.json({ product: data });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/admin/official-store/products/:id/images/:imageId
adminOfficialStoreRouter.delete(
  '/admin/official-store/products/:id/images/:imageId',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const productId = assertUuid(req.params.id, 'product ID');
      const imageId = assertUuid(req.params.imageId, 'image ID');
      const db = getDbClient(req.auth!);

      const { data: existing } = await db
        .from('products')
        .select('id')
        .eq('id', productId)
        .eq('owner_type', 'official_store')
        .is('merchant_id', null)
        .maybeSingle();

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Official store product not found.');
      }

      const { error } = await db
        .from('product_images')
        .delete()
        .eq('id', imageId)
        .eq('product_id', productId);

      if (error) throw mapDbError(error, 'Failed to remove product image.');
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);

// DELETE /api/admin/official-store/products/:id — strictly deletes official_store products only
adminOfficialStoreRouter.delete(
  '/admin/official-store/products/:id',
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const auth = req.auth!;
      const productId = assertUuid(req.params.id, 'product ID');
      const db = getDbClient(auth);

      const { data: existing } = await db
        .from('products')
        .select('id, name')
        .eq('id', productId)
        .eq('owner_type', 'official_store')
        .is('merchant_id', null)
        .maybeSingle();

      if (!existing) {
        throw new AppError(404, 'NOT_FOUND', 'Official store product not found.');
      }

      const { error } = await db
        .from('products')
        .delete()
        .eq('id', productId)
        .eq('owner_type', 'official_store');

      if (error) throw mapDbError(error, 'Failed to delete official product.');

      await logAdminActivity(db, {
        actorUserId: auth.userId,
        action: 'official_product.deleted',
        entityType: 'product',
        entityId: productId,
        summary: `Deleted official product "${String(existing.name)}"`,
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  }
);
