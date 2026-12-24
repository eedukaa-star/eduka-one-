import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import { isRouteAllowedForRole } from '../config/navigation';
import { CUSTOMER_TRANSLATIONS } from '../i18n/customerTranslations';
import { TRANSLATIONS } from '../i18n/translations';
import { fetchVerifiedAccount, type VerifiedAccountPayload } from '../lib/api';
import { getCustomerCart } from '../lib/customerApi';
import {
  isSupabaseConfigured,
  missingSupabaseEnvVars,
  supabase,
  testSupabaseConnection,
  type SupabaseConnectionStatus,
} from '../lib/supabase';
import type {
  Language,
  MerchantMembership,
  MerchantStaffPermission,
  MerchantStatus,
  RouteId,
  ThemeMode,
  UserRole,
} from '../types/domain';

const ROLE_PRIORITY: UserRole[] = [
  'super_admin',
  'delivery_manager',
  'merchant',
  'merchant_staff',
  'delivery_rider',
  'customer',
];

function pickPrimaryRole(roles: UserRole[]): UserRole {
  for (const candidate of ROLE_PRIORITY) {
    if (roles.includes(candidate)) return candidate;
  }
  return 'customer';
}

function isValidRole(value: unknown): value is UserRole {
  return typeof value === 'string' && ROLE_PRIORITY.includes(value as UserRole);
}

export const PUBLIC_ROUTES: readonly RouteId[] = ['marketplace', 'official_store'];

export function isPublicRoute(route: RouteId): boolean {
  return PUBLIC_ROUTES.includes(route);
}

export interface PendingAuthAction {
  route: RouteId;
  productId?: string;
  shopId?: string;
  action?: 'add_to_cart' | 'favorite_product' | 'favorite_shop' | 'review' | 'report_review';
  quantity?: number;
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  needsEmailConfirmation?: boolean;
}

