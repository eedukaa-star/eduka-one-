import type {
  IntegrationItem,
  MerchantMembership,
  NavItem,
  PermissionLevel,
  RoleDefinition,
  RouteId,
  UserRole,
} from '../types/domain';

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', labelKey: 'nav.dashboard', group: 'overview', iconName: 'LayoutDashboard' },
  { id: 'marketplace', labelKey: 'nav.marketplace', group: 'commerce', iconName: 'Store' },
  { id: 'official_store', labelKey: 'nav.officialStore', group: 'commerce', iconName: 'BadgeCheck' },
  { id: 'cart', labelKey: 'nav.cart', group: 'commerce', iconName: 'ShoppingCart' },
  { id: 'my_favorites', labelKey: 'nav.myFavorites', group: 'commerce', iconName: 'Heart' },
  { id: 'merchant_apply', labelKey: 'nav.merchantApply', group: 'commerce', iconName: 'UserPlus' },
  { id: 'merchants', labelKey: 'nav.merchants', group: 'commerce', iconName: 'Building2' },
  { id: 'shops', labelKey: 'nav.shops', group: 'commerce', iconName: 'MapPin' },
  { id: 'products', labelKey: 'nav.products', group: 'commerce', iconName: 'Package' },
  { id: 'staff', labelKey: 'nav.staff', group: 'operations', iconName: 'Briefcase' },
  { id: 'my_orders', labelKey: 'nav.myOrders', group: 'operations', iconName: 'ShoppingBag' },
  { id: 'orders', labelKey: 'nav.orders', group: 'operations', iconName: 'ShoppingBag' },
  { id: 'pos_debts', labelKey: 'nav.posDebts', group: 'operations', iconName: 'Receipt' },
  { id: 'delivery', labelKey: 'nav.delivery', group: 'operations', iconName: 'Truck' },
  { id: 'my_payments', labelKey: 'nav.myPayments', group: 'operations', iconName: 'CreditCard' },
  { id: 'my_debts', labelKey: 'nav.myDebts', group: 'operations', iconName: 'Wallet' },
  { id: 'payments', labelKey: 'nav.payments', group: 'operations', iconName: 'CreditCard' },
  { id: 'customers', labelKey: 'nav.customers', group: 'operations', iconName: 'Users' },
  { id: 'my_addresses', labelKey: 'nav.myAddresses', group: 'platform', iconName: 'MapPin' },
  { id: 'account', labelKey: 'nav.account', group: 'platform', iconName: 'UserCircle' },
  { id: 'support', labelKey: 'nav.support', group: 'platform', iconName: 'LifeBuoy' },
  { id: 'reports', labelKey: 'nav.reports', group: 'platform', iconName: 'BarChart3' },
  { id: 'roles', labelKey: 'nav.roles', group: 'platform', iconName: 'ShieldCheck' },
  { id: 'integrations', labelKey: 'nav.integrations', group: 'platform', iconName: 'Plug' },
  { id: 'notifications', labelKey: 'nav.notifications', group: 'platform', iconName: 'Bell' },
  { id: 'settings', labelKey: 'nav.settings', group: 'platform', iconName: 'Settings' },
];

