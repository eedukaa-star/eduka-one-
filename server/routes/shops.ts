import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  getPublicProductImageUrl,
  isSuperAdmin,
  mapDbError,
  resolveMerchantAccess,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import {
  detectPaymentColumnsOnShops,
  extractShopPaymentDetails,
  isMissingPaymentColumnError,
  sanitizePaymentCode,
  sanitizePaymentPhone,
  stripInternalOpeningHoursMeta,
} from '../lib/paymentRouting.js';
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { extractOfficialStoreMeta } from './adminOfficialStore.js';

export const shopsRouter = Router();

shopsRouter.use('/shops', requireAuth);

function serializeShop(shop: Record<string, unknown>) {
  const meta = extractOfficialStoreMeta(shop);
  const pay = extractShopPaymentDetails(shop);
  return {
    ...shop,
    store_type: shop.is_official ? 'official' : 'merchant',
    email: meta.email,
    banner_path: meta.bannerPath,
    banner_url: meta.bannerUrl,
    opening_hours: stripInternalOpeningHoursMeta(shop.opening_hours),
    logo_url: getPublicProductImageUrl(shop.logo_path as string | null),
    mtn_momo_phone: pay.mtnMomoPhone,
    mtn_momo_code: pay.mtnMomoCode,
    airtel_money_phone: pay.airtelMoneyPhone,
    airtel_money_code: pay.airtelMoneyCode,
  };
}

function buildOpeningHoursWithMeta(
  cleanHours: Record<string, unknown>,
  rawExistingHours: unknown,
  paymentMeta: {
    mtn_momo_phone: string | null;
    mtn_momo_code: string | null;
    airtel_money_phone: string | null;
    airtel_money_code: string | null;
  } | null
): Record<string, unknown> {
  const existingObj =
    typeof rawExistingHours === 'object' && rawExistingHours !== null && !Array.isArray(rawExistingHours)
      ? (rawExistingHours as Record<string, unknown>)
      : {};
  const next: Record<string, unknown> = { ...cleanHours };
  if (existingObj._official_meta && typeof existingObj._official_meta === 'object') {
    next._official_meta = existingObj._official_meta;
  }
  const hasAnyPay =
    paymentMeta &&
    (paymentMeta.mtn_momo_phone ||
      paymentMeta.mtn_momo_code ||
      paymentMeta.airtel_money_phone ||
      paymentMeta.airtel_money_code);
  if (hasAnyPay && paymentMeta) {
    next._payment_details = paymentMeta;
  }
  return next;
}