interface AppContextValue {
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  activeRole: UserRole;
  verifiedRoles: UserRole[];
  merchantIds: string[];
  merchantMemberships: MerchantMembership[];
  activeMerchantId: string | null;
  setActiveMerchantId: (merchantId: string | null) => void;
  hasApprovedMerchantAccess: boolean;
  isApprovedMerchantOwner: boolean;
  hasMerchantPermission: (permission: MerchantStaffPermission) => boolean;
  userProfile: VerifiedAccountPayload['profile'];
  schemaReady: boolean;
  activeRoute: RouteId;
  setActiveRoute: (route: RouteId) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  configGuideOpen: boolean;
  setConfigGuideOpen: (open: boolean) => void;
  supabaseClient: SupabaseClient | null;
  supabaseConfigured: boolean;
  supabaseStatus: SupabaseConnectionStatus;
  supabaseAuthReachable: boolean;
  supabaseError: string | null;
  supabaseCheckedAt: string | null;
  missingSupabaseVars: string[];
  authLoading: boolean;
  authSession: Session | null;
  authUser: User | null;
  authViewOpen: boolean;
  authViewMode: 'login' | 'register';
  pendingAuthAction: PendingAuthAction | null;
  openAuth: (mode?: 'login' | 'register', pending?: PendingAuthAction | null) => void;
  closeAuth: () => void;
  consumePendingAuthAction: () => PendingAuthAction | null;
  passwordRecoveryActive: boolean;
  clearPasswordRecovery: () => void;
  recheckSupabaseConnection: () => Promise<void>;
  refreshAccountContext: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (params: {
    email: string;
    password: string;
    fullName: string;
    phone?: string;
  }) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<AuthActionResult>;
  updatePassword: (newPassword: string) => Promise<AuthActionResult>;
  cartCount: number;
  refreshCartCount: () => Promise<void>;
  t: (key: string) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

const THEME_STORAGE_KEY = 'eduka-theme';
const LANG_STORAGE_KEY = 'eduka-language';
const SIDEBAR_STORAGE_KEY = 'eduka-sidebar-collapsed';

function readStoredTheme(): ThemeMode {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored;
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function readStoredLanguage(): Language {
  try {
    const stored = localStorage.getItem(LANG_STORAGE_KEY);
    if (stored === 'rw' || stored === 'en') return stored;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

function readStoredSidebar(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function detectResetModeInUrl(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash;
  return params.get('mode') === 'reset-password' || hash.includes('type=recovery');
}

function detectInitialRouteFromUrl(): RouteId {
  if (typeof window === 'undefined') return 'marketplace';
  const p = window.location.pathname.toLowerCase();
  if (p === '/official-store') return 'official_store';
  return 'marketplace';
}

function detectInitialAuthModeFromUrl(): 'login' | 'register' | null {
  if (typeof window === 'undefined') return null;
  const p = window.location.pathname.toLowerCase();
  if (p === '/login' || p === '/signin') return 'login';
  if (p === '/signup' || p === '/register') return 'register';
  return null;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const initialAuthMode = detectInitialAuthModeFromUrl();
  const [theme, setThemeState] = useState<ThemeMode>(readStoredTheme);
  const [language, setLanguageState] = useState<Language>(readStoredLanguage);
  const [activeRole, setActiveRole] = useState<UserRole>('customer');
  const [verifiedRoles, setVerifiedRoles] = useState<UserRole[]>(['customer']);
  const [merchantIds, setMerchantIds] = useState<string[]>([]);
  const [merchantMemberships, setMerchantMemberships] = useState<MerchantMembership[]>([]);
  const [activeMerchantId, setActiveMerchantId] = useState<string | null>(null);
  const [userProfile, setUserProfile] = useState<VerifiedAccountPayload['profile']>(null);
  const [schemaReady, setSchemaReady] = useState<boolean>(true);
  const [activeRoute, setActiveRouteState] = useState<RouteId>(detectInitialRouteFromUrl);
  const [sidebarCollapsed, setSidebarCollapsedState] = useState<boolean>(readStoredSidebar);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [configGuideOpen, setConfigGuideOpen] = useState(false);
  const [authViewOpen, setAuthViewOpen] = useState<boolean>(Boolean(initialAuthMode));
  const [authViewMode, setAuthViewMode] = useState<'login' | 'register'>(
    initialAuthMode ?? 'login'
  );
  const [pendingAuthAction, setPendingAuthAction] = useState<PendingAuthAction | null>(null);
  const pendingAuthRef = useRef<PendingAuthAction | null>(null);
  const hadSessionRef = useRef<boolean>(false);

  const [supabaseStatus, setSupabaseStatus] = useState<SupabaseConnectionStatus>('checking');
  const [supabaseAuthReachable, setSupabaseAuthReachable] = useState(false);
  const [supabaseError, setSupabaseError] = useState<string | null>(null);
  const [supabaseCheckedAt, setSupabaseCheckedAt] = useState<string | null>(null);
  const [missingSupabaseVars, setMissingSupabaseVars] = useState<string[]>(
    missingSupabaseEnvVars
  );
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const [passwordRecoveryActive, setPasswordRecoveryActive] = useState<boolean>(
    detectResetModeInUrl
  );
  const [cartCount, setCartCount] = useState<number>(0);

  const setPendingActionSynced = useCallback((next: PendingAuthAction | null) => {
    pendingAuthRef.current = next;
    setPendingAuthAction(next);
  }, []);

  const resetAccountState = useCallback(() => {
    hadSessionRef.current = false;
    setActiveRole('customer');
    setVerifiedRoles(['customer']);
    setMerchantIds([]);
    setMerchantMemberships([]);
    setActiveMerchantId(null);
    setUserProfile(null);
    setSchemaReady(true);
    setCartCount(0);
    setActiveRouteState((curr) => (isPublicRoute(curr) ? curr : 'marketplace'));
  }, []);

  const loadAccountForSession = useCallback(
    async (session: Session | null) => {
      if (!session || !session.user) {
        resetAccountState();
        return;
      }

      // 1. Prefer verified Express backend (/api/me) when available.
      const apiRes = await fetchVerifiedAccount(session.access_token);
      if (apiRes.data) {
        const nextRole = isValidRole(apiRes.data.role) ? apiRes.data.role : 'customer';
        const nextRoles =
          apiRes.data.roles.filter(isValidRole).length > 0
            ? apiRes.data.roles.filter(isValidRole)
            : [nextRole];
        const nextMemberships: MerchantMembership[] = Array.isArray(apiRes.data.merchants)
          ? apiRes.data.merchants
          : [];
        const approvedMember = nextMemberships.find((m) => m.status === 'approved');
        setActiveRole(nextRole);
        setVerifiedRoles(nextRoles);
        setMerchantIds(apiRes.data.merchantIds ?? []);
        setMerchantMemberships(nextMemberships);
        setActiveMerchantId((curr) => {
          if (curr && nextMemberships.some((m) => m.id === curr && m.status === 'approved')) {
            return curr;
          }
          return approvedMember?.id ?? nextMemberships[0]?.id ?? null;
        });
        setUserProfile(apiRes.data.profile);
        setSchemaReady(apiRes.data.schemaReady);
        const isNewLogin = !hadSessionRef.current;
        hadSessionRef.current = true;
        setAuthViewOpen(false);
        const pending = pendingAuthRef.current;
        if (pending && isRouteAllowedForRole(pending.route, nextRole, nextMemberships)) {
          try {
            if (pending.productId) {
              sessionStorage.setItem('eduka_open_product_id', pending.productId);
            } else if (pending.shopId) {
              sessionStorage.setItem('eduka_open_shop_id', pending.shopId);
            }
          } catch {
            // ignore storage errors
          }
          setActiveRouteState(pending.route);
          if (!pending.action) {
            setPendingActionSynced(null);
          }
        } else {
          if (pending) setPendingActionSynced(null);
          setActiveRouteState((curr) => {
            if (isNewLogin && nextRole !== 'customer') {
              return 'dashboard';
            }
            return isRouteAllowedForRole(curr, nextRole, nextMemberships) ? curr : 'dashboard';
          });
        }
        return;
      }

      // 2. Direct RLS-scoped Supabase fallback (never grants privileged roles).
      if (!supabase) {
        resetAccountState();
        return;
      }

      const uid = session.user.id;
      const [profileRes, rolesRes, ownedMerchantsRes, staffRes] = await Promise.all([
        supabase
          .from('profiles')
          .select('id, email, full_name, phone, preferred_language, avatar_url, is_active')
          .eq('id', uid)
          .maybeSingle(),
        supabase.from('user_roles').select('role').eq('user_id', uid),
        supabase
          .from('merchants')
          .select('id, business_name, status')
          .eq('owner_user_id', uid),
        supabase
          .from('merchant_staff')
          .select('merchant_id, permissions')
          .eq('user_id', uid)
          .eq('is_active', true),
      ]);

      const tableMissing = [profileRes.error, rolesRes.error].some(
        (err) => err && (err.code === '42P01' || err.code === 'PGRST205')
      );

      if (tableMissing) {
        setSchemaReady(false);
        setActiveRole('customer');
        setVerifiedRoles(['customer']);
        setMerchantIds([]);
        setMerchantMemberships([]);
        setActiveMerchantId(null);
        setUserProfile(null);
        setActiveRouteState('dashboard');
        return;
      }

      setSchemaReady(true);
      if (profileRes.data) {
        setUserProfile({
          id: String(profileRes.data.id),
          email: (profileRes.data.email as string | null) ?? session.user.email ?? null,
          fullName: String(profileRes.data.full_name ?? ''),
          phone: (profileRes.data.phone as string | null) ?? null,
          preferredLanguage: profileRes.data.preferred_language === 'rw' ? 'rw' : 'en',
          avatarUrl: (profileRes.data.avatar_url as string | null) ?? null,
          isActive: Boolean(profileRes.data.is_active ?? true),
        });
      } else {
        setUserProfile(null);
      }

      const dbRoles = Array.isArray(rolesRes.data)
        ? rolesRes.data.map((r) => r.role).filter(isValidRole)
        : [];
      const nextRoles: UserRole[] = dbRoles.length > 0 ? Array.from(new Set(dbRoles)) : ['customer'];
      const nextPrimary = pickPrimaryRole(nextRoles);

      const mIds = new Set<string>();
      const nextMemberships: MerchantMembership[] = [];
      if (Array.isArray(ownedMerchantsRes.data)) {
        for (const row of ownedMerchantsRes.data) {
          if (typeof row.id === 'string') {
            mIds.add(row.id);
            const rawStatus = String(row.status ?? 'pending');
            const status: MerchantStatus =
              rawStatus === 'approved' || rawStatus === 'rejected' || rawStatus === 'suspended'
                ? rawStatus
                : 'pending';
            nextMemberships.push({
              id: row.id,
              businessName: String(row.business_name ?? ''),
              status,
              isOwner: true,
              permissions: [],
            });
          }
        }
      }
      if (Array.isArray(staffRes.data)) {
        for (const row of staffRes.data) {
          if (typeof row.merchant_id === 'string' && !mIds.has(row.merchant_id)) {
            mIds.add(row.merchant_id);
            nextMemberships.push({
              id: row.merchant_id,
              businessName: '',
              status: 'pending',
              isOwner: false,
              permissions: Array.isArray(row.permissions)
                ? (row.permissions as MerchantStaffPermission[])
                : [],
            });
          }
        }
      }

      setVerifiedRoles(nextRoles);
      setActiveRole(nextPrimary);
      setMerchantIds(Array.from(mIds));
      setMerchantMemberships(nextMemberships);
      setActiveMerchantId(
        nextMemberships.find((m) => m.status === 'approved')?.id ?? nextMemberships[0]?.id ?? null
      );
      const isNewLogin = !hadSessionRef.current;
      hadSessionRef.current = true;
      setAuthViewOpen(false);
      const pending = pendingAuthRef.current;
      if (pending && isRouteAllowedForRole(pending.route, nextPrimary, nextMemberships)) {
        try {
          if (pending.productId) {
            sessionStorage.setItem('eduka_open_product_id', pending.productId);
          } else if (pending.shopId) {
            sessionStorage.setItem('eduka_open_shop_id', pending.shopId);
          }
        } catch {
          // ignore storage errors
        }
        setActiveRouteState(pending.route);
        if (!pending.action) {
          setPendingActionSynced(null);
        }
      } else {
        if (pending) setPendingActionSynced(null);
        setActiveRouteState((curr) => {
          if (isNewLogin && nextPrimary !== 'customer') {
            return 'dashboard';
          }
          return isRouteAllowedForRole(curr, nextPrimary, nextMemberships) ? curr : 'dashboard';
        });
      }
    },
    [resetAccountState, setPendingActionSynced]
  );

  const recheckSupabaseConnection = useCallback(async () => {
    setSupabaseStatus('checking');
    setSupabaseError(null);
    setAuthLoading(true);

    const result = await testSupabaseConnection();

    setSupabaseStatus(result.status);
    setSupabaseAuthReachable(result.authReachable);
    setSupabaseError(result.errorMessage);
    setSupabaseCheckedAt(result.checkedAt);
    setMissingSupabaseVars(result.missingVars);
    setAuthSession(result.session);
    await loadAccountForSession(result.session);
    setAuthLoading(false);
  }, [loadAccountForSession]);

  const refreshAccountContext = useCallback(async () => {
    if (!authSession) return;
    await loadAccountForSession(authSession);
  }, [authSession, loadAccountForSession]);

  useEffect(() => {
    let active = true;

    const runInitialCheck = async () => {
      const result = await testSupabaseConnection();
      if (!active) return;
      setSupabaseStatus(result.status);
      setSupabaseAuthReachable(result.authReachable);
      setSupabaseError(result.errorMessage);
      setSupabaseCheckedAt(result.checkedAt);
      setMissingSupabaseVars(result.missingVars);
      setAuthSession(result.session);
      await loadAccountForSession(result.session);
      if (active) setAuthLoading(false);
    };

    void runInitialCheck();

    let unsubscribe: (() => void) | undefined;
    if (supabase) {
      const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
        if (!active) return;
        if (event === 'PASSWORD_RECOVERY') {
          setPasswordRecoveryActive(true);
        }
        setAuthSession(nextSession);
        void loadAccountForSession(nextSession).finally(() => {
          if (active) setAuthLoading(false);
        });
      });
      unsubscribe = () => data.subscription.unsubscribe();
    }

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [loadAccountForSession]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(LANG_STORAGE_KEY, language);
    } catch {
      // ignore storage errors
    }
  }, [language]);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }, []);

