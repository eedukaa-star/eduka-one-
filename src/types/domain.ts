export type UserRole =
  | 'customer'
  | 'merchant'
  | 'merchant_staff'
  | 'delivery_rider'
  | 'delivery_manager'
  | 'super_admin';

export type Language = 'en' | 'rw';

export type ThemeMode = 'light' | 'dark';

export type SellerOwnerType = 'official_store' | 'merchant';

export type MerchantStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type MerchantStaffPermission =
  | 'products:read'
  | 'products:write'
  | 'orders:read'
  | 'orders:write'
  | 'debts:read'
  | 'debts:write'
  | 'shops:read'
  | 'reports:read';

export const ALLOWED_STAFF_PERMISSIONS: MerchantStaffPermission[] = [
  'products:read',
  'products:write',
  'orders:read',
  'orders:write',
  'debts:read',
  'debts:write',
  'shops:read',
  'reports:read',
];

export type PaymentMethod = 'mtn_momo' | 'airtel_money' | 'manual_cash' | 'manual_bank';

// A pending payment must never be treated as successful.
export type PaymentStatus = 'pending' | 'awaiting_confirmation' | 'paid' | 'failed' | 'refunded';

export type DeliveryStatus =
  | 'pending_assignment'
  | 'assigned'
  | 'picked_up'
  | 'in_transit'
  | 'delivered'
  | 'cancelled';

export type OrderStatus =
  | 'draft'
  | 'pending_payment'
  | 'confirmed'
  | 'preparing'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled';

export type RouteId =
  | 'dashboard'
  | 'merchant_apply'
  | 'marketplace'
  | 'official_store'
  | 'merchants'
  | 'shops'
  | 'staff'
  | 'products'
  | 'orders'
  | 'pos_debts'
  | 'delivery'
  | 'payments'
  | 'customers'
  | 'reports'
  | 'roles'
  | 'integrations'
  | 'notifications'
  | 'settings'
  | 'cart'
  | 'my_orders'
  | 'my_addresses'
  | 'my_favorites'
  | 'my_payments'
  | 'my_debts'
  | 'support'
  | 'account';

export type PermissionLevel = 'manage' | 'write' | 'read' | 'none';

export interface RoleDefinition {
  id: UserRole;
  labelKey: string;
  descriptionKey: string;
  defaultRoute: RouteId;
  allowedRoutes: RouteId[];
}

export interface NavItem {
  id: RouteId;
  labelKey: string;
  group: 'overview' | 'commerce' | 'operations' | 'platform';
  iconName:
    | 'LayoutDashboard'
    | 'Store'
    | 'BadgeCheck'
    | 'Building2'
    | 'Package'
    | 'ShoppingBag'
    | 'Receipt'
    | 'Truck'
    | 'CreditCard'
    | 'Users'
    | 'BarChart3'
    | 'ShieldCheck'
    | 'Plug'
    | 'Settings'
    | 'Briefcase'
    | 'MapPin'
    | 'UserPlus'
    | 'Bell'
    | 'ShoppingCart'
    | 'Heart'
    | 'LifeBuoy'
    | 'UserCircle'
    | 'Wallet';
}

export interface MerchantDocumentMeta {
  name: string;
  path: string;
  mimeType: string;
  sizeBytes: number;
  signedUrl?: string | null;
}

export interface MerchantMembership {
  id: string;
  businessName: string;
  status: MerchantStatus;
  isOwner: boolean;
  permissions: MerchantStaffPermission[];
}

export interface MerchantRecord {
  id: string;
  owner_user_id: string;
  business_name: string;
  slug: string;
  business_description: string;
  business_category: string;
  phone: string | null;
  email: string | null;
  tin_number: string | null;
  address_line: string;
  district: string;
  sector: string;
  cell: string;
  logo_path: string | null;
  logo_url?: string | null;
  documents: MerchantDocumentMeta[];
  commission_rate: number;
  status: MerchantStatus;
  rejection_reason: string | null;
  suspended_reason: string | null;
  approved_at: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  shop_count?: number;
  product_count?: number;
  staff_count?: number;
  owner_profile?: {
    id: string;
    full_name: string;
    email: string | null;
    phone: string | null;
  } | null;
}

