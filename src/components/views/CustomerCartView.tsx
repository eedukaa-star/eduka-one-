import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  clearCustomerCart,
  getCustomerCart,
  getDeliveryFeeZones,
  listCustomerAddresses,
  placeCustomerCheckout,
  removeCartItem,
  updateCartItemQty,
} from '../../lib/customerApi';
import { formatRWF } from '../../lib/format';
import type {
  CheckoutResult,
  CustomerAddressRecord,
  DeliveryFeeZone,
  SellerPaymentSnapshot,
  ShoppingCartState,
} from '../../types/customer';
import type { PaymentMethod } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; labelEn: string; labelRw: string; noteEn: string }> = [
  {
    value: 'manual_cash',
    labelEn: 'Cash on Delivery (COD)',
    labelRw: 'Kwishyura wakiriye (COD)',
    noteEn: 'Pay in cash when your order arrives. Status stays pending until collected.',
  },
  {
    value: 'mtn_momo',
    labelEn: 'MTN Mobile Money (MoMo)',
    labelRw: 'MTN Mobile Money (MoMo)',
    noteEn: 'Stays awaiting confirmation until verified by callback or authorized operator.',
  },
  {
    value: 'airtel_money',
    labelEn: 'Airtel Money',
    labelRw: 'Airtel Money',
    noteEn: 'Stays awaiting confirmation until verified by callback or authorized operator.',
  },
  {
    value: 'manual_bank',
    labelEn: 'Manual Bank Transfer',
    labelRw: 'Kohereza kuri banki',
    noteEn: 'Transfer using your payment reference. Verified manually before marking paid.',
  },
];

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `chk-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CustomerCartView() {
  const { authSession, userProfile, language, refreshCartCount, setActiveRoute, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [cart, setCart] = useState<ShoppingCartState | null>(null);
  const [addresses, setAddresses] = useState<CustomerAddressRecord[]>([]);
  const [zones, setZones] = useState<DeliveryFeeZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);
  const [clearDialogOpen, setClearDialogOpen] = useState(false);

  // Checkout state
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [manualDistrict, setManualDistrict] = useState('Gasabo');
  const [manualAddress, setManualAddress] = useState('');
  const [contactPhone, setContactPhone] = useState(userProfile?.phone ?? '');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mtn_momo');
  const [payerPhone, setPayerPhone] = useState(userProfile?.phone ?? '');
  const [orderNotes, setOrderNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState<string>(createIdempotencyKey);
  const [placingOrder, setPlacingOrder] = useState(false);

  // Order confirmation
  const [confirmation, setConfirmation] = useState<{
    checkout: CheckoutResult;
    instructions: string[];
    paymentSnapshots?: SellerPaymentSnapshot[];
  } | null>(null);

  const activeDistrict = useMemo(() => {
    if (selectedAddressId) {
      const addr = addresses.find((a) => a.id === selectedAddressId);
      if (addr?.district) return addr.district;
    }
    return manualDistrict;
  }, [addresses, manualDistrict, selectedAddressId]);

  const loadCart = useCallback(
    async (district?: string) => {
      if (!accessToken) return;
      setLoading(true);
      setError(null);
      const [cartRes, addrRes, zonesRes] = await Promise.all([
        getCustomerCart(accessToken, district),
        listCustomerAddresses(accessToken),
        getDeliveryFeeZones(),
      ]);
      if (cartRes.error) {
        setError(cartRes.error);
      } else {
        setCart(cartRes.data?.cart ?? null);
      }
      if (addrRes.data?.addresses) {
        setAddresses(addrRes.data.addresses);
        setSelectedAddressId((curr) => {
          if (curr && addrRes.data!.addresses.some((a) => a.id === curr)) return curr;
          const def = addrRes.data!.addresses.find((a) => a.is_default);
          return def?.id ?? addrRes.data!.addresses[0]?.id ?? '';
        });
      }
      if (zonesRes.data?.zones) {
        setZones(zonesRes.data.zones);
      }
      setLoading(false);
    },
    [accessToken]
  );

  useEffect(() => {
    void loadCart();
  }, [loadCart]);

  // Refresh delivery fee estimate when selected address district changes
  useEffect(() => {
    if (!accessToken || loading || !activeDistrict) return;
    void getCustomerCart(accessToken, activeDistrict).then((res) => {
      if (res.data?.cart) setCart(res.data.cart);
    });
  }, [accessToken, activeDistrict]);

  const handleQty = async (itemId: string, nextQty: number) => {
    if (!accessToken) return;
    setBusyItemId(itemId);
    setError(null);
    const res =
      nextQty <= 0
        ? await removeCartItem(accessToken, itemId)
        : await updateCartItemQty(accessToken, itemId, nextQty);
    setBusyItemId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setIdempotencyKey(createIdempotencyKey());
    await loadCart(activeDistrict);
    void refreshCartCount();
  };

  const handleClearCart = async () => {
    if (!accessToken) return;
    setClearDialogOpen(false);
    const res = await clearCustomerCart(accessToken);
    if (res.error) {
      setError(res.error);
      return;
    }
    setIdempotencyKey(createIdempotencyKey());
    await loadCart();
    void refreshCartCount();
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !cart || cart.items.length === 0) return;
    if (cart.hasIssues) {
      setError('Resolve out-of-stock or insufficient-stock items before checking out.');
      return;
    }
    if (!selectedAddressId && !manualAddress.trim()) {
      setError('Select a saved address or enter a delivery address.');
      return;
    }
    const phoneToUse = contactPhone.trim() || addresses.find((a) => a.id === selectedAddressId)?.phone || '';
    if (!phoneToUse) {
      setError('A contact phone number is required for delivery.');
      return;
    }

    setPlacingOrder(true);
    setError(null);
    const res = await placeCustomerCheckout(accessToken, {
      addressId: selectedAddressId || undefined,
      deliveryDistrict: selectedAddressId ? undefined : manualDistrict,
      deliveryAddress: selectedAddressId ? undefined : manualAddress.trim(),
      contactPhone: phoneToUse,
      paymentMethod,
      payerPhone: payerPhone.trim() || phoneToUse,
      notes: orderNotes.trim(),
      idempotencyKey,
    });
    setPlacingOrder(false);

    if (res.error || !res.data) {
      setError(res.error ?? 'Checkout failed.');
      return;
    }

    setConfirmation(res.data);
    setOrderNotes('');
    setIdempotencyKey(createIdempotencyKey());
    await loadCart();
    void refreshCartCount();
  };

  // ==================== CONFIRMATION SCREEN ====================
  if (confirmation) {
    const { checkout, instructions, paymentSnapshots } = confirmation;
    return (
      <div className="max-w-3xl space-y-6">
        <PageHeader
          title={language === 'rw' ? 'Itumiza ryawe ryakiriwe' : 'Order submitted'}
          description={`Checkout reference ${checkout.checkout_reference}`}
        />

        <Card className="space-y-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-[#0D6E52] dark:text-[#2CA580]" />
            <div className="space-y-1">
              <p className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {checkout.orders.length}{' '}
                {checkout.orders.length === 1 ? 'order created' : 'seller orders created'}
              </p>
              <p className="text-sm text-[#4B5563] dark:text-[#9CA3AF]">
                Payment status:{' '}
                <span className="font-semibold text-[#B45309] dark:text-[#FBBF24]">
                  {(checkout.payment_status ?? (checkout.payment_method === 'manual_cash' ? 'pending' : 'awaiting_confirmation')).replace(/_/g, ' ')}
                </span>{' '}
                · Total{' '}
                <span className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                  {formatRWF(checkout.total_rwf, language)}
                </span>
              </p>
            </div>
          </div>

          {paymentSnapshots && paymentSnapshots.length > 0 ? (
            <div className="space-y-3">
              {paymentSnapshots.map((snap, idx) => (
                <div
                  key={snap.orderId ?? `${snap.paymentReference}-${idx}`}
                  className="space-y-2.5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-4 text-xs dark:border-[#272A30] dark:bg-[#131416]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {snap.ownerType === 'official_store' && (
                          <BadgeCheck className="h-4 w-4 text-[#0D6E52] dark:text-[#2CA580]" />
                        )}
                        {snap.sellerName}
                        {snap.shopName && snap.shopName !== snap.sellerName
                          ? ` · ${snap.shopName}`
                          : ''}
                      </p>
                      <p className="mt-0.5 text-[#6B7280] dark:text-[#9CA3AF]">
                        Order <span className="font-mono">{snap.orderNumber ?? '—'}</span> · Ref{' '}
                        <span className="font-mono">{snap.paymentReference}</span> ·{' '}
                        <span className="font-medium capitalize text-[#B45309] dark:text-[#FBBF24]">
                          {(snap.paymentStatus ?? 'awaiting_confirmation').replace(/_/g, ' ')}
                        </span>
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {formatRWF(snap.amountRwf, language)}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-[#E5E7EB] bg-white p-3 sm:grid-cols-3 dark:border-[#272A30] dark:bg-[#181A1D]">
                    <div>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">Provider</p>
                      <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                        {snap.providerLabel}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">Payment phone</p>
                      <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                        {snap.paymentPhone || '—'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">Merchant / Pay code</p>
                      <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                        {snap.merchantCode || '—'}
                      </p>
                    </div>
                  </div>

                  {snap.warning ? (
                    <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[#92400E] dark:border-[#78350F] dark:bg-[#2A200D] dark:text-[#FCD34D]">
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <p>{snap.warning}</p>
                    </div>
                  ) : (
                    <ul className="list-disc space-y-1 pl-4 text-[#374151] dark:text-[#D1D5DB]">
                      {snap.steps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                These payment details are saved as an immutable snapshot with your order. Later
                seller profile edits will not alter them.
              </p>
            </div>
          ) : (
            <>
              <div className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB] dark:divide-[#272A30] dark:border-[#272A30]">
                {checkout.orders.map((ord) => (
                  <div
                    key={ord.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-mono font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {ord.order_number}
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                        {ord.owner_type === 'official_store' ? 'E-Duka Official Store' : 'Merchant'}
                        {ord.payment_reference ? ` · Ref ${ord.payment_reference}` : ''}
                      </p>
                    </div>
                    <span className="font-mono font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {formatRWF(ord.total_rwf, language)}
                    </span>
                  </div>
                ))}
              </div>

              {instructions.length > 0 && (
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-4 text-xs leading-relaxed text-[#374151] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#D1D5DB]">
                  <p className="mb-1.5 font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Payment instructions
                  </p>
                  <ul className="list-disc space-y-1 pl-4">
                    {instructions.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </div>
              )}
            </>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="primary" size="sm" onClick={() => setActiveRoute('my_orders')}>
              {t('nav.myOrders')}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setConfirmation(null);
                setActiveRoute('marketplace');
              }}
            >
              {t('nav.marketplace')}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('cust.cart.title')}
        description={t('cust.cart.desc')}
        actions={
          <div className="flex items-center gap-2">
            {cart && cart.items.length > 0 && (
              <Button variant="secondary" size="sm" onClick={() => setClearDialogOpen(true)}>
                <Trash2 className="h-3.5 w-3.5" />
                {t('cust.cart.clear')}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadCart(activeDistrict)}
              disabled={loading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <Card>
          <p className="py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t('common.loading')}
          </p>
        </Card>
      ) : !cart || cart.items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<ShoppingCart className="h-5 w-5" />}
            title={t('cust.cart.emptyTitle')}
            description={t('cust.cart.emptyDesc')}
            actionLabel={t('nav.marketplace')}
            onAction={() => setActiveRoute('marketplace')}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Seller-grouped cart items */}
          <div className="space-y-4 lg:col-span-7">
            {cart.sellerCount > 1 && (
              <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-4 py-3 text-xs text-[#4B5563] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#D1D5DB]">
                {t('cust.cart.multiSellerNote')}
              </div>
            )}

            {cart.groups.map((group) => (
              <Card key={group.sellerKey} padding="none">
                <div className="flex items-center justify-between gap-3 border-b border-[#E5E7EB] px-5 py-3 dark:border-[#272A30]">
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    {group.ownerType === 'official_store' && (
                      <BadgeCheck className="h-4 w-4 text-[#0D6E52] dark:text-[#2CA580]" />
                    )}
                    {group.sellerName}
                  </p>
                  <span className="text-xs text-[#6B7280] tabular-nums dark:text-[#9CA3AF]">
                    Delivery {formatRWF(group.deliveryFeeRwf, language)}
                  </span>
                </div>

                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {group.items.map((item) => (
                    <li key={item.id} className="flex gap-4 px-5 py-4">
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#131416]">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#9CA3AF]">
                            <Package className="h-5 w-5" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="truncate text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {item.name}
                        </p>
                        <p className="font-mono text-xs tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                          {formatRWF(item.unit_price_rwf, language)} each
                        </p>
                        {!item.is_available && (
                          <p className="text-xs font-medium text-[#B91C1C] dark:text-[#F87171]">
                            Unavailable — remove to continue
                          </p>
                        )}
                        {item.is_available && item.insufficient_stock && (
                          <p className="text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">
                            Only {item.stock_quantity} left in stock
                          </p>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                          <div className="inline-flex items-center rounded-lg border border-[#E5E7EB] bg-white dark:border-[#272A30] dark:bg-[#131416]">
                            <button
                              type="button"
                              disabled={busyItemId === item.id}
                              onClick={() => void handleQty(item.id, item.quantity - 1)}
                              aria-label="Decrease quantity"
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center text-[#374151] dark:text-[#D1D5DB]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-8 text-center font-mono text-xs tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              disabled={
                                busyItemId === item.id || item.quantity >= item.stock_quantity
                              }
                              onClick={() => void handleQty(item.id, item.quantity + 1)}
                              aria-label="Increase quantity"
                              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center text-[#374151] disabled:opacity-40 dark:text-[#D1D5DB]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="font-mono text-sm font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                              {formatRWF(item.line_total_rwf, language)}
                            </span>
                            <button
                              type="button"
                              disabled={busyItemId === item.id}
                              onClick={() => void handleQty(item.id, 0)}
                              aria-label="Remove item"
                              className="cursor-pointer text-[#6B7280] hover:text-[#B91C1C] dark:text-[#9CA3AF] dark:hover:text-[#F87171]"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>

                {/* Dynamic per-seller payment instructions preview */}
                {(() => {
                  const info = group.paymentInfo;
                  const sellerTotal = group.subtotalRwf + group.deliveryFeeRwf;
                  const isMtn = paymentMethod === 'mtn_momo';
                  const isAirtel = paymentMethod === 'airtel_money';
                  const providerPhone = isMtn
                    ? info?.mtnMomoPhone
                    : isAirtel
                      ? info?.airtelMoneyPhone
                      : null;
                  const providerCode = isMtn
                    ? info?.mtnMomoCode
                    : isAirtel
                      ? info?.airtelMoneyCode
                      : null;
                  const configured = isMtn
                    ? Boolean(info?.mtnConfigured)
                    : isAirtel
                      ? Boolean(info?.airtelConfigured)
                      : true;
                  const warning = isMtn
                    ? info?.mtnWarning ??
                      `${group.sellerName} has not configured MTN MoMo payment details yet. Do NOT send money to the shop hotline.`
                    : isAirtel
                      ? info?.airtelWarning ??
                        `${group.sellerName} has not configured Airtel Money payment details yet. Do NOT send money to the shop hotline.`
                      : null;

                  return (
                    <div className="border-t border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 text-xs dark:border-[#272A30] dark:bg-[#131416]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          Payment instructions · {info?.sellerName ?? group.sellerName}
                          {info?.shopName && info.shopName !== info.sellerName
                            ? ` (${info.shopName})`
                            : ''}
                        </p>
                        <span className="font-mono font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                          Seller total: {formatRWF(sellerTotal, language)}
                        </span>
                      </div>

                      {!isMtn && !isAirtel ? (
                        <p className="mt-1.5 text-[#4B5563] dark:text-[#9CA3AF]">
                          {paymentMethod === 'manual_bank'
                            ? `Transfer ${formatRWF(sellerTotal, language)} using the payment reference shown after checkout.`
                            : `Prepare ${formatRWF(sellerTotal, language)} in cash when the E-Duka Delivery rider arrives.`}
                        </p>
                      ) : !configured ? (
                        <div className="mt-2 flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[#92400E] dark:border-[#78350F] dark:bg-[#2A200D] dark:text-[#FCD34D]">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span>{warning}</span>
                        </div>
                      ) : (
                        <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-[#E5E7EB] bg-white p-2.5 sm:grid-cols-3 dark:border-[#272A30] dark:bg-[#181A1D]">
                          <div>
                            <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">Provider</p>
                            <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                              {isMtn ? 'MTN MoMo' : 'Airtel Money'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                              Payment phone
                            </p>
                            <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                              {providerPhone || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                              Merchant / Pay code
                            </p>
                            <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                              {providerCode || '—'}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </Card>
            ))}
          </div>

          {/* Checkout Form & Summary */}
          <form onSubmit={handleCheckout} className="space-y-4 lg:col-span-5">
            <Card className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Delivery details
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveRoute('my_addresses')}
                  className="cursor-pointer text-xs font-medium text-[#0D6E52] hover:underline dark:text-[#2CA580]"
                >
                  Manage addresses
                </button>
              </div>

              {addresses.length > 0 && (
                <div className="space-y-2">
                  {addresses.map((addr) => (
                    <label
                      key={addr.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs ${
                        selectedAddressId === addr.id
                          ? 'border-[#0D6E52] bg-[#F0FDF4]/60 dark:border-[#2CA580] dark:bg-[#0F2A22]/50'
                          : 'border-[#E5E7EB] dark:border-[#272A30]'
                      }`}
                    >
                      <input
                        type="radio"
                        name="deliveryAddress"
                        checked={selectedAddressId === addr.id}
                        onChange={() => setSelectedAddressId(addr.id)}
                        className="mt-0.5 accent-[#0D6E52]"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                          {addr.label} · {addr.recipient_name}
                          {addr.is_default ? ' (Default)' : ''}
                        </p>
                        <p className="text-[#6B7280] dark:text-[#9CA3AF]">
                          <MapPin className="mr-1 inline h-3 w-3" />
                          {addr.district}, {addr.sector} {addr.street_landmark}
                        </p>
                        <p className="text-[#6B7280] dark:text-[#8B929E]">{addr.phone}</p>
                      </div>
                    </label>
                  ))}
                  <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-[#4B5563] dark:text-[#9CA3AF]">
                    <input
                      type="radio"
                      name="deliveryAddress"
                      checked={!selectedAddressId}
                      onChange={() => setSelectedAddressId('')}
                      className="accent-[#0D6E52]"
                    />
                    Use another delivery address
                  </label>
                </div>
              )}

              {!selectedAddressId && (
                <div className="space-y-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      District
                    </label>
                    <select
                      value={manualDistrict}
                      onChange={(e) => setManualDistrict(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                    >
                      {zones.length > 0 ? (
                        zones
                          .filter((z) => z.district !== 'Default')
                          .map((z) => (
                            <option key={z.district} value={z.district}>
                              {z.district} ({formatRWF(z.base_fee_rwf, language)})
                            </option>
                          ))
                      ) : (
                        <>
                          <option value="Gasabo">Gasabo</option>
                          <option value="Kicukiro">Kicukiro</option>
                          <option value="Nyarugenge">Nyarugenge</option>
                          <option value="Musanze">Musanze</option>
                          <option value="Huye">Huye</option>
                          <option value="Rubavu">Rubavu</option>
                        </>
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Street, sector, or landmark
                    </label>
                    <input
                      type="text"
                      value={manualAddress}
                      onChange={(e) => setManualAddress(e.target.value)}
                      required={!selectedAddressId}
                      placeholder="e.g. Kimironko, KG 11 Ave, near market"
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                  Contact phone
                </label>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+250 78..."
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                />
              </div>

              <div className="space-y-2 border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
                <h3 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Payment method
                </h3>
                {PAYMENT_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-xs ${
                      paymentMethod === opt.value
                        ? 'border-[#0D6E52] bg-[#F0FDF4]/60 dark:border-[#2CA580] dark:bg-[#0F2A22]/50'
                        : 'border-[#E5E7EB] dark:border-[#272A30]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      checked={paymentMethod === opt.value}
                      onChange={() => setPaymentMethod(opt.value)}
                      className="mt-0.5 accent-[#0D6E52]"
                    />
                    <div>
                      <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {language === 'rw' ? opt.labelRw : opt.labelEn}
                      </p>
                      <p className="mt-0.5 text-[#6B7280] dark:text-[#9CA3AF]">{opt.noteEn}</p>
                    </div>
                  </label>
                ))}

                {(paymentMethod === 'mtn_momo' || paymentMethod === 'airtel_money') && (
                  <div className="pt-1">
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Mobile Money number
                    </label>
                    <input
                      type="tel"
                      value={payerPhone}
                      onChange={(e) => setPayerPhone(e.target.value)}
                      placeholder="+250 78..."
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                  Order notes (optional)
                </label>
                <textarea
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  rows={2}
                  maxLength={400}
                  className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                />
              </div>

              <dl className="space-y-2 border-t border-[#E5E7EB] pt-4 text-sm dark:border-[#272A30]">
                <div className="flex justify-between">
                  <dt className="text-[#6B7280] dark:text-[#9CA3AF]">{t('cust.cart.subtotal')}</dt>
                  <dd className="font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                    {formatRWF(cart.subtotalRwf, language)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#6B7280] dark:text-[#9CA3AF]">
                    {t('cust.cart.deliveryFee')} ({activeDistrict})
                  </dt>
                  <dd className="font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                    {formatRWF(cart.deliveryFeeRwf, language)}
                  </dd>
                </div>
                <div className="flex justify-between border-t border-[#E5E7EB] pt-2 font-semibold dark:border-[#272A30]">
                  <dt className="text-[#111827] dark:text-[#F3F4F6]">{t('cust.cart.total')}</dt>
                  <dd className="font-mono tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                    {formatRWF(cart.totalRwf, language)}
                  </dd>
                </div>
              </dl>

              <p className="text-[11px] leading-relaxed text-[#6B7280] dark:text-[#8B929E]">
                {t('cust.cart.paymentNote')} Final totals are calculated and verified on the server.
              </p>

              <Button
                type="submit"
                variant="primary"
                disabled={placingOrder || cart.hasIssues}
                className="w-full"
              >
                {placingOrder ? t('common.saving') : t('cust.cart.placeOrder')}
              </Button>
            </Card>
          </form>
        </div>
      )}

      <Dialog
        open={clearDialogOpen}
        onClose={() => setClearDialogOpen(false)}
        title={t('cust.cart.clear')}
        description="Remove all items from your shopping cart?"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setClearDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => void handleClearCart()}>
              {t('cust.cart.clear')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#4B5563] dark:text-[#9CA3AF]">
          This clears all items across both Official Store and merchants.
        </p>
      </Dialog>
    </div>
  );
}
