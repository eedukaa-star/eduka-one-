import { useMemo, useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { getIntegrations } from '../../config/navigation';
import { useApp } from '../../context/AppContext';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

type CategoryFilter = 'all' | 'database' | 'payments' | 'maps' | 'notifications' | 'ai';

export function IntegrationsView() {
  const {
    language,
    setConfigGuideOpen,
    supabaseConfigured,
    supabaseStatus,
    supabaseAuthReachable,
    supabaseError,
    supabaseCheckedAt,
    recheckSupabaseConnection,
    t,
  } = useApp();
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const items = useMemo(() => getIntegrations(supabaseConfigured), [supabaseConfigured]);
  const filtered = filter === 'all' ? items : items.filter((i) => i.category === filter);

  const handleCopy = async (id: string, envVars: string[]) => {
    const template = envVars.map((v) => `${v}=""`).join('\n');
    try {
      await navigator.clipboard.writeText(template);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      // clipboard unavailable in restricted environments
    }
  };

  const scopeLabel = (scope: 'client_and_server' | 'server_only' | 'client_restricted') => {
    if (scope === 'server_only') return t('common.scopeServer');
    if (scope === 'client_restricted') return t('common.scopeClientRestricted');
    return t('common.scopeClientServer');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('integrations.pageTitle')}
        description={t('integrations.pageDesc')}
        actions={
          <Button variant="primary" size="sm" onClick={() => setConfigGuideOpen(true)}>
            {t('integrations.viewSetup')}
          </Button>
        }
      />

      <FilterTabs
        ariaLabel="Filter integrations by category"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: t('common.all') },
          { value: 'database', label: 'Supabase' },
          { value: 'payments', label: t('nav.payments') },
          { value: 'maps', label: 'Maps' },
          { value: 'notifications', label: 'SMS / Email' },
          { value: 'ai', label: 'AI' },
        ]}
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {filtered.map((item) => {
          const isSupabase = item.id === 'supabase';
          const statusText = isSupabase
            ? supabaseStatus === 'connected'
              ? t('common.connected')
              : supabaseStatus === 'checking'
                ? t('common.checking')
                : t('common.connectionError')
            : item.configured
              ? t('common.configured')
              : t('common.notConfigured');
          const isPositive = isSupabase ? supabaseStatus === 'connected' : item.configured;

          return (
            <Card key={item.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="text-[15px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    {item.name}
                  </h2>
                  <span
                    className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                      isPositive
                        ? 'text-[#16A34A] dark:text-[#4ADE80]'
                        : isSupabase && supabaseStatus === 'error'
                          ? 'text-[#DC2626] dark:text-[#F87171]'
                          : 'text-[#6B7280] dark:text-[#9CA3AF]'
                    }`}
                  >
                    {statusText}
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
                  {language === 'rw' ? item.descriptionRw : item.descriptionEn}
                </p>

                {isSupabase && (
                  <div className="space-y-1.5 border-t border-[#E5E7EB] pt-2.5 text-xs dark:border-[#272A30]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#6B7280] dark:text-[#9CA3AF]">
                        {t('common.supabaseStatusLabel')}
                      </span>
                      <span
                        className={`font-medium ${
                          supabaseAuthReachable
                            ? 'text-[#16A34A] dark:text-[#4ADE80]'
                            : 'text-[#6B7280] dark:text-[#9CA3AF]'
                        }`}
                      >
                        {supabaseStatus === 'checking'
                          ? t('common.checking')
                          : supabaseAuthReachable
                            ? t('common.authAvailable')
                            : t('common.authUnavailable')}
                      </span>
                    </div>
                    {supabaseError && (
                      <p className="text-[#DC2626] dark:text-[#F87171]">{supabaseError}</p>
                    )}
                    {supabaseCheckedAt && (
                      <p className="font-mono text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                        {t('common.lastChecked')}:{' '}
                        {new Date(supabaseCheckedAt).toLocaleTimeString()}
                      </p>
                    )}
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void recheckSupabaseConnection()}
                      disabled={supabaseStatus === 'checking'}
                      className="mt-1"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          supabaseStatus === 'checking' ? 'animate-spin' : ''
                        }`}
                        aria-hidden="true"
                      />
                      {supabaseStatus === 'checking'
                        ? t('common.retrying')
                        : t('common.testConnection')}
                    </Button>
                  </div>
                )}

                <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
                  {language === 'rw' ? item.phaseNoteRw : item.phaseNoteEn} ·{' '}
                  {scopeLabel(item.securityScope)}
                </p>
              </div>

              <div className="space-y-2 border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#6B7280] dark:text-[#9CA3AF]">
                    {t('common.envVars')}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopy(item.id, item.envVars)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0D6E52] hover:underline cursor-pointer dark:text-[#2CA580]"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        {t('integrations.copied')}
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        {t('integrations.copyEnv')}
                      </>
                    )}
                  </button>
                </div>
                <pre className="overflow-x-auto rounded-lg bg-[#F7F7F8] px-3 py-2 font-mono text-xs text-[#374151] dark:bg-[#131416] dark:text-[#D1D5DB]">
                  {item.envVars.join('\n')}
                </pre>
              </div>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
