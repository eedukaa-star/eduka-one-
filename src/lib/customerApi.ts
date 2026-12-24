import type { ApiResult } from './api';
import type { PaymentMethod } from '../types/domain';
import type {
  CheckoutResult,
  CustomerAddressRecord,
  CustomerDebtViewRecord,
  CustomerDeliveryRecord,
  CustomerOrderRecord,
  CustomerPaymentRecord,
  CustomerProfileRecord,
  CustomerSummary,
  DeliveryFeeZone,
  MarketplaceCategory,
  MarketplaceProduct,
  MarketplaceShop,
  NotificationPreferencesRecord,
  ProductReviewRecord,
  SellerPaymentSnapshot,
  ShoppingCartState,
  SupportRequestRecord,
} from '../types/customer';

async function request<T>(
  path: string,
  accessToken?: string,
  options: RequestInit = {}
): Promise<ApiResult<T>> {
  try {
    const headers: Record<string, string> = {
      ...(options.headers as Record<string, string> | undefined),
    };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(path, { ...options, headers });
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
        typeof errObj === 'object' && typeof errObj?.code === 'string' ? errObj.code : null;
      return { data: null, error: message, code, status: res.status };
    }
    return { data: json as T, error: null, code: null, status: res.status };
  } catch (err) {
    return {
      data: null,
      error: err instanceof Error ? err.message : 'Network error.',
      code: 'NETWORK_ERROR',
      status: 0,
    };
  }
}

// --- Public Marketplace ---
export function getMarketplaceHome() {
  return request<{
    categories: MarketplaceCategory[];
    featuredProducts: MarketplaceProduct[];
    popularProducts: MarketplaceProduct[];
    recentProducts: MarketplaceProduct[];
    officialProducts: MarketplaceProduct[];
    officialStore?: MarketplaceShop | null;
    shops: MarketplaceShop[];
    totalProducts: number;
  }>('/api/marketplace/home');
}

export function getMarketplaceProducts(params?: {
  q?: string;
  categoryId?: string;
  ownerType?: 'official_store' | 'merchant' | '';
  shopId?: string;
  minPrice?: string;
  maxPrice?: string;
  inStock?: boolean;
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'popular';
}) {
  const query = new URLSearchParams();
  if (params?.q) query.set('q', params.q);
  if (params?.categoryId) query.set('categoryId', params.categoryId);
  if (params?.ownerType) query.set('ownerType', params.ownerType);
  if (params?.shopId) query.set('shopId', params.shopId);
  if (params?.minPrice) query.set('minPrice', params.minPrice);
  if (params?.maxPrice) query.set('maxPrice', params.maxPrice);
  if (params?.inStock) query.set('inStock', 'true');
  if (params?.sort) query.set('sort', params.sort);
  const qs = query.toString() ? `?${query.toString()}` : '';
  return request<{ products: MarketplaceProduct[]; total: number }>(`/api/marketplace/products${qs}`);
}

export function getMarketplaceProductDetail(productId: string) {
  return request<{
    product: MarketplaceProduct;
    shop: MarketplaceShop | null;
    merchant: {
      id: string;
      business_name: string;
      business_description: string;
      business_category: string;
      district: string;
      logo_url: string | null;
    } | null;
    reviews: ProductReviewRecord[];
    relatedProducts: MarketplaceProduct[];
  }>(`/api/marketplace/products/${encodeURIComponent(productId)}`);
}

export function getMarketplaceShops(q?: string) {
  const qs = q ? `?q=${encodeURIComponent(q)}` : '';
  return request<{ shops: MarketplaceShop[] }>(`/api/marketplace/shops${qs}`);
}

export function getMarketplaceShopDetail(shopId: string) {
  return request<{
    shop: MarketplaceShop;
    merchant: { id: string; business_name: string; business_description: string; district: string; logo_url: string | null } | null;
    products: MarketplaceProduct[];
  }>(`/api/marketplace/shops/${encodeURIComponent(shopId)}`);
}

export function getDeliveryFeeZones() {
  return request<{ zones: DeliveryFeeZone[]; schemaPending?: boolean }>('/api/marketplace/delivery-zones');
}

// --- Customer Summary & Profile ---
export function getCustomerSummary(accessToken: string) {
  return request<{ summary: CustomerSummary }>('/api/customer/summary', accessToken);
}

export function getCustomerProfile(accessToken: string) {
  return request<{ profile: CustomerProfileRecord | null }>('/api/customer/profile', accessToken);
}

