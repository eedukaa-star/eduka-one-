import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Bell, Check, CheckCheck, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../lib/api';
import {
  getNotificationPreferences,
  updateNotificationPreferences,
} from '../../lib/customerApi';
import { formatDate } from '../../lib/format';
import type { NotificationPreferencesRecord } from '../../types/customer';
import type { NotificationRecord } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

export function NotificationsView() {
  const { authSession, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferencesRecord | null>(null);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);

  const loadNotifications = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listNotifications(accessToken);
    if (res.error) {
      setError(res.error);
      setNotifications([]);
      setUnreadCount(0);
    } else {
      const items = res.data?.notifications ?? [];
      setNotifications(items);
      setUnreadCount(
        typeof res.data?.unreadCount === 'number'
          ? res.data.unreadCount
          : items.filter((n) => !n.is_read).length
      );
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    if (!accessToken) return;
    void getNotificationPreferences(accessToken).then((res) => {
      if (res.data?.preferences) setPrefs(res.data.preferences);
    });
  }, [accessToken]);

  const handleSavePrefs = async (next: NotificationPreferencesRecord) => {
    if (!accessToken) return;
    setPrefs(next);
    setPrefsSaving(true);
    setPrefsSaved(false);
    const res = await updateNotificationPreferences(accessToken, {
      notifyOrders: next.notify_orders,
      notifyPayments: next.notify_payments,
      notifyDeliveries: next.notify_deliveries,
      notifyDebts: next.notify_debts,
      notifyPromotions: next.notify_promotions,
    });
    setPrefsSaving(false);
    if (res.error) {
      setError(res.error);
    } else {
      setPrefsSaved(true);
    }
  };

  const handleMarkRead = async (notificationId: string) => {
    if (!accessToken) return;
    setBusyId(notificationId);
    setError(null);
    const res = await markNotificationRead(accessToken, notificationId);
    if (res.error) {
      setError(res.error);
    } else {
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notificationId
            ? { ...item, is_read: true, read_at: new Date().toISOString() }
            : item
        )
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    }
    setBusyId(null);
  };

  const handleMarkAllRead = async () => {
    if (!accessToken || unreadCount === 0) return;
    setMarkingAll(true);
    setError(null);
    const res = await markAllNotificationsRead(accessToken);
    if (res.error) {
      setError(res.error);
    } else {
      const nowIso = new Date().toISOString();
      setNotifications((prev) =>
        prev.map((item) => (item.is_read ? item : { ...item, is_read: true, read_at: nowIso }))
      );
      setUnreadCount(0);
    }
    setMarkingAll(false);
  };

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={t('notifications.title')}
        description={t('notifications.desc')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {unreadCount > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleMarkAllRead()}
                disabled={markingAll || loading}
              >
                <CheckCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {markingAll ? t('common.saving') : t('notifications.markAll')}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadNotifications()}
              disabled={loading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {t('common.refresh')}
            </Button>
          </div>
        }
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p>{error}</p>
            <p className="text-xs opacity-90">{t('common.migrationNotice')}</p>
          </div>
        </div>
      )}

      <Card padding="none">
        <div className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] px-6 py-3.5 text-sm dark:border-[#272A30]">
          <span className="font-medium text-[#111827] dark:text-[#F3F4F6]">
            {t('notifications.title')}
          </span>
          <span className="text-xs font-medium text-[#6B7280] tabular-nums dark:text-[#9CA3AF]">
            <span className={unreadCount > 0 ? 'text-[#0D6E52] dark:text-[#2CA580]' : ''}>
              {unreadCount}
            </span>{' '}
            {t('notifications.unread')}
          </span>
        </div>

        {loading ? (
          <div className="px-6 py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t('common.loading')}
          </div>
        ) : notifications.length === 0 ? (
          <EmptyState
            icon={<Bell className="h-5 w-5" />}
            title={t('notifications.emptyTitle')}
            description={t('notifications.emptyBody')}
          />
        ) : (
          <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
            {notifications.map((item) => (
              <li
                key={item.id}
                className={`flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-start sm:justify-between ${
                  item.is_read
                    ? 'bg-white dark:bg-[#181A1D]'
                    : 'bg-[#F9FAFB] dark:bg-[#1F2226]/60'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                    {!item.is_read && (
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#0D6E52] dark:text-[#2CA580]">
                        {language === 'rw' ? 'Gishya' : 'Unread'}
                      </span>
                    )}
                    <h3
                      className={`text-sm ${
                        item.is_read
                          ? 'font-medium text-[#374151] dark:text-[#D1D5DB]'
                          : 'font-semibold text-[#111827] dark:text-[#F3F4F6]'
                      }`}
                    >
                      {item.title}
                    </h3>
                  </div>
                  <p className="text-sm leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
                    {item.body}
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
                    {formatDate(item.created_at, language)}
                  </p>
                </div>

                {!item.is_read && (
                  <div className="shrink-0 sm:pt-0.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={busyId === item.id || markingAll}
                      onClick={() => void handleMarkRead(item.id)}
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {busyId === item.id ? t('common.saving') : t('notifications.markRead')}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {prefs && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                {language === 'rw' ? 'Amahitamo y’ubutumwa' : 'Notification preferences'}
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                {language === 'rw'
                  ? 'Ubutumwa bw’amamaza ni ukwemera ubwawe (opt-in).'
                  : 'Promotional updates are strictly opt-in and disabled by default.'}
              </p>
            </div>
            {prefsSaving ? (
              <span className="text-xs text-[#6B7280]">{t('common.saving')}</span>
            ) : prefsSaved ? (
              <span className="text-xs font-medium text-[#0D6E52] dark:text-[#2CA580]">Saved</span>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2">
            {(
              [
                ['notify_orders', language === 'rw' ? 'Amakuru y’ibitumizwa' : 'Order updates'],
                ['notify_payments', language === 'rw' ? 'Ubwishyu' : 'Payment updates'],
                ['notify_deliveries', language === 'rw' ? 'Delivery' : 'Delivery tracking'],
                ['notify_debts', language === 'rw' ? 'Amadeni (Adeniwe)' : 'Debt updates (Adeniwe)'],
                [
                  'notify_promotions',
                  language === 'rw' ? 'Amakuru y’ibicuruzwa & ibigabanuko (opt-in)' : 'Promotions & offers (opt-in)',
                ],
              ] as Array<[keyof NotificationPreferencesRecord, string]>
            ).map(([field, label]) => (
              <label
                key={field}
                className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[#E5E7EB] px-3.5 py-2.5 text-[#374151] dark:border-[#272A30] dark:text-[#D1D5DB]"
              >
                <span>{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefs[field])}
                  onChange={(e) =>
                    void handleSavePrefs({ ...prefs, [field]: e.target.checked })
                  }
                  className="h-4 w-4 accent-[#0D6E52]"
                />
              </label>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
