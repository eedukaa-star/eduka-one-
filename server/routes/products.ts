import { Router } from 'express';
import {
  assertUuid,
  getDbClient,
  getPublicProductImageUrl,
  isSuperAdmin,
  mapDbError,
  resolveMerchantAccess,
  sanitizeNonNegativeNumber,
  sanitizeOptionalString,
  sanitizeString,
  slugify,
} from '../lib/merchantHelpers.js';
import {
  requireAuth,
  requireRole,
  type AuthenticatedRequest,
} from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

export const productsRouter = Router();

productsRouter.use('/products', requireAuth);

// GET /api/products/categories — active product categories
productsRouter.get('/products/categories', async (req: AuthenticatedRequest, res, next) => {
  try {
    const db = getDbClient(req.auth!);
    const { data, error } = await db
      .from('product_categories')
      .select('id, name_en, name_rw, slug, is_active')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });

    if (error) throw mapDbError(error, 'Failed to load categories.');
    res.json({ categories: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/products/categories — super_admin only
productsRouter.post(
  '/products/categories',
  requireRole('super_admin'),
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const db = getDbClient(req.auth!);
      const nameEn = sanitizeString(req.body?.nameEn, 100);
      const nameRw = sanitizeString(req.body?.nameRw, 100) || nameEn;
      if (!nameEn) throw new AppError(400, 'VALIDATION_ERROR', 'Category name is required.');

      const { data, error } = await db
        .from('product_categories')
        .insert({
          name_en: nameEn,
          name_rw: nameRw,
          slug: slugify(nameEn),
          is_active: true,
        })
        .select('id, name_en, name_rw, slug, is_active')
        .single();

      if (error) throw mapDbError(error, 'Failed to create category.');
      res.status(201).json({ category: data });
    } catch (err) {
      next(err);
    }
  }
);

// GET /api/products — strictly scoped to caller's approved merchant (or all for super_admin)
productsRouter.get('/products', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);
    const search = sanitizeString(req.query.search, 120).toLowerCase();
    const shopFilter = sanitizeOptionalString(req.query.shopId, 60);
    const categoryFilter = sanitizeOptionalString(req.query.categoryId, 60);
    const stockState = sanitizeString(req.query.stockState, 30);
    const includeArchived = req.query.includeArchived === 'true';

    let query = db
      .from('products')
      .select('*')
      .order('created_at', { ascending: false });

    if (!includeArchived) {
      query = query.eq('is_archived', false);
    }
    if (shopFilter) query = query.eq('shop_id', assertUuid(shopFilter, 'shop ID'));
    if (categoryFilter) query = query.eq('category_id', assertUuid(categoryFilter, 'category ID'));

    if (isSuperAdmin(auth)) {
      const filterOwnerType = sanitizeOptionalString(req.query.ownerType, 30);
      if (filterOwnerType === 'official_store' || filterOwnerType === 'merchant') {
        query = query.eq('owner_type', filterOwnerType);
      }
      const filterMerchant = sanitizeOptionalString(req.query.merchantId, 60);
      if (filterMerchant) {
        query = query.eq('merchant_id', assertUuid(filterMerchant, 'merchant ID'));
      }
    } else {
      const access = resolveMerchantAccess(auth, req.query.merchantId, {
        requireApproved: true,
        requirePermission: 'products:read',
      });
      query = query.eq('owner_type', 'merchant').eq('merchant_id', access.merchantId);
    }

    const { data: products, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load products.');

    const rows = products ?? [];
    const productIds = rows.map((p) => String(p.id));
    const shopIds = Array.from(new Set(rows.map((p) => String(p.shop_id))));
    const categoryIds = Array.from(
      new Set(rows.map((p) => (p.category_id ? String(p.category_id) : '')).filter(Boolean))
    );

    const [imagesRes, shopsRes, categoriesRes] = await Promise.all([
      productIds.length > 0
        ? db
            .from('product_images')
            .select('id, product_id, storage_path, alt_text, sort_order, is_primary')
            .in('product_id', productIds)
            .order('sort_order', { ascending: true })
        : Promise.resolve({ data: [] }),
      shopIds.length > 0
        ? db.from('shops').select('id, name').in('id', shopIds)
        : Promise.resolve({ data: [] }),
      categoryIds.length > 0
        ? db.from('product_categories').select('id, name_en, name_rw').in('id', categoryIds)
        : Promise.resolve({ data: [] }),
    ]);

    const shopMap = new Map<string, string>();
    for (const s of shopsRes.data ?? []) shopMap.set(String(s.id), String(s.name ?? ''));

    const catMap = new Map<string, { en: string; rw: string }>();
    for (const c of categoriesRes.data ?? []) {
      catMap.set(String(c.id), { en: String(c.name_en ?? ''), rw: String(c.name_rw ?? '') });
    }

    const imagesByProduct = new Map<string, Array<Record<string, unknown>>>();
    for (const img of imagesRes.data ?? []) {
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
        price_rwf: Number(p.price_rwf),
        cost_price_rwf:
          p.cost_price_rwf !== null && p.cost_price_rwf !== undefined
            ? Number(p.cost_price_rwf)
            : null,
        compare_at_price_rwf:
          p.compare_at_price_rwf !== null ? Number(p.compare_at_price_rwf) : null,
        stock_quantity: Number(p.stock_quantity),
        low_stock_threshold: Number(p.low_stock_threshold),
        is_archived: Boolean(p.is_archived),
        specifications:
          typeof p.specifications === 'object' && p.specifications !== null
            ? p.specifications
            : {},
        shop_name: shopMap.get(String(p.shop_id)) ?? null,
        category_name_en: cat?.en ?? null,
        category_name_rw: cat?.rw ?? null,
        images: imagesByProduct.get(String(p.id)) ?? [],
      };
    });

    if (stockState === 'out') {
      enriched = enriched.filter((p) => p.stock_quantity <= 0);
    } else if (stockState === 'low') {
      enriched = enriched.filter((p) => p.stock_quantity > 0 && p.stock_quantity <= p.low_stock_threshold);
    } else if (stockState === 'in_stock') {
      enriched = enriched.filter((p) => p.stock_quantity > p.low_stock_threshold);
    }

    if (search) {
      enriched = enriched.filter((p) =>
        `${p.name} ${p.sku} ${p.shop_name ?? ''} ${p.category_name_en ?? ''}`
          .toLowerCase()
          .includes(search)
      );
    }

    res.json({ products: enriched });
  } catch (err) {
    next(err);
  }
});

