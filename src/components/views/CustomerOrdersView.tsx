import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  MapPin,
  Phone,
  RefreshCw,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  cancelCustomerOrder,
  confirmCustomerDelivery,
  getCustomerOrderDetail,
  listCustomerDeliveries,
  listCustomerOrders,
} from '../../lib/customerApi';
import { formatDate, formatRWF } from '../../lib/format';
import type {
  CustomerDeliveryRecord,
  CustomerOrderRecord,
  CustomerPaymentRecord,
} from '../../types/customer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

const CANCELLABLE_STATUSES = new Set(['draft', 'pending_payment', 'confirmed']);

const STATUS_LABEL_COLORS: Record<string, string> = {
  completed: 'text-[#0D6E52] dark:text-[#2CA580]',
  delivered: 'text-[#0D6E52] dark:text-[#2CA580]',
  cancelled: 'text-[#B91C1C] dark:text-[#F87171]',
  failed: 'text-[#B91C1C] dark:text-[#F87171]',
  pending_payment: 'text-[#B45309] dark:text-[#FBBF24]',
  awaiting_confirmation: 'text-[#B45309] dark:text-[#FBBF24]',
  confirmed: 'text-[#1D4ED8] dark:text-[#60A5FA]',
  preparing: 'text-[#1D4ED8] dark:text-[#60A5FA]',
  ready_for_delivery: 'text-[#1D4ED8] dark:text-[#60A5FA]',
  in_transit: 'text-[#1D4ED8] dark:text-[#60A5FA]',
};

function labelFor(status: string) {
  return status.replace(/_/g, ' ');
}

interface CustomerOrdersViewProps {
  initialTab?: 'orders' | 'deliveries';
}