export function updateCustomerProfile(
  accessToken: string,
  payload: { fullName?: string; phone?: string; preferredLanguage?: 'en' | 'rw'; avatarUrl?: string | null }
) {
  return request<{ profile: CustomerProfileRecord }>('/api/customer/profile', accessToken, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// --- Addresses ---
export function listCustomerAddresses(accessToken: string) {
  return request<{ addresses: CustomerAddressRecord[] }>('/api/customer/addresses', accessToken);
}

export function createCustomerAddress(
  accessToken: string,
  payload: {
    label: string;
    recipientName: string;
    phone: string;
    province: string;
    district: string;
    sector?: string;
    cell?: string;
    village?: string;
    streetLandmark?: string;
    directions?: string;
    isDefault?: boolean;
  }
) {
  return request<{ address: CustomerAddressRecord }>('/api/customer/addresses', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateCustomerAddress(
  accessToken: string,
  id: string,
  payload: Partial<{
    label: string;
    recipientName: string;
    phone: string;
    province: string;
    district: string;
    sector: string;
    cell: string;
    village: string;
    streetLandmark: string;
    directions: string;
    isDefault: boolean;
  }>
) {
  return request<{ address: CustomerAddressRecord }>(
    `/api/customer/addresses/${encodeURIComponent(id)}`,
    accessToken,
    { method: 'PATCH', body: JSON.stringify(payload) }
  );
}

export function setDefaultCustomerAddress(accessToken: string, id: string) {
  return request<{ address: CustomerAddressRecord }>(
    `/api/customer/addresses/${encodeURIComponent(id)}/default`,
    accessToken,
    { method: 'POST' }
  );
}

export function deleteCustomerAddress(accessToken: string, id: string) {
  return request<{ ok: boolean }>(`/api/customer/addresses/${encodeURIComponent(id)}`, accessToken, {
    method: 'DELETE',
  });
}

// --- Cart ---
export function getCustomerCart(accessToken: string, district?: string) {
  const qs = district ? `?district=${encodeURIComponent(district)}` : '';
  return request<{ cart: ShoppingCartState }>(`/api/customer/cart${qs}`, accessToken);
}

export function addCartItem(accessToken: string, productId: string, quantity = 1) {
  return request<{ item: { id: string; product_id: string; quantity: number } }>(
    '/api/customer/cart/items',
    accessToken,
    { method: 'POST', body: JSON.stringify({ productId, quantity }) }
  );
}

export function updateCartItemQty(accessToken: string, itemId: string, quantity: number) {
  return request<{ item: { id: string; product_id: string; quantity: number } }>(
    `/api/customer/cart/items/${encodeURIComponent(itemId)}`,
    accessToken,
    { method: 'PATCH', body: JSON.stringify({ quantity }) }
  );
}

export function removeCartItem(accessToken: string, itemId: string) {
  return request<{ ok: boolean }>(`/api/customer/cart/items/${encodeURIComponent(itemId)}`, accessToken, {
    method: 'DELETE',
  });
}

export function clearCustomerCart(accessToken: string) {
  return request<{ ok: boolean }>('/api/customer/cart', accessToken, { method: 'DELETE' });
}

// --- Checkout & Orders ---
export function placeCustomerCheckout(
  accessToken: string,
  payload: {
    addressId?: string;
    deliveryDistrict?: string;
    deliveryAddress?: string;
    contactPhone?: string;
    paymentMethod: PaymentMethod;
    payerPhone?: string;
    notes?: string;
    idempotencyKey: string;
  }
) {
  return request<{
    checkout: CheckoutResult;
    instructions: string[];
    paymentSnapshots?: SellerPaymentSnapshot[];
  }>(
    '/api/customer/checkout',
    accessToken,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

export function listCustomerOrders(accessToken: string, status?: string) {
  const qs = status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : '';
  return request<{ orders: CustomerOrderRecord[] }>(`/api/customer/orders${qs}`, accessToken);
}

export function getCustomerOrderDetail(accessToken: string, orderId: string) {
  return request<{
    order: CustomerOrderRecord;
    merchant: { id: string; business_name: string; phone: string | null; district: string } | null;
    items: Array<{
      id: string;
      product_id: string | null;
      product_name_snapshot: string;
      unit_price_rwf: number;
      quantity: number;
      line_total_rwf: number;
    }>;
    payments: CustomerPaymentRecord[];
    delivery: CustomerDeliveryRecord | null;
  }>(`/api/customer/orders/${encodeURIComponent(orderId)}`, accessToken);
}

export function cancelCustomerOrder(accessToken: string, orderId: string, reason: string) {
  return request<{ result: { order_id: string; status: string } }>(
    `/api/customer/orders/${encodeURIComponent(orderId)}/cancel`,
    accessToken,
    { method: 'POST', body: JSON.stringify({ reason }) }
  );
}

// --- Deliveries ---
export function listCustomerDeliveries(accessToken: string) {
  return request<{ deliveries: CustomerDeliveryRecord[] }>('/api/customer/deliveries', accessToken);
}

export function confirmCustomerDelivery(accessToken: string, deliveryId: string) {
  return request<{ delivery: CustomerDeliveryRecord }>(
    `/api/customer/deliveries/${encodeURIComponent(deliveryId)}/confirm`,
    accessToken,
    { method: 'POST' }
  );
}

// --- Payments & Debts ---
export function listCustomerPayments(accessToken: string) {
  return request<{ payments: CustomerPaymentRecord[] }>('/api/customer/payments', accessToken);
}

export function listCustomerDebts(accessToken: string) {
  return request<{ debts: CustomerDebtViewRecord[]; totalOutstandingRwf: number }>(
    '/api/customer/debts',
    accessToken
  );
}

export function submitCustomerDebtPayment(
  accessToken: string,
  debtId: string,
  payload: { amountRwf: number; method: PaymentMethod; payerPhone?: string; reference?: string; notes?: string }
) {
  return request<{
    payment: { payment_reference: string; status: string; outstanding_balance_rwf: number };
    instructions: string;
  }>(`/api/customer/debts/${encodeURIComponent(debtId)}/pay`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

// --- Favorites & Reviews ---
export function listCustomerFavorites(accessToken: string) {
  return request<{
    favoriteProductIds: string[];
    favoriteShopIds: string[];
    products: Array<{
      id: string;
      owner_type: 'official_store' | 'merchant';
      name: string;
      price_rwf: number;
      compare_at_price_rwf: number | null;
      stock_quantity: number;
      is_active: boolean;
      primary_image_url: string | null;
    }>;
    shops: MarketplaceShop[];
  }>('/api/customer/favorites', accessToken);
}

export function addFavoriteProduct(accessToken: string, productId: string) {
  return request<{ ok: boolean }>(
    `/api/customer/favorites/products/${encodeURIComponent(productId)}`,
    accessToken,
    { method: 'POST' }
  );
}

export function removeFavoriteProduct(accessToken: string, productId: string) {
  return request<{ ok: boolean }>(
    `/api/customer/favorites/products/${encodeURIComponent(productId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export function addFavoriteShop(accessToken: string, shopId: string) {
  return request<{ ok: boolean }>(
    `/api/customer/favorites/shops/${encodeURIComponent(shopId)}`,
    accessToken,
    { method: 'POST' }
  );
}

export function removeFavoriteShop(accessToken: string, shopId: string) {
  return request<{ ok: boolean }>(
    `/api/customer/favorites/shops/${encodeURIComponent(shopId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

export function submitProductReview(
  accessToken: string,
  productId: string,
  payload: { rating: number; title?: string; comment: string }
) {
  return request<{ review: ProductReviewRecord }>(
    `/api/customer/products/${encodeURIComponent(productId)}/reviews`,
    accessToken,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

export function deleteProductReview(accessToken: string, reviewId: string) {
  return request<{ ok: boolean }>(`/api/customer/reviews/${encodeURIComponent(reviewId)}`, accessToken, {
    method: 'DELETE',
  });
}

export function reportProductReview(
  accessToken: string,
  reviewId: string,
  payload: { reason: 'spam' | 'harassment' | 'misleading' | 'inappropriate' | 'other'; details?: string }
) {
  return request<{ report: { id: string } }>(
    `/api/customer/reviews/${encodeURIComponent(reviewId)}/report`,
    accessToken,
    { method: 'POST', body: JSON.stringify(payload) }
  );
}

// --- Notification Preferences ---
export function getNotificationPreferences(accessToken: string) {
  return request<{ preferences: NotificationPreferencesRecord }>(
    '/api/customer/notification-preferences',
    accessToken
  );
}

export function updateNotificationPreferences(
  accessToken: string,
  payload: {
    notifyOrders: boolean;
    notifyPayments: boolean;
    notifyDeliveries: boolean;
    notifyDebts: boolean;
    notifyPromotions: boolean;
  }
) {
  return request<{ preferences: NotificationPreferencesRecord }>(
    '/api/customer/notification-preferences',
    accessToken,
    { method: 'PATCH', body: JSON.stringify(payload) }
  );
}

// --- Customer Support ---
export function listSupportRequests(accessToken: string) {
  return request<{ requests: SupportRequestRecord[] }>('/api/customer/support', accessToken);
}

export function createSupportRequest(
  accessToken: string,
  payload: {
    category: 'general' | 'order_complaint' | 'payment' | 'delivery' | 'account' | 'merchant_report';
    subject: string;
    message: string;
    orderId?: string;
  }
) {
  return request<{ request: SupportRequestRecord }>('/api/customer/support', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