// GET /api/shops — merchant owner/staff views own shops only; super_admin can inspect all
shopsRouter.get('/shops', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    let query = db.from('shops').select('*').order('created_at', { ascending: false });

    if (isSuperAdmin(auth)) {
      const filterMerchant = sanitizeOptionalString(req.query.merchantId, 60);
      if (filterMerchant) {
        query = query.eq('merchant_id', assertUuid(filterMerchant, 'merchant ID'));
      }
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
      });
      query = query.eq('merchant_id', access.merchantId).eq('is_official', false);
    }

    const [{ data, error }, paymentFieldsReady] = await Promise.all([
      query,
      detectPaymentColumnsOnShops(db),
    ]);
    if (error) throw mapDbError(error, 'Failed to load shops.');

    res.json({
      shops: (data ?? []).map((shop) => serializeShop(shop as Record<string, unknown>)),
      paymentFieldsReady,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/shops — approved merchant owner (or super_admin) creates a shop
shopsRouter.post('/shops', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const name = sanitizeString(req.body?.name, 140);
    const description = sanitizeString(req.body?.description, 1000);
    const district = sanitizeString(req.body?.district, 80);
    const sector = sanitizeOptionalString(req.body?.sector, 80);
    const cell = sanitizeString(req.body?.cell, 80);
    const addressLine = sanitizeString(req.body?.addressLine, 240);
    const phone = sanitizeOptionalString(req.body?.phone, 40); // Hotline ONLY — never payment number
    const logoPath = sanitizeOptionalString(req.body?.logoPath, 300);
    const category = sanitizeString(req.body?.category, 80);
    const openingHours = stripInternalOpeningHoursMeta(req.body?.openingHours);
    const isOpen = req.body?.isOpen !== false;
    const isVisible = req.body?.isVisible !== false;
    const isActive = req.body?.isActive !== false;

    // Separate payment details (never defaulted from hotline phone)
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

    const latitude =
      req.body?.latitude !== undefined && req.body?.latitude !== '' && req.body?.latitude !== null
        ? Number(req.body.latitude)
        : null;
    const longitude =
      req.body?.longitude !== undefined && req.body?.longitude !== '' && req.body?.longitude !== null
        ? Number(req.body.longitude)
        : null;

    if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'Shop name is required.');
    if (!district) throw new AppError(400, 'VALIDATION_ERROR', 'District is required.');
    if (latitude !== null && (!Number.isFinite(latitude) || latitude < -90 || latitude > 90)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Latitude must be between -90 and 90.');
    }
    if (longitude !== null && (!Number.isFinite(longitude) || longitude < -180 || longitude > 180)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Longitude must be between -180 and 180.');
    }

    let merchantId: string | null = null;
    let isOfficial = false;

    if (isSuperAdmin(auth) && req.body?.isOfficial === true) {
      const { data: existingOfficial } = await db
        .from('shops')
        .select('id')
        .eq('is_official', true)
        .limit(1)
        .maybeSingle();
      if (existingOfficial) {
        throw new AppError(
          409,
          'OFFICIAL_STORE_EXISTS',
          'The E-Duka Official Store already exists. Manage it from the Official Store section.'
        );
      }
      isOfficial = true;
      merchantId = null;
    } else if (isSuperAdmin(auth) && req.body?.merchantId) {
      merchantId = assertUuid(req.body.merchantId, 'merchant ID');
    } else {
      const access = resolveMerchantAccess(auth, req.body?.merchantId, {
        requireApproved: true,
        requireOwner: true,
      });
      merchantId = access.merchantId;
      isOfficial = false;
    }

    if (
      logoPath &&
      !isSuperAdmin(auth) &&
      !logoPath.startsWith(`${auth.userId}/`) &&
      (!merchantId || !logoPath.startsWith(`${merchantId}/`))
    ) {
      throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid shop logo path.');
    }

    const paymentMeta = {
      mtn_momo_phone: mtnMomoPhone,
      mtn_momo_code: mtnMomoCode,
      airtel_money_phone: airtelMoneyPhone,
      airtel_money_code: airtelMoneyCode,
    };

    const hasPayCols = await detectPaymentColumnsOnShops(db);
    let paymentFieldsReady = hasPayCols;

    const payload: Record<string, unknown> = {
      merchant_id: merchantId,
      is_official: isOfficial,
      name,
      description,
      district,
      sector,
      cell,
      address_line: addressLine,
      phone,
      logo_path: logoPath,
      category,
      opening_hours: hasPayCols
        ? openingHours
        : buildOpeningHoursWithMeta(openingHours, null, paymentMeta),
      is_open: isOpen,
      is_visible: isVisible,
      latitude,
      longitude,
      is_active: isActive,
      ...(hasPayCols ? paymentMeta : {}),
    };

    let insertRes = await db.from('shops').insert(payload).select('*').single();

    if (insertRes.error && hasPayCols && isMissingPaymentColumnError(insertRes.error)) {
      paymentFieldsReady = false;
      delete payload.mtn_momo_phone;
      delete payload.mtn_momo_code;
      delete payload.airtel_money_phone;
      delete payload.airtel_money_code;
      payload.opening_hours = buildOpeningHoursWithMeta(openingHours, null, paymentMeta);
      insertRes = await db.from('shops').insert(payload).select('*').single();
    }

    if (insertRes.error) throw mapDbError(insertRes.error, 'Failed to create shop.');

    res.status(201).json({
      shop: serializeShop(insertRes.data as Record<string, unknown>),
      paymentFieldsReady,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/shops/:id — strictly owner of shop's merchant (approved) or super_admin
shopsRouter.patch('/shops/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const shopId = assertUuid(req.params.id, 'shop ID');
    const db = getDbClient(auth);

    const { data: existing, error: findErr } = await db
      .from('shops')
      .select('*')
      .eq('id', shopId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Shop not found.');

    const existingRow = existing as Record<string, unknown>;

    if (!isSuperAdmin(auth)) {
      if (existingRow.is_official || !existingRow.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Independent merchants cannot modify E-Duka Official Store shops.');
      }
      resolveMerchantAccess(auth, String(existingRow.merchant_id), {
        requireApproved: true,
        requireOwner: true,
      });
    }

    const currentPay = extractShopPaymentDetails(existingRow);
    const updates: Record<string, unknown> = {};
    if (req.body?.name !== undefined) {
      const val = sanitizeString(req.body.name, 140);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Shop name cannot be empty.');
      updates.name = val;
    }
    if (req.body?.description !== undefined) updates.description = sanitizeString(req.body.description, 1000);
    if (req.body?.district !== undefined) updates.district = sanitizeString(req.body.district, 80);
    if (req.body?.sector !== undefined) updates.sector = sanitizeOptionalString(req.body.sector, 80);
    if (req.body?.cell !== undefined) updates.cell = sanitizeString(req.body.cell, 80);
    if (req.body?.addressLine !== undefined) updates.address_line = sanitizeString(req.body.addressLine, 240);
    if (req.body?.phone !== undefined) updates.phone = sanitizeOptionalString(req.body.phone, 40);
    if (req.body?.category !== undefined) updates.category = sanitizeString(req.body.category, 80);
    if (req.body?.isOpen !== undefined) updates.is_open = Boolean(req.body.isOpen);
    if (req.body?.isVisible !== undefined) updates.is_visible = Boolean(req.body.isVisible);
    if (req.body?.isActive !== undefined) updates.is_active = Boolean(req.body.isActive);
    if (req.body?.logoPath !== undefined) {
      const lp = sanitizeOptionalString(req.body.logoPath, 300);
      if (
        lp &&
        !isSuperAdmin(auth) &&
        !lp.startsWith(`${auth.userId}/`) &&
        (!existingRow.merchant_id || !lp.startsWith(`${String(existingRow.merchant_id)}/`))
      ) {
        throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid shop logo path.');
      }
      updates.logo_path = lp;
    }
    if (req.body?.latitude !== undefined) {
      updates.latitude =
        req.body.latitude === '' || req.body.latitude === null ? null : Number(req.body.latitude);
    }
    if (req.body?.longitude !== undefined) {
      updates.longitude =
        req.body.longitude === '' || req.body.longitude === null ? null : Number(req.body.longitude);
    }

    const payFieldSupplied =
      req.body?.mtnMomoPhone !== undefined ||
      req.body?.mtnMomoCode !== undefined ||
      req.body?.airtelMoneyPhone !== undefined ||
      req.body?.airtelMoneyCode !== undefined;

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

    const nextCleanHours =
      req.body?.openingHours !== undefined &&
      typeof req.body.openingHours === 'object' &&
      req.body.openingHours !== null
        ? stripInternalOpeningHoursMeta(req.body.openingHours)
        : stripInternalOpeningHoursMeta(existingRow.opening_hours);

    const hasPayCols = await detectPaymentColumnsOnShops(db);
    let paymentFieldsReady = hasPayCols;

    if (payFieldSupplied) {
      if (hasPayCols) {
        if (req.body?.mtnMomoPhone !== undefined) updates.mtn_momo_phone = nextPayMeta.mtn_momo_phone;
        if (req.body?.mtnMomoCode !== undefined) updates.mtn_momo_code = nextPayMeta.mtn_momo_code;
        if (req.body?.airtelMoneyPhone !== undefined) updates.airtel_money_phone = nextPayMeta.airtel_money_phone;
        if (req.body?.airtelMoneyCode !== undefined) updates.airtel_money_code = nextPayMeta.airtel_money_code;
      } else {
        updates.opening_hours = buildOpeningHoursWithMeta(
          nextCleanHours,
          existingRow.opening_hours,
          nextPayMeta
        );
      }
    }

    if (req.body?.openingHours !== undefined && !updates.opening_hours) {
      updates.opening_hours = buildOpeningHoursWithMeta(
        nextCleanHours,
        existingRow.opening_hours,
        hasPayCols ? null : nextPayMeta
      );
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'NO_CHANGES', 'No valid fields provided for update.');
    }

    let updateRes = await db
      .from('shops')
      .update(updates)
      .eq('id', shopId)
      .select('*')
      .single();

    if (updateRes.error && hasPayCols && isMissingPaymentColumnError(updateRes.error)) {
      paymentFieldsReady = false;
      delete updates.mtn_momo_phone;
      delete updates.mtn_momo_code;
      delete updates.airtel_money_phone;
      delete updates.airtel_money_code;
      updates.opening_hours = buildOpeningHoursWithMeta(
        nextCleanHours,
        existingRow.opening_hours,
        nextPayMeta
      );
      updateRes = await db.from('shops').update(updates).eq('id', shopId).select('*').single();
    }

    if (updateRes.error) throw mapDbError(updateRes.error, 'Failed to update shop.');

    res.json({
      shop: serializeShop(updateRes.data as Record<string, unknown>),
      paymentFieldsReady,
    });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/shops/:id
shopsRouter.delete('/shops/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const shopId = assertUuid(req.params.id, 'shop ID');
    const db = getDbClient(auth);

    const { data: existing, error: findErr } = await db
      .from('shops')
      .select('id, merchant_id, is_official')
      .eq('id', shopId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Shop not found.');

    if (!isSuperAdmin(auth)) {
      if (existing.is_official || !existing.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot delete official store shops.');
      }
      resolveMerchantAccess(auth, existing.merchant_id, {
        requireApproved: true,
        requireOwner: true,
      });
    }

    const { error } = await db.from('shops').delete().eq('id', shopId);
    if (error) throw mapDbError(error, 'Failed to delete shop.');

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
