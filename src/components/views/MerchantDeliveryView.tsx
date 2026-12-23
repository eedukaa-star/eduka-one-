import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, RefreshCw, Truck } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  listDeliveries,
  markDeliveryReady,
  reportDeliveryIssue,
  requestDelivery,
} from '../../lib/api';
import { formatDate, formatRWF } from '../../lib/format';
import type { DeliveryRecord, OrderStatus } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Dialog } from '../ui/Dialog';
import { PageHeader } from '../ui/PageHeader';

interface OrderNeedingDelivery {
  id: string;
  order_number: string;
  status: OrderStatus;
  delivery_district: string | null;
  delivery_address: string | null;
  contact_phone: string | null;
  total_rwf: number;
  created_at: string;
}

export function MerchantDeliveryView() {
  const { authSession, activeRole, activeMerchantId, hasMerchantPermission, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isAdmin = activeRole === 'super_admin';
  const canWrite = isAdmin || hasMerchantPermission('orders:write');

  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [needing, setNeeding] = useState<OrderNeedingDelivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [issueTarget, setIssueTarget] = useState<DeliveryRecord | null>(null);
  const [issueNote, setIssueNote] = useState('');
  const [issueSaving, setIssueSaving] = useState(false);

  const loadAll = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listDeliveries(accessToken, isAdmin ? undefined : activeMerchantId);
    if (res.error) {
      setError(res.error);
      setDeliveries([]);
      setNeeding([]);
    } else {
      setDeliveries(res.data?.deliveries ?? []);
      setNeeding(res.data?.ordersNeedingDelivery ?? []);
    }
    setLoading(false);
  }, [accessToken, isAdmin, activeMerchantId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleRequest = async (order: OrderNeedingDelivery) => {
    if (!accessToken) return;
    setBusyId(order.id);
    const res = await requestDelivery(accessToken, {
      orderId: order.id,
      dropoffDistrict: order.delivery_district ?? undefined,
      dropoffAddress: order.delivery_address ?? undefined,
      recipientPhone: order.contact_phone ?? undefined,
    });
    setBusyId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    await loadAll();
  };

  const handleReady = async (deliveryId: string) => {
    if (!accessToken) return;
    setBusyId(deliveryId);
    const res = await markDeliveryReady(accessToken, deliveryId);
    setBusyId(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    await loadAll();
  };

  const handleSaveIssue = async () => {
    if (!issueTarget || !accessToken || !issueNote.trim()) return;
    setIssueSaving(true);
    const res = await reportDeliveryIssue(accessToken, issueTarget.id, issueNote.trim());
    setIssueSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setIssueTarget(null);
    setIssueNote('');
    await loadAll();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('delivery.title')}
        description={t('delivery.desc')}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-4 py-3 text-xs text-[#4B5563] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#9CA3AF]">
        {t('delivery.notice')}
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {needing.length > 0 && (
        <Card padding="none">
          <div className="border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('delivery.needingTitle')} ({needing.length})
            </h2>
          </div>
          <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
            {needing.map((ord) => (
              <li key={ord.id} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="text-xs">
                  <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                    {ord.order_number} · {formatRWF(Number(ord.total_rwf), language)}
                  </p>
                  <p className="text-[#6B7280]">
                    {[ord.delivery_district, ord.delivery_address].filter(Boolean).join(', ') || 'No drop-off address'}
                  </p>
                </div>
                {canWrite && (
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busyId === ord.id}
                    onClick={() => void handleRequest(ord)}
                  >
                    {t('delivery.requestCta')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card padding="none">
        <div className="border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
          <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
            {t('delivery.activeTitle')}
          </h2>
        </div>
        {loading ? (
          <p className="px-5 py-6 text-sm text-[#6B7280]">{t('common.loading')}</p>
        ) : deliveries.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
            <Truck className="h-5 w-5 text-[#9CA3AF]" />
            <p className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
              {t('delivery.emptyTitle')}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
            {deliveries.map((d) => (
              <li key={d.id} className="space-y-2 px-5 py-4 text-xs">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-mono font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {d.order?.order_number ?? d.order_id.slice(0, 8)} ·{' '}
                      <span className="text-[#0D6E52] dark:text-[#2CA580]">
                        {d.status.replace(/_/g, ' ')}
                      </span>
                    </p>
                    <p className="text-[#6B7280]">
                      Drop-off: {[d.dropoff_district, d.dropoff_address].filter(Boolean).join(', ')} ·{' '}
                      {formatDate(d.created_at, language)}
                    </p>
                    {d.driver ? (
                      <p className="mt-1 text-[#374151] dark:text-[#D1D5DB]">
                        Assigned rider (read-only): {d.driver.full_name} · {d.driver.phone} ·{' '}
                        {d.driver.vehicle_type} {d.driver.plate_number ?? ''}
                      </p>
                    ) : (
                      <p className="mt-1 text-[#6B7280]">Rider not assigned yet</p>
                    )}
                    {d.ready_for_pickup_at && (
                      <p className="mt-0.5 text-[#16A34A] dark:text-[#4ADE80]">
                        Marked ready for pickup: {formatDate(d.ready_for_pickup_at, language)}
                      </p>
                    )}
                    {d.issue_note && (
                      <p className="mt-0.5 text-[#DC2626] dark:text-[#F87171]">
                        Issue note: {d.issue_note}
                      </p>
                    )}
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-2 shrink-0">
                      {!d.ready_for_pickup_at && d.status !== 'delivered' && d.status !== 'cancelled' && (
                        <Button
                          variant="primary"
                          size="sm"
                          disabled={busyId === d.id}
                          onClick={() => void handleReady(d.id)}
                        >
                          {t('delivery.readyCta')}
                        </Button>
                      )}
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setIssueTarget(d);
                          setIssueNote(d.issue_note ?? '');
                        }}
                      >
                        {t('delivery.issueCta')}
                      </Button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Dialog
        open={Boolean(issueTarget)}
        onClose={() => setIssueTarget(null)}
        title={t('delivery.issueCta')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setIssueTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" disabled={issueSaving} onClick={() => void handleSaveIssue()}>
              {issueSaving ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <textarea
          rows={3}
          value={issueNote}
          onChange={(e) => setIssueNote(e.target.value)}
          placeholder="Describe pickup or delivery issue"
          className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
        />
      </Dialog>
    </div>
  );
}
