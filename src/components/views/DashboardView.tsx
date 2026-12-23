import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Database, Inbox, RefreshCw } from 'lucide-react';
import {
  getAllowedRoutesForUser,
  getIntegrations,
  getRoleDefinition,
  NAV_ITEMS,
} from '../../config/navigation';
import { useApp } from '../../context/AppContext';
import { getMerchantDashboard } from '../../lib/api';
import { getCustomerSummary } from '../../lib/customerApi';
import { formatRWF } from '../../lib/format';
import type { CustomerSummary } from '../../types/customer';
import type { MerchantDashboardStats, RouteId, UserRole } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { FilterTabs } from '../ui/FilterTabs';
import { IconByName } from '../ui/IconByName';
import { PageHeader } from '../ui/PageHeader';

interface PlaceholderRecord {
  id: string;
  reference: string;
  entity: string;
  seller: string;
  amountRwf: number;
  status: string;
}

type TableFilter = 'all' | 'pending' | 'official' | 'merchant';

interface MetricSpec {
  labelKey: string;
  value: string;
  noteKey: string;
}

function getRoleMetrics(role: UserRole, language: 'en' | 'rw'): MetricSpec[] {
  const zeroRwf = formatRWF(0, language);
  switch (role) {
    case 'super_admin':
      return [
        { labelKey: 'dashboard.metrics.gmv', value: zeroRwf, noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.orders', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.merchants', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.debts', value: zeroRwf, noteKey: 'common.awaitingDb' },
      ];
    case 'merchant':
      return [
        { labelKey: 'dashboard.metrics.mySales', value: zeroRwf, noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.myStock', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.myPendingOrders', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.myDebts', value: zeroRwf, noteKey: 'common.awaitingDb' },
      ];
    case 'merchant_staff':
      return [
        { labelKey: 'dashboard.metrics.posToday', value: zeroRwf, noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.myPendingOrders', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.myStock', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.myDebts', value: zeroRwf, noteKey: 'common.awaitingDb' },
      ];
    case 'delivery_manager':
      return [
        { labelKey: 'dashboard.metrics.deliveriesActive', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.ridersOnline', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.deliveryFees', value: zeroRwf, noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.completedDrops', value: '0', noteKey: 'common.awaitingDb' },
      ];
    case 'delivery_rider':
      return [
        { labelKey: 'dashboard.metrics.assignedPickups', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.deliveriesActive', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.completedDrops', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.deliveryFees', value: zeroRwf, noteKey: 'common.awaitingDb' },
      ];
    case 'customer':
    default:
      return [
        { labelKey: 'dashboard.metrics.cartItems', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.savedOrders', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.deliveriesActive', value: '0', noteKey: 'common.awaitingDb' },
        { labelKey: 'dashboard.metrics.myDebts', value: zeroRwf, noteKey: 'common.awaitingDb' },
      ];
  }
}

export function DashboardView() {
  const {
    activeRole,
    authSession,
    merchantIds,
    merchantMemberships,
    activeMerchantId,
    hasApprovedMerchantAccess,
    schemaReady,
    setActiveRoute,
    setConfigGuideOpen,
    supabaseConfigured,
    supabaseStatus,
    supabaseError,
    recheckSupabaseConnection,
    language,
    t,
  } = useApp();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TableFilter>('all');
  const [merchantStats, setMerchantStats] = useState<MerchantDashboardStats | null>(null);
  const [merchantStatsError, setMerchantStatsError] = useState<string | null>(null);
  const [merchantStatsLoading, setMerchantStatsLoading] = useState(false);
  const [customerSummary, setCustomerSummary] = useState<CustomerSummary | null>(null);
  const [customerSummaryLoading, setCustomerSummaryLoading] = useState(false);

  const isMerchantWorkspace =
    activeRole === 'merchant' ||
    activeRole === 'merchant_staff' ||
    merchantMemberships.some((m) => m.status === 'approved');
  const showLiveMerchantDashboard =
    isMerchantWorkspace && activeRole !== 'super_admin' && hasApprovedMerchantAccess;
  const showLiveCustomerDashboard = activeRole === 'customer' && !showLiveMerchantDashboard;
  const nonApprovedOwnerMembership = merchantMemberships.find(
    (m) => m.isOwner && m.status !== 'approved'
  );

  useEffect(() => {
    if (!showLiveMerchantDashboard || !authSession?.access_token) {
      setMerchantStats(null);
      setMerchantStatsError(null);
      return;
    }
    let active = true;
    setMerchantStatsLoading(true);
    setMerchantStatsError(null);
    void getMerchantDashboard(authSession.access_token, activeMerchantId).then((res) => {
      if (!active) return;
      if (res.error) {
        setMerchantStatsError(res.error);
        setMerchantStats(null);
      } else {
        setMerchantStats(res.data?.stats ?? null);
      }
      setMerchantStatsLoading(false);
    });
    return () => {
      active = false;
    };
  }, [showLiveMerchantDashboard, authSession?.access_token, activeMerchantId]);

  useEffect(() => {
    if (!showLiveCustomerDashboard || !authSession?.access_token) {
      setCustomerSummary(null);
      return;
    }
    let active = true;
    setCustomerSummaryLoading(true);
    void getCustomerSummary(authSession.access_token).then((res) => {
      if (!active) return;
      if (res.data?.summary) setCustomerSummary(res.data.summary);
      setCustomerSummaryLoading(false);
    });
    return () => {
      active = false;
    };
  }, [showLiveCustomerDashboard, authSession?.access_token]);

  const roleDef = getRoleDefinition(activeRole);
  const allowedRoutes = useMemo(
    () => getAllowedRoutesForUser(activeRole, merchantMemberships),
    [activeRole, merchantMemberships]
  );

  const metrics: MetricSpec[] = useMemo(() => {
    if (showLiveMerchantDashboard && merchantStats) {
      return [
        {
          labelKey: 'merchant.dash.salesRevenue',
          value: formatRWF(merchantStats.salesRevenueRwf, language),
          noteKey: 'merchant.dash.liveFromDb',
        },
        {
          labelKey: 'merchant.dash.totalProducts',
          value: `${merchantStats.totalProducts} (${merchantStats.activeProducts} active)`,
          noteKey: 'merchant.dash.liveFromDb',
        },
        {
          labelKey: 'merchant.dash.totalOrders',
          value: `${merchantStats.totalOrders} (${merchantStats.pendingOrders} pending)`,
          noteKey: 'merchant.dash.liveFromDb',
        },
        {
          labelKey: 'merchant.dash.outstandingDebts',
          value: formatRWF(merchantStats.outstandingDebtsRwf, language),
          noteKey: 'merchant.dash.liveFromDb',
        },
      ];
    }
    if (showLiveMerchantDashboard && merchantStatsLoading) {
      return [
        { labelKey: 'merchant.dash.salesRevenue', value: '…', noteKey: 'common.loading' },
        { labelKey: 'merchant.dash.totalProducts', value: '…', noteKey: 'common.loading' },
        { labelKey: 'merchant.dash.totalOrders', value: '…', noteKey: 'common.loading' },
        { labelKey: 'merchant.dash.outstandingDebts', value: '…', noteKey: 'common.loading' },
      ];
    }
    if (showLiveCustomerDashboard && customerSummary) {
      return [
        {
          labelKey: 'dashboard.metrics.cartItems',
          value: String(customerSummary.cartItemsCount),
          noteKey: 'merchant.dash.liveFromDb',
        },
        {
          labelKey: 'dashboard.metrics.savedOrders',
          value: `${customerSummary.activeOrdersCount} (${customerSummary.totalOrdersCount} total)`,
          noteKey: 'merchant.dash.liveFromDb',
        },
        {
          labelKey: 'dashboard.metrics.deliveriesActive',
          value: String(customerSummary.activeDeliveriesCount),
          noteKey: 'merchant.dash.liveFromDb',
        },
        {
          labelKey: 'dashboard.metrics.myDebts',
          value: formatRWF(customerSummary.outstandingDebtsRwf, language),
          noteKey: 'merchant.dash.liveFromDb',
        },
      ];
    }
    if (showLiveCustomerDashboard && customerSummaryLoading) {
      return [
        { labelKey: 'dashboard.metrics.cartItems', value: '…', noteKey: 'common.loading' },
        { labelKey: 'dashboard.metrics.savedOrders', value: '…', noteKey: 'common.loading' },
        { labelKey: 'dashboard.metrics.deliveriesActive', value: '…', noteKey: 'common.loading' },
        { labelKey: 'dashboard.metrics.myDebts', value: '…', noteKey: 'common.loading' },
      ];
    }
    return getRoleMetrics(activeRole, language);
  }, [
    activeRole,
    customerSummary,
    customerSummaryLoading,
    language,
    merchantStats,
    merchantStatsLoading,
    showLiveCustomerDashboard,
    showLiveMerchantDashboard,
  ]);

  const integrations = useMemo(
    () => getIntegrations(supabaseConfigured),
    [supabaseConfigured]
  );

  const accessibleModules = useMemo(() => {
    const exclude: RouteId[] = ['dashboard', 'settings', 'roles', 'integrations'];
    return NAV_ITEMS.filter(
      (item) => allowedRoutes.includes(item.id) && !exclude.includes(item.id)
    );
  }, [allowedRoutes]);

  const columns: DataTableColumn<PlaceholderRecord>[] = useMemo(
    () => [
      {
        key: 'reference',
        header: t('dashboard.table.colRef'),
        render: (row) => <span className="font-mono text-xs">{row.reference}</span>,
      },
      {
        key: 'entity',
        header: t('dashboard.table.colEntity'),
        render: (row) => row.entity,
      },
      {
        key: 'seller',
        header: t('dashboard.table.colSeller'),
        render: (row) => row.seller,
      },
      {
        key: 'amount',
        header: t('dashboard.table.colAmount'),
        align: 'right',
        render: (row) => (
          <span className="font-mono text-xs tabular-nums">
            {formatRWF(row.amountRwf, language)}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('dashboard.table.colStatus'),
        render: (row) => row.status,
      },
    ],
    [language, t]
  );

  // Honest empty dataset — no fabricated database rows.
  const rows: PlaceholderRecord[] = [];

  const filterOptions = useMemo(
    () => [
      { value: 'all' as TableFilter, label: t('dashboard.table.filterAll') },
      { value: 'pending' as TableFilter, label: t('dashboard.table.filterPending') },
      { value: 'official' as TableFilter, label: t('dashboard.table.filterOfficial') },
      { value: 'merchant' as TableFilter, label: t('dashboard.table.filterMerchant') },
    ],
    [t]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${t(roleDef.labelKey)} ${t('nav.dashboard')}`}
        description={t(`dashboard.subtitle.${activeRole}`)}
        actions={
          roleDef.allowedRoutes.includes('integrations') ? (
            <Button variant="secondary" size="sm" onClick={() => setActiveRoute('integrations')}>
              {t('nav.integrations')}
            </Button>
          ) : undefined
        }
      />

      <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#272A30] dark:bg-[#181A1D]">
        <div className="flex items-start gap-3">
          {supabaseStatus === 'connected' ? (
            <CheckCircle2
              className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A] dark:text-[#4ADE80]"
              aria-hidden="true"
            />
          ) : (
            <Database
              className="mt-0.5 h-5 w-5 shrink-0 text-[#0D6E52] dark:text-[#2CA580]"
              aria-hidden="true"
            />
          )}
          <div>
            <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {!schemaReady
                ? t('dashboard.notice.schemaMissingTitle')
                : supabaseStatus === 'connected'
                  ? t('dashboard.notice.connectedTitle')
                  : supabaseStatus === 'checking'
                    ? t('dashboard.notice.checkingTitle')
                    : supabaseError
                      ? t('dashboard.notice.errorTitle')
                      : t('dashboard.notice.title')}
            </p>
            <p className="mt-0.5 text-[13px] leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
              {!schemaReady
                ? t('dashboard.notice.schemaMissingBody')
                : supabaseStatus === 'connected'
                  ? t('dashboard.notice.connectedBody')
                  : supabaseStatus === 'checking'
                    ? t('dashboard.notice.checkingBody')
                    : supabaseError ?? t('dashboard.notice.body')}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-center">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void recheckSupabaseConnection()}
            disabled={supabaseStatus === 'checking'}
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${supabaseStatus === 'checking' ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {supabaseStatus === 'checking' ? t('common.retrying') : t('common.testConnection')}
          </Button>
          {supabaseStatus !== 'connected' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setConfigGuideOpen(true)}
            >
              {t('dashboard.notice.cta')}
            </Button>
          )}
        </div>
      </div>

      {merchantStatsError && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>{merchantStatsError}</p>
            <p className="mt-1 text-xs opacity-80">{t('common.migrationNotice')}</p>
          </div>
        </div>
      )}

      {!hasApprovedMerchantAccess && nonApprovedOwnerMembership && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#272A30] dark:bg-[#181A1D]">
          <div>
            <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('merchant.dash.lockedTitle')} · {t(`merchant.status.${nonApprovedOwnerMembership.status}`)}
            </p>
            <p className="mt-0.5 text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
              {t('merchant.dash.lockedBody')}
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => setActiveRoute('merchant_apply')}>
            {t('merchant.dash.viewApplication')}
          </Button>
        </div>
      )}

      {activeRole === 'customer' && merchantMemberships.length === 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#272A30] dark:bg-[#181A1D]">
          <div>
            <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('merchant.apply.ctaLabel')}
            </p>
            <p className="mt-0.5 text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
              {t('merchant.apply.ctaDesc')}
            </p>
          </div>
          <Button variant="primary" size="sm" onClick={() => setActiveRoute('merchant_apply')}>
            {t('nav.merchantApply')}
          </Button>
        </div>
      )}

      <section
        aria-label="Key metrics"
        className="grid grid-cols-1 divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 dark:divide-[#272A30] dark:border-[#272A30] dark:bg-[#181A1D]"
      >
        {metrics.map((metric, idx) => (
          <div
            key={metric.labelKey}
            className={`px-5 py-4 ${
              idx % 2 === 1 ? 'sm:border-l sm:border-[#E5E7EB] dark:sm:border-[#272A30]' : ''
            } ${
              idx >= 2
                ? 'sm:border-t sm:border-[#E5E7EB] lg:border-t-0 dark:sm:border-[#272A30]'
                : ''
            } ${
              idx > 0 ? 'lg:border-l lg:border-[#E5E7EB] dark:lg:border-[#272A30]' : ''
            }`}
          >
            <p className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
              {t(metric.labelKey)}
            </p>
            <p className="mt-2 font-mono text-[22px] font-semibold tracking-tight text-[#111827] tabular-nums dark:text-[#F3F4F6]">
              {metric.value}
            </p>
            <p className="mt-1 text-xs text-[#6B7280] dark:text-[#8B929E]">
              {t(metric.noteKey)}
            </p>
          </div>
        ))}
      </section>

      {showLiveMerchantDashboard && merchantStats && (
        <div className="space-y-6">
          <section
            aria-label="Merchant breakdown"
            className="grid grid-cols-2 divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white sm:grid-cols-3 lg:grid-cols-6 sm:divide-y-0 dark:divide-[#272A30] dark:border-[#272A30] dark:bg-[#181A1D]"
          >
            <div className="px-4 py-3.5">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Low Stock</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#B45309] dark:text-[#FBBF24]">
                {merchantStats.lowStockProducts ?? 0}
              </p>
            </div>
            <div className="px-4 py-3.5 border-l border-[#E5E7EB] dark:border-[#272A30]">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">{t('merchant.dash.outOfStock')}</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#DC2626] dark:text-[#F87171]">
                {merchantStats.outOfStockProducts}
              </p>
            </div>
            <div className="px-4 py-3.5 lg:border-l lg:border-[#E5E7EB] dark:lg:border-[#272A30]">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Processing</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {merchantStats.processingOrders ?? 0}
              </p>
            </div>
            <div className="px-4 py-3.5 border-l border-[#E5E7EB] dark:border-[#272A30]">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Cancelled</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                {merchantStats.cancelledOrders ?? 0}
              </p>
            </div>
            <div className="px-4 py-3.5 lg:border-l lg:border-[#E5E7EB] dark:lg:border-[#272A30]">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Commission ({merchantStats.commissionRate ?? 5}%)
              </p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {formatRWF(merchantStats.estimatedCommissionRwf ?? 0, language)}
              </p>
            </div>
            <div className="px-4 py-3.5 border-l border-[#E5E7EB] dark:border-[#272A30]">
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">Net Earnings</p>
              <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                {formatRWF(merchantStats.netEarningsRwf ?? 0, language)}
              </p>
            </div>
          </section>

          {merchantStats.salesTrend && merchantStats.salesTrend.length > 0 && (
            <Card>
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    14-Day Sales Trend
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    Completed order revenue (RWF)
                  </p>
                </div>
                <span className="font-mono text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  {merchantStats.completedOrders} completed · {merchantStats.archivedProducts ?? 0} archived
                </span>
              </div>
              {(() => {
                const trend = merchantStats.salesTrend!;
                const maxRev = Math.max(...trend.map((d) => d.revenueRwf), 1);
                return (
                  <div className="flex h-36 items-end gap-1.5 sm:gap-2">
                    {trend.map((day) => {
                      const pct = Math.max((day.revenueRwf / maxRev) * 100, day.revenueRwf > 0 ? 6 : 2);
                      return (
                        <div key={day.date} className="flex flex-1 flex-col items-center gap-1.5">
                          <div
                            title={`${day.date}: ${formatRWF(day.revenueRwf, language)} (${day.orders} orders)`}
                            className={`w-full rounded-t transition-all ${
                              day.revenueRwf > 0
                                ? 'bg-[#0D6E52] dark:bg-[#2CA580]'
                                : 'bg-[#E5E7EB] dark:bg-[#272A30]'
                            }`}
                            style={{ height: `${pct}%` }}
                          />
                          <span className="text-[10px] font-mono text-[#6B7280] dark:text-[#8B929E]">
                            {day.date.slice(8)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </Card>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card padding="none">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Recent Orders
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveRoute('orders')}
                  className="cursor-pointer text-xs font-medium text-[#0D6E52] hover:underline dark:text-[#2CA580]"
                >
                  {t('common.viewAll')}
                </button>
              </div>
              {!merchantStats.recentOrders || merchantStats.recentOrders.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  {t('common.noData')}
                </p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {merchantStats.recentOrders.map((ord) => (
                    <li key={ord.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {ord.order_number}
                        </p>
                        <p className="text-[#6B7280] dark:text-[#8B929E]">
                          {ord.source.toUpperCase()} · {ord.status.replace(/_/g, ' ')}
                        </p>
                      </div>
                      <span className="font-mono font-medium tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {formatRWF(ord.total_rwf, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding="none">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  Recent Transactions
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveRoute('payments')}
                  className="cursor-pointer text-xs font-medium text-[#0D6E52] hover:underline dark:text-[#2CA580]"
                >
                  {t('common.viewAll')}
                </button>
              </div>
              {!merchantStats.recentTransactions || merchantStats.recentTransactions.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                  {t('common.noData')}
                </p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
                  {merchantStats.recentTransactions.map((tx) => (
                    <li key={tx.id} className="flex items-center justify-between gap-3 px-5 py-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-mono font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {tx.payment_reference}
                        </p>
                        <p className="text-[#6B7280] dark:text-[#8B929E]">
                          {tx.method.replace(/_/g, ' ')} ·{' '}
                          <span
                            className={
                              tx.status === 'paid'
                                ? 'text-[#16A34A] dark:text-[#4ADE80]'
                                : 'text-[#B45309] dark:text-[#FBBF24]'
                            }
                          >
                            {tx.status.replace(/_/g, ' ')}
                          </span>
                        </p>
                      </div>
                      <span className="font-mono font-medium tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                        {formatRWF(tx.amount_rwf, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section className="space-y-3">
            <div className="flex items-end justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('dashboard.sections.recentActivity')}
                </h2>
                <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
                  {t('dashboard.sections.recentActivityDesc')}
                </p>
              </div>
            </div>

            <DataTable
              columns={columns}
              rows={rows}
              rowKey={(row) => row.id}
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder={t('common.search')}
              toolbarEnd={
                <FilterTabs
                  options={filterOptions}
                  value={filter}
                  onChange={setFilter}
                  ariaLabel="Filter records"
                />
              }
              emptyIcon={<Inbox className="h-5 w-5" />}
              emptyTitle={t('dashboard.table.emptyTitle')}
              emptyDescription={t('dashboard.table.emptyBody')}
              emptyActionLabel={t('dashboard.notice.cta')}
              onEmptyAction={() => setConfigGuideOpen(true)}
            />
          </section>

          <Card padding="none">
            <div className="border-b border-[#E5E7EB] px-5 py-4 dark:border-[#272A30]">
              <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {t('dashboard.sections.modules')}
              </h2>
              <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
                {t('dashboard.sections.modulesDesc')}
              </p>
            </div>
            <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
              {accessibleModules.map((mod) => (
                <li key={mod.id}>
                  <button
                    type="button"
                    onClick={() => setActiveRoute(mod.id)}
                    className="group flex w-full items-center justify-between gap-4 px-5 py-3.5 text-left transition-colors hover:bg-[#F7F7F8] cursor-pointer dark:hover:bg-[#1F2226]"
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <IconByName
                        name={mod.iconName}
                        className="h-[18px] w-[18px] shrink-0 text-[#0D6E52] dark:text-[#2CA580]"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                          {t(`modules.${mod.id}.title`)}
                        </p>
                        <p className="mt-0.5 truncate text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
                          {t(`modules.${mod.id}.desc`)}
                        </p>
                      </div>
                    </div>
                    <ArrowRight
                      className="h-4 w-4 shrink-0 text-[#9CA3AF] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#111827] dark:group-hover:text-[#F3F4F6]"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <Card padding="none">
            <div className="flex items-start justify-between gap-3 border-b border-[#E5E7EB] px-5 py-4 dark:border-[#272A30]">
              <div>
                <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('dashboard.sections.integrations')}
                </h2>
                <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
                  {t('dashboard.sections.integrationsDesc')}
                </p>
              </div>
              {roleDef.allowedRoutes.includes('integrations') && (
                <button
                  type="button"
                  onClick={() => setActiveRoute('integrations')}
                  className="text-xs font-medium text-[#0D6E52] hover:underline whitespace-nowrap shrink-0 cursor-pointer dark:text-[#2CA580]"
                >
                  {t('common.viewAll')}
                </button>
              )}
            </div>
            <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
              {integrations.map((item) => {
                const isSupabaseRow = item.id === 'supabase';
                const statusText = isSupabaseRow
                  ? supabaseStatus === 'connected'
                    ? t('common.connected')
                    : supabaseStatus === 'checking'
                      ? t('common.checking')
                      : t('common.connectionError')
                  : item.configured
                    ? t('common.configured')
                    : t('common.notConfigured');
                const isPositive = isSupabaseRow
                  ? supabaseStatus === 'connected'
                  : item.configured;
                return (
                  <li key={item.id} className="px-5 py-3.5">
                    <div className="flex items-center justify-between gap-3">
                      <p className="truncate text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
                        {item.name}
                      </p>
                      <span
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                          isPositive
                            ? 'text-[#16A34A] dark:text-[#4ADE80]'
                            : 'text-[#6B7280] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {statusText}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-[#6B7280] dark:text-[#8B929E]">
                      {language === 'rw' ? item.descriptionRw : item.descriptionEn}
                    </p>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card>
            <h2 className="text-base font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t(roleDef.labelKey)}
            </h2>
            <p className="mt-1 text-[13px] leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
              {t(roleDef.descriptionKey)}
            </p>
            <p className="mt-3 border-t border-[#E5E7EB] pt-3 text-xs text-[#6B7280] dark:border-[#272A30] dark:text-[#8B929E]">
              {merchantIds.length > 0
                ? `${merchantIds.length} linked merchant${merchantIds.length === 1 ? '' : 's'}`
                : t('common.authSessionLabel')}
            </p>
            {roleDef.allowedRoutes.includes('roles') && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setActiveRoute('roles')}
                className="mt-4 w-full"
              >
                {t('nav.roles')}
              </Button>
            )}
          </Card>
        </aside>
      </div>
    </div>
  );
}