// POST /api/products — creates a product under verified merchant ownership (never official_store for merchants!)
productsRouter.post('/products', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const db = getDbClient(auth);

    const name = sanitizeString(req.body?.name, 160);
    const description = sanitizeString(req.body?.description, 2000);
    const skuInput = sanitizeString(req.body?.sku, 60);
    const shopId = assertUuid(req.body?.shopId, 'shop ID');
    const categoryId = req.body?.categoryId ? assertUuid(req.body.categoryId, 'category ID') : null;
    const priceRwf = sanitizeNonNegativeNumber(req.body?.priceRwf, 'Price (RWF)');
    const costPriceRwf =
      req.body?.costPriceRwf !== undefined && req.body?.costPriceRwf !== '' && req.body?.costPriceRwf !== null
        ? sanitizeNonNegativeNumber(req.body.costPriceRwf, 'Cost price (RWF)')
        : null;
    const specifications =
      typeof req.body?.specifications === 'object' && req.body?.specifications !== null
        ? req.body.specifications
        : {};
    const stockQuantity = Math.floor(sanitizeNonNegativeNumber(req.body?.stockQuantity, 'Stock quantity'));
    const lowStockThreshold =
      req.body?.lowStockThreshold !== undefined
        ? Math.floor(sanitizeNonNegativeNumber(req.body.lowStockThreshold, 'Low stock threshold'))
        : 5;
    const isActive = req.body?.isActive !== false;
    const imagePath = sanitizeOptionalString(req.body?.imagePath, 300);

    if (!name) throw new AppError(400, 'VALIDATION_ERROR', 'Product name is required.');

    // Verify shop exists and belongs to the authorized owner
    const { data: shop, error: shopErr } = await db
      .from('shops')
      .select('id, merchant_id, is_official')
      .eq('id', shopId)
      .maybeSingle();

    if (shopErr) throw mapDbError(shopErr);
    if (!shop) throw new AppError(404, 'SHOP_NOT_FOUND', 'Selected shop was not found.');

    let ownerType: 'official_store' | 'merchant';
    let merchantId: string | null;

    if (isSuperAdmin(auth) && shop.is_official) {
      ownerType = 'official_store';
      merchantId = null;
    } else if (isSuperAdmin(auth) && shop.merchant_id) {
      ownerType = 'merchant';
      merchantId = String(shop.merchant_id);
    } else {
      if (shop.is_official || !shop.merchant_id) {
        throw new AppError(
          403,
          'OFFICIAL_STORE_FORBIDDEN',
          'Independent merchants cannot create products under the E-Duka Official Store.'
        );
      }
      const access = resolveMerchantAccess(auth, shop.merchant_id, {
        requireApproved: true,
        requirePermission: 'products:write',
      });
      ownerType = 'merchant';
      merchantId = access.merchantId;
    }

    if (
      imagePath &&
      !isSuperAdmin(auth) &&
      !imagePath.startsWith(`${auth.userId}/`) &&
      (!merchantId || !imagePath.startsWith(`${merchantId}/`))
    ) {
      throw new AppError(400, 'INVALID_UPLOAD_PATH', 'Invalid product image path.');
    }

    const finalSku = skuInput || `ED-${slugify(name).toUpperCase().slice(0, 14)}`;

    const { data: product, error } = await db
      .from('products')
      .insert({
        owner_type: ownerType,
        merchant_id: merchantId,
        shop_id: shopId,
        category_id: categoryId,
        sku: finalSku,
        name,
        slug: slugify(name),
        description,
        currency: 'RWF',
        price_rwf: priceRwf,
        cost_price_rwf: costPriceRwf,
        specifications,
        stock_quantity: stockQuantity,
        low_stock_threshold: lowStockThreshold,
        is_active: isActive,
        is_archived: false,
      })
      .select('*')
      .single();

    if (error) throw mapDbError(error, 'Failed to create product.');

    if (imagePath) {
      await db.from('product_images').insert({
        product_id: product.id,
        storage_path: imagePath,
        alt_text: name,
        sort_order: 0,
        is_primary: true,
      });
    }

    res.status(201).json({ product });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/products/:id — blocks cross-merchant edits and E-Duka Official Store edits
productsRouter.patch('/products/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const productId = assertUuid(req.params.id, 'product ID');
    const db = getDbClient(auth);

    const { data: existing, error: findErr } = await db
      .from('products')
      .select('id, owner_type, merchant_id, shop_id, name')
      .eq('id', productId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Product not found.');

    if (!isSuperAdmin(auth)) {
      if (existing.owner_type === 'official_store' || !existing.merchant_id) {
        throw new AppError(
          403,
          'OFFICIAL_STORE_FORBIDDEN',
          'Independent merchants cannot modify E-Duka Official Store products.'
        );
      }
      resolveMerchantAccess(auth, existing.merchant_id, {
        requireApproved: true,
        requirePermission: 'products:write',
      });
    }

    const updates: Record<string, unknown> = {};
    if (req.body?.name !== undefined) {
      const val = sanitizeString(req.body.name, 160);
      if (!val) throw new AppError(400, 'VALIDATION_ERROR', 'Product name cannot be empty.');
      updates.name = val;
    }
    if (req.body?.description !== undefined) {
      updates.description = sanitizeString(req.body.description, 2000);
    }
    if (req.body?.categoryId !== undefined) {
      updates.category_id = req.body.categoryId ? assertUuid(req.body.categoryId, 'category ID') : null;
    }
    if (req.body?.priceRwf !== undefined) {
      updates.price_rwf = sanitizeNonNegativeNumber(req.body.priceRwf, 'Price (RWF)');
    }
    if (req.body?.costPriceRwf !== undefined) {
      updates.cost_price_rwf =
        req.body.costPriceRwf === '' || req.body.costPriceRwf === null
          ? null
          : sanitizeNonNegativeNumber(req.body.costPriceRwf, 'Cost price (RWF)');
    }
    if (req.body?.specifications !== undefined && typeof req.body.specifications === 'object' && req.body.specifications !== null) {
      updates.specifications = req.body.specifications;
    }
    if (req.body?.isArchived !== undefined) {
      updates.is_archived = Boolean(req.body.isArchived);
      if (req.body.isArchived) updates.is_active = false;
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
    if (req.body?.isActive !== undefined) {
      updates.is_active = Boolean(req.body.isActive);
    }
    if (req.body?.shopId !== undefined) {
      const nextShopId = assertUuid(req.body.shopId, 'shop ID');
      const { data: nextShop } = await db
        .from('shops')
        .select('id, merchant_id, is_official')
        .eq('id', nextShopId)
        .maybeSingle();
      if (!nextShop) throw new AppError(404, 'SHOP_NOT_FOUND', 'Shop not found.');
      const isOfficialProduct = existing.owner_type === 'official_store';
      if (Boolean(nextShop.is_official) !== isOfficialProduct) {
        throw new AppError(
          400,
          'OWNER_TYPE_MISMATCH',
          'Official store products and merchant products must stay in their own store type.'
        );
      }
      if (!isSuperAdmin(auth) && String(nextShop.merchant_id) !== String(existing.merchant_id)) {
        throw new AppError(403, 'FORBIDDEN', 'Cannot move a product to another merchant shop.');
      }
      updates.shop_id = nextShopId;
    }

    if (Object.keys(updates).length > 0) {
      const { error: updErr } = await db.from('products').update(updates).eq('id', productId);
      if (updErr) throw mapDbError(updErr, 'Failed to update product.');
    }

    const imagePath = sanitizeOptionalString(req.body?.imagePath, 300);
    if (imagePath) {
      if (
        !isSuperAdmin(auth) &&
        !imagePath.startsWith(`${auth.userId}/`) &&
        (!existing.merchant_id || !imagePath.startsWith(`${String(existing.merchant_id)}/`))
      ) {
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
    res.json({ product: updated });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/products/:id/stock — quick stock update
productsRouter.patch('/products/:id/stock', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const productId = assertUuid(req.params.id, 'product ID');
    const db = getDbClient(auth);

    const { data: existing, error: findErr } = await db
      .from('products')
      .select('id, owner_type, merchant_id, stock_quantity')
      .eq('id', productId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Product not found.');

    if (!isSuperAdmin(auth)) {
      if (existing.owner_type === 'official_store' || !existing.merchant_id) {
        throw new AppError(403, 'OFFICIAL_STORE_FORBIDDEN', 'Cannot modify stock for official store products.');
      }
      resolveMerchantAccess(auth, existing.merchant_id, {
        requireApproved: true,
        requirePermission: 'products:write',
      });
    }

    const nextStock = Math.floor(sanitizeNonNegativeNumber(req.body?.stockQuantity, 'Stock quantity'));

    const { data, error } = await db
      .from('products')
      .update({ stock_quantity: nextStock })
      .eq('id', productId)
      .select('id, stock_quantity, updated_at')
      .single();

    if (error) throw mapDbError(error, 'Failed to update stock.');
    res.json({ product: data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/products/:id — owner or super_admin only (never staff, never other merchant, never official store)
productsRouter.delete('/products/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const productId = assertUuid(req.params.id, 'product ID');
    const db = getDbClient(auth);

    const { data: existing, error: findErr } = await db
      .from('products')
      .select('id, owner_type, merchant_id')
      .eq('id', productId)
      .maybeSingle();

    if (findErr) throw mapDbError(findErr);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'Product not found.');

    if (!isSuperAdmin(auth)) {
      if (existing.owner_type === 'official_store' || !existing.merchant_id) {
        throw new AppError(403, 'OFFICIAL_STORE_FORBIDDEN', 'Cannot delete E-Duka Official Store products.');
      }
      resolveMerchantAccess(auth, existing.merchant_id, {
        requireApproved: true,
        requireOwner: true,
      });
    }

    const { error } = await db.from('products').delete().eq('id', productId);
    if (error) throw mapDbError(error, 'Failed to delete product.');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/products/:id/movements — inventory adjustment history
productsRouter.get('/products/:id/movements', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const productId = assertUuid(req.params.id, 'product ID');
    const db = getDbClient(auth);

    const { data: prod } = await db
      .from('products')
      .select('id, owner_type, merchant_id')
      .eq('id', productId)
      .maybeSingle();

    if (!prod) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
    if (!isSuperAdmin(auth)) {
      if (prod.owner_type !== 'merchant' || !prod.merchant_id) {
        throw new AppError(403, 'FORBIDDEN', 'Access denied.');
      }
      resolveMerchantAccess(auth, prod.merchant_id, {
        requireApproved: true,
        requirePermission: 'products:read',
      });
    }

    const { data, error } = await db
      .from('stock_movements')
      .select('*')
      .eq('product_id', productId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) throw mapDbError(error, 'Failed to load stock movements.');
    res.json({ movements: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// POST /api/products/:id/adjust-stock — atomic delta stock adjustment with audit trail + low-stock alert
productsRouter.post('/products/:id/adjust-stock', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const productId = assertUuid(req.params.id, 'product ID');
    const delta = Math.floor(Number(req.body?.quantityDelta));
    if (!Number.isFinite(delta) || delta === 0) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Stock adjustment delta must be a non-zero integer.');
    }
    const changeType = sanitizeString(req.body?.changeType, 30) || 'manual_adjustment';
    const reason = sanitizeString(req.body?.reason, 300);

    const db = getDbClient(auth);
    const { data: prod } = await db
      .from('products')
      .select('id, owner_type, merchant_id')
      .eq('id', productId)
      .maybeSingle();

    if (!prod) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
    if (!isSuperAdmin(auth)) {
      if (prod.owner_type !== 'merchant' || !prod.merchant_id) {
        throw new AppError(403, 'OFFICIAL_STORE_FORBIDDEN', 'Cannot adjust official store stock.');
      }
      resolveMerchantAccess(auth, prod.merchant_id, {
        requireApproved: true,
        requirePermission: 'products:write',
      });
    }

    const { data, error } = await db.rpc('adjust_product_stock', {
      p_product_id: productId,
      p_quantity_delta: delta,
      p_change_type: changeType,
      p_reason: reason,
      p_actor_user_id: auth.userId,
    });

    if (error) throw mapDbError(error, 'Failed to adjust product stock.');
    res.json({ adjustment: data });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/products/:id/images/:imageId — remove an image from gallery
productsRouter.delete('/products/:id/images/:imageId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const auth = req.auth!;
    const productId = assertUuid(req.params.id, 'product ID');
    const imageId = assertUuid(req.params.imageId, 'image ID');
    const db = getDbClient(auth);

    const { data: prod } = await db
      .from('products')
      .select('id, owner_type, merchant_id')
      .eq('id', productId)
      .maybeSingle();

    if (!prod) throw new AppError(404, 'NOT_FOUND', 'Product not found.');
    if (!isSuperAdmin(auth)) {
      if (prod.owner_type !== 'merchant' || !prod.merchant_id) {
        throw new AppError(403, 'OFFICIAL_STORE_FORBIDDEN', 'Cannot modify official store images.');
      }
      resolveMerchantAccess(auth, prod.merchant_id, {
        requireApproved: true,
        requirePermission: 'products:write',
      });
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
});
