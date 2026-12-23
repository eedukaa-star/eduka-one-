import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, RefreshCw, ShoppingBag } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  downloadAuthenticatedCsv,
  getOrderDetail,
  listOrders,
  listShops,
  transitionOrderStatus,
  type OrderDetailResponse,
} from '../../lib/api';
import { formatDate, formatRWF } from '../../lib/format';
import type { OrderRecord, OrderStatus, ShopRecord } from '../../types/domain';
import { Button } from '../ui/Button';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

type StatusFilter = 'all' | OrderStatus;

function orderStatusColor(status: OrderStatus): string {
  switch (status) {
    case 'completed':
      return 'text-[#16A34A] dark:text-[#4ADE80]';
    case 'cancelled':
      return 'text-[#DC2626] dark:text-[#F87171]';
    case 'pending_payment':
      return 'text-[#B45309] dark:text-[#FBBF24]';
    default:
      return 'text-[#0D6E52] dark:text-[#2CA580]';
  }
}

export function MerchantOrdersView() {
  const { authSession, activeRole, activeMerchantId, hasMerchantPermission, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isAdmin = activeRole === 'super_admin';
  const canWrite = isAdmin || hasMerchantPermission('orders:write');

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<'all' | 'online' | 'pos'>('all');
  const [shopFilter, setShopFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<OrderDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [pendingTransition, setPendingTransition] = useState<{
    order: OrderRecord;
    nextStatus: OrderStatus;
    label: string;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const [ordRes, shopRes] = await Promise.all([
      listOrders(accessToken, {
        merchantId: isAdmin ? undefined : activeMerchantId,
        status: statusFilter,
        source: sourceFilter,
        shopId: shopFilter || undefined,
        search,
      }),
      listShops(accessToken, isAdmin ? undefined : activeMerchantId),
    ]);
    if (ordRes.error) {
      setError(ordRes.error);
      setOrders([]);
    } else {
      setOrders(ordRes.data?.orders ?? []);
    }
    setShops(shopRes.data?.shops ?? []);
    setLoading(false);
  }, [accessToken, activeMerchantId, isAdmin, statusFilter, sourceFilter, shopFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOrders();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadOrders]);

  const openDetail = async (orderId: string) => {
    if (!accessToken) return;
    setSelectedId(orderId);
    setDetail(null);
    setDetailLoading(true);
    const res = await getOrderDetail(accessToken, orderId);
    setDetailLoading(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to load order detail.');
      setSelectedId(null);
      return;
    }
    setDetail(res.data);
  };

  const handleExport = async () => {
    if (!accessToken) return;
    setExporting(true);
    const qs = !isAdmin && activeMerchantId ? `?merchantId=${encodeURIComponent(activeMerchantId)}` : '';
    const res = await downloadAuthenticatedCsv(`/api/orders/export${qs}`, accessToken, 'eduka-orders.csv');
    setExporting(false);
    if (!res.ok && res.error) setError(res.error);
  };

  const confirmTransition = async () => {
    if (!pendingTransition || !accessToken) return;
    if (pendingTransition.nextStatus === 'cancelled' && !reason.trim()) {
      setActionError(t('orders.reasonPrompt'));
      return;
    }
    setBusy(true);
    setActionError(null);
    const res = await transitionOrderStatus(accessToken, pendingTransition.order.id, {
      status: pendingTransition.nextStatus,
      reason: reason.trim() || undefined,
    });
    setBusy(false);
    if (res.error) {
      setActionError(res.error);
      return;
    }
    setPendingTransition(null);
    setReason('');
    await loadOrders();
    if (selectedId === pendingTransition.order.id) {
      void openDetail(pendingTransition.order.id);
    }
  };

  const columns: DataTableColumn<OrderRecord>[] = useMemo(
    () => [
      {
        key: 'order',
        header: t('orders.colOrder'),
        render: (row) => (
          <div>
            <p className="font-mono text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
              {row.order_number}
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
            <p className="text-[#111827] dark:text-[#F3F4F6]">
              {row.customer?.full_name || row.contact_phone || 'Walk-in'}
            </p>
            <p className="text-[#6B7280]">{row.item_count ?? 0} items</p>
          </div>
        ),
      },
      {
        key: 'source',
        header: t('orders.colSource'),
        render: (row) => (
          <span className="text-xs uppercase text-[#4B5563] dark:text-[#9CA3AF]">
            {row.source}
          </span>
        ),
      },
      {
        key: 'payment',
        header: t('orders.colPayment'),
        render: (row) =>
          row.payment ? (
            <div className="text-xs">
              <p className="text-[#374151] dark:text-[#D1D5DB]">
                {row.payment.method.replace(/_/g, ' ')}
              </p>
              <p
                className={
                  row.payment.status === 'paid'
                    ? 'text-[#16A34A] dark:text-[#4ADE80]'
                    : 'text-[#B45309] dark:text-[#FBBF24]'
                }
              >
                {row.payment.status.replace(/_/g, ' ')}
              </p>
            </div>
          ) : (
            <span className="text-xs text-[#6B7280]">—</span>
          ),
      },
      {
        key: 'total',
        header: t('orders.colTotal'),
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs font-medium tabular-nums">
            {formatRWF(row.total_rwf, language)}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('orders.colStatus'),
        render: (row) => (
          <span className={`text-xs font-medium ${orderStatusColor(row.status)}`}>
            {row.status.replace(/_/g, ' ')}
          </span>
        ),
      },
      {
        key: 'actions',
        header: '',
        align: 'right',
        render: (row) => (
          <Button variant="secondary" size="sm" onClick={() => void openDetail(row.id)}>
            {t('admin.merchants.inspect')}
          </Button>
        ),
      },
    ],
    [language, t]
  );

  const renderActionsForOrder = (ord: OrderRecord) => {
    if (!canWrite) return null;
    const items: Array<{ status: OrderStatus; label: string; danger?: boolean }> = [];
    if (ord.status === 'pending_payment' || ord.status === 'draft') {
      items.push({ status: 'confirmed', label: t('orders.accept') });
      items.push({ status: 'cancelled', label: t('orders.rejectCancel'), danger: true });
    } else if (ord.status === 'confirmed') {
      items.push({ status: 'preparing', label: t('orders.prepare') });
      items.push({ status: 'cancelled', label: t('orders.rejectCancel'), danger: true });
    } else if (ord.status === 'preparing') {
      items.push({ status: 'out_for_delivery', label: t('orders.readyPickup') });
      items.push({ status: 'completed', label: t('orders.complete') });
      items.push({ status: 'cancelled', label: t('orders.rejectCancel'), danger: true });
    } else if (ord.status === 'out_for_delivery') {
      items.push({ status: 'completed', label: t('orders.complete') });
    }
    return items;
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('orders.title')}
        description={t('orders.desc')}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => void handleExport()} disabled={exporting}>
              <Download className="h-3.5 w-3.5" />
              {t('orders.exportCsv')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void loadOrders()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>{error}</p>
            <p className="mt-1 text-xs opacity-80">{t('common.migrationNotice')}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={sourceFilter}
          onChange={(e) => setSourceFilter(e.target.value as 'all' | 'online' | 'pos')}
          className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
        >
          <option value="all">All sources</option>
          <option value="online">Online orders</option>
          <option value="pos">POS sales</option>
        </select>
        {shops.length > 0 && (
          <select
            value={shopFilter}
            onChange={(e) => setShopFilter(e.target.value)}
            className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
          >
            <option value="">All shops</option>
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={orders}
        rowKey={(row) => row.id}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('orders.search')}
        toolbarEnd={
          <FilterTabs
            ariaLabel="Filter orders by status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: 'all', label: t('common.all') },
              { value: 'pending_payment', label: 'Pending' },
              { value: 'confirmed', label: 'Confirmed' },
              { value: 'preparing', label: 'Preparing' },
              { value: 'completed', label: 'Completed' },
              { value: 'cancelled', label: 'Cancelled' },
            ]}
          />
        }
        emptyIcon={<ShoppingBag className="h-5 w-5" />}
        emptyTitle={t('orders.emptyTitle')}
        emptyDescription={t('orders.emptyBody')}
      />

      <Dialog
        open={Boolean(selectedId)}
        onClose={() => {
          setSelectedId(null);
          setDetail(null);
        }}
        title={detail ? `Order ${detail.order.order_number}` : t('orders.title')}
        description={
          detail
            ? `${detail.order.source.toUpperCase()} · ${detail.order.status.replace(/_/g, ' ')}`
            : undefined
        }
        footer={
          detail ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {renderActionsForOrder(detail.order)?.map((act) => (
                <Button
                  key={act.status}
                  variant={act.danger ? 'danger' : 'primary'}
                  size="sm"
                  onClick={() => {
                    setPendingTransition({ order: detail.order, nextStatus: act.status, label: act.label });
                    setReason('');
                    setActionError(null);
                  }}
                >
                  {act.label}
                </Button>
              ))}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedId(null);
                  setDetail(null);
                }}
              >
                {t('common.close')}
              </Button>
            </div>
          ) : undefined
        }
      >
        {detailLoading || !detail ? (
          <p className="text-sm text-[#6B7280]">{t('common.loading')}</p>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-[#6B7280]">Customer</p>
                <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                  {detail.customer?.full_name || 'Walk-in customer'}
                </p>
                <p className="text-[#6B7280]">{detail.order.contact_phone || detail.customer?.phone || '—'}</p>
              </div>
              <div>
                <p className="text-[#6B7280]">Delivery address</p>
                <p className="text-[#111827] dark:text-[#F3F4F6]">
                  {[detail.order.delivery_district, detail.order.delivery_address].filter(Boolean).join(', ') || 'In-store POS'}
                </p>
              </div>
            </div>

            {(detail.order.rejection_reason || detail.order.cancellation_reason) && (
              <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
                Reason: {detail.order.rejection_reason || detail.order.cancellation_reason}
              </div>
            )}

            <div className="border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
              <p className="mb-2 font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {t('orders.items')}
              </p>
              <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                {detail.items.map((item) => (
                  <li key={item.id} className="flex items-center justify-between py-2">
                    <div>
                      <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                        {item.product_name_snapshot}
                      </p>
                      <p className="text-[#6B7280]">
                        {item.quantity} × {formatRWF(item.unit_price_rwf, language)}
                      </p>
                    </div>
                    <span className="font-mono font-medium tabular-nums">
                      {formatRWF(item.line_total_rwf, language)}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 space-y-1 border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                <div className="flex justify-between">
                  <span className="text-[#6B7280]">Subtotal</span>
                  <span className="font-mono tabular-nums">{formatRWF(detail.order.subtotal_rwf, language)}</span>
                </div>
                {detail.order.discount_rwf > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#6B7280]">Discount</span>
                    <span className="font-mono tabular-nums">-{formatRWF(detail.order.discount_rwf, language)}</span>
                  </div>
                )}
                {detail.order.delivery_fee_rwf > 0 && (
                  <div className="flex justify-between">
                    <span className="text-[#6B7280]">Delivery fee</span>
                    <span className="font-mono tabular-nums">{formatRWF(detail.order.delivery_fee_rwf, language)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  <span>Total</span>
                  <span className="font-mono tabular-nums">{formatRWF(detail.order.total_rwf, language)}</span>
                </div>
              </div>
            </div>

            {detail.payments.length > 0 && (
              <div className="border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                <p className="mb-1.5 font-semibold text-[#111827] dark:text-[#F3F4F6]">Payments</p>
                {detail.payments.map((p) => (
                  <div key={p.id} className="flex items-center justify-between py-1">
                    <span>
                      {p.payment_reference} · {p.method.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`font-mono tabular-nums ${
                        p.status === 'paid'
                          ? 'text-[#16A34A] dark:text-[#4ADE80]'
                          : 'text-[#B45309] dark:text-[#FBBF24]'
                      }`}
                    >
                      {formatRWF(p.amount_rwf, language)} · {p.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {detail.debt && (
              <div className="border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">Linked Adeniwe Debt</p>
                <p className="mt-0.5 text-[#6B7280]">
                  {detail.debt.reference_code} · Balance:{' '}
                  <span className="font-mono text-[#DC2626] dark:text-[#F87171]">
                    {formatRWF(detail.debt.outstanding_balance_rwf, language)}
                  </span>{' '}
                  ({detail.debt.status})
                </p>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(pendingTransition)}
        onClose={() => setPendingTransition(null)}
        title={pendingTransition?.label ?? 'Confirm'}
        description={pendingTransition ? `Order ${pendingTransition.order.order_number}` : undefined}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingTransition(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={pendingTransition?.nextStatus === 'cancelled' ? 'danger' : 'primary'}
              size="sm"
              disabled={busy}
              onClick={() => void confirmTransition()}
            >
              {busy ? t('common.saving') : t('common.confirm')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {actionError && <p className="text-xs text-[#DC2626]">{actionError}</p>}
          {pendingTransition?.nextStatus === 'cancelled' ? (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('admin.merchants.reasonLabel')}
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                placeholder={t('orders.reasonPrompt')}
              />
            </div>
          ) : (
            <p className="text-sm text-[#4B5563] dark:text-[#9CA3AF]">
              Update order status to{' '}
              <span className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                {pendingTransition?.nextStatus.replace(/_/g, ' ')}
              </span>
              ?
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
