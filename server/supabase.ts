import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverConfig } from './config.js';

export function isServerSupabaseConfigured(): boolean {
  return Boolean(serverConfig.supabaseUrl && serverConfig.supabaseAnonKey);
}

export function isServiceRoleConfigured(): boolean {
  return Boolean(serverConfig.supabaseUrl && serverConfig.supabaseServiceRoleKey);
}

/**
 * Creates a user-scoped Supabase client forwarding the caller's verified JWT
 * so PostgreSQL Row Level Security (RLS) remains strictly enforced.
 */
export function createUserScopedClient(accessToken: string): SupabaseClient | null {
  if (!isServerSupabaseConfigured()) return null;
  return createClient(serverConfig.supabaseUrl, serverConfig.supabaseAnonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Server-only privileged client using SUPABASE_SERVICE_ROLE_KEY.
 * Strictly for backend verification/admin operations; never expose to frontend.
 */
export const supabaseAdmin: SupabaseClient | null = isServiceRoleConfigured()
  ? createClient(serverConfig.supabaseUrl, serverConfig.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    })
  : null;
