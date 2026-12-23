import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

export type SupabaseConnectionStatus = 'idle' | 'checking' | 'connected' | 'error';

export interface SupabaseConnectionResult {
  status: SupabaseConnectionStatus;
  authReachable: boolean;
  session: Session | null;
  checkedAt: string;
  errorMessage: string | null;
  missingVars: string[];
}

const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const missingSupabaseEnvVars: string[] = [];
if (!rawUrl) missingSupabaseEnvVars.push('VITE_SUPABASE_URL');
if (!rawAnonKey) missingSupabaseEnvVars.push('VITE_SUPABASE_ANON_KEY');

const hasValidConfig = missingSupabaseEnvVars.length === 0 && isValidHttpUrl(rawUrl);
const normalizedUrl = hasValidConfig
  ? rawUrl
      .replace(/\/+$/, '')
      .replace(/\/(rest|auth|storage|functions)\/v1$/i, '')
      .replace(/\/+$/, '')
  : '';

export const isSupabaseConfigured: boolean = hasValidConfig;

/**
 * Real Supabase browser client using strictly public/anon credentials.
 * Never pass service-role keys into frontend code.
 */
export const supabase: SupabaseClient | null = hasValidConfig
  ? createClient(normalizedUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Performs a safe, read-only connection check against Supabase Auth.
 * Does not run SQL, touch database tables, create sessions, or expose credentials.
 */
export async function testSupabaseConnection(): Promise<SupabaseConnectionResult> {
  const checkedAt = new Date().toISOString();

  if (missingSupabaseEnvVars.length > 0) {
    return {
      status: 'error',
      authReachable: false,
      session: null,
      checkedAt,
      errorMessage: `Missing runtime environment variables: ${missingSupabaseEnvVars.join(', ')}`,
      missingVars: [...missingSupabaseEnvVars],
    };
  }

  if (!supabase || !hasValidConfig) {
    return {
      status: 'error',
      authReachable: false,
      session: null,
      checkedAt,
      errorMessage: 'VITE_SUPABASE_URL is not a valid HTTP or HTTPS URL.',
      missingVars: [],
    };
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8000);

  try {
    const [sessionResult, healthResponse] = await Promise.all([
      supabase.auth.getSession(),
      fetch(`${normalizedUrl}/auth/v1/health`, {
        method: 'GET',
        headers: {
          apikey: rawAnonKey,
        },
        signal: controller.signal,
      }),
    ]);

    if (sessionResult.error) {
      return {
        status: 'error',
        authReachable: false,
        session: null,
        checkedAt,
        errorMessage: 'Supabase Auth session check failed. Verify project configuration.',
        missingVars: [],
      };
    }

    if (!healthResponse.ok) {
      return {
        status: 'error',
        authReachable: false,
        session: sessionResult.data.session ?? null,
        checkedAt,
        errorMessage: `Supabase Auth health endpoint returned HTTP ${healthResponse.status}.`,
        missingVars: [],
      };
    }

    return {
      status: 'connected',
      authReachable: true,
      session: sessionResult.data.session ?? null,
      checkedAt,
      errorMessage: null,
      missingVars: [],
    };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === 'AbortError';
    return {
      status: 'error',
      authReachable: false,
      session: null,
      checkedAt,
      errorMessage: isTimeout
        ? 'Timed out while reaching Supabase Auth.'
        : 'Unable to reach Supabase Auth. Check network access and CORS settings.',
      missingVars: [],
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}