export function CustomerOrdersView({ initialTab = 'orders' }: CustomerOrdersViewProps) {
  const { authSession, language, setActiveRoute, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [tab, setTab] = useState<'orders' | 'deliveries'>(initialTab);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [orders, setOrders] = useState<CustomerOrderRecord[]>([]);
  const [deliveries, setDeliveries] = useState<CustomerDeliveryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Order detail modal
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState<{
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
  } | null>(null);

  // Cancel modal
  const [cancellingOrder, setCancellingOrder] = useState<CustomerOrderRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  // Delivery confirm busy
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const loadData = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const [ordRes, delRes] = await Promise.all([
      listCustomerOrders(accessToken, statusFilter),
      listCustomerDeliveries(accessToken),
    ]);
    if (ordRes.error && tab === 'orders') setError(ordRes.error);
    if (delRes.error && tab === 'deliveries') setError(delRes.error);
    setOrders(ordRes.data?.orders ?? []);
    setDeliveries(delRes.data?.deliveries ?? []);
    setLoading(false);
  }, [accessToken, statusFilter, tab]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openOrderDetail = async (orderId: string) => {
    if (!accessToken) return;
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailData(null);
    const res = await getCustomerOrderDetail(accessToken, orderId);
    setDetailLoading(false);
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to load order detail.');
      setDetailOpen(false);
      return;
    }
    setDetailData(res.data);
  };

  const handleCancelOrder = async () => {
    if (!accessToken || !cancellingOrder) return;
    setCancelBusy(true);
    setError(null);
    const res = await cancelCustomerOrder(
      accessToken,
      cancellingOrder.id,
      cancelReason.trim() || 'Cancelled by customer'
    );
    setCancelBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setCancellingOrder(null);
    setCancelReason('');
    setDetailOpen(false);
    setNotice('Order cancelled and reserved stock restored.');
    await loadData();
  };

  const handleConfirmDelivery = async (deliveryId: string) => {
    if (!accessToken) return;
    setConfirmingId(deliveryId);
    setError(null);
    const res = await confirmCustomerDelivery(accessToken, deliveryId);
    setConfirmingId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setNotice(t('cust.deliveries.confirmed'));
    await loadData();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={tab === 'deliveries' ? t('cust.deliveries.title') : t('cust.orders.title')}
        description={tab === 'deliveries' ? t('cust.deliveries.desc') : t('cust.orders.desc')}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadData()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          value={tab}
          onChange={setTab}
          ariaLabel="Orders and deliveries"
          options={[
            { value: 'orders', label: `${t('cust.orders.title')} (${orders.length})` },
            { value: 'deliveries', label: `${t('cust.deliveries.title')} (${deliveries.length})` },
          ]}
        />

        {tab === 'orders' && (
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter order status"
            className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
          >
            <option value="all">All statuses</option>
            <option value="pending_payment">Pending payment</option>
            <option value="confirmed">Confirmed</option>
            <option value="preparing">Preparing</option>
            <option value="ready_for_delivery">Ready for delivery</option>
            <option value="in_transit">In transit</option>
            <option value="delivered">Delivered</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        )}
      </div>

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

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
      ) : tab === 'orders' ? (
        orders.length === 0 ? (
          <Card>
            <EmptyState
              icon={<ShoppingBag className="h-5 w-5" />}
              title={t('cust.orders.emptyTitle')}
              description={t('cust.orders.emptyDesc')}
              actionLabel={t('nav.marketplace')}
              onAction={() => setActiveRoute('marketplace')}
            />
          </Card>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => (
              <Card key={order.id} className="space-y-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <p className="flex flex-wrap items-center gap-x-2 text-sm">
                      <span className="font-mono font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {order.order_number}
                      </span>
                      <span className="text-[#D1D5DB] dark:text-[#374151]">·</span>
                      <span
                        className={`text-xs font-semibold capitalize ${
                          STATUS_LABEL_COLORS[order.status] ?? 'text-[#4B5563] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {labelFor(order.status)}
                      </span>
                    </p>
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {order.seller_name} · {order.item_count}{' '}
                      {order.item_count === 1 ? 'item' : 'items'} ·{' '}
                      {formatDate(order.created_at, language)}
                    </p>
                    {order.payment && (
                      <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
                        Payment: {labelFor(order.payment.method)} ·{' '}
                        <span
                          className={`font-medium ${
                            STATUS_LABEL_COLORS[order.payment.status] ?? ''
                          }`}
                        >
                          {labelFor(order.payment.status)}
                        </span>{' '}
                        · Ref <span className="font-mono">{order.payment.payment_reference}</span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <span className="font-mono text-base font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {formatRWF(order.total_rwf, language)}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void openOrderDetail(order.id)}
                      >
                        View details
                      </Button>
                      {CANCELLABLE_STATUSES.has(order.status) && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setCancellingOrder(order);
                            setCancelReason('');
                          }}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          {t('cust.orders.cancel')}
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )
      ) : deliveries.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Truck className="h-5 w-5" />}
            title="No deliveries yet"
            description="When an order enters fulfillment, delivery progress and rider details appear here."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {deliveries.map((del) => (
            <Card key={del.id} className="space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <p className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className="font-mono font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {del.order?.order_number ?? del.order_id.slice(0, 8)}
                    </span>
                    <span className="text-[#D1D5DB] dark:text-[#374151]">·</span>
                    <span
                      className={`text-xs font-semibold capitalize ${
                        STATUS_LABEL_COLORS[del.status] ?? 'text-[#4B5563] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {labelFor(del.status)}
                    </span>
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    <MapPin className="mr-1 inline h-3.5 w-3.5" />
                    {del.dropoff_district} — {del.dropoff_address}
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
                    Fee: <span className="font-mono tabular-nums">{formatRWF(del.fee_rwf, language)}</span>
                    {del.delivered_at ? ` · Delivered ${formatDate(del.delivered_at, language)}` : ''}
                    {del.customer_confirmed_at
                      ? ` · Confirmed ${formatDate(del.customer_confirmed_at, language)}`
                      : ''}
                  </p>
                </div>

                {del.status === 'delivered' && !del.customer_confirmed_at && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={confirmingId === del.id}
                    onClick={() => void handleConfirmDelivery(del.id)}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {confirmingId === del.id
                      ? t('common.saving')
                      : t('cust.deliveries.confirmReceipt')}
                  </Button>
                )}
              </div>

              {del.rider && (
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] px-4 py-3 text-xs dark:border-[#272A30] dark:bg-[#131416]">
                  <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    Assigned rider: {del.rider.full_name}
                  </p>
                  <p className="mt-0.5 text-[#4B5563] dark:text-[#9CA3AF]">
                    <Phone className="mr-1 inline h-3 w-3" />
                    {del.rider.phone} · {del.rider.vehicle_type}
                    {del.rider.plate_number ? ` · ${del.rider.plate_number}` : ''}
                  </p>
                </div>
              )}

              <div className="rounded-lg border border-[#E5E7EB] px-4 py-2.5 text-xs text-[#6B7280] dark:border-[#272A30] dark:text-[#9CA3AF]">
                {del.latest_location ? (
                  <span className="font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                    Last reported GPS: {del.latest_location.latitude.toFixed(5)},{' '}
                    {del.latest_location.longitude.toFixed(5)} ·{' '}
                    {new Date(del.latest_location.recorded_at).toLocaleString()}
                  </span>
                ) : (
                  <span>{t('cust.deliveries.noGps')}</span>
                )}
              </div>

              {(del.failed_reason || del.issue_note) && (
                <p className="text-xs text-[#B91C1C] dark:text-[#F87171]">
                  Note: {del.failed_reason || del.issue_note}
                </p>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Order Detail Dialog */}
      <Dialog
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={detailData ? `Order ${detailData.order.order_number}` : 'Order details'}
        description={
          detailData
            ? `${detailData.order.seller_name} · ${formatDate(detailData.order.created_at, language)}`
            : undefined
        }
        footer={
          detailData && CANCELLABLE_STATUSES.has(detailData.order.status) ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => setDetailOpen(false)}>
                Close
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setCancellingOrder(detailData.order);
                  setCancelReason('');
                }}
              >
                {t('cust.orders.cancel')}
              </Button>
            </>
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setDetailOpen(false)}>
              Close
            </Button>
          )
        }
      >
        {detailLoading || !detailData ? (
          <p className="py-8 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t('common.loading')}
          </p>
        ) : (
          <div className="space-y-4 text-sm">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-3 dark:border-[#272A30]">
              <span className="text-[#6B7280] dark:text-[#9CA3AF]">Status</span>
              <span
                className={`font-semibold capitalize ${
                  STATUS_LABEL_COLORS[detailData.order.status] ?? ''
                }`}
              >
                {labelFor(detailData.order.status)}
              </span>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#9CA3AF]">
                Items
              </p>
              <ul className="divide-y divide-[#E5E7EB] rounded-lg border border-[#E5E7EB] dark:divide-[#272A30] dark:border-[#272A30]">
                {detailData.items.map((item) => (
                  <li key={item.id} className="flex justify-between gap-3 px-3 py-2 text-xs">
                    <span className="text-[#111827] dark:text-[#F3F4F6]">
                      {item.product_name_snapshot} × {item.quantity}
                    </span>
                    <span className="font-mono tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {formatRWF(item.line_total_rwf, language)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <dl className="space-y-1.5 border-t border-[#E5E7EB] pt-3 text-xs dark:border-[#272A30]">
              <div className="flex justify-between">
                <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Subtotal</dt>
                <dd className="font-mono tabular-nums">
                  {formatRWF(detailData.order.subtotal_rwf, language)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Delivery fee</dt>
                <dd className="font-mono tabular-nums">
                  {formatRWF(detailData.order.delivery_fee_rwf, language)}
                </dd>
              </div>
              <div className="flex justify-between font-semibold text-sm">
                <dt>Total</dt>
                <dd className="font-mono tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                  {formatRWF(detailData.order.total_rwf, language)}
                </dd>
              </div>
            </dl>

            {detailData.payments.length > 0 && (
              <div className="space-y-2 border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#9CA3AF]">
                  Payments
                </p>
                {detailData.payments.map((p) => {
                  const snap = p.payment_snapshot;
                  return (
                    <div
                      key={p.id}
                      className="space-y-2 rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3 text-xs dark:border-[#272A30] dark:bg-[#131416]"
                    >
                      <p className="flex justify-between font-mono font-semibold">
                        <span>{p.payment_reference}</span>
                        <span>{formatRWF(p.amount_rwf, language)}</span>
                      </p>
                      <p className="capitalize text-[#6B7280] dark:text-[#9CA3AF]">
                        {snap?.providerLabel ?? labelFor(p.method)} · {labelFor(p.status)}
                        {snap?.sellerName ? ` · ${snap.sellerName}` : ''}
                      </p>
                      {snap && (snap.paymentPhone || snap.merchantCode) && (
                        <div className="grid grid-cols-2 gap-2 rounded-md border border-[#E5E7EB] bg-white p-2 dark:border-[#272A30] dark:bg-[#181A1D]">
                          <div>
                            <p className="text-[10px] text-[#6B7280] dark:text-[#8B929E]">
                              Payment phone
                            </p>
                            <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                              {snap.paymentPhone || '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-[#6B7280] dark:text-[#8B929E]">
                              Merchant / Pay code
                            </p>
                            <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                              {snap.merchantCode || '—'}
                            </p>
                          </div>
                        </div>
                      )}
                      {snap?.warning ? (
                        <p className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] p-2 text-[#92400E] dark:border-[#78350F] dark:bg-[#2A200D] dark:text-[#FCD34D]">
                          {snap.warning}
                        </p>
                      ) : (
                        p.instructions && (
                          <p className="text-[#4B5563] dark:text-[#D1D5DB]">{p.instructions}</p>
                        )
                      )}
                      {snap && (
                        <p className="text-[10px] text-[#6B7280] dark:text-[#8B929E]">
                          Snapshot captured at checkout ({formatDate(snap.capturedAt, language)}).
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {detailData.order.delivery_address && (
              <div className="border-t border-[#E5E7EB] pt-3 text-xs text-[#4B5563] dark:border-[#272A30] dark:text-[#9CA3AF]">
                <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">Delivery address</p>
                <p className="mt-0.5">
                  {detailData.order.delivery_district} — {detailData.order.delivery_address}
                </p>
                {detailData.order.contact_phone && <p>{detailData.order.contact_phone}</p>}
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Cancel Order Confirmation */}
      <Dialog
        open={Boolean(cancellingOrder)}
        onClose={() => setCancellingOrder(null)}
        title={t('cust.orders.cancel')}
        description={t('cust.orders.confirmCancel')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCancellingOrder(null)}>
              Keep order
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={cancelBusy}
              onClick={() => void handleCancelOrder()}
            >
              {cancelBusy ? t('common.saving') : t('cust.orders.cancel')}
            </Button>
          </>
        }
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
            Reason (optional)
          </label>
          <textarea
            value={cancelReason}
            onChange={(e) => setCancelReason(e.target.value)}
            rows={2}
            placeholder="Why are you cancelling this order?"
            className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
          />
        </div>
      </Dialog>
    </div>
  );
}
