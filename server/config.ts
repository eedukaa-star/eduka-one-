import 'dotenv/config';

export interface ServerConfig {
  port: number;
  isProduction: boolean;
  supabaseUrl: string;
  supabaseAnonKey: string;
  supabaseServiceRoleKey: string;
  allowedOrigins: string[];
}

function normalizeVercelOrigin(rawHost: string | undefined): string | undefined {
  if (!rawHost) return undefined;
  const host = rawHost.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!host || host.includes('*') || /\s/.test(host) || host.includes('/')) {
    return undefined;
  }
  return `https://${host}`;
}

function parseOrigins(rawValues: Array<string | undefined>): string[] {
  const origins = new Set<string>([
    'http://localhost:3000',
    'http://127.0.0.1:3000',
  ]);
  for (const raw of rawValues) {
    if (!raw) continue;
    for (const entry of raw.split(',')) {
      const trimmed = entry.trim().replace(/\/+$/, '');
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        origins.add(trimmed);
      }
    }
  }
  return Array.from(origins);
}

const rawSupabaseUrl = (
  process.env.SUPABASE_URL ??
  process.env.VITE_SUPABASE_URL ??
  ''
).trim();

const rawSupabaseAnonKey = (
  process.env.SUPABASE_ANON_KEY ??
  process.env.VITE_SUPABASE_ANON_KEY ??
  ''
).trim();

const rawServiceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

function normalizeSupabaseUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, '');
  return cleaned.replace(/\/(rest|auth|storage|functions)\/v1$/i, '').replace(/\/+$/, '');
}

const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);

export const serverConfig: ServerConfig = {
  port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000,
  isProduction: process.env.NODE_ENV === 'production',
  supabaseUrl: normalizeSupabaseUrl(rawSupabaseUrl),
  supabaseAnonKey: rawSupabaseAnonKey,
  supabaseServiceRoleKey: rawServiceRoleKey,
  allowedOrigins: parseOrigins([
    process.env.CORS_ORIGIN,
    process.env.APP_URL,
    normalizeVercelOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    normalizeVercelOrigin(process.env.VERCEL_URL),
  ]),
};

export const ROLE_PRIORITY = [
  'super_admin',
  'delivery_manager',
  'merchant',
  'merchant_staff',
  'delivery_rider',
  'customer',
] as const;

export type AppRole = (typeof ROLE_PRIORITY)[number];
