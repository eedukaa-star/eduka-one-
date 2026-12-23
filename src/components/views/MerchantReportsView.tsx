import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Download, Printer, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { downloadAuthenticatedCsv, getReportSummary } from '../../lib/api';
import { formatRWF } from '../../lib/format';
import type { ReportSummary } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

export function MerchantReportsView() {
  const { authSession, activeRole, activeMerchantId, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isAdmin = activeRole === 'super_admin';

  const [period, setPeriod] = useState<'day' | 'week' | 'month' | 'custom'>('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [report, setReport] = useState<ReportSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await getReportSummary(accessToken, {
      merchantId: isAdmin ? undefined : activeMerchantId,
      period,
      from: period === 'custom' && from ? from : undefined,
      to: period === 'custom' && to ? to : undefined,
    });
    if (res.error) {
      setError(res.error);
      setReport(null);
    } else {
      setReport(res.data);
    }
    setLoading(false);
  }, [accessToken, isAdmin, activeMerchantId, period, from, to]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const handleExport = async () => {
    if (!accessToken) return;
    setExporting(true);
    const q = new URLSearchParams();
    q.set('period', period);
    if (!isAdmin && activeMerchantId) q.set('merchantId', activeMerchantId);
    if (period === 'custom' && from) q.set('from', from);
    if (period === 'custom' && to) q.set('to', to);
    const res = await downloadAuthenticatedCsv(
      `/api/reports/export?${q.toString()}`,
      accessToken,
      'eduka-sales-report.csv'
    );
    setExporting(false);
    if (!res.ok && res.error) setError(res.error);
  };

  const maxTrendRev = Math.max(...(report?.trend.map((d) => d.revenueRwf) ?? [1]), 1);

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('reports.title')}
        description={t('reports.desc')}
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              {t('reports.print')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void handleExport()} disabled={exporting}>
              <Download className="h-3.5 w-3.5" />
              {t('orders.exportCsv')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => void loadReport()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-3">
        <FilterTabs
          ariaLabel="Report period"
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'day', label: t('reports.day') },
            { value: 'week', label: t('reports.week') },
            { value: 'month', label: t('reports.month') },
            { value: 'custom', label: t('reports.custom') },
          ]}
        />
        {period === 'custom' && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
            />
            <span className="text-xs text-[#6B7280]">–</span>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="h-9 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {loading && !report ? (
        <p className="text-sm text-[#6B7280]">{t('common.loading')}</p>
      ) : report ? (
        <div className="space-y-6">
          <section className="grid grid-cols-2 divide-y divide-[#E5E7EB] rounded-xl border border-[#E5E7EB] bg-white lg:grid-cols-4 lg:divide-x lg:divide-y-0 dark:divide-[#272A30] dark:border-[#272A30] dark:bg-[#181A1D]">
            <div className="px-5 py-4">
              <p className="text-xs text-[#6B7280]">Gross Revenue</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {formatRWF(report.sales.grossRevenueRwf, language)}
              </p>
              <p className="text-[11px] text-[#6B7280]">
                {report.sales.completedCount} completed · {report.sales.cancelledCount} cancelled
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs text-[#6B7280]">
                Commission ({report.sales.commissionRate}%)
              </p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {formatRWF(report.sales.estimatedCommissionRwf, language)}
              </p>
              <p className="text-[11px] text-[#6B7280]">
                Net: {formatRWF(report.sales.netEarningsRwf, language)}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs text-[#6B7280]">Inventory Value</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#111827] dark:text-[#F3F4F6]">
                {formatRWF(report.inventory.inventoryRetailValueRwf, language)}
              </p>
              <p className="text-[11px] text-[#6B7280]">
                {report.inventory.lowStockCount} low · {report.inventory.outOfStockCount} out
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs text-[#6B7280]">Open Adeniwe Debts</p>
              <p className="mt-1 font-mono text-lg font-semibold tabular-nums text-[#DC2626] dark:text-[#F87171]">
                {formatRWF(report.debts.totalOutstandingDebtRwf, language)}
              </p>
              <p className="text-[11px] text-[#6B7280]">
                {report.debts.openDebtCount} open · {report.debts.overdueCount} overdue
              </p>
            </div>
          </section>

          <Card>
            <h2 className="mb-4 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('reports.salesTrend')}
            </h2>
            {report.trend.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6B7280]">{t('common.noData')}</p>
            ) : (
              <div className="flex h-36 items-end gap-1.5">
                {report.trend.map((d) => {
                  const pct = Math.max((d.revenueRwf / maxTrendRev) * 100, d.revenueRwf > 0 ? 6 : 2);
                  return (
                    <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
                      <div
                        title={`${d.date}: ${formatRWF(d.revenueRwf, language)} (${d.orders} orders)`}
                        className="w-full rounded-t bg-[#0D6E52] dark:bg-[#2CA580]"
                        style={{ height: `${pct}%` }}
                      />
                      <span className="font-mono text-[10px] text-[#6B7280]">{d.date.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card padding="none">
              <div className="border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('reports.bestSellers')}
                </h2>
              </div>
              {report.bestSellers.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#6B7280]">{t('common.noData')}</p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] text-xs dark:divide-[#272A30]">
                  {report.bestSellers.map((item) => (
                    <li key={item.productName} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">{item.productName}</p>
                        <p className="text-[#6B7280]">{item.quantitySold} units sold</p>
                      </div>
                      <span className="font-mono font-medium tabular-nums">
                        {formatRWF(item.revenueRwf, language)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card padding="none">
              <div className="border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                  {t('reports.inventoryHealth')}
                </h2>
              </div>
              {report.inventory.lowStockItems.length === 0 ? (
                <p className="px-5 py-6 text-xs text-[#6B7280]">No low-stock items right now.</p>
              ) : (
                <ul className="divide-y divide-[#E5E7EB] text-xs dark:divide-[#272A30]">
                  {report.inventory.lowStockItems.map((item) => (
                    <li key={item.id} className="flex items-center justify-between px-5 py-3">
                      <div>
                        <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">{item.name}</p>
                        <p className="font-mono text-[#6B7280]">{item.sku}</p>
                      </div>
                      <span className="font-mono font-semibold text-[#B45309] dark:text-[#FBBF24]">
                        {item.stock_quantity} / {item.low_stock_threshold}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}
