import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, RefreshCw, Users } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getCustomerDetail, listCustomers } from '../../lib/api';
import { formatDate, formatRWF } from '../../lib/format';
import type { CustomerDebtRecord, MerchantCustomerRecord, OrderStatus } from '../../types/domain';
import { Button } from '../ui/Button';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { PageHeader } from '../ui/PageHeader';

export function MerchantCustomersView() {
  const { authSession, activeRole, activeMerchantId, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isAdmin = activeRole === 'super_admin';

  const [customers, setCustomers] = useState<MerchantCustomerRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [detail, setDetail] = useState<{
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
  } | null>(null);

  const loadCustomers = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listCustomers(accessToken, {
      merchantId: isAdmin ? undefined : activeMerchantId,
      search,
    });
    if (res.error) {
      setError(res.error);
      setCustomers([]);
    } else {
      setCustomers(res.data?.customers ?? []);
    }
    setLoading(false);
  }, [accessToken, isAdmin, activeMerchantId, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCustomers();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadCustomers]);

  const openDetail = async (id: string) => {
    if (!accessToken) return;
    const res = await getCustomerDetail(accessToken, id);
    if (res.error || !res.data) {
      setError(res.error ?? 'Failed to load customer.');
      return;
    }
    setDetail(res.data);
  };

  const columns: DataTableColumn<MerchantCustomerRecord>[] = useMemo(
    () => [
      {
        key: 'name',
        header: t('orders.colCustomer'),
        render: (row) => (
          <div>
            <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">{row.full_name}</p>
            <p className="text-xs text-[#6B7280]">{row.email || row.phone || '—'}</p>
          </div>
        ),
      },
      {
        key: 'orders',
        header: 'Orders',
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs tabular-nums">{row.order_count ?? 0}</span>
        ),
      },
      {
        key: 'spent',
        header: 'Total Spent (RWF)',
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs tabular-nums">
            {formatRWF(row.total_spent_rwf ?? 0, language)}
          </span>
        ),
      },
      {
        key: 'debt',
        header: t('pos.balance'),
        align: 'right',
        render: (row) => (
          <span
            className={`font-mono text-xs font-medium tabular-nums ${
              (row.outstanding_debt_rwf ?? 0) > 0
                ? 'text-[#DC2626] dark:text-[#F87171]'
                : 'text-[#6B7280]'
            }`}
          >
            {formatRWF(row.outstanding_debt_rwf ?? 0, language)}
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

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('customers.title')}
        description={t('customers.desc')}
        actions={
          <Button variant="secondary" size="sm" onClick={() => void loadCustomers()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={customers}
        rowKey={(row) => row.id}
        loading={loading}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('customers.search')}
        emptyIcon={<Users className="h-5 w-5" />}
        emptyTitle={t('customers.emptyTitle')}
        emptyDescription="Customers added through POS sales or Adeniwe debt entries will appear here."
      />

      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail?.customer.full_name ?? ''}
        description={detail?.customer.phone ?? detail?.customer.email ?? undefined}
        footer={
          <Button variant="secondary" size="sm" onClick={() => setDetail(null)}>
            {t('common.close')}
          </Button>
        }
      >
        {detail && (
          <div className="space-y-4 text-xs">
            <div>
              <p className="mb-1.5 font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Purchase History
              </p>
              {detail.orders.length === 0 ? (
                <p className="text-[#6B7280]">No orders recorded.</p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {detail.orders.map((o) => (
                    <li key={o.id} className="flex justify-between py-1.5">
                      <span>
                        <span className="font-mono font-medium">{o.order_number}</span> · {formatDate(o.created_at, language)}
                      </span>
                      <span className="font-mono tabular-nums">{formatRWF(o.total_rwf, language)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
              <p className="mb-1.5 font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Adeniwe Debts
              </p>
              {detail.debts.length === 0 ? (
                <p className="text-[#6B7280]">No debts recorded.</p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {detail.debts.map((d) => (
                    <li key={d.id} className="flex justify-between py-1.5">
                      <span>
                        <span className="font-mono font-medium">{d.reference_code}</span> · {d.status}
                      </span>
                      <span className="font-mono tabular-nums text-[#DC2626] dark:text-[#F87171]">
                        {formatRWF(d.outstanding_balance_rwf, language)}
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
