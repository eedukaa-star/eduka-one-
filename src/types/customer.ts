import type { PaymentMethod, PaymentStatus, DeliveryStatus, OrderStatus, SellerOwnerType } from './domain';

export interface MarketplaceCategory {
  id: string;
  parent_id?: string | null;
  name_en: string;
  name_rw: string;
  slug: string;
  description?: string | null;
  sort_order: number;
  is_active: boolean;
}

export interface MarketplaceProductImage {
  id: string;
  product_id: string;
  storage_path: string;
  public_url?: string | null;
  alt_text: string;
  sort_order: number;
  is_primary: boolean;
}

export interface MarketplaceProduct {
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
  compare_at_price_rwf: number | null;
  specifications: Record<string, string>;
  stock_quantity: number;
  low_stock_threshold: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  images: MarketplaceProductImage[];
  primary_image_url: string | null;
  shop_name: string | null;
  shop_district: string | null;
  seller_name: string;
  seller_logo_url: string | null;
  is_official_store: boolean;
  category_name_en: string | null;
  category_name_rw: string | null;
  average_rating: number | null;
  review_count: number;
  units_sold?: number;
}

export interface MarketplaceShop {
  id: string;
  merchant_id: string | null;
  is_official: boolean;
  store_type?: 'official' | 'merchant';
  name: string;
  description: string;
  category: string;
  district: string;
  sector: string | null;
  cell?: string;
  address_line: string;
  phone: string | null;
  email?: string | null;
  logo_url: string | null;
  banner_url?: string | null;
  merchant_name?: string;
  is_open: boolean;
  is_visible: boolean;
  is_active: boolean;
  product_count?: number;
  opening_hours?: {
    days?: string[];
    open?: string;
    close?: string;
    note?: string;
  };
}

export interface ProductReviewRecord {
  id: string;
  product_id: string;
  user_id: string;
  rating: number;
  title: string;
  comment: string;
  is_verified_purchase: boolean;
  created_at: string;
  updated_at: string;
  reviewer_name: string;
}

export interface DeliveryFeeZone {
  id?: string;
  district: string;
  province: string;
  base_fee_rwf: number;
  free_delivery_threshold_rwf: number | null;
  estimated_hours: number;
}

export interface CustomerSummary {
  cartItemsCount: number;
  totalOrdersCount: number;
  activeOrdersCount: number;
  activeDeliveriesCount: number;
  outstandingDebtsRwf: number;
  unreadNotificationsCount: number;
  favoritesCount: number;
}

