import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../middleware/errorHandler.js';

export type PaymentMethod = 'mtn_momo' | 'airtel_money' | 'manual_cash' | 'manual_bank';

export interface ShopPaymentDetails {
  mtnMomoPhone: string | null;
  mtnMomoCode: string | null;
  airtelMoneyPhone: string | null;
  airtelMoneyCode: string | null;
}

export interface SellerPaymentSnapshot {
  capturedAt: string;
  ownerType: 'official_store' | 'merchant';
  merchantId: string | null;
  shopId: string | null;
  sellerName: string;
  shopName: string | null;
  method: PaymentMethod;
  providerLabel: string;
  paymentReference: string;
  amountRwf: number;
  configured: boolean;
  paymentPhone: string | null;
  merchantCode: string | null;
  warning: string | null;
  steps: string[];
  summaryText: string;
  availableMethods: {
    mtn_momo: { configured: boolean; paymentPhone: string | null; merchantCode: string | null };
    airtel_money: { configured: boolean; paymentPhone: string | null; merchantCode: string | null };
    manual_cash: { configured: true };
    manual_bank: { configured: true };
  };
}

const PHONE_RE = /^[0-9+\-\s()]{6,30}$/;
const CODE_RE = /^[A-Za-z0-9\-_*#\s]{2,40}$/;

const SNAPSHOT_PREFIX = 'eduka_snapshot:';

export function sanitizePaymentPhone(value: unknown, label = 'Payment phone number'): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} must be text.`);
  }
  const trimmed = value.trim().slice(0, 30);
  if (!trimmed) return null;
  if (!PHONE_RE.test(trimmed)) {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} contains invalid characters.`);
  }
  return trimmed;
}

