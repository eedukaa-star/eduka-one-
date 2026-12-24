import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../middleware/errorHandler.js';
import type { AuthContext } from '../middleware/auth.js';
import { createUserScopedClient, supabaseAdmin } from '../supabase.js';

export const ALLOWED_STAFF_PERMISSIONS = [
  'products:read',
  'products:write',
  'orders:read',
  'orders:write',
  'debts:read',
  'debts:write',
  'shops:read',
  'reports:read',
] as const;

export type MerchantStaffPermission = (typeof ALLOWED_STAFF_PERMISSIONS)[number];

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertUuid(value: unknown, label = 'ID'): string {
  if (typeof value !== 'string' || !UUID_REGEX.test(value.trim())) {
    throw new AppError(400, 'INVALID_ID', `Invalid ${label}.`);
  }
  return value.trim();
}

export function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'eduka'}-${suffix}`;
}

export function sanitizeString(value: unknown, maxLen = 300): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function sanitizeOptionalString(value: unknown, maxLen = 300): string | null {
  const s = sanitizeString(value, maxLen);
  return s.length > 0 ? s : null;
}

export function sanitizeNonNegativeNumber(value: unknown, label: string): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < 0) {
    throw new AppError(400, 'INVALID_NUMBER', `${label} must be a non-negative number.`);
  }
  return num;
}

export function sanitizeStaffPermissions(input: unknown): MerchantStaffPermission[] {
  if (!Array.isArray(input)) {
    return ['products:read', 'products:write', 'orders:read', 'orders:write'];
  }
  const allowed = new Set<string>(ALLOWED_STAFF_PERMISSIONS);
  const filtered = input
    .filter((item): item is MerchantStaffPermission => typeof item === 'string' && allowed.has(item));
  return Array.from(new Set(filtered));
}

export function getDbClient(auth: AuthContext): SupabaseClient {
  const client = supabaseAdmin ?? createUserScopedClient(auth.accessToken);
  if (!client) {
    throw new AppError(503, 'SUPABASE_NOT_CONFIGURED', 'Database client is unavailable.');
  }
  return client;
}

export function isSuperAdmin(auth: AuthContext): boolean {
  return auth.roles.includes('super_admin');
}

export interface ResolvedMerchantAccess {
  merchantId: string;
  businessName: string;
  status: string;
  isOwner: boolean;
  permissions: string[];
}

/**
 * Resolves the caller's verified merchant membership strictly from DB-backed auth context.
 * Never trusts merchant_id passed by the client unless it matches a verified membership.
 */
export function resolveMerchantAccess(
  auth: AuthContext,
  requestedMerchantId?: unknown,
  options?: {
    requireApproved?: boolean;
    requireOwner?: boolean;
    requirePermission?: MerchantStaffPermission;
  }
): ResolvedMerchantAccess {
  const reqId =
    typeof requestedMerchantId === 'string' && requestedMerchantId.trim().length > 0
      ? requestedMerchantId.trim()
      : null;

  const found = reqId
    ? auth.merchants.find((m) => m.id === reqId)
    : auth.merchants.find((m) => m.status === 'approved' && m.isOwner) ??
      auth.merchants.find((m) => m.status === 'approved') ??
      auth.merchants[0];

  if (!found) {
    throw new AppError(
      403,
      'MERCHANT_ACCESS_DENIED',
      'You do not have access to this merchant workspace.'
    );
  }

  const membership: ResolvedMerchantAccess = {
    merchantId: found.id,
    businessName: found.businessName,
    status: found.status,
    isOwner: found.isOwner,
    permissions: found.permissions,
  };

  if (options?.requireApproved !== false && membership.status !== 'approved') {
    throw new AppError(
      403,
      'MERCHANT_NOT_APPROVED',
      `Merchant account status is "${membership.status}". Approval by Super Admin is required.`
    );
  }

  if (options?.requireOwner && !membership.isOwner) {
    throw new AppError(
      403,
      'OWNER_REQUIRED',
      'Only the merchant owner can perform this action.'
    );
  }

  if (
    options?.requirePermission &&
    !membership.isOwner &&
    !membership.permissions.includes(options.requirePermission)
  ) {
    throw new AppError(
      403,
      'PERMISSION_DENIED',
      `Missing required staff permission: ${options.requirePermission}.`
    );
  }

  return membership;
}

export function getPublicProductImageUrl(storagePath: string | null | undefined): string | null {
  if (!storagePath || !supabaseAdmin) return null;
  const { data } = supabaseAdmin.storage.from('eduka-products').getPublicUrl(storagePath);
  return data.publicUrl || null;
}

export async function logAdminActivity(
  client: SupabaseClient,
  params: {
    actorUserId: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  const { error } = await client.from('admin_activity_logs').insert({
    actor_user_id: params.actorUserId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    summary: params.summary,
    metadata: params.metadata ?? {},
  });
  if (error) {
    console.error('[E-Duka API] Failed to record admin activity log:', error.code);
  }
}

export async function logMerchantActivity(
  client: SupabaseClient,
  params: {
    merchantId: string;
    actorUserId: string;
    action: string;
    entityType: string;
    entityId?: string | null;
    summary: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  const { error } = await client.from('merchant_activity_logs').insert({
    merchant_id: params.merchantId,
    actor_user_id: params.actorUserId,
    action: params.action,
    entity_type: params.entityType,
    entity_id: params.entityId ?? null,
    summary: params.summary,
    metadata: params.metadata ?? {},
  });
  if (error) {
    console.error('[E-Duka API] Failed to record merchant activity log:', error.code);
  }
}

export async function notifyUser(
  client: SupabaseClient,
  params: {
    userId: string;
    title: string;
    body: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await client.from('notifications').insert({
    user_id: params.userId,
    channel: 'in_app',
    title: params.title,
    body: params.body,
    metadata: params.metadata ?? {},
  });
}

/** Prevents spreadsheet formula injection when exporting CSV reports. */
export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.replace(/\r?\n/g, ' ');
  const neutralized = /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

function sanitizeDiagnosticText(raw: unknown): string {
  if (typeof raw !== 'string' || !raw) return '';
  return raw
    .replace(/https?:\/\/\S+/gi, '[url]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{12,}\.[A-Za-z0-9_-]{12,}/g, '[jwt]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\b(sb_secret_|sbp_|sk-|eyJ)[A-Za-z0-9_-]+/g, '[redacted]')
    .slice(0, 220);
}

const SCHEMA_ERROR_CODES = new Set(['42P01', 'PGRST205', 'PGRST202', '42883', '42703']);

/**
 * Logs non-secret diagnostic details for missing table/column/RPC errors so
 * operators can pinpoint the exact failing dependency in server logs.
 */
export function logSchemaError(
  context: string,
  error: { code?: string; message?: string; hint?: string }
): void {
  console.error('[E-Duka API] SCHEMA_NOT_READY', {
    context,
    code: typeof error.code === 'string' ? error.code : 'unknown',
    message: sanitizeDiagnosticText(error.message),
    hint: sanitizeDiagnosticText(error.hint),
  });
}

export function mapDbError(
  error: { code?: string; message?: string; hint?: string },
  fallback = 'Database operation failed.',
  context?: string
): AppError {
  const msg = typeof error.message === 'string' ? error.message : '';
  if (msg.includes('INSUFFICIENT_STOCK')) {
    return new AppError(409, 'INSUFFICIENT_STOCK', 'Insufficient stock quantity for one or more products.');
  }
  if (msg.includes('DISCOUNT_EXCEEDS_SUBTOTAL')) {
    return new AppError(400, 'INVALID_DISCOUNT', 'Discount cannot exceed the subtotal.');
  }
  if (msg.includes('INVALID_TRANSITION')) {
    return new AppError(409, 'INVALID_TRANSITION', 'This order status transition is not permitted.');
  }
  if (msg.includes('PRODUCT_OWNERSHIP_VIOLATION')) {
    return new AppError(403, 'OWNERSHIP_VIOLATION', 'One or more products do not belong to your merchant account.');
  }
  if (msg.includes('MERCHANT_NOT_APPROVED')) {
    return new AppError(403, 'MERCHANT_NOT_APPROVED', 'Merchant account must be approved before performing this operation.');
  }
  if (msg.includes('EXCEEDS_BALANCE')) {
    return new AppError(400, 'EXCEEDS_BALANCE', 'Payment amount exceeds the outstanding debt balance.');
  }
  if (msg.includes('DEBT_ALREADY_SETTLED')) {
    return new AppError(409, 'DEBT_ALREADY_SETTLED', 'This debt is already settled.');
  }
  if (msg.includes('PRODUCT_UNAVAILABLE')) {
    return new AppError(409, 'PRODUCT_UNAVAILABLE', 'One or more products in your cart are no longer available.');
  }
  if (msg.includes('EMPTY_CART')) {
    return new AppError(400, 'EMPTY_CART', 'Your shopping cart is empty.');
  }
  if (msg.includes('ADDRESS_REQUIRED')) {
    return new AppError(400, 'ADDRESS_REQUIRED', 'A delivery district and address are required.');
  }
  if (msg.includes('PHONE_REQUIRED')) {
    return new AppError(400, 'PHONE_REQUIRED', 'A contact phone number is required.');
  }
  if (msg.includes('IDEMPOTENCY_KEY_REQUIRED')) {
    return new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Checkout request key is required.');
  }
  if (msg.includes('INVALID_AMOUNT')) {
    return new AppError(400, 'INVALID_AMOUNT', 'Amount must be greater than zero.');
  }
  if (msg.includes('NOT_FOUND')) {
    return new AppError(404, 'NOT_FOUND', 'Requested record was not found.');
  }
  if (msg.includes('FORBIDDEN')) {
    return new AppError(403, 'FORBIDDEN', 'You are not authorized to perform this action.');
  }
  if (error.code && SCHEMA_ERROR_CODES.has(error.code)) {
    logSchemaError(context ?? 'database', error);
    return new AppError(
      503,
      'SCHEMA_NOT_READY',
      'Required database tables or columns were not found. Verify SUPABASE_URL points to the migrated project (migrations 001–007).'
    );
  }
  if (error.code === '23505') {
    return new AppError(409, 'DUPLICATE_RECORD', 'A record with this unique value already exists.');
  }
  if (error.code === '23503') {
    return new AppError(409, 'REFERENCE_CONFLICT', 'This record is referenced by other data and cannot be modified or removed.');
  }
  if (error.code === '22P02') {
    return new AppError(400, 'INVALID_INPUT', 'One or more provided values have an invalid format.');
  }
  if (error.code === '42501') {
    return new AppError(403, 'FORBIDDEN', 'Row Level Security denied this operation.');
  }
  if (error.code === 'PGRST116') {
    return new AppError(404, 'NOT_FOUND', 'Requested record was not found.');
  }
  return new AppError(500, 'DATABASE_ERROR', fallback);
}