export interface CustomerProfileRecord {
  id: string;
  email: string | null;
  full_name: string;
  phone: string | null;
  preferred_language: 'en' | 'rw';
  avatar_url: string | null;
  avatar_public_url: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface CustomerAddressRecord {
  id: string;
  user_id: string;
  label: string;
  recipient_name: string;
  phone: string;
  province: string;
  district: string;
  sector: string;
  cell: string;
  village: string;
  street_landmark: string;
  directions: string;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface CartItemView {
  id: string;
  product_id: string;
  quantity: number;
  name: string;
  owner_type: SellerOwnerType;
  merchant_id: string | null;
  seller_name: string;
  unit_price_rwf: number;
  line_total_rwf: number;
  stock_quantity: number;
  is_available: boolean;
  insufficient_stock: boolean;
  image_url: string | null;
}

export interface CartSellerPaymentInfo {
  ownerType: SellerOwnerType;
  merchantId: string | null;
  shopId: string | null;
  shopName: string | null;
  sellerName: string;
  ownershipValid: boolean;
  mtnMomoPhone: string | null;
  mtnMomoCode: string | null;
  airtelMoneyPhone: string | null;
  airtelMoneyCode: string | null;
  mtnConfigured: boolean;
  airtelConfigured: boolean;
  mtnWarning: string | null;
  airtelWarning: string | null;
}

export interface SellerPaymentSnapshot {
  capturedAt: string;
  ownerType: SellerOwnerType;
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
  orderId?: string | null;
  orderNumber?: string | null;
  paymentStatus?: PaymentStatus;
}

export interface CartSellerGroup {
  sellerKey: string;
  ownerType: SellerOwnerType;
  merchantId: string | null;
  sellerName: string;
  subtotalRwf: number;
  deliveryFeeRwf: number;
  freeDeliveryThresholdRwf: number | null;
  items: CartItemView[];
  paymentInfo?: CartSellerPaymentInfo;
}

export interface ShoppingCartState {
  id: string;
  items: CartItemView[];
  groups: CartSellerGroup[];
  subtotalRwf: number;
  deliveryFeeRwf: number;
  totalRwf: number;
  itemCount: number;
  hasIssues: boolean;
  sellerCount: number;
  previewDistrict?: string;
}

export interface CheckoutResult {
  duplicate: boolean;
  checkout_group_id: string;
  checkout_reference: string;
  subtotal_rwf: number;
  delivery_fee_rwf: number;
  total_rwf: number;
  payment_method: PaymentMethod;
  payment_status?: PaymentStatus;
  order_count?: number;
  orders: Array<{
    id: string;
    order_number: string;
    owner_type: SellerOwnerType;
    merchant_id: string | null;
    subtotal_rwf: number;
    delivery_fee_rwf: number;
    total_rwf: number;
    status: OrderStatus;
    payment_reference?: string;
    payment_status?: PaymentStatus;
  }>;
}

export interface CustomerOrderRecord {
  id: string;
  order_number: string;
  owner_type: SellerOwnerType;
  merchant_id: string | null;
  seller_name: string;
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
  cancellation_reason?: string | null;
  checkout_group_id?: string | null;
  created_at: string;
  updated_at: string;
  item_count: number;
  payment?: {
    id: string;
    method: PaymentMethod;
    status: PaymentStatus;
    amount_rwf: number;
    payment_reference: string;
    verified_at: string | null;
  } | null;
  delivery?: {
    id: string;
    status: DeliveryStatus;
    driver_id: string | null;
    fee_rwf: number;
    delivered_at: string | null;
    picked_up_at: string | null;
    customer_confirmed_at?: string | null;
  } | null;
}

export interface CustomerDeliveryRecord {
  id: string;
  order_id: string;
  pickup_address: string;
  dropoff_district: string;
  dropoff_address: string;
  recipient_phone: string;
  fee_rwf: number;
  status: DeliveryStatus;
  assigned_at: string | null;
  picked_up_at: string | null;
  delivered_at: string | null;
  customer_confirmed_at?: string | null;
  failed_reason?: string | null;
  issue_note?: string | null;
  delivery_notes?: string | null;
  created_at: string;
  order?: {
    id: string;
    order_number: string;
    status: OrderStatus;
    total_rwf: number;
  } | null;
  rider?: {
    full_name: string;
    phone: string;
    vehicle_type: string;
    plate_number: string | null;
  } | null;
  latest_location?: {
    latitude: number;
    longitude: number;
    heading: number | null;
    recorded_at: string;
  } | null;
}

export interface CustomerPaymentRecord {
  id: string;
  payment_reference: string;
  order_id: string | null;
  order_number?: string | null;
  seller_name?: string | null;
  customer_debt_id: string | null;
  method: PaymentMethod;
  status: PaymentStatus;
  amount_rwf: number;
  payer_phone: string | null;
  provider_transaction_id: string | null;
  verified_at: string | null;
  failure_reason?: string | null;
  payment_snapshot?: SellerPaymentSnapshot | null;
  instructions: string;
  created_at: string;
}

export interface CustomerDebtViewRecord {
  id: string;
  reference_code: string;
  merchant_id: string;
  order_id: string | null;
  total_amount_rwf: number;
  paid_amount_rwf: number;
  outstanding_balance_rwf: number;
  due_date: string | null;
  status: 'unpaid' | 'partial' | 'settled';
  notes: string | null;
  is_overdue: boolean;
  created_at: string;
  merchant?: {
    business_name: string;
    phone: string | null;
  } | null;
  payments: Array<{
    id: string;
    amount_rwf: number;
    method: PaymentMethod;
    status: PaymentStatus;
    reference_code: string;
    notes: string;
    created_at: string;
  }>;
}

export interface NotificationPreferencesRecord {
  user_id?: string;
  notify_orders: boolean;
  notify_payments: boolean;
  notify_deliveries: boolean;
  notify_debts: boolean;
  notify_promotions: boolean;
}

export interface SupportRequestRecord {
  id: string;
  ticket_number: string;
  user_id: string;
  order_id: string | null;
  category: 'general' | 'order_complaint' | 'payment' | 'delivery' | 'account' | 'merchant_report';
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  admin_response: string | null;
  responded_at: string | null;
  created_at: string;
  updated_at: string;
}
