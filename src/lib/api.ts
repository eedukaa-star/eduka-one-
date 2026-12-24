import type {
  AdminActivityLogRecord,
  CommissionReport,
  CustomerDebtRecord,
  DebtPaymentRecord,
  DeliveryRecord,
  MerchantActivityLogRecord,
  MerchantCustomerRecord,
  MerchantDashboardStats,
  MerchantDocumentMeta,
  MerchantMembership,
  MerchantRecord,
  MerchantSettingsRecord,
  MerchantStaffPermission,
  MerchantStaffRecord,
  MerchantStatus,
  NotificationRecord,
  OfficialStoreStats,
  OrderItemRecord,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  ProductCategoryRecord,
  ProductRecord,
  ReportSummary,
  SellerOwnerType,
  ShopRecord,
  StockMovementRecord,
  UserRole,
} from '../types/domain';

export interface BackendHealthResponse {
  status: string;
  service: string;
  timestamp: string;
  supabase: {
    publicClientConfigured: boolean;
    serviceRoleConfigured: boolean;
  };
}

export interface VerifiedAccountPayload {
  user: {
    id: string;
    email: string | null;
  };
  profile: {
    id: string;
    email: string | null;
    fullName: string;
    phone: string | null;
    preferredLanguage: 'en' | 'rw';
    avatarUrl?: string | null;
    isActive: boolean;
  } | null;
  role: UserRole;
  roles: UserRole[];
  merchantIds: string[];
  merchants: MerchantMembership[];
  schemaReady: boolean;
}

export interface ApiResult<T> {
  data: T | null;
  error: string | null;
  code: string | null;
  status: number;
}

async function apiRequest<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      ...(options.headers as Record<string, string> | undefined),
    };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(path, {
      ...options,
      headers,
    });

    const json = (await res.json().catch(() => null)) as
      | (T & { error?: { code?: string; message?: string } | string })
      | null;

    if (!res.ok) {
      const errObj = json && typeof json === 'object' ? json.error : undefined;
      const message =
        typeof errObj === 'string'
          ? errObj
          : typeof errObj?.message === 'string'
            ? errObj.message
            : `Request failed (${res.status}).`;
      const code =
        typeof errObj === 'object' && typeof errObj?.code === 'string'
          ? errObj.code
          : 'REQUEST_FAILED';
      return { data: null, error: message, code, status: res.status };
    }

    return { data: json as T, error: null, code: null, status: res.status };
  } catch {
    return {
      data: null,
      error: 'Network error. Please check your connection and try again.',
      code: 'NETWORK_ERROR',
      status: 0,
    };
  }
}

export async function fetchApiHealth(): Promise<BackendHealthResponse | null> {
  try {
    const res = await fetch('/api/health', { method: 'GET' });
    if (!res.ok) return null;
    return (await res.json()) as BackendHealthResponse;
  } catch {
    return null;
  }
}

export async function fetchVerifiedAccount(
  accessToken: string
): Promise<{ data: VerifiedAccountPayload | null; status: number }> {
  const res = await apiRequest<VerifiedAccountPayload>('/api/me', accessToken, {
    method: 'GET',
  });
  return { data: res.data, status: res.status };
}

// ============================================================================
// Uploads
// ============================================================================

export type UploadTarget =
  | 'merchant_logo'
  | 'merchant_doc'
  | 'shop_logo'
  | 'shop_banner'
  | 'product_image'
  | 'profile_avatar';

export interface UploadedAsset {
  bucket: string;
  path: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  publicUrl: string | null;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size === 0) {
      reject(new Error('Selected file is empty.'));
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      reject(new Error('File size must be 5 MB or less.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read selected file.'));
      }
    };
    reader.onerror = () => reject(new Error('Unable to read selected file.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadAsset(
  accessToken: string,
  params: {
    target: UploadTarget;
    file: File;
    merchantId?: string | null;
  }
): Promise<ApiResult<UploadedAsset>> {
  let dataBase64: string;
  try {
    dataBase64 = await fileToBase64(params.file);
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Unable to read file.',
      code: 'INVALID_FILE',
      status: 0,
    };
  }

  return apiRequest<UploadedAsset>('/api/uploads/asset', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      target: params.target,
      fileName: params.file.name,
      mimeType: params.file.type,
      dataBase64,
      merchantId: params.merchantId ?? undefined,
    }),
  });
}

