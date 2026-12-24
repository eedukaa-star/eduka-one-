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

function cleanEnvValue(raw: string | undefined): string {
  const trimmed = (raw ?? '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

const envServerUrl = normalizeSupabaseUrl(process.env.SUPABASE_URL ?? '');
const envViteUrl = normalizeSupabaseUrl(process.env.VITE_SUPABASE_URL ?? '');
const envServerAnonKey = cleanEnvValue(process.env.SUPABASE_ANON_KEY);
const envViteAnonKey = cleanEnvValue(process.env.VITE_SUPABASE_ANON_KEY);
const envServiceRoleKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);

const rawSupabaseUrl = envServerUrl || envViteUrl;
const rawSupabaseAnonKey = envServerAnonKey || envViteAnonKey;
const rawServiceRoleKey = envServiceRoleKey;

function normalizeSupabaseUrl(raw: string): string {
  const cleaned = cleanEnvValue(raw).replace(/\/+$/, '');
  return cleaned.replace(/\/(rest|auth|storage|functions)\/v1$/i, '').replace(/\/+$/, '');
}

function extractUrlProjectRef(urlStr: string): string | null {
  if (!urlStr) return null;
  try {
    const parsed = new URL(urlStr);
    const match = /^([a-z0-9-]+)\.supabase\.(?:co|in|red)$/i.exec(parsed.hostname);
    return match?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}

function classifySupabaseKey(rawKey: string): {
  format: 'missing' | 'legacy_jwt' | 'sb_publishable' | 'sb_secret' | 'other';
  jwtRole: string | null;
  jwtRef: string | null;
} {
  if (!rawKey) return { format: 'missing', jwtRole: null, jwtRef: null };
  if (rawKey.startsWith('sb_publishable_')) {
    return { format: 'sb_publishable', jwtRole: null, jwtRef: null };
  }
  if (rawKey.startsWith('sb_secret_')) {
    return { format: 'sb_secret', jwtRole: null, jwtRef: null };
  }
  const parts = rawKey.split('.');
  if (parts.length === 3 && parts[0].startsWith('eyJ')) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: unknown;
        ref?: unknown;
      };
      return {
        format: 'legacy_jwt',
        jwtRole: typeof payload.role === 'string' ? payload.role : null,
        jwtRef: typeof payload.ref === 'string' ? payload.ref.toLowerCase() : null,
      };
    } catch {
      return { format: 'legacy_jwt', jwtRole: null, jwtRef: null };
    }
  }
  return { format: 'other', jwtRole: null, jwtRef: null };
}

export interface SupabaseEnvDiagnostics {
  urlSource: 'SUPABASE_URL' | 'VITE_SUPABASE_URL' | 'missing';
  anonKeySource: 'SUPABASE_ANON_KEY' | 'VITE_SUPABASE_ANON_KEY' | 'missing';
  serviceRoleKeySource: 'SUPABASE_SERVICE_ROLE_KEY' | 'missing';
  bothUrlsSet: boolean;
  supabaseUrlMatchesViteUrl: boolean | null;
  bothAnonKeysSet: boolean;
  supabaseAnonMatchesViteAnon: boolean | null;
  urlHasValidSupabaseHost: boolean;
  anonKeyFormat: 'missing' | 'legacy_jwt' | 'sb_publishable' | 'sb_secret' | 'other';
  anonJwtRole: string | null;
  anonJwtRefMatchesUrl: boolean | null;
  serviceRoleKeyFormat: 'missing' | 'legacy_jwt' | 'sb_publishable' | 'sb_secret' | 'other';
  serviceRoleJwtRole: string | null;
  serviceRoleJwtRefMatchesUrl: boolean | null;
  anonAndServiceRoleSameRef: boolean | null;
}

const parsedUrlRef = extractUrlProjectRef(rawSupabaseUrl);
const anonKeyInfo = classifySupabaseKey(rawSupabaseAnonKey);
const serviceKeyInfo = classifySupabaseKey(rawServiceRoleKey);

export const supabaseEnvDiagnostics: SupabaseEnvDiagnostics = {
  urlSource: envServerUrl ? 'SUPABASE_URL' : envViteUrl ? 'VITE_SUPABASE_URL' : 'missing',
  anonKeySource: envServerAnonKey
    ? 'SUPABASE_ANON_KEY'
    : envViteAnonKey
      ? 'VITE_SUPABASE_ANON_KEY'
      : 'missing',
  serviceRoleKeySource: envServiceRoleKey ? 'SUPABASE_SERVICE_ROLE_KEY' : 'missing',
  bothUrlsSet: Boolean(envServerUrl && envViteUrl),
  supabaseUrlMatchesViteUrl:
    envServerUrl && envViteUrl ? envServerUrl.toLowerCase() === envViteUrl.toLowerCase() : null,
  bothAnonKeysSet: Boolean(envServerAnonKey && envViteAnonKey),
  supabaseAnonMatchesViteAnon:
    envServerAnonKey && envViteAnonKey ? envServerAnonKey === envViteAnonKey : null,
  urlHasValidSupabaseHost: Boolean(parsedUrlRef),
  anonKeyFormat: anonKeyInfo.format,
  anonJwtRole: anonKeyInfo.jwtRole,
  anonJwtRefMatchesUrl:
    parsedUrlRef && anonKeyInfo.jwtRef ? parsedUrlRef === anonKeyInfo.jwtRef : null,
  serviceRoleKeyFormat: serviceKeyInfo.format,
  serviceRoleJwtRole: serviceKeyInfo.jwtRole,
  serviceRoleJwtRefMatchesUrl:
    parsedUrlRef && serviceKeyInfo.jwtRef ? parsedUrlRef === serviceKeyInfo.jwtRef : null,
  anonAndServiceRoleSameRef:
    anonKeyInfo.jwtRef && serviceKeyInfo.jwtRef
      ? anonKeyInfo.jwtRef === serviceKeyInfo.jwtRef
      : null,
};

const parsedPort = Number.parseInt(process.env.PORT ?? '3000', 10);

export const serverConfig: ServerConfig = {
  port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000,
  isProduction: process.env.NODE_ENV === 'production',
  supabaseUrl: rawSupabaseUrl,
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
