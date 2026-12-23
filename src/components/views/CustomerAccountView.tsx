import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { uploadAsset } from '../../lib/api';
import { getCustomerProfile, updateCustomerProfile } from '../../lib/customerApi';
import { formatDate, getInitials } from '../../lib/format';
import type { CustomerProfileRecord } from '../../types/customer';
import type { RouteId } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { PageHeader } from '../ui/PageHeader';

const ACCOUNT_LINKS: Array<{ route: RouteId; labelKey: string }> = [
  { route: 'my_orders', labelKey: 'nav.myOrders' },
  { route: 'my_addresses', labelKey: 'nav.myAddresses' },
  { route: 'my_favorites', labelKey: 'nav.myFavorites' },
  { route: 'my_payments', labelKey: 'nav.myPayments' },
  { route: 'my_debts', labelKey: 'nav.myDebts' },
  { route: 'notifications', labelKey: 'nav.notifications' },
  { route: 'support', labelKey: 'nav.support' },
  { route: 'settings', labelKey: 'nav.settings' },
];

export function CustomerAccountView() {
  const {
    authSession,
    authUser,
    language,
    setLanguage,
    refreshAccountContext,
    setActiveRoute,
    signOut,
    t,
  } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [profile, setProfile] = useState<CustomerProfileRecord | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'rw'>(language);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await getCustomerProfile(accessToken);
    if (res.error) {
      setError(res.error);
    } else if (res.data?.profile) {
      const p = res.data.profile;
      setProfile(p);
      setFullName(p.full_name ?? '');
      setPhone(p.phone ?? '');
      setPreferredLanguage(p.preferred_language === 'rw' ? 'rw' : 'en');
      setAvatarPreview(p.avatar_public_url ?? null);
    }
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const res = await updateCustomerProfile(accessToken, {
      fullName: fullName.trim(),
      phone: phone.trim(),
      preferredLanguage,
    });
    setSaving(false);
    if (res.error || !res.data?.profile) {
      setError(res.error ?? 'Failed to update profile.');
      return;
    }
    setProfile(res.data.profile);
    setLanguage(preferredLanguage);
    setNotice(t('cust.profile.saved'));
    void refreshAccountContext();
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !accessToken) return;
    setUploadingPhoto(true);
    setError(null);
    setNotice(null);
    const uploadRes = await uploadAsset(accessToken, { target: 'profile_avatar', file });
    if (uploadRes.error || !uploadRes.data) {
      setUploadingPhoto(false);
      setError(uploadRes.error ?? 'Failed to upload profile photo.');
      return;
    }
    const saveRes = await updateCustomerProfile(accessToken, { avatarUrl: uploadRes.data.path });
    setUploadingPhoto(false);
    if (saveRes.error) {
      setError(saveRes.error);
      return;
    }
    setAvatarPreview(uploadRes.data.publicUrl ?? saveRes.data?.profile.avatar_public_url ?? null);
    setNotice('Profile photo updated.');
    void refreshAccountContext();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader title={t('cust.profile.title')} description={t('cust.profile.desc')} />

      {notice && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-sm text-[#15803D] dark:border-[#14532D] dark:bg-[#0F2A22] dark:text-[#4ADE80]">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <Card className="space-y-5">
            {loading ? (
              <p className="py-8 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
                {t('common.loading')}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-4">
                  <div className="relative h-16 w-16 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#0D6E52] text-lg font-semibold text-white dark:border-[#272A30] dark:bg-[#2CA580] dark:text-[#0E0F11]">
                    {avatarPreview ? (
                      <img
                        src={avatarPreview}
                        alt={fullName || 'Profile avatar'}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        {getInitials(fullName || authUser?.email || 'ED')}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      {fullName || authUser?.email}
                    </p>
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {authUser?.email} ·{' '}
                      <span className="font-medium text-[#0D6E52] dark:text-[#2CA580]">
                        {profile?.is_active === false ? 'Inactive' : 'Active'}
                      </span>
                    </p>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#0D6E52] hover:underline dark:text-[#2CA580]">
                      <Camera className="h-3.5 w-3.5" />
                      {uploadingPhoto ? 'Uploading...' : 'Change photo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => void handlePhotoChange(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <form onSubmit={handleSave} className="space-y-3 text-sm">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Full name
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Phone number
                    </label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+250 78..."
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                      Preferred language
                    </label>
                    <select
                      value={preferredLanguage}
                      onChange={(e) => setPreferredLanguage(e.target.value as 'en' | 'rw')}
                      className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
                    >
                      <option value="en">English</option>
                      <option value="rw">Kinyarwanda</option>
                    </select>
                  </div>

                  <Button type="submit" variant="primary" size="sm" disabled={saving}>
                    {saving ? t('common.saving') : t('cust.profile.save')}
                  </Button>
                </form>
              </>
            )}
          </Card>

          <Card className="space-y-3 text-xs">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              <ShieldCheck className="h-4 w-4 text-[#0D6E52] dark:text-[#2CA580]" />
              Session & security
            </h2>
            <p className="text-[#4B5563] dark:text-[#9CA3AF]">
              Signed in as <span className="font-medium text-[#111827] dark:text-[#F3F4F6]">{authUser?.email}</span>
            </p>
            {profile?.created_at && (
              <p className="text-[#6B7280] dark:text-[#8B929E]">
                Member since {formatDate(profile.created_at, language)}
              </p>
            )}
            <div className="pt-1">
              <Button variant="secondary" size="sm" onClick={() => void signOut()}>
                <LogOut className="h-3.5 w-3.5" />
                {t('auth.signOut')}
              </Button>
            </div>
          </Card>
        </div>

        <aside className="lg:col-span-5">
          <Card padding="none">
            <div className="border-b border-[#E5E7EB] px-5 py-3.5 text-sm font-semibold text-[#111827] dark:border-[#272A30] dark:text-[#F3F4F6]">
              Account shortcuts
            </div>
            <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
              {ACCOUNT_LINKS.map((item) => (
                <li key={item.route}>
                  <button
                    type="button"
                    onClick={() => setActiveRoute(item.route)}
                    className="flex w-full cursor-pointer items-center justify-between px-5 py-3 text-sm text-[#374151] transition-colors hover:bg-[#F7F7F8] dark:text-[#D1D5DB] dark:hover:bg-[#1F2226]"
                  >
                    <span>{t(item.labelKey)}</span>
                    <ArrowRight className="h-4 w-4 text-[#9CA3AF]" />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