export function sanitizePaymentCode(value: unknown, label = 'Merchant/payment code'): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} must be text.`);
  }
  const trimmed = value.trim().slice(0, 40);
  if (!trimmed) return null;
  if (!CODE_RE.test(trimmed)) {
    throw new AppError(400, 'VALIDATION_ERROR', `${label} contains invalid characters.`);
  }
  return trimmed;
}

export function isMissingPaymentColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  if (err.code === '42703' || err.code === 'PGRST204') return true;
  const msg = (err.message ?? '').toLowerCase();
  return (
    msg.includes('mtn_momo_phone') ||
    msg.includes('mtn_momo_code') ||
    msg.includes('airtel_money_phone') ||
    msg.includes('airtel_money_code') ||
    msg.includes('payment_snapshot')
  );
}

/**
 * Extracts separate payment details from a shop row.
 * Supports dedicated Migration 009 columns and falls back to opening_hours._payment_details
 * when Migration 009 has not been applied yet. NEVER falls back to shops.phone (hotline).
 */
export function extractShopPaymentDetails(row: Record<string, unknown> | null | undefined): ShopPaymentDetails {
  if (!row) {
    return {
      mtnMomoPhone: null,
      mtnMomoCode: null,
      airtelMoneyPhone: null,
      airtelMoneyCode: null,
    };
  }
  const rawHours =
    typeof row.opening_hours === 'object' && row.opening_hours !== null
      ? (row.opening_hours as Record<string, unknown>)
      : {};
  const meta =
    typeof rawHours._payment_details === 'object' && rawHours._payment_details !== null
      ? (rawHours._payment_details as Record<string, unknown>)
      : {};

  const pick = (colKey: string, metaKey: string): string | null => {
    const colVal = row[colKey];
    if (typeof colVal === 'string' && colVal.trim()) return colVal.trim();
    const metaVal = meta[metaKey];
    if (typeof metaVal === 'string' && metaVal.trim()) return metaVal.trim();
    return null;
  };

  return {
    mtnMomoPhone: pick('mtn_momo_phone', 'mtn_momo_phone'),
    mtnMomoCode: pick('mtn_momo_code', 'mtn_momo_code'),
    airtelMoneyPhone: pick('airtel_money_phone', 'airtel_money_phone'),
    airtelMoneyCode: pick('airtel_money_code', 'airtel_money_code'),
  };
}

/**
 * Removes internal metadata keys (_official_meta, _payment_details) from opening_hours
 * before returning to clients.
 */
export function stripInternalOpeningHoursMeta(rawHoursInput: unknown): Record<string, unknown> {
  if (typeof rawHoursInput !== 'object' || rawHoursInput === null || Array.isArray(rawHoursInput)) {
    return {};
  }
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rawHoursInput as Record<string, unknown>)) {
    if (k !== '_official_meta' && k !== '_payment_details') clean[k] = v;
  }
  return clean;
}

export async function detectPaymentColumnsOnShops(db: SupabaseClient): Promise<boolean> {
  const { error } = await db
    .from('shops')
    .select('mtn_momo_phone, mtn_momo_code, airtel_money_phone, airtel_money_code')
    .limit(1);
  return !error;
}

export async function detectPaymentSnapshotColumn(db: SupabaseClient): Promise<boolean> {
  const { error } = await db.from('payments').select('payment_snapshot').limit(1);
  return !error;
}

export function buildProviderLabel(method: PaymentMethod): string {
  if (method === 'mtn_momo') return 'MTN Mobile Money (MoMo)';
  if (method === 'airtel_money') return 'Airtel Money';
  if (method === 'manual_bank') return 'Bank Transfer';
  return 'Cash on Delivery (COD)';
}

/**
 * Builds deterministic, owner-specific payment instructions snapshot.
 * STRICT RULE: Never falls back to shops.phone (hotline).
 */
export function buildSellerPaymentSnapshot(params: {
  ownerType: 'official_store' | 'merchant';
  merchantId: string | null;
  shopId: string | null;
  sellerName: string;
  shopName: string | null;
  details: ShopPaymentDetails;
  method: PaymentMethod;
  paymentReference: string;
  amountRwf: number;
}): SellerPaymentSnapshot {
  const {
    ownerType,
    merchantId,
    shopId,
    sellerName,
    shopName,
    details,
    method,
    paymentReference,
    amountRwf,
  } = params;

  const amt = Math.round(amountRwf).toLocaleString('en-RW');
  const providerLabel = buildProviderLabel(method);
  const mtnConfigured = Boolean(details.mtnMomoPhone || details.mtnMomoCode);
  const airtelConfigured = Boolean(details.airtelMoneyPhone || details.airtelMoneyCode);
  const availableMethods = {
    mtn_momo: {
      configured: mtnConfigured,
      paymentPhone: details.mtnMomoPhone,
      merchantCode: details.mtnMomoCode,
    },
    airtel_money: {
      configured: airtelConfigured,
      paymentPhone: details.airtelMoneyPhone,
      merchantCode: details.airtelMoneyCode,
    },
    manual_cash: { configured: true as const },
    manual_bank: { configured: true as const },
  };

  let configured = true;
  let paymentPhone: string | null = null;
  let merchantCode: string | null = null;
  let warning: string | null = null;
  const steps: string[] = [];

  if (method === 'mtn_momo') {
    paymentPhone = details.mtnMomoPhone;
    merchantCode = details.mtnMomoCode;
    configured = mtnConfigured;
    if (!configured) {
      warning = `${sellerName} has not configured MTN MoMo payment details yet. Do NOT send money to the shop hotline phone number. Choose another payment method or contact the seller.`;
      steps.push(warning);
    } else {
      steps.push(`Pay ${amt} RWF to ${sellerName}${shopName ? ` (${shopName})` : ''} via MTN MoMo.`);
      if (merchantCode) steps.push(`MTN MoMo Merchant / Pay Code: ${merchantCode}`);
      if (paymentPhone) steps.push(`MTN MoMo Payment Phone Number: ${paymentPhone}`);
      if (paymentReference) steps.push(`Include payment reference: ${paymentReference}`);
      steps.push('Your payment stays awaiting confirmation until verified by an authorized operator or provider callback.');
    }
  } else if (method === 'airtel_money') {
    paymentPhone = details.airtelMoneyPhone;
    merchantCode = details.airtelMoneyCode;
    configured = airtelConfigured;
    if (!configured) {
      warning = `${sellerName} has not configured Airtel Money payment details yet. Do NOT send money to the shop hotline phone number. Choose another payment method or contact the seller.`;
      steps.push(warning);
    } else {
      steps.push(`Pay ${amt} RWF to ${sellerName}${shopName ? ` (${shopName})` : ''} via Airtel Money.`);
      if (merchantCode) steps.push(`Airtel Money Merchant / Pay Code: ${merchantCode}`);
      if (paymentPhone) steps.push(`Airtel Money Payment Phone Number: ${paymentPhone}`);
      if (paymentReference) steps.push(`Include payment reference: ${paymentReference}`);
      steps.push('Your payment stays awaiting confirmation until verified by an authorized operator or provider callback.');
    }
  } else if (method === 'manual_bank') {
    steps.push(`Transfer ${amt} RWF for ${sellerName}${paymentReference ? ` using reference ${paymentReference}` : ''}.`);
    steps.push('Orders stay awaiting confirmation until payment receipt is verified by an authorized operator.');
  } else {
    steps.push(`Cash on Delivery: prepare ${amt} RWF when your E-Duka Delivery rider arrives${paymentReference ? ` (Ref: ${paymentReference})` : ''}.`);
  }

  return {
    capturedAt: new Date().toISOString(),
    ownerType,
    merchantId: ownerType === 'official_store' ? null : merchantId,
    shopId,
    sellerName,
    shopName,
    method,
    providerLabel,
    paymentReference,
    amountRwf,
    configured,
    paymentPhone,
    merchantCode,
    warning,
    steps,
    summaryText: steps.join(' '),
    availableMethods,
  };
}

/**
 * Safely persists an immutable snapshot on a payment row.
 * Prefers dedicated payment_snapshot column (Migration 009) and falls back cleanly
 * to raw_status with SNAPSHOT_PREFIX when Migration 009 is not yet applied.
 */
export async function savePaymentSnapshot(
  db: SupabaseClient,
  paymentId: string,
  snapshot: SellerPaymentSnapshot,
  hasSnapshotColumn?: boolean
): Promise<boolean> {
  const tryColumn = hasSnapshotColumn ?? (await detectPaymentSnapshotColumn(db));
  if (tryColumn) {
    const { error } = await db
      .from('payments')
      .update({ payment_snapshot: snapshot })
      .eq('id', paymentId);
    if (!error) return true;
    if (!isMissingPaymentColumnError(error)) return false;
  }

  const encoded = `${SNAPSHOT_PREFIX}${JSON.stringify(snapshot)}`;
  const { error: fallbackErr } = await db
    .from('payments')
    .update({ raw_status: encoded })
    .eq('id', paymentId);
  return !fallbackErr;
}

/**
 * Reads an immutable payment snapshot from a payment row (dedicated column or fallback).
 */
export function readPaymentSnapshot(row: Record<string, unknown> | null | undefined): SellerPaymentSnapshot | null {
  if (!row) return null;
  if (typeof row.payment_snapshot === 'object' && row.payment_snapshot !== null) {
    return row.payment_snapshot as SellerPaymentSnapshot;
  }
  if (typeof row.raw_status === 'string' && row.raw_status.startsWith(SNAPSHOT_PREFIX)) {
    try {
      const parsed = JSON.parse(row.raw_status.slice(SNAPSHOT_PREFIX.length));
      if (parsed && typeof parsed === 'object') return parsed as SellerPaymentSnapshot;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Resolves the authoritative shop payment details strictly from DB relationships.
 * - official_store -> public.shops where is_official = true (merchant_id IS NULL)
 * - merchant -> the product's shop_id verified to belong to product.merchant_id
 * Never trusts client-submitted merchant IDs or payment numbers.
 */
export async function resolveAuthoritativeShopPayment(
  db: SupabaseClient,
  params: {
    ownerType: 'official_store' | 'merchant';
    merchantId: string | null;
    shopId: string | null;
  }
): Promise<{
  shopId: string | null;
  shopName: string | null;
  sellerName: string;
  details: ShopPaymentDetails;
  ownershipValid: boolean;
}> {
  if (params.ownerType === 'official_store') {
    if (params.merchantId !== null) {
      return {
        shopId: null,
        shopName: null,
        sellerName: 'E-Duka Official Store',
        details: { mtnMomoPhone: null, mtnMomoCode: null, airtelMoneyPhone: null, airtelMoneyCode: null },
        ownershipValid: false,
      };
    }
    const { data: officialShop } = params.shopId
      ? await db
          .from('shops')
          .select('*')
          .eq('id', params.shopId)
          .eq('is_official', true)
          .is('merchant_id', null)
          .maybeSingle()
      : await db
          .from('shops')
          .select('*')
          .eq('is_official', true)
          .is('merchant_id', null)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();

    const row = (officialShop as Record<string, unknown> | null) ?? null;
    return {
      shopId: row ? String(row.id) : null,
      shopName: row ? String(row.name ?? 'E-Duka Official Store') : 'E-Duka Official Store',
      sellerName: row ? String(row.name ?? 'E-Duka Official Store') : 'E-Duka Official Store',
      details: extractShopPaymentDetails(row),
      ownershipValid: Boolean(row),
    };
  }

  // Merchant-owned product: verify strict ownership link
  if (!params.merchantId) {
    return {
      shopId: null,
      shopName: null,
      sellerName: 'Merchant',
      details: { mtnMomoPhone: null, mtnMomoCode: null, airtelMoneyPhone: null, airtelMoneyCode: null },
      ownershipValid: false,
    };
  }

  const [merRes, shopRes] = await Promise.all([
    db.from('merchants').select('id, business_name, status').eq('id', params.merchantId).maybeSingle(),
    params.shopId
      ? db
          .from('shops')
          .select('*')
          .eq('id', params.shopId)
          .eq('merchant_id', params.merchantId)
          .eq('is_official', false)
          .maybeSingle()
      : db
          .from('shops')
          .select('*')
          .eq('merchant_id', params.merchantId)
          .eq('is_official', false)
          .order('is_active', { ascending: false })
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle(),
  ]);

  const merchantRow = merRes.data as { id: string; business_name: string; status: string } | null;
  const shopRow = (shopRes.data as Record<string, unknown> | null) ?? null;
  const ownershipValid = Boolean(merchantRow && shopRow && merchantRow.status === 'approved');

  return {
    shopId: shopRow ? String(shopRow.id) : null,
    shopName: shopRow ? String(shopRow.name ?? '') : null,
    sellerName: merchantRow?.business_name ?? (shopRow ? String(shopRow.name ?? 'Merchant') : 'Merchant'),
    details: extractShopPaymentDetails(shopRow),
    ownershipValid,
  };
}
