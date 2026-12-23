import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getMerchantSettings, updateMerchantSettings } from '../../lib/api';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

export function SettingsView() {
  const {
    theme,
    setTheme,
    language,
    setLanguage,
    supabaseStatus,
    supabaseAuthReachable,
    supabaseError,
    authLoading,
    authSession,
    authUser,
    activeMerchantId,
    merchantMemberships,
    isApprovedMerchantOwner,
    setActiveRoute,
    recheckSupabaseConnection,
    updatePassword,
    t,
  } = useApp();

  const accessToken = authSession?.access_token ?? '';
  const hasMerchantRecord = merchantMemberships.length > 0;

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  const [prefsLoading, setPrefsLoading] = useState(false);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsError, setPrefsError] = useState<string | null>(null);
  const [prefsSuccess, setPrefsSuccess] = useState<string | null>(null);
  const [notifyNewOrders, setNotifyNewOrders] = useState(true);
  const [notifyLowStock, setNotifyLowStock] = useState(true);
  const [notifyDebts, setNotifyDebts] = useState(true);
  const [notifyDeliveries, setNotifyDeliveries] = useState(true);
  const [notifyPayments, setNotifyPayments] = useState(true);
  const [defaultPosReceiptNote, setDefaultPosReceiptNote] = useState('');

  const loadMerchantPrefs = useCallback(async () => {
    if (!isApprovedMerchantOwner || !accessToken || !activeMerchantId) return;
    setPrefsLoading(true);
    setPrefsError(null);
    const res = await getMerchantSettings(accessToken, activeMerchantId);
    if (res.error) {
      setPrefsError(res.error);
    } else if (res.data?.settings) {
      const s = res.data.settings;
      setNotifyNewOrders(Boolean(s.notify_new_orders));
      setNotifyLowStock(Boolean(s.notify_low_stock));
      setNotifyDebts(Boolean(s.notify_debts));
      setNotifyDeliveries(Boolean(s.notify_deliveries));
      setNotifyPayments(Boolean(s.notify_payments));
      setDefaultPosReceiptNote(s.default_pos_receipt_note ?? '');
    }
    setPrefsLoading(false);
  }, [isApprovedMerchantOwner, accessToken, activeMerchantId]);

  useEffect(() => {
    void loadMerchantPrefs();
  }, [loadMerchantPrefs]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (newPassword.length < 8) {
      setPwError(t('auth.passwordMin'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError(t('auth.passwordMismatch'));
      return;
    }

    setPwSaving(true);
    const res = await updatePassword(newPassword);
    setPwSaving(false);

    if (!res.ok) {
      setPwError(res.error ?? t('auth.genericError'));
      return;
    }
    setNewPassword('');
    setConfirmPassword('');
    setPwSuccess(t('settings.passwordSaved'));
  };

  const handlePrefsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !activeMerchantId) return;
    setPrefsSaving(true);
    setPrefsError(null);
    setPrefsSuccess(null);

    const res = await updateMerchantSettings(accessToken, {
      merchantId: activeMerchantId,
      notifyNewOrders,
      notifyLowStock,
      notifyDebts,
      notifyDeliveries,
      notifyPayments,
      defaultPosReceiptNote: defaultPosReceiptNote.trim(),
    });
    setPrefsSaving(false);

    if (res.error) {
      setPrefsError(res.error);
      return;
    }
    setPrefsSuccess(t('settings.prefsSaved'));
  };

  const statusLabel =
    supabaseStatus === 'connected'
      ? t('common.connected')
      : supabaseStatus === 'checking'
        ? t('common.checking')
        : t('common.connectionError');

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title={t('settings.pageTitle')} description={t('settings.pageDesc')} />

      <Card className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]" padding="none">
        <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('settings.appearance')}
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
              {t('settings.appearanceDesc')}
            </p>
          </div>
          <FilterTabs
            ariaLabel={t('settings.appearance')}
            value={theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: t('settings.light') },
              { value: 'dark', label: t('settings.dark') },
            ]}
          />
        </div>

        <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('settings.language')}
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
              {t('settings.languageDesc')}
            </p>
          </div>
          <FilterTabs
            ariaLabel={t('settings.language')}
            value={language}
            onChange={setLanguage}
            options={[
              { value: 'en', label: 'English' },
              { value: 'rw', label: 'Kinyarwanda' },
            ]}
          />
        </div>
      </Card>

      <Card padding="none">
        <div className="flex flex-col gap-3 border-b border-[#E5E7EB] px-6 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-[#272A30]">
          <div>
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('settings.region')}
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
              {t('settings.regionDesc')}
            </p>
          </div>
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
        </div>
        <dl className="divide-y divide-[#E5E7EB] text-sm dark:divide-[#272A30]">
          <div className="flex items-center justify-between gap-4 px-6 py-3.5">
            <dt className="text-[#6B7280] dark:text-[#9CA3AF]">{t('settings.countryLabel')}</dt>
            <dd className="font-medium text-[#111827] dark:text-[#F3F4F6]">{t('common.rwanda')}</dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-6 py-3.5">
            <dt className="text-[#6B7280] dark:text-[#9CA3AF]">{t('settings.currencyLabel')}</dt>
            <dd className="font-medium text-[#111827] dark:text-[#F3F4F6]">
              {t('common.rwfDefault')}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-6 py-3.5">
            <dt className="text-[#6B7280] dark:text-[#9CA3AF]">{t('settings.backendLabel')}</dt>
            <dd
              className={`font-medium ${
                supabaseStatus === 'connected'
                  ? 'text-[#16A34A] dark:text-[#4ADE80]'
                  : supabaseStatus === 'error'
                    ? 'text-[#DC2626] dark:text-[#F87171]'
                    : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {statusLabel}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-6 py-3.5">
            <dt className="text-[#6B7280] dark:text-[#9CA3AF]">
              {t('common.supabaseStatusLabel')}
            </dt>
            <dd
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
            </dd>
          </div>
          <div className="flex items-center justify-between gap-4 px-6 py-3.5">
            <dt className="text-[#6B7280] dark:text-[#9CA3AF]">
              {t('common.authSessionLabel')}
            </dt>
            <dd className="font-medium text-[#111827] dark:text-[#F3F4F6]">
              {authLoading
                ? t('common.checking')
                : authUser
                  ? t('common.sessionSignedIn')
                  : t('common.sessionSignedOut')}
            </dd>
          </div>
          {supabaseError && (
            <div className="px-6 py-3 text-xs text-[#DC2626] dark:text-[#F87171]">
              {supabaseError}
            </div>
          )}
        </dl>
      </Card>

      {hasMerchantRecord && (
        <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('settings.businessProfile')}
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
              {t('settings.businessProfileDesc')}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setActiveRoute('merchant_apply')}
          >
            {t('settings.openProfile')}
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </Card>
      )}

      {isApprovedMerchantOwner && activeMerchantId && (
        <Card padding="none">
          <div className="border-b border-[#E5E7EB] px-6 py-4 dark:border-[#272A30]">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('settings.merchantPrefsTitle')}
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
              {t('settings.merchantPrefsDesc')}
            </p>
          </div>
          <form onSubmit={(e) => void handlePrefsSubmit(e)} className="space-y-5 px-6 py-5">
            {prefsError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <div>
                  <p>{prefsError}</p>
                  <p className="mt-0.5 opacity-90">{t('common.migrationNotice')}</p>
                </div>
              </div>
            )}
            {prefsSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A1A] dark:text-[#86EFAC]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{prefsSuccess}</span>
              </div>
            )}

            {prefsLoading ? (
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">{t('common.loading')}</p>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {[
                    {
                      id: 'pref-orders',
                      label: language === 'rw' ? 'Ibitumizwa bishya' : 'New orders',
                      checked: notifyNewOrders,
                      onChange: setNotifyNewOrders,
                    },
                    {
                      id: 'pref-low-stock',
                      label: language === 'rw' ? 'Stock iri gushira' : 'Low stock alerts',
                      checked: notifyLowStock,
                      onChange: setNotifyLowStock,
                    },
                    {
                      id: 'pref-debts',
                      label: language === 'rw' ? 'Amadeni (Adeniwe)' : 'Debt updates & overdue',
                      checked: notifyDebts,
                      onChange: setNotifyDebts,
                    },
                    {
                      id: 'pref-deliveries',
                      label: language === 'rw' ? 'Amakuru ya Delivery' : 'Delivery updates',
                      checked: notifyDeliveries,
                      onChange: setNotifyDeliveries,
                    },
                    {
                      id: 'pref-payments',
                      label: language === 'rw' ? 'Ubwishyu' : 'Payment confirmations',
                      checked: notifyPayments,
                      onChange: setNotifyPayments,
                    },
                  ].map((item) => (
                    <label
                      key={item.id}
                      htmlFor={item.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-[#E5E7EB] px-3 py-2.5 text-sm text-[#374151] transition-colors hover:bg-[#F9FAFB] dark:border-[#272A30] dark:text-[#D1D5DB] dark:hover:bg-[#1F2226]"
                    >
                      <input
                        id={item.id}
                        type="checkbox"
                        checked={item.checked}
                        onChange={(e) => item.onChange(e.target.checked)}
                        className="h-4 w-4 rounded border-[#D1D5DB] accent-[#0D6E52] dark:border-[#4B5563] dark:accent-[#2CA580]"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="pos-receipt-note"
                    className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                  >
                    {t('settings.receiptNote')}
                  </label>
                  <textarea
                    id="pos-receipt-note"
                    rows={2}
                    maxLength={300}
                    value={defaultPosReceiptNote}
                    onChange={(e) => setDefaultPosReceiptNote(e.target.value)}
                    placeholder={
                      language === 'rw'
                        ? 'Murakoze kugura iwacu!'
                        : 'Thank you for shopping with us!'
                    }
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] outline-none transition-colors focus:border-[#0D6E52] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]"
                  />
                </div>

                <div className="flex justify-end">
                  <Button type="submit" variant="primary" size="sm" disabled={prefsSaving}>
                    {prefsSaving ? t('common.saving') : t('common.save')}
                  </Button>
                </div>
              </>
            )}
          </form>
        </Card>
      )}

      {authUser && (
        <Card padding="none">
          <div className="border-b border-[#E5E7EB] px-6 py-4 dark:border-[#272A30]">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('settings.passwordTitle')}
            </h2>
            <p className="mt-0.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
              {t('settings.passwordDesc')}
            </p>
          </div>
          <form onSubmit={(e) => void handlePasswordSubmit(e)} className="space-y-4 px-6 py-5">
            {pwError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{pwError}</span>
              </div>
            )}
            {pwSuccess && (
              <div className="flex items-center gap-2 rounded-lg border border-[#BBF7D0] bg-[#F0FDF4] px-3.5 py-2.5 text-xs text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A1A] dark:text-[#86EFAC]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{pwSuccess}</span>
              </div>
            )}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-new-password"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                >
                  {t('auth.newPasswordLabel')}
                </label>
                <input
                  id="settings-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] outline-none transition-colors focus:border-[#0D6E52] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="settings-confirm-password"
                  className="block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]"
                >
                  {t('auth.confirmPasswordLabel')}
                </label>
                <input
                  id="settings-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] outline-none transition-colors focus:border-[#0D6E52] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary" size="sm" disabled={pwSaving}>
                {pwSaving ? t('common.saving') : t('auth.resetCta')}
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