// ============================================================================
// Merchant Application & Dashboard
// ============================================================================

export interface MerchantApplicationInput {
  businessName: string;
  businessDescription: string;
  businessCategory: string;
  phone: string;
  email?: string;
  tinNumber?: string;
  addressLine: string;
  district: string;
  sector: string;
  cell: string;
  logoPath?: string | null;
  documents?: MerchantDocumentMeta[];
  resubmit?: boolean;
}

export async function getMyMerchants(
  accessToken: string
): Promise<ApiResult<{ merchants: MerchantRecord[]; memberships: MerchantMembership[] }>> {
  return apiRequest('/api/merchants/my', accessToken, { method: 'GET' });
}

export async function applyMerchant(
  accessToken: string,
  payload: MerchantApplicationInput
): Promise<ApiResult<{ merchant: MerchantRecord }>> {
  return apiRequest('/api/merchants/apply', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateMyMerchant(
  accessToken: string,
  merchantId: string,
  payload: Partial<MerchantApplicationInput>
): Promise<ApiResult<{ merchant: MerchantRecord }>> {
  return apiRequest(`/api/merchants/my/${encodeURIComponent(merchantId)}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function getMerchantDashboard(
  accessToken: string,
  merchantId?: string | null
): Promise<ApiResult<{ stats: MerchantDashboardStats }>> {
  const qs = merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : '';
  return apiRequest(`/api/merchants/dashboard${qs}`, accessToken, { method: 'GET' });
}

// ============================================================================
// Super Admin Merchant Management
// ============================================================================

export interface AdminMerchantDetailResponse {
  merchant: MerchantRecord;
  shops: ShopRecord[];
  products: Array<{
    id: string;
    sku: string;
    name: string;
    price_rwf: number;
    stock_quantity: number;
    is_active: boolean;
    shop_id: string;
    created_at: string;
  }>;
  staff: MerchantStaffRecord[];
  activityLogs: AdminActivityLogRecord[];
  merchantActivityLogs?: MerchantActivityLogRecord[];
}

export async function adminListMerchants(
  accessToken: string,
  params?: { status?: MerchantStatus | 'all'; search?: string }
): Promise<ApiResult<{ merchants: MerchantRecord[] }>> {
  const query = new URLSearchParams();
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.search?.trim()) query.set('search', params.search.trim());
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/admin/merchants${qs}`, accessToken, { method: 'GET' });
}

export async function adminGetMerchant(
  accessToken: string,
  merchantId: string
): Promise<ApiResult<AdminMerchantDetailResponse>> {
  return apiRequest(`/api/admin/merchants/${encodeURIComponent(merchantId)}`, accessToken, {
    method: 'GET',
  });
}

export async function adminApproveMerchant(
  accessToken: string,
  merchantId: string
): Promise<ApiResult<{ merchant: MerchantRecord }>> {
  return apiRequest(`/api/admin/merchants/${encodeURIComponent(merchantId)}/approve`, accessToken, {
    method: 'POST',
  });
}

export async function adminRejectMerchant(
  accessToken: string,
  merchantId: string,
  reason: string
): Promise<ApiResult<{ merchant: MerchantRecord }>> {
  return apiRequest(`/api/admin/merchants/${encodeURIComponent(merchantId)}/reject`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function adminSuspendMerchant(
  accessToken: string,
  merchantId: string,
  reason: string
): Promise<ApiResult<{ merchant: MerchantRecord }>> {
  return apiRequest(`/api/admin/merchants/${encodeURIComponent(merchantId)}/suspend`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
}

export async function adminReactivateMerchant(
  accessToken: string,
  merchantId: string
): Promise<ApiResult<{ merchant: MerchantRecord }>> {
  return apiRequest(
    `/api/admin/merchants/${encodeURIComponent(merchantId)}/reactivate`,
    accessToken,
    { method: 'POST' }
  );
}

// ============================================================================
// Shops
// ============================================================================

export interface ShopInput {
  merchantId?: string | null;
  isOfficial?: boolean;
  name: string;
  description: string;
  district: string;
  sector?: string;
  cell?: string;
  addressLine: string;
  phone?: string;
  mtnMomoPhone?: string;
  mtnMomoCode?: string;
  airtelMoneyPhone?: string;
  airtelMoneyCode?: string;
  logoPath?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  category?: string;
  openingHours?: {
    days?: string[];
    open?: string;
    close?: string;
    note?: string;
  };
  isOpen?: boolean;
  isVisible?: boolean;
  isActive?: boolean;
}

export async function listShops(
  accessToken: string,
  merchantId?: string | null
): Promise<ApiResult<{ shops: ShopRecord[]; paymentFieldsReady?: boolean }>> {
  const qs = merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : '';
  return apiRequest(`/api/shops${qs}`, accessToken, { method: 'GET' });
}

export async function createShop(
  accessToken: string,
  payload: ShopInput
): Promise<ApiResult<{ shop: ShopRecord; paymentFieldsReady?: boolean }>> {
  return apiRequest('/api/shops', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateShop(
  accessToken: string,
  shopId: string,
  payload: Partial<ShopInput>
): Promise<ApiResult<{ shop: ShopRecord; paymentFieldsReady?: boolean }>> {
  return apiRequest(`/api/shops/${encodeURIComponent(shopId)}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function deleteShop(
  accessToken: string,
  shopId: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest(`/api/shops/${encodeURIComponent(shopId)}`, accessToken, {
    method: 'DELETE',
  });
}

// ============================================================================
// Merchant Staff
// ============================================================================

export async function listStaff(
  accessToken: string,
  merchantId?: string | null
): Promise<ApiResult<{ merchantId: string; staff: MerchantStaffRecord[] }>> {
  const qs = merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : '';
  return apiRequest(`/api/staff${qs}`, accessToken, { method: 'GET' });
}

export async function addStaff(
  accessToken: string,
  payload: {
    merchantId?: string | null;
    email: string;
    title: string;
    permissions: MerchantStaffPermission[];
  }
): Promise<ApiResult<{ staffMember: MerchantStaffRecord }>> {
  return apiRequest('/api/staff', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateStaff(
  accessToken: string,
  staffId: string,
  payload: {
    title?: string;
    permissions?: MerchantStaffPermission[];
    isActive?: boolean;
  }
): Promise<ApiResult<{ staffMember: MerchantStaffRecord }>> {
  return apiRequest(`/api/staff/${encodeURIComponent(staffId)}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function removeStaff(
  accessToken: string,
  staffId: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest(`/api/staff/${encodeURIComponent(staffId)}`, accessToken, {
    method: 'DELETE',
  });
}

// ============================================================================
// Products & Categories
// ============================================================================

export interface ProductInput {
  name: string;
  description: string;
  sku?: string;
  shopId: string;
  categoryId?: string | null;
  priceRwf: number;
  costPriceRwf?: number | null;
  specifications?: Record<string, string>;
  stockQuantity: number;
  lowStockThreshold?: number;
  isActive?: boolean;
  isArchived?: boolean;
  imagePath?: string | null;
}

export async function listCategories(
  accessToken: string
): Promise<ApiResult<{ categories: ProductCategoryRecord[] }>> {
  return apiRequest('/api/products/categories', accessToken, { method: 'GET' });
}

export async function createCategory(
  accessToken: string,
  payload: { nameEn: string; nameRw?: string }
): Promise<ApiResult<{ category: ProductCategoryRecord }>> {
  return apiRequest('/api/products/categories', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function listProducts(
  accessToken: string,
  params?: {
    merchantId?: string | null;
    ownerType?: SellerOwnerType | 'all';
    shopId?: string | null;
    categoryId?: string | null;
    stockState?: 'all' | 'in_stock' | 'low' | 'out';
    includeArchived?: boolean;
    search?: string;
  }
): Promise<ApiResult<{ products: ProductRecord[] }>> {
  const query = new URLSearchParams();
  if (params?.merchantId) query.set('merchantId', params.merchantId);
  if (params?.ownerType && params.ownerType !== 'all') query.set('ownerType', params.ownerType);
  if (params?.shopId) query.set('shopId', params.shopId);
  if (params?.categoryId) query.set('categoryId', params.categoryId);
  if (params?.stockState && params.stockState !== 'all') query.set('stockState', params.stockState);
  if (params?.includeArchived) query.set('includeArchived', 'true');
  if (params?.search?.trim()) query.set('search', params.search.trim());
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/products${qs}`, accessToken, { method: 'GET' });
}

export async function createProduct(
  accessToken: string,
  payload: ProductInput
): Promise<ApiResult<{ product: ProductRecord }>> {
  return apiRequest('/api/products', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateProduct(
  accessToken: string,
  productId: string,
  payload: Partial<ProductInput>
): Promise<ApiResult<{ product: ProductRecord }>> {
  return apiRequest(`/api/products/${encodeURIComponent(productId)}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function updateProductStock(
  accessToken: string,
  productId: string,
  stockQuantity: number
): Promise<ApiResult<{ product: { id: string; stock_quantity: number; updated_at: string } }>> {
  return apiRequest(`/api/products/${encodeURIComponent(productId)}/stock`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ stockQuantity }),
  });
}

export async function deleteProduct(
  accessToken: string,
  productId: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest(`/api/products/${encodeURIComponent(productId)}`, accessToken, {
    method: 'DELETE',
  });
}

export async function listProductMovements(
  accessToken: string,
  productId: string
): Promise<ApiResult<{ movements: StockMovementRecord[] }>> {
  return apiRequest(`/api/products/${encodeURIComponent(productId)}/movements`, accessToken, {
    method: 'GET',
  });
}

export async function adjustProductStock(
  accessToken: string,
  productId: string,
  payload: { quantityDelta: number; changeType: string; reason: string }
): Promise<ApiResult<{ adjustment: Record<string, unknown> }>> {
  return apiRequest(`/api/products/${encodeURIComponent(productId)}/adjust-stock`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function deleteProductImage(
  accessToken: string,
  productId: string,
  imageId: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest(
    `/api/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

// ============================================================================
// Authenticated CSV Download Helper (keeps JWT out of URLs)
// ============================================================================

export async function downloadAuthenticatedCsv(
  path: string,
  accessToken: string,
  fallbackFilename: string
): Promise<{ ok: boolean; error: string | null }> {
  try {
    const res = await fetch(path, {
      method: 'GET',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      return {
        ok: false,
        error: json?.error?.message ?? `Export failed (${res.status}).`,
      };
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fallbackFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { ok: true, error: null };
  } catch {
    return { ok: false, error: 'Network error while downloading CSV export.' };
  }
}

// ============================================================================
// Merchant Settings & Activity
// ============================================================================

export async function getMerchantSettings(
  accessToken: string,
  merchantId?: string | null
): Promise<ApiResult<{ settings: MerchantSettingsRecord }>> {
  const qs = merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : '';
  return apiRequest(`/api/merchants/settings${qs}`, accessToken, { method: 'GET' });
}

export async function updateMerchantSettings(
  accessToken: string,
  payload: {
    merchantId?: string | null;
    notifyNewOrders: boolean;
    notifyLowStock: boolean;
    notifyDebts: boolean;
    notifyDeliveries: boolean;
    notifyPayments: boolean;
    defaultPosReceiptNote: string;
  }
): Promise<ApiResult<{ settings: MerchantSettingsRecord }>> {
  return apiRequest('/api/merchants/settings', accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function getMerchantActivity(
  accessToken: string,
  merchantId?: string | null
): Promise<ApiResult<{ logs: MerchantActivityLogRecord[] }>> {
  const qs = merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : '';
  return apiRequest(`/api/merchants/activity${qs}`, accessToken, { method: 'GET' });
}

// ============================================================================
// Orders
// ============================================================================

export interface OrderDetailResponse {
  order: OrderRecord;
  items: OrderItemRecord[];
  payments: PaymentRecord[];
  delivery: DeliveryRecord | null;
  customer: MerchantCustomerRecord | null;
  debt: CustomerDebtRecord | null;
}

export async function listOrders(
  accessToken: string,
  params?: {
    merchantId?: string | null;
    status?: OrderStatus | 'all';
    source?: 'all' | 'online' | 'pos';
    shopId?: string | null;
    search?: string;
  }
): Promise<ApiResult<{ orders: OrderRecord[] }>> {
  const query = new URLSearchParams();
  if (params?.merchantId) query.set('merchantId', params.merchantId);
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.source && params.source !== 'all') query.set('source', params.source);
  if (params?.shopId) query.set('shopId', params.shopId);
  if (params?.search?.trim()) query.set('search', params.search.trim());
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/orders${qs}`, accessToken, { method: 'GET' });
}

export async function getOrderDetail(
  accessToken: string,
  orderId: string
): Promise<ApiResult<OrderDetailResponse>> {
  return apiRequest(`/api/orders/${encodeURIComponent(orderId)}`, accessToken, { method: 'GET' });
}

export async function transitionOrderStatus(
  accessToken: string,
  orderId: string,
  payload: { status: OrderStatus; reason?: string }
): Promise<ApiResult<{ result: Record<string, unknown> }>> {
  return apiRequest(`/api/orders/${encodeURIComponent(orderId)}/transition`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// POS Sales
// ============================================================================

export interface PosSaleInput {
  merchantId?: string | null;
  shopId: string;
  items: Array<{ productId: string; quantity: number }>;
  paymentMethod: PaymentMethod;
  discountRwf?: number;
  idempotencyKey?: string;
  customerId?: string | null;
  customerName?: string;
  customerPhone?: string;
  createDebt?: boolean;
  paidNowRwf?: number;
  debtDueDate?: string;
  payerPhone?: string;
  providerRef?: string;
  notes?: string;
}

export interface PosSaleResponse {
  sale: {
    order_id: string;
    order_number?: string;
    payment_status?: PaymentStatus;
    total_rwf?: number;
    duplicate?: boolean;
  };
  receipt: {
    order: OrderRecord | null;
    items: OrderItemRecord[];
  } | null;
}

export async function listPosSales(
  accessToken: string,
  merchantId?: string | null
): Promise<ApiResult<{ sales: OrderRecord[] }>> {
  const qs = merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : '';
  return apiRequest(`/api/pos/sales${qs}`, accessToken, { method: 'GET' });
}

export async function createPosSale(
  accessToken: string,
  payload: PosSaleInput
): Promise<ApiResult<PosSaleResponse>> {
  return apiRequest('/api/pos/sales', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// Customer Debts (Adeniwe)
// ============================================================================

export async function listDebts(
  accessToken: string,
  params?: {
    merchantId?: string | null;
    status?: 'all' | 'unpaid' | 'partial' | 'settled' | 'overdue';
    search?: string;
  }
): Promise<ApiResult<{ debts: CustomerDebtRecord[] }>> {
  const query = new URLSearchParams();
  if (params?.merchantId) query.set('merchantId', params.merchantId);
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.search?.trim()) query.set('search', params.search.trim());
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/debts${qs}`, accessToken, { method: 'GET' });
}

export async function getDebtDetail(
  accessToken: string,
  debtId: string
): Promise<
  ApiResult<{
    debt: CustomerDebtRecord;
    customer: MerchantCustomerRecord | null;
    payments: DebtPaymentRecord[];
  }>
> {
  return apiRequest(`/api/debts/${encodeURIComponent(debtId)}`, accessToken, { method: 'GET' });
}

export async function createDebt(
  accessToken: string,
  payload: {
    merchantId?: string | null;
    customerId?: string | null;
    customerName?: string;
    customerPhone?: string;
    totalAmountRwf: number;
    paidAmountRwf?: number;
    dueDate?: string;
    notes?: string;
  }
): Promise<ApiResult<{ debt: CustomerDebtRecord }>> {
  return apiRequest('/api/debts', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function recordDebtPayment(
  accessToken: string,
  debtId: string,
  payload: {
    amountRwf: number;
    method: PaymentMethod;
    referenceCode?: string;
    notes?: string;
  }
): Promise<ApiResult<{ payment: Record<string, unknown> }>> {
  return apiRequest(`/api/debts/${encodeURIComponent(debtId)}/payments`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// ============================================================================
// Payments & Commissions
// ============================================================================

export interface PaymentsSummary {
  paidTotalRwf: number;
  pendingTotalRwf: number;
  commissionRate: number;
  estimatedCommissionRwf: number;
  netMerchantEarningsRwf: number;
}

export async function listPayments(
  accessToken: string,
  params?: {
    merchantId?: string | null;
    status?: PaymentStatus | 'all';
    method?: PaymentMethod | 'all';
  }
): Promise<ApiResult<{ payments: PaymentRecord[]; summary: PaymentsSummary }>> {
  const query = new URLSearchParams();
  if (params?.merchantId) query.set('merchantId', params.merchantId);
  if (params?.status && params.status !== 'all') query.set('status', params.status);
  if (params?.method && params.method !== 'all') query.set('method', params.method);
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/payments${qs}`, accessToken, { method: 'GET' });
}

export async function getPlatformCommissions(
  accessToken: string
): Promise<ApiResult<CommissionReport>> {
  return apiRequest('/api/commissions', accessToken, { method: 'GET' });
}

// ============================================================================
// Deliveries (Merchant coordination only)
// ============================================================================

export async function listDeliveries(
  accessToken: string,
  merchantId?: string | null
): Promise<
  ApiResult<{
    deliveries: DeliveryRecord[];
    ordersNeedingDelivery: Array<{
      id: string;
      order_number: string;
      status: OrderStatus;
      delivery_district: string | null;
      delivery_address: string | null;
      contact_phone: string | null;
      total_rwf: number;
      created_at: string;
    }>;
  }>
> {
  const qs = merchantId ? `?merchantId=${encodeURIComponent(merchantId)}` : '';
  return apiRequest(`/api/deliveries${qs}`, accessToken, { method: 'GET' });
}

export async function requestDelivery(
  accessToken: string,
  payload: {
    orderId: string;
    pickupShopId?: string | null;
    pickupAddress?: string;
    dropoffDistrict?: string;
    dropoffAddress?: string;
    recipientPhone?: string;
    notes?: string;
  }
): Promise<ApiResult<{ delivery: DeliveryRecord }>> {
  return apiRequest('/api/deliveries/request', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function markDeliveryReady(
  accessToken: string,
  deliveryId: string
): Promise<ApiResult<{ delivery: DeliveryRecord }>> {
  return apiRequest(`/api/deliveries/${encodeURIComponent(deliveryId)}/ready`, accessToken, {
    method: 'POST',
  });
}

export async function reportDeliveryIssue(
  accessToken: string,
  deliveryId: string,
  issueNote: string
): Promise<ApiResult<{ delivery: DeliveryRecord }>> {
  return apiRequest(`/api/deliveries/${encodeURIComponent(deliveryId)}/issue`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ issueNote }),
  });
}

// ============================================================================
// Customers & Reports
// ============================================================================

export async function listCustomers(
  accessToken: string,
  params?: { merchantId?: string | null; search?: string }
): Promise<ApiResult<{ customers: MerchantCustomerRecord[] }>> {
  const query = new URLSearchParams();
  if (params?.merchantId) query.set('merchantId', params.merchantId);
  if (params?.search?.trim()) query.set('search', params.search.trim());
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/customers${qs}`, accessToken, { method: 'GET' });
}

export async function getCustomerDetail(
  accessToken: string,
  customerId: string
): Promise<
  ApiResult<{
    customer: MerchantCustomerRecord;
    orders: Array<{
      id: string;
      order_number: string;
      source: string;
      status: OrderStatus;
      total_rwf: number;
      created_at: string;
    }>;
    debts: CustomerDebtRecord[];
  }>
> {
  return apiRequest(`/api/customers/${encodeURIComponent(customerId)}`, accessToken, {
    method: 'GET',
  });
}

export async function getReportSummary(
  accessToken: string,
  params?: {
    merchantId?: string | null;
    period?: 'day' | 'week' | 'month' | 'custom';
    from?: string;
    to?: string;
  }
): Promise<ApiResult<ReportSummary>> {
  const query = new URLSearchParams();
  if (params?.merchantId) query.set('merchantId', params.merchantId);
  if (params?.period) query.set('period', params.period);
  if (params?.from) query.set('from', params.from);
  if (params?.to) query.set('to', params.to);
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/reports/summary${qs}`, accessToken, { method: 'GET' });
}

// ============================================================================
// Notifications
// ============================================================================

export async function listNotifications(
  accessToken: string
): Promise<ApiResult<{ notifications: NotificationRecord[]; unreadCount: number }>> {
  return apiRequest('/api/notifications', accessToken, { method: 'GET' });
}

export async function getUnreadNotificationCount(
  accessToken: string
): Promise<ApiResult<{ unreadCount: number }>> {
  return apiRequest('/api/notifications/unread-count', accessToken, { method: 'GET' });
}

export async function markNotificationRead(
  accessToken: string,
  notificationId: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest(`/api/notifications/${encodeURIComponent(notificationId)}/read`, accessToken, {
    method: 'POST',
  });
}

export async function markAllNotificationsRead(
  accessToken: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest('/api/notifications/read-all', accessToken, { method: 'POST' });
}

// ============================================================================
// Super Admin E-Duka Official Store Management
// ============================================================================

export interface OfficialStoreInput {
  name: string;
  description: string;
  phone?: string;
  email?: string;
  mtnMomoPhone?: string;
  mtnMomoCode?: string;
  airtelMoneyPhone?: string;
  airtelMoneyCode?: string;
  district: string;
  sector?: string;
  cell?: string;
  addressLine: string;
  category?: string;
  logoPath?: string | null;
  bannerPath?: string | null;
  latitude?: string | number | null;
  longitude?: string | number | null;
  openingHours?: {
    days?: string[];
    open?: string;
    close?: string;
    note?: string;
  };
  isOpen?: boolean;
  isVisible?: boolean;
  isActive?: boolean;
}

export interface OfficialProductInput {
  name: string;
  sku?: string;
  description: string;
  categoryId?: string | null;
  priceRwf: number;
  compareAtPriceRwf?: number | null;
  costPriceRwf?: number | null;
  specifications?: Record<string, string>;
  stockQuantity: number;
  lowStockThreshold?: number;
  isActive?: boolean;
  isArchived?: boolean;
  imagePath?: string;
}

export async function adminGetOfficialStore(
  accessToken: string
): Promise<
  ApiResult<{
    store: ShopRecord | null;
    stats: OfficialStoreStats;
    schemaFieldsReady: boolean;
    paymentFieldsReady?: boolean;
  }>
> {
  return apiRequest('/api/admin/official-store', accessToken, { method: 'GET' });
}

export async function adminCreateOfficialStore(
  accessToken: string,
  payload: OfficialStoreInput
): Promise<ApiResult<{ store: ShopRecord; schemaFieldsReady: boolean; paymentFieldsReady?: boolean }>> {
  return apiRequest('/api/admin/official-store', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateOfficialStore(
  accessToken: string,
  payload: Partial<OfficialStoreInput>
): Promise<ApiResult<{ store: ShopRecord; schemaFieldsReady: boolean; paymentFieldsReady?: boolean }>> {
  return apiRequest('/api/admin/official-store', accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function adminListOfficialProducts(
  accessToken: string,
  params?: {
    search?: string;
    categoryId?: string;
    stockState?: 'all' | 'in_stock' | 'low' | 'out';
    includeArchived?: boolean;
  }
): Promise<ApiResult<{ products: ProductRecord[] }>> {
  const query = new URLSearchParams();
  if (params?.search?.trim()) query.set('search', params.search.trim());
  if (params?.categoryId) query.set('categoryId', params.categoryId);
  if (params?.stockState && params.stockState !== 'all') query.set('stockState', params.stockState);
  if (params?.includeArchived) query.set('includeArchived', 'true');
  const qs = query.toString() ? `?${query.toString()}` : '';
  return apiRequest(`/api/admin/official-store/products${qs}`, accessToken, { method: 'GET' });
}

export async function adminCreateOfficialProduct(
  accessToken: string,
  payload: OfficialProductInput
): Promise<ApiResult<{ product: ProductRecord }>> {
  return apiRequest('/api/admin/official-store/products', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function adminUpdateOfficialProduct(
  accessToken: string,
  productId: string,
  payload: Partial<OfficialProductInput>
): Promise<ApiResult<{ product: ProductRecord }>> {
  return apiRequest(`/api/admin/official-store/products/${encodeURIComponent(productId)}`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function adminArchiveOfficialProduct(
  accessToken: string,
  productId: string,
  archived: boolean
): Promise<ApiResult<{ product: ProductRecord }>> {
  return apiRequest(
    `/api/admin/official-store/products/${encodeURIComponent(productId)}/archive`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ archived }),
    }
  );
}

export async function adminDeleteOfficialProductImage(
  accessToken: string,
  productId: string,
  imageId: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest(
    `/api/admin/official-store/products/${encodeURIComponent(productId)}/images/${encodeURIComponent(imageId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export async function adminDeleteOfficialProduct(
  accessToken: string,
  productId: string
): Promise<ApiResult<{ ok: boolean }>> {
  return apiRequest(`/api/admin/official-store/products/${encodeURIComponent(productId)}`, accessToken, {
    method: 'DELETE',
  });
}

