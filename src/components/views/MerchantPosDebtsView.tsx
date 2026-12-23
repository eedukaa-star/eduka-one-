import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Minus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  createDebt,
  createPosSale,
  getDebtDetail,
  listDebts,
  listPosSales,
  listProducts,
  listShops,
  recordDebtPayment,
  type PosSaleResponse,
} from '../../lib/api';
import { formatDate, formatRWF } from '../../lib/format';
import type {
  CustomerDebtRecord,
  DebtPaymentRecord,
  MerchantCustomerRecord,
  OrderRecord,
  PaymentMethod,
  ProductRecord,
  ShopRecord,
} from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

const INPUT_CLASS =
  'h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]';

function makeIdempotencyKey(): string {
  return `pos-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function MerchantPosDebtsView() {
  const { authSession, activeRole, activeMerchantId, hasMerchantPermission, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isAdmin = activeRole === 'super_admin';
  const canSell = isAdmin || hasMerchantPermission('orders:write');
  const canDebtWrite = isAdmin || hasMerchantPermission('debts:write');

  const [tab, setTab] = useState<'pos' | 'debts' | 'history'>('pos');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [products, setProducts] = useState<ProductRecord[]>([]);
  const [salesHistory, setSalesHistory] = useState<OrderRecord[]>([]);
  const [debts, setDebts] = useState<CustomerDebtRecord[]>([]);
  const [debtFilter, setDebtFilter] = useState<'all' | 'unpaid' | 'partial' | 'overdue' | 'settled'>('all');
  const [debtSearch, setDebtSearch] = useState('');

  // POS cart state
  const [selectedShopId, setSelectedShopId] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [cart, setCart] = useState<Array<{ product: ProductRecord; qty: number }>>([]);
  const [discountRwf, setDiscountRwf] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('manual_cash');
  const [payerPhone, setPayerPhone] = useState('');
  const [providerRef, setProviderRef] = useState('');
  const [createDebtFlag, setCreateDebtFlag] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [paidNowRwf, setPaidNowRwf] = useState('0');
  const [debtDueDate, setDebtDueDate] = useState('');
  const [notes, setNotes] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(makeIdempotencyKey);
  const [submittingSale, setSubmittingSale] = useState(false);
  const [saleReceipt, setSaleReceipt] = useState<PosSaleResponse | null>(null);

  // Add standalone debt dialog
  const [debtDialogOpen, setDebtDialogOpen] = useState(false);
  const [newDebtName, setNewDebtName] = useState('');
  const [newDebtPhone, setNewDebtPhone] = useState('');
  const [newDebtTotal, setNewDebtTotal] = useState('');
  const [newDebtPaid, setNewDebtPaid] = useState('0');
  const [newDebtDue, setNewDebtDue] = useState('');
  const [newDebtNotes, setNewDebtNotes] = useState('');
  const [debtSaving, setDebtSaving] = useState(false);
  const [debtFormError, setDebtFormError] = useState<string | null>(null);

  // Record debt payment dialog
  const [payTarget, setPayTarget] = useState<CustomerDebtRecord | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('manual_cash');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [paySaving, setPaySaving] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  // Debt statement dialog
  const [statement, setStatement] = useState<{
    debt: CustomerDebtRecord;
    customer: MerchantCustomerRecord | null;
    payments: DebtPaymentRecord[];
  } | null>(null);

  const loadAll = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const mId = isAdmin ? undefined : activeMerchantId;
    const [shopRes, prodRes, salesRes, debtRes] = await Promise.all([
      listShops(accessToken, mId),
      listProducts(accessToken, { merchantId: mId, stockState: 'all' }),
      listPosSales(accessToken, mId),
      listDebts(accessToken, { merchantId: mId, status: debtFilter, search: debtSearch }),
    ]);

    const loadedShops = shopRes.data?.shops ?? [];
    setShops(loadedShops);
    setSelectedShopId((curr) =>
      curr && loadedShops.some((s) => s.id === curr) ? curr : loadedShops[0]?.id ?? ''
    );
    setProducts((prodRes.data?.products ?? []).filter((p) => p.is_active && !p.is_archived));
    setSalesHistory(salesRes.data?.sales ?? []);
    if (debtRes.error) {
      setError(debtRes.error);
      setDebts([]);
    } else {
      setDebts(debtRes.data?.debts ?? []);
    }
    setLoading(false);
  }, [accessToken, activeMerchantId, isAdmin, debtFilter, debtSearch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products
      .filter((p) => !selectedShopId || p.shop_id === selectedShopId)
      .filter((p) => !q || `${p.name} ${p.sku}`.toLowerCase().includes(q));
  }, [products, selectedShopId, prodSearch]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.price_rwf * item.qty, 0),
    [cart]
  );
  const discountNum = Math.max(0, Number(discountRwf) || 0);
  const grandTotal = Math.max(subtotal - discountNum, 0);

  const addToCart = (product: ProductRecord) => {
    setError(null);
    setCart((prev) => {
      const idx = prev.findIndex((i) => i.product.id === product.id);
      if (idx >= 0) {
        const nextQty = prev[idx].qty + 1;
        if (nextQty > product.stock_quantity) {
          setError(`Only ${product.stock_quantity} left in stock for "${product.name}".`);
          return prev;
        }
        return prev.map((i, k) => (k === idx ? { ...i, qty: nextQty } : i));
      }
      if (product.stock_quantity <= 0) {
        setError(`"${product.name}" is out of stock.`);
        return prev;
      }
      return [...prev, { product, qty: 1 }];
    });
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== productId) return i;
          const next = i.qty + delta;
          if (next <= 0) return null;
          if (next > i.product.stock_quantity) return i;
          return { ...i, qty: next };
        })
        .filter((i): i is { product: ProductRecord; qty: number } => i !== null)
    );
  };

  const handleCheckout = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !selectedShopId) {
      setError('Select a shop first.');
      return;
    }
    if (cart.length === 0) {
      setError('Add at least one product to record a sale.');
      return;
    }
    if (discountNum > subtotal) {
      setError('Discount cannot exceed subtotal.');
      return;
    }
    if (createDebtFlag && !customerName.trim()) {
      setError('Customer name is required for a credit / Adeniwe sale.');
      return;
    }

    setSubmittingSale(true);
    setError(null);
    const res = await createPosSale(accessToken, {
      merchantId: isAdmin ? undefined : activeMerchantId,
      shopId: selectedShopId,
      items: cart.map((i) => ({ productId: i.product.id, quantity: i.qty })),
      paymentMethod,
      discountRwf: discountNum,
      idempotencyKey,
      customerName: customerName.trim() || undefined,
      customerPhone: customerPhone.trim() || undefined,
      createDebt: createDebtFlag,
      paidNowRwf: createDebtFlag ? Number(paidNowRwf) || 0 : undefined,
      debtDueDate: createDebtFlag && debtDueDate ? debtDueDate : undefined,
      payerPhone: payerPhone.trim() || undefined,
      providerRef: providerRef.trim() || undefined,
      notes: notes.trim() || undefined,
    });
    setSubmittingSale(false);

    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to record POS sale.');
      return;
    }

    setSaleReceipt(res.data);
    setCart([]);
    setDiscountRwf('0');
    setPaidNowRwf('0');
    setCreateDebtFlag(false);
    setCustomerName('');
    setCustomerPhone('');
    setPayerPhone('');
    setProviderRef('');
    setNotes('');
    setIdempotencyKey(makeIdempotencyKey());
    await loadAll();
  };

  const handleCreateDebt = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setDebtSaving(true);
    setDebtFormError(null);
    const res = await createDebt(accessToken, {
      merchantId: isAdmin ? undefined : activeMerchantId,
      customerName: newDebtName.trim(),
      customerPhone: newDebtPhone.trim() || undefined,
      totalAmountRwf: Number(newDebtTotal),
      paidAmountRwf: Number(newDebtPaid) || 0,
      dueDate: newDebtDue || undefined,
      notes: newDebtNotes.trim() || undefined,
    });
    setDebtSaving(false);
    if (res.error) {
      setDebtFormError(res.error);
      return;
    }
    setDebtDialogOpen(false);
    setNewDebtName('');
    setNewDebtPhone('');
    setNewDebtTotal('');
    setNewDebtPaid('0');
    setNewDebtDue('');
    setNewDebtNotes('');
    await loadAll();
  };

  const handleDebtPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payTarget || !accessToken) return;
    setPaySaving(true);
    setPayError(null);
    const res = await recordDebtPayment(accessToken, payTarget.id, {
      amountRwf: Number(payAmount),
      method: payMethod,
      referenceCode: payRef.trim() || undefined,
      notes: payNotes.trim() || undefined,
    });
    setPaySaving(false);
    if (res.error) {
      setPayError(res.error);
      return;
    }
    setPayTarget(null);
    setPayAmount('');
    setPayRef('');
    setPayNotes('');
    await loadAll();
  };

  const openStatement = async (debtId: string) => {
    if (!accessToken) return;
    const res = await getDebtDetail(accessToken, debtId);
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to load statement.');
      return;
    }
    setStatement(res.data);
  };

  const debtColumns: DataTableColumn<CustomerDebtRecord>[] = useMemo(
    () => [
      {
        key: 'ref',
        header: 'Ref',
        render: (row) => (
          <div>
            <p className="font-mono text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
              {row.reference_code}
            </p>
            <p className="text-[11px] text-[#6B7280]">{formatDate(row.created_at, language)}</p>
          </div>
        ),
      },
      {
        key: 'customer',
        header: t('orders.colCustomer'),
        render: (row) => (
          <div className="text-xs">
            <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
              {row.customer?.full_name || '—'}
            </p>
            <p className="text-[#6B7280]">{row.customer?.phone || '—'}</p>
          </div>
        ),
      },
      {
        key: 'total',
        header: 'Total (RWF)',
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs tabular-nums">{formatRWF(row.total_amount_rwf, language)}</span>
        ),
      },
      {
        key: 'balance',
        header: t('pos.balance'),
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs font-semibold tabular-nums text-[#DC2626] dark:text-[#F87171]">
            {formatRWF(row.outstanding_balance_rwf, language)}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('orders.colStatus'),
        render: (row) => (
          <span
            className={`text-xs font-medium ${
              row.status === 'settled'
                ? 'text-[#16A34A] dark:text-[#4ADE80]'
                : row.is_overdue
                  ? 'text-[#DC2626] dark:text-[#F87171]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
            }`}
          >
            {row.is_overdue ? t('pos.overdue') : t(`pos.${row.status}`)}
          </span>
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        render: (row) => (
          <div className="inline-flex gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => void openStatement(row.id)}>
              {t('pos.statement')}
            </Button>
            {canDebtWrite && row.status !== 'settled' && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setPayTarget(row);
                  setPayAmount(String(row.outstanding_balance_rwf));
                  setPayMethod('manual_cash');
                  setPayError(null);
                }}
              >
                {t('pos.recordPayment')}
              </Button>
            )}
          </div>
        ),
      },
    ],
    [canDebtWrite, language, t]
  );

  const historyColumns: DataTableColumn<OrderRecord>[] = useMemo(
    () => [
      {
        key: 'num',
        header: t('orders.colOrder'),
        render: (row) => (
          <span className="font-mono text-xs font-medium">{row.order_number}</span>
        ),
      },
      {
        key: 'date',
        header: 'Date',
        render: (row) => <span className="text-xs text-[#6B7280]">{formatDate(row.created_at, language)}</span>,
      },
      {
        key: 'status',
        header: t('orders.colStatus'),
        render: (row) => <span className="text-xs">{row.status.replace(/_/g, ' ')}</span>,
      },
      {
        key: 'total',
        header: t('pos.total'),
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs font-medium tabular-nums">
            {formatRWF(row.total_rwf, language)}
          </span>
        ),
      },
    ],
    [language, t]
  );

  const isMomo = paymentMethod === 'mtn_momo' || paymentMethod === 'airtel_money';

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('pos.title')}
        description={t('pos.desc')}
        actions={
          <div className="flex items-center gap-2">
            {tab === 'debts' && canDebtWrite && (
              <Button variant="primary" size="sm" onClick={() => setDebtDialogOpen(true)}>
                <Plus className="h-4 w-4" />
                {t('pos.addDebt')}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => void loadAll()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      <FilterTabs
        ariaLabel="POS & Debts sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pos', label: t('pos.tabPos') },
          { value: 'debts', label: t('pos.tabDebts') },
          { value: 'history', label: t('pos.tabHistory') },
        ]}
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {tab === 'pos' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select
                value={selectedShopId}
                onChange={(e) => {
                  setSelectedShopId(e.target.value);
                  setCart([]);
                }}
                className={INPUT_CLASS}
              >
                {shops.length === 0 && <option value="">No shops available</option>}
                {shops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <input
                placeholder={t('products.search')}
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {filteredProducts.length === 0 ? (
                <Card className="sm:col-span-2">
                  <p className="text-center text-sm text-[#6B7280]">{t('products.emptyTitle')}</p>
                </Card>
              ) : (
                filteredProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    disabled={p.stock_quantity <= 0 || !canSell}
                    onClick={() => addToCart(p)}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 text-left transition-colors hover:border-[#0D6E52] disabled:cursor-not-allowed disabled:opacity-50 dark:border-[#272A30] dark:bg-[#181A1D] dark:hover:border-[#2CA580]"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                        {p.name}
                      </p>
                      <p className="font-mono text-[11px] text-[#6B7280]">
                        {p.sku} · Stock: {p.stock_quantity}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                      {formatRWF(p.price_rwf, language)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <Card className="lg:col-span-5">
            <form onSubmit={(e) => void handleCheckout(e)} className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-[#272A30]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('pos.cartTitle')}
                </h2>
                <span className="font-mono text-xs text-[#6B7280]">{cart.length} items</span>
              </div>

              {cart.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#6B7280]">{t('pos.emptyCart')}</p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {cart.map((item) => (
                    <li key={item.product.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {item.product.name}
                        </p>
                        <p className="font-mono text-[#6B7280]">
                          {formatRWF(item.product.price_rwf, language)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, -1)}
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#E5E7EB] dark:border-[#272A30]"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="w-6 text-center font-mono">{item.qty}</span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(item.product.id, 1)}
                          className="flex h-6 w-6 cursor-pointer items-center justify-center rounded border border-[#E5E7EB] dark:border-[#272A30]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCart((prev) => prev.filter((c) => c.product.id !== item.product.id))}
                          className="ml-1 cursor-pointer text-[#6B7280] hover:text-[#DC2626]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}

              <div className="space-y-3 border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('pos.discount')}
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={discountRwf}
                    onChange={(e) => setDiscountRwf(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('pos.paymentMethod')}
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                    className={INPUT_CLASS}
                  >
                    <option value="manual_cash">Cash (Manual)</option>
                    <option value="manual_bank">Bank Transfer (Manual)</option>
                    <option value="mtn_momo">MTN Mobile Money (Awaiting Confirmation)</option>
                    <option value="airtel_money">Airtel Money (Awaiting Confirmation)</option>
                  </select>
                </div>

                {isMomo && (
                  <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-2.5 text-[11px] text-[#92400E] dark:border-[#78350F] dark:bg-[#291E08] dark:text-[#FCD34D]">
                    {t('pos.momoWarning')}
                  </div>
                )}

                {isMomo && (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      placeholder="Payer phone (07...)"
                      value={payerPhone}
                      onChange={(e) => setPayerPhone(e.target.value)}
                      className={INPUT_CLASS}
                    />
                    <input
                      placeholder="Provider ref (optional)"
                      value={providerRef}
                      onChange={(e) => setProviderRef(e.target.value)}
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                <label className="flex cursor-pointer items-center gap-2 text-xs text-[#374151] dark:text-[#D1D5DB]">
                  <input
                    type="checkbox"
                    checked={createDebtFlag}
                    onChange={(e) => setCreateDebtFlag(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#0D6E52]"
                  />
                  {t('pos.creditSale')}
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <input
                    placeholder={createDebtFlag ? 'Customer name *' : 'Customer name (optional)'}
                    required={createDebtFlag}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  <input
                    placeholder="Phone (optional)"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className={INPUT_CLASS}
                  />
                </div>

                {createDebtFlag && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6B7280]">{t('pos.paidNow')}</label>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={paidNowRwf}
                        onChange={(e) => setPaidNowRwf(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] text-[#6B7280]">{t('pos.dueDate')}</label>
                      <input
                        type="date"
                        value={debtDueDate}
                        onChange={(e) => setDebtDueDate(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                )}

                <div className="space-y-1 border-t border-[#E5E7EB] pt-3 text-xs dark:border-[#272A30]">
                  <div className="flex justify-between">
                    <span className="text-[#6B7280]">{t('pos.subtotal')}</span>
                    <span className="font-mono tabular-nums">{formatRWF(subtotal, language)}</span>
                  </div>
                  <div className="flex justify-between text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    <span>{t('pos.total')}</span>
                    <span className="font-mono tabular-nums">{formatRWF(grandTotal, language)}</span>
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={!canSell || submittingSale || cart.length === 0}
                >
                  {submittingSale ? t('common.saving') : t('pos.completeSale')}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {tab === 'debts' && (
        <DataTable
          columns={debtColumns}
          rows={debts}
          rowKey={(row) => row.id}
          loading={loading}
          searchValue={debtSearch}
          onSearchChange={setDebtSearch}
          searchPlaceholder={t('customers.search')}
          toolbarEnd={
            <FilterTabs
              ariaLabel="Filter debts"
              value={debtFilter}
              onChange={setDebtFilter}
              options={[
                { value: 'all', label: t('common.all') },
                { value: 'unpaid', label: t('pos.unpaid') },
                { value: 'partial', label: t('pos.partial') },
                { value: 'overdue', label: t('pos.overdue') },
                { value: 'settled', label: t('pos.settled') },
              ]}
            />
          }
          emptyIcon={<Receipt className="h-5 w-5" />}
          emptyTitle={t('pos.emptyDebts')}
          emptyDescription="Credit sales recorded in POS or standalone debts will appear here."
        />
      )}

      {tab === 'history' && (
        <DataTable
          columns={historyColumns}
          rows={salesHistory}
          rowKey={(row) => row.id}
          loading={loading}
          emptyIcon={<Receipt className="h-5 w-5" />}
          emptyTitle={t('common.noData')}
          emptyDescription="Completed POS sales will appear here."
        />
      )}

      {/* Printable Receipt Dialog */}
      <Dialog
        open={Boolean(saleReceipt)}
        onClose={() => setSaleReceipt(null)}
        title={t('pos.receiptTitle')}
        description={saleReceipt?.sale.order_number ?? ''}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              {t('pos.print')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => setSaleReceipt(null)}>
              {t('pos.newSale')}
            </Button>
          </>
        }
      >
        {saleReceipt && (
          <div className="space-y-3 text-xs">
            <div className="flex justify-between">
              <span className="text-[#6B7280]">Order #</span>
              <span className="font-mono font-semibold">{saleReceipt.sale.order_number}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#6B7280]">Payment status</span>
              <span
                className={
                  saleReceipt.sale.payment_status === 'paid'
                    ? 'font-medium text-[#16A34A]'
                    : 'font-medium text-[#B45309]'
                }
              >
                {(saleReceipt.sale.payment_status ?? 'pending').replace(/_/g, ' ')}
              </span>
            </div>
            <ul className="divide-y divide-[#E5E7EB] border-y border-[#E5E7EB] py-2 dark:divide-[#272A30] dark:border-[#272A30]">
              {(saleReceipt.receipt?.items ?? []).map((item) => (
                <li key={item.id} className="flex justify-between py-1">
                  <span>
                    {item.product_name_snapshot} × {item.quantity}
                  </span>
                  <span className="font-mono tabular-nums">
                    {formatRWF(Number(item.line_total_rwf), language)}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex justify-between text-sm font-semibold">
              <span>Total</span>
              <span className="font-mono tabular-nums">
                {formatRWF(Number(saleReceipt.sale.total_rwf ?? 0), language)}
              </span>
            </div>
          </div>
        )}
      </Dialog>

      {/* Add Standalone Debt Dialog */}
      <Dialog
        open={debtDialogOpen}
        onClose={() => setDebtDialogOpen(false)}
        title={t('pos.addDebt')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDebtDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" type="submit" form="debt-form" disabled={debtSaving}>
              {debtSaving ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <form id="debt-form" onSubmit={(e) => void handleCreateDebt(e)} className="space-y-3">
          {debtFormError && <p className="text-xs text-[#DC2626]">{debtFormError}</p>}
          <input
            required
            placeholder="Customer full name *"
            value={newDebtName}
            onChange={(e) => setNewDebtName(e.target.value)}
            className={INPUT_CLASS}
          />
          <input
            placeholder="Phone number (optional)"
            value={newDebtPhone}
            onChange={(e) => setNewDebtPhone(e.target.value)}
            className={INPUT_CLASS}
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              required
              type="number"
              min="1"
              step="1"
              placeholder="Total owed (RWF) *"
              value={newDebtTotal}
              onChange={(e) => setNewDebtTotal(e.target.value)}
              className={INPUT_CLASS}
            />
            <input
              type="number"
              min="0"
              step="1"
              placeholder="Already paid (RWF)"
              value={newDebtPaid}
              onChange={(e) => setNewDebtPaid(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>
          <input
            type="date"
            value={newDebtDue}
            onChange={(e) => setNewDebtDue(e.target.value)}
            className={INPUT_CLASS}
          />
          <textarea
            rows={2}
            placeholder="Notes"
            value={newDebtNotes}
            onChange={(e) => setNewDebtNotes(e.target.value)}
            className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
          />
        </form>
      </Dialog>

      {/* Record Debt Payment Dialog */}
      <Dialog
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={t('pos.recordPayment')}
        description={
          payTarget
            ? `${payTarget.reference_code} · Balance: ${formatRWF(payTarget.outstanding_balance_rwf, language)}`
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPayTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" type="submit" form="debt-pay-form" disabled={paySaving}>
              {paySaving ? t('common.saving') : t('common.confirm')}
            </Button>
          </>
        }
      >
        <form id="debt-pay-form" onSubmit={(e) => void handleDebtPayment(e)} className="space-y-3">
          {payError && <p className="text-xs text-[#DC2626]">{payError}</p>}
          <input
            required
            type="number"
            min="1"
            step="1"
            placeholder="Amount (RWF) *"
            value={payAmount}
            onChange={(e) => setPayAmount(e.target.value)}
            className={INPUT_CLASS}
          />
          <select
            value={payMethod}
            onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
            className={INPUT_CLASS}
          >
            <option value="manual_cash">Cash (Manual)</option>
            <option value="manual_bank">Bank Transfer (Manual)</option>
            <option value="mtn_momo">MTN MoMo (Awaiting Confirmation)</option>
            <option value="airtel_money">Airtel Money (Awaiting Confirmation)</option>
          </select>
          <input
            placeholder="Reference code (optional)"
            value={payRef}
            onChange={(e) => setPayRef(e.target.value)}
            className={INPUT_CLASS}
          />
          <input
            placeholder="Notes (optional)"
            value={payNotes}
            onChange={(e) => setPayNotes(e.target.value)}
            className={INPUT_CLASS}
          />
        </form>
      </Dialog>

      {/* Debt Statement Dialog */}
      <Dialog
        open={Boolean(statement)}
        onClose={() => setStatement(null)}
        title={`Adeniwe Statement · ${statement?.debt.reference_code ?? ''}`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              {t('pos.print')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => setStatement(null)}>
              {t('common.close')}
            </Button>
          </>
        }
      >
        {statement && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-[#6B7280]">Customer</p>
                <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                  {statement.customer?.full_name || '—'}
                </p>
                <p className="text-[#6B7280]">{statement.customer?.phone || '—'}</p>
              </div>
              <div className="text-right">
                <p className="text-[#6B7280]">Outstanding balance</p>
                <p className="font-mono text-sm font-semibold text-[#DC2626] dark:text-[#F87171]">
                  {formatRWF(statement.debt.outstanding_balance_rwf, language)}
                </p>
              </div>
            </div>
            <div className="border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
              <p className="mb-2 font-semibold">Payment history</p>
              {statement.payments.length === 0 ? (
                <p className="text-[#6B7280]">No payments recorded yet.</p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {statement.payments.map((p) => (
                    <li key={p.id} className="flex justify-between py-2">
                      <div>
                        <p className="font-medium">{p.method.replace(/_/g, ' ')}</p>
                        <p className="text-[#6B7280]">
                          {formatDate(p.created_at, language)} · {p.status.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <span className="font-mono font-medium tabular-nums">
                        {formatRWF(p.amount_rwf, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
