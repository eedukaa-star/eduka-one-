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
import { requireAuth, type AuthenticatedRequest } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { extractOfficialStoreMeta } from './adminOfficialStore.js';

export const shopsRouter = Router();

shopsRouter.use('/shops', requireAuth);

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

    const { data, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load shops.');

    res.json({
      shops: (data ?? []).map((shop) => {
        const meta = extractOfficialStoreMeta(shop as Record<string, unknown>);
        return {
          ...shop,
          store_type: shop.is_official ? 'official' : 'merchant',
          email: meta.email,
          banner_path: meta.bannerPath,
          banner_url: meta.bannerUrl,
          opening_hours: meta.cleanHours,
          logo_url: getPublicProductImageUrl(shop.logo_path as string | null),
        };
      }),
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
    const phone = sanitizeOptionalString(req.body?.phone, 40);
    const logoPath = sanitizeOptionalString(req.body?.logoPath, 300);
    const category = sanitizeString(req.body?.category, 80);
    const openingHours =
      typeof req.body?.openingHours === 'object' && req.body?.openingHours !== null
        ? req.body.openingHours
        : {};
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

    const { data, error } = await db
      .from('shops')
      .insert({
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
        opening_hours: openingHours,
        is_open: isOpen,
        is_visible: isVisible,
        latitude,
        longitude,
        is_active: isActive,
      })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to create shop.');

    const createdMeta = extractOfficialStoreMeta(data as Record<string, unknown>);
    res.status(201).json({
      shop: {
        ...data,
        store_type: data.is_official ? 'official' : 'merchant',
        email: createdMeta.email,
        banner_path: createdMeta.bannerPath,
        banner_url: createdMeta.bannerUrl,
        opening_hours: createdMeta.cleanHours,
        logo_url: getPublicProductImageUrl(data.logo_path as string | null),
      },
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
      .select('id, merchant_id, is_official')
      .eq('id', shopId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Shop not found.');

    if (!isSuperAdmin(auth)) {
      if (existing.is_official || !existing.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Independent merchants cannot modify E-Duka Official Store shops.');
      }
      resolveMerchantAccess(auth, existing.merchant_id, {
        requireApproved: true,
        requireOwner: true,
      });
    }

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
    if (req.body?.openingHours !== undefined && typeof req.body.openingHours === 'object' && req.body.openingHours !== null) {
      updates.opening_hours = req.body.openingHours;
    }
    if (req.body?.isOpen !== undefined) updates.is_open = Boolean(req.body.isOpen);
    if (req.body?.isVisible !== undefined) updates.is_visible = Boolean(req.body.isVisible);
    if (req.body?.isActive !== undefined) updates.is_active = Boolean(req.body.isActive);
    if (req.body?.logoPath !== undefined) {
      const lp = sanitizeOptionalString(req.body.logoPath, 300);
      if (
        lp &&
        !isSuperAdmin(auth) &&
        !lp.startsWith(`${auth.userId}/`) &&
        (!existing.merchant_id || !lp.startsWith(`${String(existing.merchant_id)}/`))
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

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'NO_CHANGES', 'No valid fields provided for update.');
    }

    const { data, error } = await db
      .from('shops')
      .update(updates)
      .eq('id', shopId)
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to update shop.');

    const updatedMeta = extractOfficialStoreMeta(data as Record<string, unknown>);
    res.json({
      shop: {
        ...data,
        store_type: data.is_official ? 'official' : 'merchant',
        email: updatedMeta.email,
        banner_path: updatedMeta.bannerPath,
        banner_url: updatedMeta.bannerUrl,
        opening_hours: updatedMeta.cleanHours,
        logo_url: getPublicProductImageUrl(data.logo_path as string | null),
      },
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
