import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CreditCard, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { listCustomerPayments } from '../../lib/customerApi';
import { formatDate, formatRWF } from '../../lib/format';
import type { CustomerPaymentRecord } from '../../types/customer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

const STATUS_COLOR: Record<string, string> = {
  paid: 'text-[#0D6E52] dark:text-[#2CA580]',
  awaiting_confirmation: 'text-[#B45309] dark:text-[#FBBF24]',
  pending: 'text-[#B45309] dark:text-[#FBBF24]',
  failed: 'text-[#B91C1C] dark:text-[#F87171]',
  refunded: 'text-[#6B7280] dark:text-[#9CA3AF]',
};

export function CustomerPaymentsView() {
  const { authSession, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [payments, setPayments] = useState<CustomerPaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<CustomerPaymentRecord | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listCustomerPayments(accessToken);
    if (res.error) setError(res.error);
    setPayments(res.data?.payments ?? []);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const paidTotal = payments
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + Number(p.amount_rwf || 0), 0);
  const pendingTotal = payments
    .filter((p) => p.status === 'pending' || p.status === 'awaiting_confirmation')
    .reduce((sum, p) => sum + Number(p.amount_rwf || 0), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('cust.payments.title')}
        description={t('cust.payments.desc')}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      <div className="grid grid-cols-1 divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#272A30] dark:border-[#272A30] dark:bg-[#181A1D]">
        <div className="px-5 py-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Confirmed paid</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
            {formatRWF(paidTotal, language)}
          </p>
        </div>
        <div className="px-5 py-4">
          <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Pending / awaiting confirmation</p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
            {formatRWF(pendingTotal, language)}
          </p>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <Card padding="none">
        {loading ? (
          <p className="px-6 py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t('common.loading')}
          </p>
        ) : payments.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="h-5 w-5" />}
            title={t('cust.payments.emptyTitle')}
            description={t('cust.payments.emptyDesc')}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-[#E5E7EB] bg-[#F7F7F8] text-xs font-medium text-[#6B7280] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#9CA3AF]">
                <tr>
                  <th className="px-5 py-3">Reference</th>
                  <th className="px-5 py-3">Order</th>
                  <th className="px-5 py-3">Seller</th>
                  <th className="px-5 py-3">Method</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-mono text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
                      {p.payment_reference}
                    </td>
                    <td className="px-5 py-3 font-mono text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {p.order_number ?? (p.customer_debt_id ? 'Debt repayment' : '—')}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#374151] dark:text-[#D1D5DB]">
                      {p.seller_name ?? p.payment_snapshot?.sellerName ?? '—'}
                    </td>
                    <td className="px-5 py-3 text-xs capitalize text-[#374151] dark:text-[#D1D5DB]">
                      {p.method.replace(/_/g, ' ')}
                    </td>
                    <td
                      className={`px-5 py-3 text-xs font-medium capitalize ${
                        STATUS_COLOR[p.status] ?? 'text-[#4B5563] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {p.status.replace(/_/g, ' ')}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-xs font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                      {formatRWF(p.amount_rwf, language)}
                    </td>
                    <td className="px-5 py-3 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {formatDate(p.created_at, language)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Button variant="secondary" size="sm" onClick={() => setSelected(p)}>
                        Receipt
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Dialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Payment receipt & instructions"
        description={selected?.payment_reference}
        footer={
          <Button variant="secondary" size="sm" onClick={() => setSelected(null)}>
            Close
          </Button>
        }
      >
        {selected && (
          <div className="space-y-3 text-sm">
            <dl className="divide-y divide-[#E5E7EB] text-xs dark:divide-[#272A30]">
              <div className="flex justify-between py-2">
                <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Reference</dt>
                <dd className="font-mono font-semibold">{selected.payment_reference}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Amount</dt>
                <dd className="font-mono font-semibold tabular-nums">
                  {formatRWF(selected.amount_rwf, language)}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Method</dt>
                <dd className="capitalize">{selected.method.replace(/_/g, ' ')}</dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Status</dt>
                <dd className={`font-semibold capitalize ${STATUS_COLOR[selected.status] ?? ''}`}>
                  {selected.status.replace(/_/g, ' ')}
                </dd>
              </div>
              {(selected.seller_name || selected.payment_snapshot?.sellerName) && (
                <div className="flex justify-between py-2">
                  <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Seller</dt>
                  <dd className="font-medium">
                    {selected.payment_snapshot?.sellerName ?? selected.seller_name}
                    {selected.payment_snapshot?.shopName &&
                    selected.payment_snapshot.shopName !== selected.payment_snapshot.sellerName
                      ? ` (${selected.payment_snapshot.shopName})`
                      : ''}
                  </dd>
                </div>
              )}
              {selected.payment_snapshot?.paymentPhone && (
                <div className="flex justify-between py-2">
                  <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Seller payment phone</dt>
                  <dd className="font-mono font-medium">{selected.payment_snapshot.paymentPhone}</dd>
                </div>
              )}
              {selected.payment_snapshot?.merchantCode && (
                <div className="flex justify-between py-2">
                  <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Seller merchant code</dt>
                  <dd className="font-mono font-medium">{selected.payment_snapshot.merchantCode}</dd>
                </div>
              )}
              {selected.verified_at && (
                <div className="flex justify-between py-2">
                  <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Verified</dt>
                  <dd>{formatDate(selected.verified_at, language)}</dd>
                </div>
              )}
              {selected.payer_phone && (
                <div className="flex justify-between py-2">
                  <dt className="text-[#6B7280] dark:text-[#9CA3AF]">Payer phone</dt>
                  <dd className="font-mono">{selected.payer_phone}</dd>
                </div>
              )}
            </dl>
            {selected.payment_snapshot?.warning ? (
              <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#2A200D] dark:text-[#FCD34D]">
                {selected.payment_snapshot.warning}
              </div>
            ) : (
              selected.instructions && (
                <div className="rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] p-3 text-xs text-[#374151] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#D1D5DB]">
                  {selected.instructions}
                </div>
              )
            )}
            {selected.payment_snapshot && (
              <p className="text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                Instructions reflect the snapshot captured at checkout (
                {formatDate(selected.payment_snapshot.capturedAt, language)}).
              </p>
            )}
            {selected.failure_reason && (
              <p className="text-xs text-[#B91C1C] dark:text-[#F87171]">
                Reason: {selected.failure_reason}
              </p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}