export interface ShopRecord {
  id: string;
  merchant_id: string | null;
  is_official: boolean;
  store_type?: 'official' | 'merchant';
  name: string;
  description: string;
  district: string;
  sector: string | null;
  cell: string;
  address_line: string;
  phone: string | null;
  email?: string | null;
  mtn_momo_phone?: string | null;
  mtn_momo_code?: string | null;
  airtel_money_phone?: string | null;
  airtel_money_code?: string | null;
  logo_path: string | null;
  logo_url?: string | null;
  banner_path?: string | null;
  banner_url?: string | null;
  latitude: number | null;
  longitude: number | null;
  category?: string;
  opening_hours?: {
    days?: string[];
    open?: string;
    close?: string;
    note?: string;
  };
  is_open?: boolean;
  is_visible?: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OfficialStoreStats {
  totalProducts: number;
  activeProducts: number;
  archivedProducts: number;
  outOfStockProducts: number;
  lowStockProducts: number;
}

export interface MerchantStaffRecord {
  id: string;
  merchant_id: string;
  user_id: string;
  title: string;
  permissions: MerchantStaffPermission[];
  is_active: boolean;
  created_at: string;
  profile?: {
    full_name: string;
    email: string | null;
    phone: string | null;
  } | null;
}

export interface ProductCategoryRecord {
  id: string;
  name_en: string;
  name_rw: string;
  slug: string;
  is_active: boolean;
}

export interface ProductImageRecord {
  id: string;
  product_id: string;
  storage_path: string;
  public_url?: string | null;
  alt_text: string;
  sort_order: number;
  is_primary: boolean;
}

export interface ProductRecord {
  id: string;
  owner_type: SellerOwnerType;
  merchant_id: string | null;
  shop_id: string;
  category_id: string | null;
  sku: string;
  name: string;
  slug: string;
  description: string;
  currency: string;
  price_rwf: number;
  cost_price_rwf?: number | null;
  compare_at_price_rwf: number | null;
  specifications?: Record<string, string>;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  is_archived?: boolean;
  created_at: string;
  updated_at: string;
  shop_name?: string | null;
  category_name_en?: string | null;
  category_name_rw?: string | null;
  images?: ProductImageRecord[];
}

export interface StockMovementRecord {
  id: string;
  product_id: string;
  merchant_id: string | null;
  actor_user_id: string | null;
  change_type: string;
  quantity_delta: number;
  previous_quantity: number;
  new_quantity: number;
  reason: string;
  order_id: string | null;
  created_at: string;
}

export interface MerchantDashboardStats {
  merchantId: string;
  businessName: string;
  totalProducts: number;
  activeProducts: number;
  archivedProducts?: number;
  lowStockProducts?: number;
  outOfStockProducts: number;
  totalOrders: number;
  pendingOrders: number;
  processingOrders?: number;
  completedOrders: number;
  cancelledOrders?: number;
  salesRevenueRwf: number;
  commissionRate?: number;
  estimatedCommissionRwf?: number;
  netEarningsRwf?: number;
  outstandingDebtsRwf: number;
  shopCount: number;
  staffCount: number;
  recentOrders?: Array<{
    id: string;
    order_number: string;
    source: string;
    status: OrderStatus;
    total_rwf: number;
    created_at: string;
  }>;
  recentTransactions?: Array<{
    id: string;
    payment_reference: string;
    method: PaymentMethod;
    status: PaymentStatus;
    amount_rwf: number;
    created_at: string;
  }>;
  salesTrend?: Array<{
    date: string;
    revenueRwf: number;
    orders: number;
  }>;
}

export interface OrderRecord {
  id: string;
  order_number: string;
  owner_type: SellerOwnerType;
  merchant_id: string | null;
  shop_id: string | null;
  user_id: string | null;
  customer_id: string | null;
  source: 'online' | 'pos';
  status: OrderStatus;
  subtotal_rwf: number;
  delivery_fee_rwf: number;
  discount_rwf: number;
  total_rwf: number;
  delivery_district: string | null;
  delivery_address: string | null;
  contact_phone: string | null;
  notes: string | null;
  rejection_reason?: string | null;
  cancellation_reason?: string | null;
  accepted_at?: string | null;
  ready_for_pickup_at?: string | null;
  completed_at?: string | null;
  created_at: string;
  updated_at: string;
  item_count?: number;
  customer?: {
    full_name: string;
    phone: string | null;
    email: string | null;
  } | null;
  payment?: {
    id: string;
    order_id: string | null;
    method: PaymentMethod;
    status: PaymentStatus;
    amount_rwf: number;
    payment_reference: string;
    provider_transaction_id: string | null;
    verified_at: string | null;
  } | null;
  delivery?: {
    id: string;
    order_id: string;
    status: DeliveryStatus;
    driver_id: string | null;
    fee_rwf: number;
    delivered_at: string | null;
    picked_up_at: string | null;
  } | null;
}

export interface OrderItemRecord {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  unit_price_rwf: number;
  quantity: number;
  line_total_rwf: number;
}

export interface PaymentRecord {
  id: string;
  payment_reference: string;
  order_id: string | null;
  customer_debt_id: string | null;
  merchant_id: string | null;
  method: PaymentMethod;
  status: PaymentStatus;
  amount_rwf: number;
  payer_phone: string | null;
  provider_transaction_id: string | null;
  verified_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface CustomerDebtRecord {
  id: string;
  reference_code: string;
  merchant_id: string;
  customer_id: string;
  order_id: string | null;
  currency: string;
  total_amount_rwf: number;
  paid_amount_rwf: number;
  outstanding_balance_rwf: number;
  due_date: string | null;
  status: 'unpaid' | 'partial' | 'settled';
  notes: string | null;
  is_overdue?: boolean;
  created_at: string;
  customer?: {
    full_name: string;
    phone: string | null;
    email: string | null;
  } | null;
}

export interface DebtPaymentRecord {
  id: string;
  debt_id: string;
  payment_id: string | null;
  amount_rwf: number;
  method: PaymentMethod;
  status: PaymentStatus;
  reference_code: string | null;
  notes: string | null;
  created_at: string;
}

export interface DeliveryRecord {
  id: string;
  order_id: string;
  pickup_shop_id: string | null;
  pickup_address: string;
  dropoff_district: string;
  dropoff_address: string;
  recipient_phone: string;
  delivery_notes: string | null;
  status: DeliveryStatus;
  driver_id: string | null;
  fee_rwf: number;
  ready_for_pickup_at?: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  issue_note?: string | null;
  failed_reason?: string | null;
  created_at: string;
  order?: {
    id: string;
    order_number: string;
    status: OrderStatus;
    total_rwf: number;
    delivery_district: string | null;
    delivery_address: string | null;
    contact_phone: string | null;
    created_at: string;
  } | null;
  driver?: {
    full_name: string;
    phone: string;
    vehicle_type: string;
    plate_number: string | null;
  } | null;
}

export interface MerchantCustomerRecord {
  id: string;
  merchant_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  notes?: string | null;
  created_at: string;
  order_count?: number;
  total_spent_rwf?: number;
  outstanding_debt_rwf?: number;
}

export interface ReportSummary {
  range: { startIso: string; endIso: string };
  sales: {
    grossRevenueRwf: number;
    totalDiscountsRwf: number;
    commissionRate: number;
    estimatedCommissionRwf: number;
    netEarningsRwf: number;
    orderCount: number;
    completedCount: number;
    cancelledCount: number;
    posCount: number;
    onlineCount: number;
  };
  trend: Array<{ date: string; revenueRwf: number; orders: number }>;
  bestSellers: Array<{ productName: string; quantitySold: number; revenueRwf: number }>;
  inventory: {
    totalProducts: number;
    lowStockCount: number;
    outOfStockCount: number;
    inventoryRetailValueRwf: number;
    lowStockItems: Array<{
      id: string;
      name: string;
      sku: string;
      stock_quantity: number;
      low_stock_threshold: number;
      price_rwf: number;
    }>;
  };
  debts: {
    openDebtCount: number;
    overdueCount: number;
    totalOutstandingDebtRwf: number;
  };
}

export interface CommissionReport {
  officialStoreSalesRwf: number;
  officialStoreOrders: number;
  merchantGrossSalesRwf: number;
  totalCommissionsRwf: number;
  merchants: Array<{
    id: string;
    businessName: string;
    commissionRate: number;
    grossSalesRwf: number;
    commissionRwf: number;
    netEarningsRwf: number;
    orderCount: number;
  }>;
}

export interface NotificationRecord {
  id: string;
  channel: string;
  title: string;
  body: string;
  metadata?: Record<string, unknown>;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface MerchantSettingsRecord {
  merchant_id: string;
  notify_new_orders: boolean;
  notify_low_stock: boolean;
  notify_debts: boolean;
  notify_deliveries: boolean;
  notify_payments: boolean;
  default_pos_receipt_note: string;
}

export interface MerchantActivityLogRecord {
  id: string;
  merchant_id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface AdminActivityLogRecord {
  id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  summary: string;
  created_at: string;
}

export interface IntegrationItem {
  id: string;
  name: string;
  category: 'database' | 'payments' | 'maps' | 'notifications' | 'ai';
  configured: boolean;
  envVars: string[];
  descriptionEn: string;
  descriptionRw: string;
  phaseNoteEn: string;
  phaseNoteRw: string;
  securityScope: 'client_and_server' | 'server_only' | 'client_restricted';
}
