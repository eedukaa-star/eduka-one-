import { Router } from 'express';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverConfig } from '../config.js';
import {
  assertUuid,
  getPublicProductImageUrl,
  logSchemaError,
  mapDbError,
  sanitizeOptionalString,
  sanitizeString,
} from '../lib/merchantHelpers.js';
import { AppError } from '../middleware/errorHandler.js';
import { isServerSupabaseConfigured, supabaseAdmin } from '../supabase.js';
import { extractOfficialStoreMeta } from './adminOfficialStore.js';

export const marketplaceRouter = Router();

let fallbackAnonClient: SupabaseClient | null = null;

function getReadClient(): SupabaseClient {
  if (supabaseAdmin) return supabaseAdmin;
  if (!fallbackAnonClient && isServerSupabaseConfigured()) {
    fallbackAnonClient = createClient(serverConfig.supabaseUrl, serverConfig.supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  if (!fallbackAnonClient) {
    throw new AppError(503, 'SUPABASE_NOT_CONFIGURED', 'Marketplace database is not configured.');
  }
  return fallbackAnonClient;
}

interface ShopMeta {
  id: string;
  name: string;
  district: string;
  sector: string | null;
  address_line: string;
  phone: string | null;
  is_official: boolean;
  is_open: boolean;
  is_visible: boolean;
  is_active: boolean;
  merchant_id: string | null;
  logo_path: string | null;
  description: string;
  category: string;
  opening_hours?: Record<string, unknown>;
}

interface MerchantMeta {
  id: string;
  business_name: string;
  slug: string;
  business_description: string;
  business_category: string;
  district: string;
  logo_path: string | null;
  status: string;
  approved_at: string | null;
}

async function enrichProducts(
  client: ReturnType<typeof getReadClient>,
  rawProducts: Array<Record<string, unknown>>
) {
  if (rawProducts.length === 0) return [];

  const productIds = rawProducts.map((p) => String(p.id));
  const shopIds = Array.from(new Set(rawProducts.map((p) => String(p.shop_id)).filter(Boolean)));
  const merchantIds = Array.from(
    new Set(rawProducts.map((p) => (p.merchant_id ? String(p.merchant_id) : '')).filter(Boolean))
  );
  const catIds = Array.from(
    new Set(rawProducts.map((p) => (p.category_id ? String(p.category_id) : '')).filter(Boolean))
  );

  const [imgRes, shopRes, merRes, catRes, revRes] = await Promise.all([
    client
      .from('product_images')
      .select('id, product_id, storage_path, alt_text, sort_order, is_primary')
      .in('product_id', productIds)
      .order('is_primary', { ascending: false })
      .order('sort_order', { ascending: true }),
    shopIds.length > 0
      ? client
          .from('shops')
          .select('id, name, district, sector, is_official, is_open, is_visible, is_active, merchant_id, logo_path')
          .in('id', shopIds)
      : Promise.resolve({ data: [] }),
    merchantIds.length > 0
      ? client
          .from('merchants')
          .select('id, business_name, slug, district, logo_path, status')
          .in('id', merchantIds)
      : Promise.resolve({ data: [] }),
    catIds.length > 0
      ? client.from('product_categories').select('id, name_en, name_rw, slug').in('id', catIds)
      : Promise.resolve({ data: [] }),
    client
      .from('product_reviews')
      .select('product_id, rating')
      .in('product_id', productIds)
      .eq('is_hidden', false),
  ]);

  const imagesByProduct = new Map<string, Array<Record<string, unknown>>>();
  for (const img of (imgRes.data ?? []) as Array<Record<string, unknown>>) {
    const pid = String(img.product_id);
    const list = imagesByProduct.get(pid) ?? [];
    list.push({
      ...img,
      public_url: getPublicProductImageUrl(img.storage_path as string | null),
    });
    imagesByProduct.set(pid, list);
  }

  const shopMap = new Map<string, Record<string, unknown>>();
  for (const s of (shopRes.data ?? []) as Array<Record<string, unknown>>) {
    shopMap.set(String(s.id), {
      ...s,
      logo_url: getPublicProductImageUrl(s.logo_path as string | null),
    });
  }

  const merchantMap = new Map<string, Record<string, unknown>>();
  for (const m of (merRes.data ?? []) as Array<Record<string, unknown>>) {
    merchantMap.set(String(m.id), {
      ...m,
      logo_url: getPublicProductImageUrl(m.logo_path as string | null),
    });
  }

  const catMap = new Map<string, { name_en: string; name_rw: string; slug: string }>();
  for (const c of (catRes.data ?? []) as Array<Record<string, unknown>>) {
    catMap.set(String(c.id), {
      name_en: String(c.name_en ?? ''),
      name_rw: String(c.name_rw ?? ''),
      slug: String(c.slug ?? ''),
    });
  }

  const ratingStats = new Map<string, { sum: number; count: number }>();
  if (revRes.error) {
    logSchemaError('marketplace:enrich:product_reviews', revRes.error);
  } else {
    for (const r of (revRes.data ?? []) as Array<{ product_id: string; rating: number }>) {
      const pid = String(r.product_id);
      const curr = ratingStats.get(pid) ?? { sum: 0, count: 0 };
      curr.sum += Number(r.rating ?? 0);
      curr.count += 1;
      ratingStats.set(pid, curr);
    }
  }

  return rawProducts.map((p) => {
    const pid = String(p.id);
    const imgs = imagesByProduct.get(pid) ?? [];
    const shop = shopMap.get(String(p.shop_id)) ?? null;
    const merchant = p.merchant_id ? merchantMap.get(String(p.merchant_id)) ?? null : null;
    const cat = p.category_id ? catMap.get(String(p.category_id)) ?? null : null;
    const rStat = ratingStats.get(pid);
    const avgRating = rStat && rStat.count > 0 ? Math.round((rStat.sum / rStat.count) * 10) / 10 : null;

    // Never expose internal cost_price_rwf in public marketplace payloads!
    return {
      id: pid,
      owner_type: p.owner_type,
      merchant_id: p.merchant_id ?? null,
      shop_id: p.shop_id,
      category_id: p.category_id ?? null,
      sku: p.sku,
      name: p.name,
      slug: p.slug,
      description: p.description ?? '',
      currency: p.currency ?? 'RWF',
      price_rwf: Number(p.price_rwf ?? 0),
      compare_at_price_rwf:
        p.compare_at_price_rwf !== null && p.compare_at_price_rwf !== undefined
          ? Number(p.compare_at_price_rwf)
          : null,
      specifications: p.specifications ?? {},
      stock_quantity: Number(p.stock_quantity ?? 0),
      low_stock_threshold: Number(p.low_stock_threshold ?? 5),
      is_active: Boolean(p.is_active),
      created_at: p.created_at,
      updated_at: p.updated_at,
      images: imgs,
      primary_image_url: (imgs[0]?.public_url as string | null) ?? null,
      shop_name: (shop?.name as string | null) ?? null,
      shop_district: (shop?.district as string | null) ?? null,
      seller_name:
        p.owner_type === 'official_store'
          ? 'E-Duka Official Store'
          : (merchant?.business_name as string | null) ?? (shop?.name as string | null) ?? 'Merchant',
      seller_logo_url: (merchant?.logo_url as string | null) ?? (shop?.logo_url as string | null) ?? null,
      is_official_store: p.owner_type === 'official_store',
      category_name_en: cat?.name_en ?? null,
      category_name_rw: cat?.name_rw ?? null,
      average_rating: avgRating,
      review_count: rStat?.count ?? 0,
    };
  });
}

async function getApprovedMerchantIds(client: ReturnType<typeof getReadClient>): Promise<Set<string>> {
  const { data } = await client
    .from('merchants')
    .select('id')
    .eq('status', 'approved');
  return new Set(((data ?? []) as Array<{ id: string }>).map((m) => String(m.id)));
}

function isPubliclyVisibleProduct(
  p: Record<string, unknown>,
  approvedMerchantIds: Set<string>
): boolean {
  if (!p.is_active || p.is_archived) return false;
  if (p.owner_type === 'official_store') return true;
  return Boolean(p.merchant_id && approvedMerchantIds.has(String(p.merchant_id)));
}

// GET /api/marketplace/categories
marketplaceRouter.get('/marketplace/categories', async (_req, res, next) => {
  try {
    const client = getReadClient();
    const { data, error } = await client
      .from('product_categories')
      .select('id, parent_id, name_en, name_rw, slug, description, sort_order, is_active')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('name_en', { ascending: true });

    if (error) throw mapDbError(error, 'Failed to load categories.', 'marketplace:categories:product_categories');
    res.json({ categories: data ?? [] });
  } catch (err) {
    next(err);
  }
});

// GET /api/marketplace/delivery-zones
marketplaceRouter.get('/marketplace/delivery-zones', async (_req, res, next) => {
  try {
    const client = getReadClient();
    const { data, error } = await client
      .from('delivery_fee_zones')
      .select('id, district, province, base_fee_rwf, free_delivery_threshold_rwf, estimated_hours')
      .eq('is_active', true)
      .order('province', { ascending: true })
      .order('district', { ascending: true });

    if (error) {
      logSchemaError('marketplace:delivery-zones:delivery_fee_zones', error);
      // Graceful fallback if delivery_fee_zones table is unavailable
      res.json({
        zones: [
          { district: 'Gasabo', province: 'Kigali City', base_fee_rwf: 1500, free_delivery_threshold_rwf: 100000, estimated_hours: 6 },
          { district: 'Kicukiro', province: 'Kigali City', base_fee_rwf: 1500, free_delivery_threshold_rwf: 100000, estimated_hours: 6 },
          { district: 'Nyarugenge', province: 'Kigali City', base_fee_rwf: 1500, free_delivery_threshold_rwf: 100000, estimated_hours: 6 },
          { district: 'Default', province: 'Rwanda', base_fee_rwf: 3500, free_delivery_threshold_rwf: 200000, estimated_hours: 48 },
        ],
        schemaPending: true,
      });
      return;
    }

    res.json({
      zones: ((data ?? []) as Array<Record<string, unknown>>).map((z) => ({
        ...z,
        base_fee_rwf: Number(z.base_fee_rwf ?? 0),
        free_delivery_threshold_rwf:
          z.free_delivery_threshold_rwf !== null ? Number(z.free_delivery_threshold_rwf) : null,
      })),
      schemaPending: false,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/marketplace/home — categories, featured, popular, recent, official store, approved shops
marketplaceRouter.get('/marketplace/home', async (_req, res, next) => {
  try {
    const client = getReadClient();
    const [catRes, approvedMerchantsRes, prodRes, shopsRes, orderItemsRes] = await Promise.all([
      client
        .from('product_categories')
        .select('id, name_en, name_rw, slug, sort_order, is_active')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      client
        .from('merchants')
        .select('id, business_name, slug, business_description, business_category, district, logo_path, status, approved_at')
        .eq('status', 'approved'),
      client
        .from('products')
        .select('id, owner_type, merchant_id, shop_id, category_id, sku, name, slug, description, currency, price_rwf, compare_at_price_rwf, specifications, stock_quantity, low_stock_threshold, is_active, is_archived, created_at, updated_at')
        .eq('is_active', true)
        .eq('is_archived', false)
        .order('created_at', { ascending: false })
        .limit(120),
      client
        .from('shops')
        .select('id, merchant_id, is_official, name, description, category, district, sector, cell, address_line, phone, logo_path, opening_hours, is_open, is_visible, is_active')
        .eq('is_active', true)
        .eq('is_visible', true),
      client
        .from('order_items')
        .select('product_id, quantity')
        .limit(500),
    ]);

    if (catRes.error) {
      throw mapDbError(catRes.error, 'Failed to load marketplace categories.', 'marketplace:home:product_categories');
    }
    if (approvedMerchantsRes.error) {
      throw mapDbError(approvedMerchantsRes.error, 'Failed to load marketplace merchants.', 'marketplace:home:merchants');
    }
    if (prodRes.error) {
      throw mapDbError(prodRes.error, 'Failed to load marketplace products.', 'marketplace:home:products');
    }
    if (shopsRes.error) {
      throw mapDbError(shopsRes.error, 'Failed to load marketplace shops.', 'marketplace:home:shops');
    }
    if (orderItemsRes.error) {
      logSchemaError('marketplace:home:order_items', orderItemsRes.error);
    }

    const approvedMerchantMap = new Map<string, MerchantMeta>();
    for (const m of (approvedMerchantsRes.data ?? []) as MerchantMeta[]) {
      approvedMerchantMap.set(String(m.id), m);
    }
    const approvedIds = new Set(approvedMerchantMap.keys());

    const visibleRaw = ((prodRes.data ?? []) as Array<Record<string, unknown>>).filter((p) =>
      isPubliclyVisibleProduct(p, approvedIds)
    );

    const enriched = await enrichProducts(client, visibleRaw);

    // Popularity score from real order_items quantities
    const soldCounts = new Map<string, number>();
    if (!orderItemsRes.error) {
      for (const oi of (orderItemsRes.data ?? []) as Array<{ product_id: string | null; quantity: number }>) {
        if (!oi.product_id) continue;
        soldCounts.set(String(oi.product_id), (soldCounts.get(String(oi.product_id)) ?? 0) + Number(oi.quantity ?? 0));
      }
    }

    const withPopularity = enriched.map((p) => ({
      ...p,
      units_sold: soldCounts.get(p.id) ?? 0,
    }));

    const visibleShops = ((shopsRes.data ?? []) as ShopMeta[])
      .filter((s) => s.is_official || (s.merchant_id && approvedIds.has(String(s.merchant_id))))
      .map((s) => {
        const meta = extractOfficialStoreMeta(s as unknown as Record<string, unknown>);
        const productCount = enriched.filter((p) => p.shop_id === s.id).length;
        return {
          ...s,
          store_type: (s.is_official ? 'official' : 'merchant') as 'official' | 'merchant',
          email: meta.email,
          banner_url: meta.bannerUrl,
          opening_hours: meta.cleanHours,
          logo_url: getPublicProductImageUrl(s.logo_path),
          merchant_name: s.is_official
            ? 'E-Duka Official Store'
            : approvedMerchantMap.get(String(s.merchant_id))?.business_name ?? s.name,
          product_count: productCount,
        };
      });

    const officialStore = visibleShops.find((s) => s.is_official) ?? null;

    const officialProducts = officialStore
      ? withPopularity
          .filter((p) => p.owner_type === 'official_store' && p.shop_id === officialStore.id)
          .slice(0, 8)
      : [];
    const visibleCatalog = withPopularity.filter(
      (p) => p.owner_type !== 'official_store' || (officialStore && p.shop_id === officialStore.id)
    );
    const featuredProducts = visibleCatalog
      .filter(
        (p) =>
          p.stock_quantity > 0 &&
          ((p.compare_at_price_rwf && p.compare_at_price_rwf > p.price_rwf) ||
            p.owner_type === 'official_store')
      )
      .slice(0, 8);
    const fallbackFeatured =
      featuredProducts.length > 0
        ? featuredProducts
        : visibleCatalog.filter((p) => p.stock_quantity > 0).slice(0, 8);
    const popularProducts = [...visibleCatalog]
      .sort((a, b) => b.units_sold - a.units_sold || b.review_count - a.review_count)
      .slice(0, 8);
    const recentProducts = visibleCatalog.slice(0, 8);

    res.json({
      categories: catRes.data ?? [],
      featuredProducts: fallbackFeatured,
      popularProducts,
      recentProducts,
      officialProducts,
      officialStore,
      shops: visibleShops.slice(0, 12),
      totalProducts: visibleCatalog.length,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/marketplace/products — search, category, price, seller, stock & sort
marketplaceRouter.get('/marketplace/products', async (req, res, next) => {
  try {
    const client = getReadClient();
    const search = sanitizeString(req.query.q, 120).toLowerCase();
    const categoryId = sanitizeOptionalString(req.query.categoryId, 60);
    const ownerType = sanitizeString(req.query.ownerType, 30);
    const shopId = sanitizeOptionalString(req.query.shopId, 60);
    const merchantId = sanitizeOptionalString(req.query.merchantId, 60);
    const inStockOnly = req.query.inStock === 'true';
    const minPriceRaw = req.query.minPrice !== undefined && req.query.minPrice !== '' ? Number(req.query.minPrice) : null;
    const maxPriceRaw = req.query.maxPrice !== undefined && req.query.maxPrice !== '' ? Number(req.query.maxPrice) : null;
    const sort = sanitizeString(req.query.sort, 20) || 'newest';

    const approvedIds = await getApprovedMerchantIds(client);

    let query = client
      .from('products')
      .select('id, owner_type, merchant_id, shop_id, category_id, sku, name, slug, description, currency, price_rwf, compare_at_price_rwf, specifications, stock_quantity, low_stock_threshold, is_active, is_archived, created_at, updated_at')
      .eq('is_active', true)
      .eq('is_archived', false)
      .limit(250);

    if (categoryId) query = query.eq('category_id', assertUuid(categoryId, 'category ID'));
    if (ownerType === 'official_store' || ownerType === 'merchant') query = query.eq('owner_type', ownerType);
    if (shopId) query = query.eq('shop_id', assertUuid(shopId, 'shop ID'));
    if (merchantId) query = query.eq('merchant_id', assertUuid(merchantId, 'merchant ID'));
    if (inStockOnly) query = query.gt('stock_quantity', 0);
    if (minPriceRaw !== null && Number.isFinite(minPriceRaw) && minPriceRaw >= 0) {
      query = query.gte('price_rwf', minPriceRaw);
    }
    if (maxPriceRaw !== null && Number.isFinite(maxPriceRaw) && maxPriceRaw >= 0) {
      query = query.lte('price_rwf', maxPriceRaw);
    }

    if (sort === 'price_asc') {
      query = query.order('price_rwf', { ascending: true });
    } else if (sort === 'price_desc') {
      query = query.order('price_rwf', { ascending: false });
    } else {
      query = query.order('created_at', { ascending: false });
    }

    const { data, error } = await query;
    if (error) throw mapDbError(error, 'Failed to load products.', 'marketplace:products:products');

    let filtered = ((data ?? []) as Array<Record<string, unknown>>).filter((p) =>
      isPubliclyVisibleProduct(p, approvedIds)
    );

    if (search) {
      filtered = filtered.filter((p) => {
        const name = String(p.name ?? '').toLowerCase();
        const desc = String(p.description ?? '').toLowerCase();
        const sku = String(p.sku ?? '').toLowerCase();
        return name.includes(search) || desc.includes(search) || sku.includes(search);
      });
    }

    const enriched = await enrichProducts(client, filtered);

    if (sort === 'popular') {
      const { data: oiData } = await client.from('order_items').select('product_id, quantity').limit(1000);
      const soldCounts = new Map<string, number>();
      for (const oi of (oiData ?? []) as Array<{ product_id: string | null; quantity: number }>) {
        if (!oi.product_id) continue;
        soldCounts.set(String(oi.product_id), (soldCounts.get(String(oi.product_id)) ?? 0) + Number(oi.quantity ?? 0));
      }
      enriched.sort((a, b) => (soldCounts.get(b.id) ?? 0) - (soldCounts.get(a.id) ?? 0) || b.review_count - a.review_count);
    }

    res.json({ products: enriched, total: enriched.length });
  } catch (err) {
    next(err);
  }
});

// GET /api/marketplace/products/:id — product detail, seller info, reviews & related products
marketplaceRouter.get('/marketplace/products/:id', async (req, res, next) => {
  try {
    const client = getReadClient();
    const productId = assertUuid(req.params.id, 'product ID');

    const { data: prod, error } = await client
      .from('products')
      .select('id, owner_type, merchant_id, shop_id, category_id, sku, name, slug, description, currency, price_rwf, compare_at_price_rwf, specifications, stock_quantity, low_stock_threshold, is_active, is_archived, created_at, updated_at')
      .eq('id', productId)
      .maybeSingle();

    if (error) throw mapDbError(error, 'Failed to load product.', 'marketplace:product-detail:products');
    if (!prod || !prod.is_active || prod.is_archived) {
      throw new AppError(404, 'NOT_FOUND', 'Product not found or unavailable.');
    }

    const approvedIds = await getApprovedMerchantIds(client);
    if (!isPubliclyVisibleProduct(prod as Record<string, unknown>, approvedIds)) {
      throw new AppError(404, 'NOT_FOUND', 'Product is not currently available.');
    }

    const [enrichedList, shopRes, merRes, reviewsRes, relatedRes] = await Promise.all([
      enrichProducts(client, [prod as Record<string, unknown>]),
      client
        .from('shops')
        .select('id, name, description, district, sector, address_line, phone, is_official, is_open, logo_path, merchant_id')
        .eq('id', String(prod.shop_id))
        .maybeSingle(),
      prod.merchant_id
        ? client
            .from('merchants')
            .select('id, business_name, slug, business_description, business_category, district, logo_path, approved_at')
            .eq('id', String(prod.merchant_id))
            .maybeSingle()
        : Promise.resolve({ data: null }),
      client
        .from('product_reviews')
        .select('id, product_id, user_id, rating, title, comment, is_verified_purchase, created_at, updated_at')
        .eq('product_id', productId)
        .eq('is_hidden', false)
        .order('created_at', { ascending: false })
        .limit(50),
      prod.category_id
        ? client
            .from('products')
            .select('id, owner_type, merchant_id, shop_id, category_id, sku, name, slug, description, currency, price_rwf, compare_at_price_rwf, specifications, stock_quantity, low_stock_threshold, is_active, is_archived, created_at, updated_at')
            .eq('category_id', String(prod.category_id))
            .eq('is_active', true)
            .eq('is_archived', false)
            .neq('id', productId)
            .limit(12)
        : client
            .from('products')
            .select('id, owner_type, merchant_id, shop_id, category_id, sku, name, slug, description, currency, price_rwf, compare_at_price_rwf, specifications, stock_quantity, low_stock_threshold, is_active, is_archived, created_at, updated_at')
            .eq('is_active', true)
            .eq('is_archived', false)
            .neq('id', productId)
            .order('created_at', { ascending: false })
            .limit(12),
    ]);

    const reviewRows = reviewsRes.error ? [] : ((reviewsRes.data ?? []) as Array<Record<string, unknown>>);
    const reviewerIds = Array.from(new Set(reviewRows.map((r) => String(r.user_id)).filter(Boolean)));
    const { data: reviewerProfiles } =
      reviewerIds.length > 0
        ? await client.from('profiles').select('id, full_name').in('id', reviewerIds)
        : { data: [] };

    const nameMap = new Map<string, string>();
    for (const rp of reviewerProfiles ?? []) {
      const full = String(rp.full_name ?? '').trim();
      if (full) {
        const parts = full.split(/\s+/);
        nameMap.set(String(rp.id), parts.length > 1 ? `${parts[0]} ${parts[1][0]}.` : parts[0]);
      }
    }

    const reviews = reviewRows.map((r) => ({
      ...r,
      rating: Number(r.rating ?? 0),
      reviewer_name: nameMap.get(String(r.user_id)) ?? 'E-Duka Buyer',
    }));

    const relatedFiltered = ((relatedRes.data ?? []) as Array<Record<string, unknown>>)
      .filter((p) => isPubliclyVisibleProduct(p, approvedIds))
      .slice(0, 6);
    const relatedProducts = await enrichProducts(client, relatedFiltered);

    res.json({
      product: enrichedList[0],
      shop: shopRes.data
        ? {
            ...shopRes.data,
            logo_url: getPublicProductImageUrl((shopRes.data as { logo_path?: string | null }).logo_path),
          }
        : null,
      merchant: merRes.data
        ? {
            ...merRes.data,
            logo_url: getPublicProductImageUrl((merRes.data as { logo_path?: string | null }).logo_path),
          }
        : null,
      reviews,
      relatedProducts,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/marketplace/shops — list official store and approved merchant shops
marketplaceRouter.get('/marketplace/shops', async (req, res, next) => {
  try {
    const client = getReadClient();
    const search = sanitizeString(req.query.q, 100).toLowerCase();

    const [shopsRes, merchantsRes, productsRes] = await Promise.all([
      client
        .from('shops')
        .select('id, merchant_id, is_official, name, description, category, district, sector, address_line, phone, logo_path, is_open, is_visible, is_active, opening_hours')
        .eq('is_active', true)
        .eq('is_visible', true)
        .order('is_official', { ascending: false })
        .order('name', { ascending: true }),
      client
        .from('merchants')
        .select('id, business_name, business_description, business_category, district, logo_path, status')
        .eq('status', 'approved'),
      client
        .from('products')
        .select('shop_id')
        .eq('is_active', true)
        .eq('is_archived', false),
    ]);

    if (shopsRes.error) throw mapDbError(shopsRes.error, 'Failed to load shops.', 'marketplace:shops:shops');

    const merMap = new Map<string, MerchantMeta>();
    for (const m of (merchantsRes.data ?? []) as MerchantMeta[]) merMap.set(String(m.id), m);

    const productCounts = new Map<string, number>();
    for (const p of (productsRes.data ?? []) as Array<{ shop_id: string }>) {
      productCounts.set(String(p.shop_id), (productCounts.get(String(p.shop_id)) ?? 0) + 1);
    }

    let list = ((shopsRes.data ?? []) as ShopMeta[])
      .filter((s) => s.is_official || (s.merchant_id && merMap.has(String(s.merchant_id))))
      .map((s) => {
        const merchant = s.merchant_id ? merMap.get(String(s.merchant_id)) ?? null : null;
        const meta = extractOfficialStoreMeta(s as unknown as Record<string, unknown>);
        return {
          ...s,
          store_type: (s.is_official ? 'official' : 'merchant') as 'official' | 'merchant',
          email: meta.email,
          banner_url: meta.bannerUrl,
          opening_hours: meta.cleanHours,
          logo_url: getPublicProductImageUrl(s.logo_path ?? merchant?.logo_path ?? null),
          merchant_name: s.is_official
            ? 'E-Duka Official Store'
            : merchant?.business_name ?? s.name,
          product_count: productCounts.get(s.id) ?? 0,
        };
      });

    if (search) {
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(search) ||
          s.merchant_name.toLowerCase().includes(search) ||
          s.district.toLowerCase().includes(search)
      );
    }

    res.json({ shops: list });
  } catch (err) {
    next(err);
  }
});

// GET /api/marketplace/shops/:id — public shop profile & its active products
marketplaceRouter.get('/marketplace/shops/:id', async (req, res, next) => {
  try {
    const client = getReadClient();
    const shopId = assertUuid(req.params.id, 'shop ID');

    const { data: shop, error } = await client
      .from('shops')
      .select('id, merchant_id, is_official, name, description, category, district, sector, cell, address_line, phone, logo_path, is_open, is_visible, is_active, opening_hours')
      .eq('id', shopId)
      .maybeSingle();

    if (error) throw mapDbError(error, 'Failed to load shop.', 'marketplace:shop-detail:shops');
    if (!shop || !shop.is_active || !shop.is_visible) {
      throw new AppError(404, 'NOT_FOUND', 'Shop not found.');
    }

    let merchant: Record<string, unknown> | null = null;
    if (!shop.is_official) {
      if (!shop.merchant_id) throw new AppError(404, 'NOT_FOUND', 'Shop not found.');
      const { data: mer } = await client
        .from('merchants')
        .select('id, business_name, business_description, business_category, district, logo_path, status, approved_at')
        .eq('id', String(shop.merchant_id))
        .maybeSingle();
      if (!mer || mer.status !== 'approved') {
        throw new AppError(404, 'NOT_FOUND', 'Shop is not currently available.');
      }
      merchant = {
        ...mer,
        logo_url: getPublicProductImageUrl(mer.logo_path as string | null),
      };
    }

    const { data: prodRows } = await client
      .from('products')
      .select('id, owner_type, merchant_id, shop_id, category_id, sku, name, slug, description, currency, price_rwf, compare_at_price_rwf, specifications, stock_quantity, low_stock_threshold, is_active, is_archived, created_at, updated_at')
      .eq('shop_id', shopId)
      .eq('is_active', true)
      .eq('is_archived', false)
      .order('created_at', { ascending: false });

    const products = await enrichProducts(client, (prodRows ?? []) as Array<Record<string, unknown>>);

    const shopMeta = extractOfficialStoreMeta(shop as Record<string, unknown>);
    res.json({
      shop: {
        ...shop,
        store_type: shop.is_official ? 'official' : 'merchant',
        email: shopMeta.email,
        banner_url: shopMeta.bannerUrl,
        opening_hours: shopMeta.cleanHours,
        logo_url: getPublicProductImageUrl(shop.logo_path as string | null),
      },
      merchant,
      products,
    });
  } catch (err) {
    next(err);
  }
});
