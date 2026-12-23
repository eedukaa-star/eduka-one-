import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CreditCard, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { listPayments, type PaymentsSummary } from '../../lib/api';
import { formatDate, formatRWF } from '../../lib/format';
import type { PaymentMethod, PaymentRecord, PaymentStatus } from '../../types/domain';
import { Button } from '../ui/Button';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { PageHeader } from '../ui/PageHeader';

export function MerchantPaymentsView() {
  const { authSession, activeRole, activeMerchantId, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isAdmin = activeRole === 'super_admin';

  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [summary, setSummary] = useState<PaymentsSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('all');
  const [methodFilter, setMethodFilter] = useState<'all' | PaymentMethod>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPayments = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listPayments(accessToken, {
      merchantId: isAdmin ? undefined : activeMerchantId,
      status: statusFilter,
      method: methodFilter,
    });
    if (res.error) {
      setError(res.error);
      setPayments([]);
      setSummary(null);
    } else {
      setPayments(res.data?.payments ?? []);
      setSummary(res.data?.summary ?? null);
    }
    setLoading(false);
  }, [accessToken, isAdmin, activeMerchantId, statusFilter, methodFilter]);

  useEffect(() => {
    void loadPayments();
  }, [loadPayments]);

  const columns: DataTableColumn<PaymentRecord>[] = useMemo(
    () => [
      {
        key: 'ref',
        header: 'Reference',
        render: (row) => (
          <div>
            <p className="font-mono text-xs font-medium text-[#111827] dark:text-[#F3F4F6]">
              {row.payment_reference}
            </p>
            <p className="text-[11px] text-[#6B7280]">{formatDate(row.created_at, language)}</p>
          </div>
        ),
      },
      {
        key: 'method',
        header: t('pos.paymentMethod'),
        render: (row) => (
          <span className="text-xs text-[#374151] dark:text-[#D1D5DB]">
            {row.method.replace(/_/g, ' ')}
          </span>
        ),
      },
      {
        key: 'providerRef',
        header: 'Provider Ref',
        render: (row) => (
          <span className="font-mono text-[11px] text-[#6B7280]">
            {row.provider_transaction_id || '—'}
          </span>
        ),
      },
      {
        key: 'amount',
        header: 'Amount (RWF)',
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs font-medium tabular-nums">
            {formatRWF(row.amount_rwf, language)}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('orders.colStatus'),
        render: (row) => (
          <span
            className={`text-xs font-medium ${
              row.status === 'paid'
                ? 'text-[#16A34A] dark:text-[#4ADE80]'
                : row.status === 'failed' || row.status === 'refunded'
                  ? 'text-[#DC2626] dark:text-[#F87171]'
                  : 'text-[#B45309] dark:text-[#FBBF24]'
            }`}
          >
            {row.status.replace(/_/g, ' ')}
          </span>
        ),
      },
    ],
    [language, t]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('payments.title')}
        description={t('payments.desc')}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void loadPayments()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#291E08] dark:text-[#FCD34D]">
        {t('payments.notice')}
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {summary && (
        <section className="grid grid-cols-2 divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0 dark:divide-[#272A30] dark:border-[#272A30] dark:bg-[#181A1D]">
          <div className="px-5 py-4">
            <p className="text-xs text-[#6B7280]">{t('payments.paidTotal')}</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#16A34A] dark:text-[#4ADE80]">
              {formatRWF(summary.paidTotalRwf, language)}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-[#6B7280]">{t('payments.pendingTotal')}</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
              {formatRWF(summary.pendingTotalRwf, language)}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-[#6B7280]">
              {t('payments.commission')} ({summary.commissionRate}%)
            </p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
              {formatRWF(summary.estimatedCommissionRwf, language)}
            </p>
          </div>
          <div className="px-5 py-4">
            <p className="text-xs text-[#6B7280]">{t('payments.netEarnings')}</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
              {formatRWF(summary.netMerchantEarningsRwf, language)}
            </p>
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | PaymentStatus)}
          className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
        >
          <option value="all">All statuses</option>
          <option value="paid">Paid</option>
          <option value="awaiting_confirmation">Awaiting confirmation</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
          <option value="refunded">Refunded</option>
        </select>
        <select
          value={methodFilter}
          onChange={(e) => setMethodFilter(e.target.value as 'all' | PaymentMethod)}
          className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
        >
          <option value="all">All methods</option>
          <option value="manual_cash">Cash</option>
          <option value="manual_bank">Bank transfer</option>
          <option value="mtn_momo">MTN MoMo</option>
          <option value="airtel_money">Airtel Money</option>
        </select>
      </div>

      <DataTable
        columns={columns}
        rows={payments}
        rowKey={(row) => row.id}
        loading={loading}
        emptyIcon={<CreditCard className="h-5 w-5" />}
        emptyTitle={t('payments.emptyTitle')}
        emptyDescription="Payments recorded from orders, POS sales, and Adeniwe settlements will appear here."
      />
    </div>
  );
}