export const ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'super_admin',
    labelKey: 'roles.super_admin.name',
    descriptionKey: 'roles.super_admin.desc',
    defaultRoute: 'dashboard',
    allowedRoutes: [
      'dashboard',
      'marketplace',
      'official_store',
      'cart',
      'my_favorites',
      'my_orders',
      'my_addresses',
      'my_payments',
      'my_debts',
      'support',
      'account',
      'merchants',
      'shops',
      'products',
      'orders',
      'pos_debts',
      'delivery',
      'payments',
      'customers',
      'reports',
      'roles',
      'integrations',
      'notifications',
      'settings',
    ],
  },
  {
    id: 'merchant',
    labelKey: 'roles.merchant.name',
    descriptionKey: 'roles.merchant.desc',
    defaultRoute: 'dashboard',
    allowedRoutes: [
      'dashboard',
      'marketplace',
      'official_store',
      'cart',
      'my_favorites',
      'my_orders',
      'my_addresses',
      'my_payments',
      'my_debts',
      'support',
      'account',
      'merchant_apply',
      'shops',
      'staff',
      'products',
      'orders',
      'pos_debts',
      'delivery',
      'payments',
      'customers',
      'reports',
      'notifications',
      'settings',
    ],
  },
  {
    id: 'merchant_staff',
    labelKey: 'roles.merchant_staff.name',
    descriptionKey: 'roles.merchant_staff.desc',
    defaultRoute: 'dashboard',
    allowedRoutes: [
      'dashboard',
      'shops',
      'products',
      'orders',
      'pos_debts',
      'customers',
      'reports',
      'account',
      'support',
      'notifications',
      'settings',
    ],
  },
  {
    id: 'delivery_manager',
    labelKey: 'roles.delivery_manager.name',
    descriptionKey: 'roles.delivery_manager.desc',
    defaultRoute: 'dashboard',
    allowedRoutes: ['dashboard', 'delivery', 'orders', 'reports', 'account', 'support', 'notifications', 'settings'],
  },
  {
    id: 'delivery_rider',
    labelKey: 'roles.delivery_rider.name',
    descriptionKey: 'roles.delivery_rider.desc',
    defaultRoute: 'dashboard',
    allowedRoutes: ['dashboard', 'delivery', 'account', 'support', 'notifications', 'settings'],
  },
  {
    id: 'customer',
    labelKey: 'roles.customer.name',
    descriptionKey: 'roles.customer.desc',
    defaultRoute: 'dashboard',
    allowedRoutes: [
      'dashboard',
      'marketplace',
      'official_store',
      'cart',
      'my_favorites',
      'my_orders',
      'delivery',
      'my_payments',
      'my_debts',
      'my_addresses',
      'account',
      'support',
      'merchant_apply',
      'notifications',
      'settings',
    ],
  },
];

