import type { NextFunction, Request, Response } from 'express';
import { ROLE_PRIORITY, type AppRole } from '../config.ts';
import {
  createUserScopedClient,
  isServerSupabaseConfigured,
  supabaseAdmin,
} from '../supabase.ts';
import { AppError } from './errorHandler.ts';

export interface VerifiedProfile {
  id: string;
  email: string | null;
  fullName: string;
  phone: string | null;
  preferredLanguage: 'en' | 'rw';
  avatarUrl?: string | null;
  isActive: boolean;
}

export interface VerifiedMerchantMembership {
  id: string;
  businessName: string;
  status: string;
  isOwner: boolean;
  permissions: string[];
}

export interface AuthContext {
  userId: string;
  email: string | null;
  accessToken: string;
  primaryRole: AppRole;
  roles: AppRole[];
  merchantIds: string[];
  merchants: VerifiedMerchantMembership[];
  profile: VerifiedProfile | null;
  schemaReady: boolean;
}

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

function isValidRole(value: unknown): value is AppRole {
  return typeof value === 'string' && (ROLE_PRIORITY as readonly string[]).includes(value);
}

function pickPrimaryRole(roles: AppRole[]): AppRole {
  for (const candidate of ROLE_PRIORITY) {
    if (roles.includes(candidate)) return candidate;
  }
  return 'customer';
}

function extractBearerToken(headerValue: string | undefined): string | null {
  if (!headerValue) return null;
  const match = /^Bearer\s+(.+)$/i.exec(headerValue.trim());
  return match && match[1] ? match[1].trim() : null;
}

/**
 * Verifies the caller's Supabase JWT and loads their actual role, profile,
 * and merchant memberships from trusted database records.
 * Never trusts user_id, merchant_id, or role sent by the client.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!isServerSupabaseConfigured() && !supabaseAdmin) {
      throw new AppError(
        503,
        'SUPABASE_NOT_CONFIGURED',
        'Supabase environment variables are not configured on the server.'
      );
    }

    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Missing Authorization Bearer token.');
    }

    const verificationClient = supabaseAdmin ?? createUserScopedClient(token);
    if (!verificationClient) {
      throw new AppError(503, 'SUPABASE_NOT_CONFIGURED', 'Authentication client unavailable.');
    }

    const { data: userData, error: userError } = await verificationClient.auth.getUser(token);
    if (userError || !userData.user) {
      throw new AppError(401, 'INVALID_TOKEN', 'Invalid or expired authentication token.');
    }

    const user = userData.user;
    const dbClient = supabaseAdmin ?? createUserScopedClient(token);

    let profile: VerifiedProfile | null = null;
    let roles: AppRole[] = [];
    const membershipMap = new Map<string, VerifiedMerchantMembership>();
    let schemaReady = true;

    if (dbClient) {
      const [profileRes, rolesRes, ownedMerchantsRes, staffRes] = await Promise.all([
        dbClient
          .from('profiles')
          .select('id, email, full_name, phone, preferred_language, avatar_url, is_active')
          .eq('id', user.id)
          .maybeSingle(),
        dbClient.from('user_roles').select('role').eq('user_id', user.id),
        dbClient
          .from('merchants')
          .select('id, business_name, status')
          .eq('owner_user_id', user.id),
        dbClient
          .from('merchant_staff')
          .select('merchant_id, permissions, is_active')
          .eq('user_id', user.id)
          .eq('is_active', true),
      ]);

      const tableMissing = [profileRes.error, rolesRes.error].some(
        (err) => err && (err.code === '42P01' || err.code === 'PGRST205')
      );

      if (tableMissing) {
        schemaReady = false;
      } else {
        if (profileRes.data) {
          profile = {
            id: String(profileRes.data.id),
            email: (profileRes.data.email as string | null) ?? user.email ?? null,
            fullName: String(profileRes.data.full_name ?? ''),
            phone: (profileRes.data.phone as string | null) ?? null,
            preferredLanguage: profileRes.data.preferred_language === 'rw' ? 'rw' : 'en',
            avatarUrl: (profileRes.data.avatar_url as string | null) ?? null,
            isActive: Boolean(profileRes.data.is_active ?? true),
          };
        }

        if (Array.isArray(rolesRes.data)) {
          roles = rolesRes.data
            .map((row) => row.role)
            .filter((r): r is AppRole => isValidRole(r));
        }

        if (Array.isArray(ownedMerchantsRes.data)) {
          for (const row of ownedMerchantsRes.data) {
            if (typeof row.id === 'string') {
              membershipMap.set(row.id, {
                id: row.id,
                businessName: String(row.business_name ?? ''),
                status: String(row.status ?? 'pending'),
                isOwner: true,
                permissions: ['*'],
              });
            }
          }
        }

        // Load staff merchant records separately (handles older schema before permissions column gracefully).
        let staffRows: Array<{ merchant_id: string; permissions?: unknown }> = [];
        if (!staffRes.error && Array.isArray(staffRes.data)) {
          staffRows = staffRes.data as Array<{ merchant_id: string; permissions?: unknown }>;
        } else if (staffRes.error?.code === '42703') {
          const fallbackStaff = await dbClient
            .from('merchant_staff')
            .select('merchant_id, is_active')
            .eq('user_id', user.id)
            .eq('is_active', true);
          if (Array.isArray(fallbackStaff.data)) {
            staffRows = fallbackStaff.data.map((r) => ({
              merchant_id: String(r.merchant_id),
              permissions: ['products:read', 'products:write', 'orders:read', 'orders:write'],
            }));
          }
        }

        const extraMerchantIds = staffRows
          .map((r) => r.merchant_id)
          .filter((id) => typeof id === 'string' && !membershipMap.has(id));

        if (extraMerchantIds.length > 0) {
          const { data: staffMerchants } = await dbClient
            .from('merchants')
            .select('id, business_name, status')
            .in('id', extraMerchantIds);

          const merchantInfoMap = new Map<string, { name: string; status: string }>();
          for (const m of staffMerchants ?? []) {
            merchantInfoMap.set(String(m.id), {
              name: String(m.business_name ?? ''),
              status: String(m.status ?? 'pending'),
            });
          }

          for (const row of staffRows) {
            if (!membershipMap.has(row.merchant_id)) {
              const info = merchantInfoMap.get(row.merchant_id);
              if (info) {
                const perms = Array.isArray(row.permissions)
                  ? row.permissions.filter((p): p is string => typeof p === 'string')
                  : ['products:read', 'products:write', 'orders:read', 'orders:write'];
                membershipMap.set(row.merchant_id, {
                  id: row.merchant_id,
                  businessName: info.name,
                  status: info.status,
                  isOwner: false,
                  permissions: perms,
                });
              }
            }
          }
        }
      }
    }

    if (profile && !profile.isActive) {
      throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated.');
    }

    const uniqueRoles: AppRole[] = roles.length > 0 ? Array.from(new Set(roles)) : ['customer'];
    const merchants = Array.from(membershipMap.values());

    req.auth = {
      userId: user.id,
      email: user.email ?? null,
      accessToken: token,
      primaryRole: pickPrimaryRole(uniqueRoles),
      roles: uniqueRoles,
      merchantIds: merchants.map((m) => m.id),
      merchants,
      profile,
      schemaReady,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles: AppRole[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    const authorized = req.auth.roles.some((role) => allowedRoles.includes(role));
    if (!authorized) {
      next(
        new AppError(403, 'FORBIDDEN', 'You do not have permission to access this resource.')
      );
      return;
    }

    next();
  };
}