  const signUp = useCallback(
    async ({
      email,
      password,
      fullName,
      phone,
    }: {
      email: string;
      password: string;
      fullName: string;
      phone?: string;
    }): Promise<AuthActionResult> => {
      if (!supabase) {
        return { ok: false, error: 'Supabase is not configured.' };
      }
      // Never pass privileged role metadata from client; DB trigger assigns 'customer'.
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            phone: phone?.trim() || null,
          },
          emailRedirectTo: window.location.origin,
        },
      });
      if (error) {
        return { ok: false, error: error.message };
      }
      return {
        ok: true,
        needsEmailConfirmation: !data.session,
      };
    },
    []
  );

  const signOut = useCallback(async () => {
    setPendingActionSynced(null);
    setAuthViewOpen(false);
    if (!supabase) {
      setAuthSession(null);
      resetAccountState();
      setActiveRouteState('marketplace');
      return;
    }
    await supabase.auth.signOut();
    setPasswordRecoveryActive(false);
    setAuthSession(null);
    resetAccountState();
    setActiveRouteState('marketplace');
  }, [resetAccountState, setPendingActionSynced]);

  const requestPasswordReset = useCallback(async (email: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/?mode=reset-password`,
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  }, []);

  const updatePassword = useCallback(async (newPassword: string): Promise<AuthActionResult> => {
    if (!supabase) {
      return { ok: false, error: 'Supabase is not configured.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      return { ok: false, error: error.message };
    }
    setPasswordRecoveryActive(false);
    if (window.location.search.includes('mode=reset-password') || window.location.hash.includes('type=recovery')) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
    return { ok: true };
  }, []);

  const clearPasswordRecovery = useCallback(() => {
    setPasswordRecoveryActive(false);
    if (window.location.search.includes('mode=reset-password') || window.location.hash.includes('type=recovery')) {
      window.history.replaceState({}, document.title, window.location.pathname);
    }
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const setLanguage = useCallback((lang: Language) => {
    setLanguageState(lang);
  }, []);

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    setSidebarCollapsedState(collapsed);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // ignore storage errors
    }
  }, []);

  const hasApprovedMerchantAccess = useMemo(
    () =>
      activeRole === 'super_admin' ||
      merchantMemberships.some((m) => m.status === 'approved'),
    [activeRole, merchantMemberships]
  );

  const isApprovedMerchantOwner = useMemo(
    () =>
      activeRole === 'super_admin' ||
      merchantMemberships.some((m) => m.isOwner && m.status === 'approved'),
    [activeRole, merchantMemberships]
  );

  const hasMerchantPermission = useCallback(
    (permission: MerchantStaffPermission): boolean => {
      if (activeRole === 'super_admin') return true;
      const target =
        merchantMemberships.find((m) => m.id === activeMerchantId && m.status === 'approved') ??
        merchantMemberships.find((m) => m.status === 'approved');
      if (!target) return false;
      if (target.isOwner) return true;
      return target.permissions.includes(permission);
    },
    [activeRole, merchantMemberships, activeMerchantId]
  );

  const openAuth = useCallback(
    (mode: 'login' | 'register' = 'login', pending: PendingAuthAction | null = null) => {
      setAuthViewMode(mode);
      if (pending !== undefined) {
        setPendingActionSynced(pending);
      }
      setAuthViewOpen(true);
      setMobileMenuOpen(false);
    },
    [setPendingActionSynced]
  );

  const closeAuth = useCallback(() => {
    setAuthViewOpen(false);
    setPendingActionSynced(null);
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname === '/login' ||
        window.location.pathname === '/signin' ||
        window.location.pathname === '/signup' ||
        window.location.pathname === '/register')
    ) {
      window.history.replaceState({}, document.title, '/');
    }
  }, [setPendingActionSynced]);

  const consumePendingAuthAction = useCallback((): PendingAuthAction | null => {
    const current = pendingAuthRef.current;
    if (current) {
      setPendingActionSynced(null);
    }
    return current;
  }, [setPendingActionSynced]);

  const setActiveRoute = useCallback(
    (route: RouteId) => {
      if (!authSession?.user) {
        if (isPublicRoute(route)) {
          setActiveRouteState(route);
          setAuthViewOpen(false);
        } else {
          openAuth('login', { route });
        }
        setMobileMenuOpen(false);
        return;
      }
      if (isRouteAllowedForRole(route, activeRole, merchantMemberships)) {
        setActiveRouteState(route);
      } else {
        setActiveRouteState('dashboard');
      }
      setMobileMenuOpen(false);
    },
    [activeRole, authSession?.user, merchantMemberships, openAuth]
  );

  const refreshCartCount = useCallback(async () => {
    const token = authSession?.access_token;
    if (!token) {
      setCartCount(0);
      return;
    }
    const res = await getCustomerCart(token);
    if (res.data?.cart) {
      setCartCount(res.data.cart.itemCount ?? 0);
    }
  }, [authSession?.access_token]);

  useEffect(() => {
    if (authSession?.access_token) {
      void refreshCartCount();
    } else {
      setCartCount(0);
    }
  }, [authSession?.access_token, refreshCartCount]);

  const t = useCallback(
    (key: string): string => {
      return (
        TRANSLATIONS[language][key] ??
        CUSTOMER_TRANSLATIONS[language][key] ??
        TRANSLATIONS.en[key] ??
        CUSTOMER_TRANSLATIONS.en[key] ??
        key
      );
    },
    [language]
  );

  const authUser = authSession?.user ?? null;

  const value = useMemo<AppContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      language,
      setLanguage,
      activeRole,
      verifiedRoles,
      merchantIds,
      merchantMemberships,
      activeMerchantId,
      setActiveMerchantId,
      hasApprovedMerchantAccess,
      isApprovedMerchantOwner,
      hasMerchantPermission,
      userProfile,
      schemaReady,
      activeRoute,
      setActiveRoute,
      sidebarCollapsed,
      setSidebarCollapsed,
      mobileMenuOpen,
      setMobileMenuOpen,
      configGuideOpen,
      setConfigGuideOpen,
      supabaseClient: supabase,
      supabaseConfigured: isSupabaseConfigured,
      supabaseStatus,
      supabaseAuthReachable,
      supabaseError,
      supabaseCheckedAt,
      missingSupabaseVars,
      authLoading,
      authSession,
      authUser,
      authViewOpen,
      authViewMode,
      pendingAuthAction,
      openAuth,
      closeAuth,
      consumePendingAuthAction,
      passwordRecoveryActive,
      clearPasswordRecovery,
      recheckSupabaseConnection,
      refreshAccountContext,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      cartCount,
      refreshCartCount,
      t,
    }),
    [
      theme,
      setTheme,
      toggleTheme,
      language,
      setLanguage,
      activeRole,
      verifiedRoles,
      merchantIds,
      merchantMemberships,
      activeMerchantId,
      hasApprovedMerchantAccess,
      isApprovedMerchantOwner,
      hasMerchantPermission,
      userProfile,
      schemaReady,
      activeRoute,
      setActiveRoute,
      sidebarCollapsed,
      setSidebarCollapsed,
      mobileMenuOpen,
      configGuideOpen,
      supabaseStatus,
      supabaseAuthReachable,
      supabaseError,
      supabaseCheckedAt,
      missingSupabaseVars,
      authLoading,
      authSession,
      authUser,
      authViewOpen,
      authViewMode,
      pendingAuthAction,
      openAuth,
      closeAuth,
      consumePendingAuthAction,
      passwordRecoveryActive,
      clearPasswordRecovery,
      recheckSupabaseConnection,
      refreshAccountContext,
      signIn,
      signUp,
      signOut,
      requestPasswordReset,
      updatePassword,
      cartCount,
      refreshCartCount,
      t,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
