import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Download,
  ExternalLink,
  FileText,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  adminApproveMerchant,
  adminGetMerchant,
  adminListMerchants,
  adminReactivateMerchant,
  adminRejectMerchant,
  adminSuspendMerchant,
  getPlatformCommissions,
  type AdminMerchantDetailResponse,
} from '../../lib/api';
import { formatDate, formatRWF } from '../../lib/format';
import type { CommissionReport, MerchantRecord, MerchantStatus } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

type StatusFilter = 'all' | MerchantStatus;
type ActionType = 'approve' | 'reject' | 'suspend' | 'reactivate';

function statusColor(status: MerchantStatus): string {
  switch (status) {
    case 'approved':
      return 'text-[#16A34A] dark:text-[#4ADE80]';
    case 'pending':
      return 'text-[#B45309] dark:text-[#FBBF24]';
    case 'rejected':
    case 'suspended':
      return 'text-[#DC2626] dark:text-[#F87171]';
  }
}

export function AdminMerchantsView() {
  const { authSession, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [mainTab, setMainTab] = useState<'merchants' | 'commissions'>('merchants');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [search, setSearch] = useState('');
  const [merchants, setMerchants] = useState<MerchantRecord[]>([]);
  const [commissions, setCommissions] = useState<CommissionReport | null>(null);
  const [commLoading, setCommLoading] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detail, setDetail] = useState<AdminMerchantDetailResponse | null>(null);

  const [pendingAction, setPendingAction] = useState<{
    merchant: MerchantRecord;
    action: ActionType;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadMerchants = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await adminListMerchants(accessToken, {
      status: statusFilter,
      search,
    });
    if (res.error) {
      setError(res.error);
      setMerchants([]);
    } else {
      setMerchants(res.data?.merchants ?? []);
    }
    setLoading(false);
  }, [accessToken, statusFilter, search]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMerchants();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadMerchants]);

  const loadCommissions = useCallback(async () => {
    if (!accessToken) return;
    setCommLoading(true);
    const res = await getPlatformCommissions(accessToken);
    setCommLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setCommissions(res.data);
  }, [accessToken]);

  useEffect(() => {
    if (mainTab === 'commissions') {
      void loadCommissions();
    }
  }, [mainTab, loadCommissions]);

  const handleExportCsv = () => {
    const safeCell = (val: unknown) => {
      const s = String(val ?? '').replace(/\r?\n/g, ' ');
      const neutralized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const header = 'Business,Category,Owner,District,Status,Commission %,Shops,Products,Staff';
    const lines = merchants.map((m) =>
      [
        m.business_name,
        m.business_category,
        m.owner_profile?.full_name ?? '',
        m.district,
        m.status,
        m.commission_rate,
        m.shop_count ?? 0,
        m.product_count ?? 0,
        m.staff_count ?? 0,
      ]
        .map(safeCell)
        .join(',')
    );
    const blob = new Blob([[header, ...lines].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'eduka-merchants.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const openDetails = async (merchantId: string) => {
    if (!accessToken) return;
    setSelectedId(merchantId);
    setDetail(null);
    setDetailLoading(true);
    const res = await adminGetMerchant(accessToken, merchantId);
    setDetailLoading(false);
    if (res.data) {
      setDetail(res.data);
    } else if (res.error) {
      setError(res.error);
      setSelectedId(null);
    }
  };

  const openActionModal = (merchant: MerchantRecord, action: ActionType) => {
    setPendingAction({ merchant, action });
    setReason('');
    setActionError(null);
  };

  const confirmAction = async () => {
    if (!pendingAction || !accessToken) return;
    const { merchant, action } = pendingAction;
    if ((action === 'reject' || action === 'suspend') && !reason.trim()) {
      setActionError('Please enter a reason.');
      return;
    }

    setActionBusy(true);
    setActionError(null);
    let res;
    if (action === 'approve') {
      res = await adminApproveMerchant(accessToken, merchant.id);
    } else if (action === 'reject') {
      res = await adminRejectMerchant(accessToken, merchant.id, reason.trim());
    } else if (action === 'suspend') {
      res = await adminSuspendMerchant(accessToken, merchant.id, reason.trim());
    } else {
      res = await adminReactivateMerchant(accessToken, merchant.id);
    }
    setActionBusy(false);

    if (res.error) {
      setActionError(res.error);
      return;
    }

    setActionFeedback(`Updated "${merchant.business_name}" (${action}).`);
    setPendingAction(null);
    await loadMerchants();
    if (selectedId === merchant.id) {
      void openDetails(merchant.id);
    }
  };

  const filterOptions = useMemo(
    () => [
      { value: 'all' as StatusFilter, label: t('common.all') },
      { value: 'pending' as StatusFilter, label: t('merchant.status.pending') },
      { value: 'approved' as StatusFilter, label: t('merchant.status.approved') },
      { value: 'rejected' as StatusFilter, label: t('merchant.status.rejected') },
      { value: 'suspended' as StatusFilter, label: t('merchant.status.suspended') },
    ],
    [t]
  );

  const columns: DataTableColumn<MerchantRecord>[] = useMemo(
    () => [
      {
        key: 'business',
        header: t('admin.merchants.colBusiness'),
        render: (row) => (
          <div className="min-w-[180px] py-1">
            <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">{row.business_name}</p>
            <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
              {row.business_category || '—'}
            </p>
          </div>
        ),
      },
      {
        key: 'owner',
        header: t('admin.merchants.colOwner'),
        render: (row) => (
          <div className="min-w-[150px] py-1">
            <p className="text-[13px]">{row.owner_profile?.full_name || '—'}</p>
            <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
              {row.owner_profile?.email || row.phone || '—'}
            </p>
          </div>
        ),
      },
      {
        key: 'location',
        header: t('admin.merchants.colLocation'),
        render: (row) => (
          <span className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
            {[row.district, row.sector].filter(Boolean).join(' · ') || '—'}
          </span>
        ),
      },
      {
        key: 'counts',
        header: t('admin.merchants.colCounts'),
        render: (row) => (
          <span className="font-mono text-xs tabular-nums text-[#4B5563] dark:text-[#9CA3AF]">
            {row.shop_count ?? 0} · {row.product_count ?? 0} · {row.staff_count ?? 0}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('admin.merchants.colStatus'),
        render: (row) => (
          <span className={`text-xs font-medium whitespace-nowrap ${statusColor(row.status)}`}>
            {t(`merchant.status.${row.status}`)}
          </span>
        ),
      },
      {
        key: 'actions',
        header: t('admin.merchants.colActions'),
        align: 'right',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => void openDetails(row.id)}>
              {t('admin.merchants.inspect')}
            </Button>
            {row.status === 'pending' && (
              <>
                <Button variant="primary" size="sm" onClick={() => openActionModal(row, 'approve')}>
                  {t('admin.merchants.approve')}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => openActionModal(row, 'reject')}>
                  {t('admin.merchants.reject')}
                </Button>
              </>
            )}
            {row.status === 'approved' && (
              <Button variant="secondary" size="sm" onClick={() => openActionModal(row, 'suspend')}>
                {t('admin.merchants.suspend')}
              </Button>
            )}
            {row.status === 'suspended' && (
              <Button variant="primary" size="sm" onClick={() => openActionModal(row, 'reactivate')}>
                {t('admin.merchants.reactivate')}
              </Button>
            )}
          </div>
        ),
      },
    ],
    [t]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('admin.merchants.title')}
        description={t('admin.merchants.desc')}
        actions={
          <div className="flex items-center gap-2">
            {mainTab === 'merchants' && merchants.length > 0 && (
              <Button variant="secondary" size="sm" onClick={handleExportCsv}>
                <Download className="h-3.5 w-3.5" />
                CSV
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => (mainTab === 'merchants' ? void loadMerchants() : void loadCommissions())}
              disabled={loading || commLoading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading || commLoading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      <FilterTabs
        ariaLabel="Admin merchants section"
        value={mainTab}
        onChange={setMainTab}
        options={[
          { value: 'merchants', label: t('admin.commissions.tabMerchants') },
          { value: 'commissions', label: t('admin.commissions.tabCommissions') },
        ]}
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

      {actionFeedback && (
        <div className="flex items-center justify-between rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-sm text-[#15803D] dark:border-[#14532D] dark:bg-[#0D2316] dark:text-[#86EFAC]">
          <span>{actionFeedback}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            className="cursor-pointer text-xs font-medium hover:underline"
          >
            {t('common.close')}
          </button>
        </div>
      )}

      {mainTab === 'merchants' ? (
        <DataTable
          columns={columns}
          rows={merchants}
          rowKey={(row) => row.id}
          loading={loading}
          searchValue={search}
          onSearchChange={setSearch}
          searchPlaceholder={t('admin.merchants.search')}
          toolbarEnd={
            <FilterTabs
              options={filterOptions}
              value={statusFilter}
              onChange={setStatusFilter}
              ariaLabel="Filter merchants by status"
            />
          }
          emptyIcon={<Building2 className="h-5 w-5" />}
          emptyTitle={t('admin.merchants.emptyTitle')}
          emptyDescription={t('admin.merchants.emptyBody')}
        />
      ) : (
        <div className="space-y-6">
          <section className="grid grid-cols-1 divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0 dark:divide-[#272A30] dark:border-[#272A30] dark:bg-[#181A1D]">
            <div className="px-5 py-4">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {t('admin.commissions.officialSales')}
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {formatRWF(commissions?.officialStoreSalesRwf ?? 0, language)}
              </p>
              <p className="mt-0.5 text-xs text-[#6B7280]">
                {commissions?.officialStoreOrders ?? 0} completed orders (0% commission)
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {t('admin.commissions.merchantGross')}
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {formatRWF(commissions?.merchantGrossSalesRwf ?? 0, language)}
              </p>
              <p className="mt-0.5 text-xs text-[#6B7280]">Independent merchants only</p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {t('admin.commissions.totalCommission')}
              </p>
              <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                {formatRWF(commissions?.totalCommissionsRwf ?? 0, language)}
              </p>
              <p className="mt-0.5 text-xs text-[#6B7280]">From completed merchant orders</p>
            </div>
          </section>

          <Card padding="none">
            <div className="border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
              <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Merchant Commission Breakdown
              </h2>
            </div>
            {commLoading ? (
              <p className="px-5 py-6 text-sm text-[#6B7280]">{t('common.loading')}</p>
            ) : !commissions || commissions.merchants.length === 0 ? (
              <p className="px-5 py-6 text-sm text-[#6B7280]">{t('common.noData')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-[#E5E7EB] text-xs text-[#6B7280] dark:border-[#272A30] dark:text-[#9CA3AF]">
                    <tr>
                      <th className="px-5 py-3 font-medium">Business</th>
                      <th className="px-5 py-3 font-medium text-right">Rate</th>
                      <th className="px-5 py-3 font-medium text-right">Orders</th>
                      <th className="px-5 py-3 font-medium text-right">Gross Sales</th>
                      <th className="px-5 py-3 font-medium text-right">Commission</th>
                      <th className="px-5 py-3 font-medium text-right">Net Earnings</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                    {commissions.merchants.map((m) => (
                      <tr key={m.id}>
                        <td className="px-5 py-3 font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {m.businessName}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                          {m.commissionRate}%
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                          {m.orderCount}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                          {formatRWF(m.grossSalesRwf, language)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                          {formatRWF(m.commissionRwf, language)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-xs tabular-nums">
                          {formatRWF(m.netEarningsRwf, language)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* Detail inspection dialog */}
      <Dialog
        open={Boolean(selectedId)}
        onClose={() => {
          setSelectedId(null);
          setDetail(null);
        }}
        title={detail?.merchant.business_name ?? t('admin.merchants.inspect')}
        description={
          detail
            ? `${detail.merchant.business_category || 'Business'} · ${t(
                `merchant.status.${detail.merchant.status}`
              )}`
            : undefined
        }
        footer={
          detail ? (
            <>
              {detail.merchant.status === 'pending' && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => openActionModal(detail.merchant, 'reject')}
                  >
                    {t('admin.merchants.reject')}
                  </Button>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => openActionModal(detail.merchant, 'approve')}
                  >
                    {t('admin.merchants.approve')}
                  </Button>
                </>
              )}
              {detail.merchant.status === 'approved' && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => openActionModal(detail.merchant, 'suspend')}
                >
                  {t('admin.merchants.suspend')}
                </Button>
              )}
              {detail.merchant.status === 'suspended' && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => openActionModal(detail.merchant, 'reactivate')}
                >
                  {t('admin.merchants.reactivate')}
                </Button>
              )}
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
            </>
          ) : undefined
        }
      >
        {detailLoading || !detail ? (
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('common.loading')}</p>
        ) : (
          <div className="space-y-5 text-sm">
            <div className="grid grid-cols-2 gap-3 text-[13px]">
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Owner</p>
                <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                  {detail.merchant.owner_profile?.full_name || '—'}
                </p>
                <p className="text-xs text-[#6B7280]">{detail.merchant.owner_profile?.email || ''}</p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Contact</p>
                <p className="text-[#111827] dark:text-[#F3F4F6]">{detail.merchant.phone || '—'}</p>
                <p className="text-xs text-[#6B7280]">{detail.merchant.email || ''}</p>
              </div>
              <div className="col-span-2">
                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Location</p>
                <p className="text-[#111827] dark:text-[#F3F4F6]">
                  {[
                    detail.merchant.address_line,
                    detail.merchant.cell,
                    detail.merchant.sector,
                    detail.merchant.district,
                  ]
                    .filter(Boolean)
                    .join(', ') || '—'}
                </p>
              </div>
              {detail.merchant.business_description && (
                <div className="col-span-2">
                  <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">Description</p>
                  <p className="mt-0.5 text-[#374151] dark:text-[#D1D5DB]">
                    {detail.merchant.business_description}
                  </p>
                </div>
              )}
              {(detail.merchant.rejection_reason || detail.merchant.suspended_reason) && (
                <div className="col-span-2">
                  <p className="text-xs text-[#DC2626] dark:text-[#F87171]">Review note</p>
                  <p className="mt-0.5 text-[#B91C1C] dark:text-[#FCA5A5]">
                    {detail.merchant.rejection_reason || detail.merchant.suspended_reason}
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
              <p className="mb-2 text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {t('admin.merchants.docsTitle')}
              </p>
              {detail.merchant.documents.length === 0 ? (
                <p className="text-xs text-[#6B7280]">{t('admin.merchants.noDocs')}</p>
              ) : (
                <ul className="space-y-1.5">
                  {detail.merchant.documents.map((doc) => (
                    <li key={doc.path} className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 text-[#374151] dark:text-[#D1D5DB]">
                        <FileText className="h-3.5 w-3.5" />
                        {doc.name}
                      </span>
                      {doc.signedUrl && (
                        <a
                          href={doc.signedUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#0D6E52] hover:underline dark:text-[#2CA580]"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3 border-t border-[#E5E7EB] pt-4 text-xs dark:border-[#272A30]">
              <div>
                <p className="text-[#6B7280]">{t('nav.shops')}</p>
                <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                  {detail.shops.length}
                </p>
              </div>
              <div>
                <p className="text-[#6B7280]">{t('nav.products')}</p>
                <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                  {detail.products.length}
                </p>
              </div>
              <div>
                <p className="text-[#6B7280]">{t('nav.staff')}</p>
                <p className="mt-0.5 font-mono text-base font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                  {detail.staff.length}
                </p>
              </div>
            </div>

            {detail.products.length > 0 && (
              <div className="border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
                <p className="mb-2 text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Recent Products
                </p>
                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {detail.products.slice(0, 5).map((p) => (
                    <li key={p.id} className="flex items-center justify-between py-1.5 text-xs">
                      <span className="truncate text-[#374151] dark:text-[#D1D5DB]">{p.name}</span>
                      <span className="font-mono tabular-nums text-[#6B7280]">
                        {formatRWF(Number(p.price_rwf), language)} · {p.stock_quantity}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
              <p className="mb-2 text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {t('admin.merchants.logsTitle')}
              </p>
              {detail.activityLogs.length === 0 ? (
                <p className="text-xs text-[#6B7280]">{t('admin.merchants.noLogs')}</p>
              ) : (
                <ul className="space-y-2">
                  {detail.activityLogs.map((log) => (
                    <li key={log.id} className="text-xs">
                      <p className="text-[#111827] dark:text-[#F3F4F6]">{log.summary}</p>
                      <p className="text-[#6B7280] dark:text-[#8B929E]">
                        {log.action} · {formatDate(log.created_at, language)}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {detail.merchantActivityLogs && detail.merchantActivityLogs.length > 0 && (
              <div className="border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
                <p className="mb-2 text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Store Activity Log
                </p>
                <ul className="space-y-2">
                  {detail.merchantActivityLogs.slice(0, 12).map((log) => (
                    <li key={log.id} className="text-xs">
                      <p className="text-[#111827] dark:text-[#F3F4F6]">{log.summary}</p>
                      <p className="text-[#6B7280] dark:text-[#8B929E]">
                        {log.action} · {formatDate(log.created_at, language)}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Dialog>

      {/* Confirmation dialog for approve / reject / suspend / reactivate */}
      <Dialog
        open={Boolean(pendingAction)}
        onClose={() => setPendingAction(null)}
        title={
          pendingAction?.action === 'approve'
            ? t('admin.merchants.confirmApproveTitle')
            : pendingAction?.action === 'reactivate'
              ? t('admin.merchants.confirmReactivateTitle')
              : `${
                  pendingAction?.action === 'reject'
                    ? t('admin.merchants.reject')
                    : t('admin.merchants.suspend')
                } ${pendingAction?.merchant.business_name ?? ''}`
        }
        description={
          pendingAction?.action === 'approve'
            ? t('admin.merchants.confirmApproveBody')
            : pendingAction?.action === 'reactivate'
              ? t('admin.merchants.confirmReactivateBody')
              : undefined
        }
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setPendingAction(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={
                pendingAction?.action === 'reject' || pendingAction?.action === 'suspend'
                  ? 'danger'
                  : 'primary'
              }
              size="sm"
              disabled={actionBusy}
              onClick={() => void confirmAction()}
            >
              {actionBusy ? t('common.saving') : t('common.confirm')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {actionError && (
            <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{actionError}</p>
          )}
          {(pendingAction?.action === 'reject' || pendingAction?.action === 'suspend') && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('admin.merchants.reasonLabel')}
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
                placeholder="Explain clearly so the merchant knows the next step"
              />
            </div>
          )}
          {(pendingAction?.action === 'approve' || pendingAction?.action === 'reactivate') && (
            <p className="text-sm text-[#4B5563] dark:text-[#9CA3AF]">
              Target business:{' '}
              <span className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                {pendingAction.merchant.business_name}
              </span>
            </p>
          )}
        </div>
      </Dialog>
    </div>
  );
}