export const PERMISSION_MATRIX: Record<RouteId, Record<UserRole, PermissionLevel>> = {
  dashboard: {
    super_admin: 'manage',
    merchant: 'read',
    merchant_staff: 'read',
    delivery_manager: 'read',
    delivery_rider: 'read',
    customer: 'read',
  },
  marketplace: {
    super_admin: 'manage',
    merchant: 'read',
    merchant_staff: 'read',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'read',
  },
  official_store: {
    super_admin: 'manage',
    merchant: 'read',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'read',
  },
  merchant_apply: {
    super_admin: 'none',
    merchant: 'write',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'write',
  },
  merchants: {
    super_admin: 'manage',
    merchant: 'none',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  shops: {
    super_admin: 'manage',
    merchant: 'manage',
    merchant_staff: 'read',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  staff: {
    super_admin: 'manage',
    merchant: 'manage',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  products: {
    super_admin: 'manage',
    merchant: 'manage',
    merchant_staff: 'write',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  orders: {
    super_admin: 'manage',
    merchant: 'manage',
    merchant_staff: 'write',
    delivery_manager: 'read',
    delivery_rider: 'none',
    customer: 'write',
  },
  pos_debts: {
    super_admin: 'manage',
    merchant: 'manage',
    merchant_staff: 'write',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  delivery: {
    super_admin: 'manage',
    merchant: 'read',
    merchant_staff: 'none',
    delivery_manager: 'manage',
    delivery_rider: 'write',
    customer: 'read',
  },
  payments: {
    super_admin: 'manage',
    merchant: 'read',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  customers: {
    super_admin: 'manage',
    merchant: 'manage',
    merchant_staff: 'write',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  reports: {
    super_admin: 'manage',
    merchant: 'read',
    merchant_staff: 'read',
    delivery_manager: 'read',
    delivery_rider: 'none',
    customer: 'none',
  },
  roles: {
    super_admin: 'manage',
    merchant: 'none',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  integrations: {
    super_admin: 'manage',
    merchant: 'none',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'none',
  },
  notifications: {
    super_admin: 'manage',
    merchant: 'write',
    merchant_staff: 'read',
    delivery_manager: 'write',
    delivery_rider: 'read',
    customer: 'read',
  },
  settings: {
    super_admin: 'manage',
    merchant: 'write',
    merchant_staff: 'read',
    delivery_manager: 'write',
    delivery_rider: 'read',
    customer: 'write',
  },
  cart: {
    super_admin: 'write',
    merchant: 'write',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'write',
  },
  my_orders: {
    super_admin: 'read',
    merchant: 'read',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'write',
  },
  my_addresses: {
    super_admin: 'write',
    merchant: 'write',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'write',
  },
  my_favorites: {
    super_admin: 'write',
    merchant: 'write',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'write',
  },
  my_payments: {
    super_admin: 'read',
    merchant: 'read',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'read',
  },
  my_debts: {
    super_admin: 'read',
    merchant: 'read',
    merchant_staff: 'none',
    delivery_manager: 'none',
    delivery_rider: 'none',
    customer: 'write',
  },
  support: {
    super_admin: 'manage',
    merchant: 'write',
    merchant_staff: 'write',
    delivery_manager: 'write',
    delivery_rider: 'write',
    customer: 'write',
  },
  account: {
    super_admin: 'write',
    merchant: 'write',
    merchant_staff: 'write',
    delivery_manager: 'write',
    delivery_rider: 'write',
    customer: 'write',
  },
};

export function getIntegrations(supabaseConfigured = false): IntegrationItem[] {
  const hasMapsKey = Boolean(
    (import.meta.env.VITE_MAPS_API_KEY as string | undefined)?.trim()
  );

  return [
    {
      id: 'supabase',
      name: 'Supabase (Auth, PostgreSQL, Storage)',
      category: 'database',
      configured: supabaseConfigured,
      envVars: ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'],
      descriptionEn:
        'Core authentication, PostgreSQL database with Row Level Security (RLS), and product/receipt file storage.',
      descriptionRw:
        'Kwinjira muri sisitemu, ububiko bw’amakuru bwa PostgreSQL bufite RLS, n’ahabikwa amafoto y’ibicuruzwa n’inyemezabuguzi.',
      phaseNoteEn: 'Required in Phase 2 before activating user accounts and live records.',
      phaseNoteRw: 'Bikenewe mu cyiciro cya 2 mbere yo gutangiza konti n’amakuru nyayo.',
      securityScope: 'client_and_server',
    },
    {
      id: 'mtn_momo',
      name: 'MTN Mobile Money (Rwanda)',
      category: 'payments',
      configured: false,
      envVars: ['MTN_MOMO_API_USER', 'MTN_MOMO_API_KEY', 'MTN_MOMO_SUBSCRIPTION_KEY'],
      descriptionEn:
        'Server-side collection requests and webhook verification. Pending transactions are never treated as paid.',
      descriptionRw:
        'Kwakira ubwishyu bwa MTN MoMo binyuze kuri seriveri n’igenzura rya webhook. Ubwishyu butaragenzurwa ntibufatwa nk’ubwarangiye.',
      phaseNoteEn: 'Configure server-side only after merchant accounts and orders schema exist.',
      phaseNoteRw: 'Bishyirwaho kuri seriveri gusa nyuma yo gushyiraho konti z’abacuruzi n’ibitumizwa.',
      securityScope: 'server_only',
    },
    {
      id: 'airtel_money',
      name: 'Airtel Money (Rwanda)',
      category: 'payments',
      configured: false,
      envVars: ['AIRTEL_MONEY_CLIENT_ID', 'AIRTEL_MONEY_CLIENT_SECRET'],
      descriptionEn:
        'Server-side mobile money payment initiation with explicit status tracking and manual confirmation fallback.',
      descriptionRw:
        'Kwakira ubwishyu bwa Airtel Money kuri seriveri bifite uko ubwishyu bukurikiranwa n’uburyo bwo kubwemeza mu ntoki.',
      phaseNoteEn: 'Configure alongside MTN MoMo in the payments phase.',
      phaseNoteRw: 'Bishyirwaho hamwe na MTN MoMo mu cyiciro cyo kwishyura.',
      securityScope: 'server_only',
    },
    {
      id: 'maps',
      name: 'E-Duka Delivery Maps',
      category: 'maps',
      configured: hasMapsKey,
      envVars: ['VITE_MAPS_API_KEY'],
      descriptionEn:
        'Address selection, pickup/drop-off routing, and delivery fee zone calculations for E-Duka Delivery.',
      descriptionRw:
        'Guhitamo aderese, inzira yo gufata no kugeza ibicuruzwa, no kubara ikiguzi cya E-Duka Delivery.',
      phaseNoteEn: 'Needed before live rider dispatch and route preview activation.',
      phaseNoteRw: 'Bikenewe mbere yo kohereza abamotari no kwerekana inzira nyayo.',
      securityScope: 'client_restricted',
    },
    {
      id: 'notifications',
      name: 'SMS & Email Notifications',
      category: 'notifications',
      configured: false,
      envVars: ['SMS_PROVIDER_API_KEY', 'EMAIL_PROVIDER_API_KEY'],
      descriptionEn:
        'Order updates, Adeniwe debt reminders, and delivery confirmation alerts sent from server functions.',
      descriptionRw:
        'Ubutumwa bw’ibitumizwa, ibyibutsa amadeni (Adeniwe), n’igenzura ryo kugeza ibicuruzwa byoherezwa na seriveri.',
      phaseNoteEn: 'Connect once database event triggers are in place.',
      phaseNoteRw: 'Bihuzwa nyuma yo gushyiraho ibikorwa by’ububiko bw’amakuru.',
      securityScope: 'server_only',
    },
    {
      id: 'ai_assistant',
      name: 'Future AI Business Assistant',
      category: 'ai',
      configured: false,
      envVars: ['GEMINI_API_KEY'],
      descriptionEn:
        'Reserved server-side integration point for future product search help, merchant summaries, and insights.',
      descriptionRw:
        'Ahantu hateganyirijwe umufasha wa AI uzafasha mu gushaka ibicuruzwa no gukora incamake z’ubucuruzi.',
      phaseNoteEn: 'Deferred to a later phase per foundation scope.',
      phaseNoteRw: 'Byimuriwe mu cyiciro kizakurikiraho.',
      securityScope: 'server_only',
    },
  ];
}

export function getRoleDefinition(role: UserRole): RoleDefinition {
  return ROLE_DEFINITIONS.find((r) => r.id === role) ?? ROLE_DEFINITIONS[0];
}

export function getAllowedRoutesForUser(
  role: UserRole,
  memberships: MerchantMembership[] = []
): RouteId[] {
  if (role === 'super_admin') {
    return getRoleDefinition('super_admin').allowedRoutes;
  }

  if (role === 'delivery_manager' || role === 'delivery_rider') {
    return getRoleDefinition(role).allowedRoutes;
  }

  const approvedOwner = memberships.some((m) => m.isOwner && m.status === 'approved');
  const approvedStaff = memberships.filter((m) => !m.isOwner && m.status === 'approved');

  if (approvedOwner) {
    return getRoleDefinition('merchant').allowedRoutes;
  }

  if (approvedStaff.length > 0) {
    const perms = new Set(approvedStaff.flatMap((m) => m.permissions));
    const routes: RouteId[] = ['dashboard', 'orders', 'account', 'support', 'notifications', 'settings'];
    if (perms.has('shops:read')) routes.push('shops');
    if (perms.has('products:read') || perms.has('products:write')) routes.push('products');
    if (perms.has('debts:read') || perms.has('debts:write')) {
      routes.push('pos_debts', 'customers');
    }
    if (perms.has('reports:read')) routes.push('reports');
    return routes;
  }

  // Customers and pending / rejected / suspended applicants can only browse and manage their application.
  return getRoleDefinition('customer').allowedRoutes;
}

export function isRouteAllowedForRole(
  route: RouteId,
  role: UserRole,
  memberships?: MerchantMembership[]
): boolean {
  if (memberships !== undefined) {
    return getAllowedRoutesForUser(role, memberships).includes(route);
  }
  return getRoleDefinition(role).allowedRoutes.includes(route);
}
