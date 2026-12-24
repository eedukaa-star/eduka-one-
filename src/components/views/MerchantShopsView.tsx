import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Image as ImageIcon,
  MapPin,
  Plus,
  RefreshCw,
  Store,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { createShop, deleteShop, listShops, updateShop, uploadAsset } from '../../lib/api';
import type { ShopRecord } from '../../types/domain';
import { Button } from '../ui/Button';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { PageHeader } from '../ui/PageHeader';
import { AdminOfficialStoreSection } from './AdminOfficialStoreSection';

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]';

export function MerchantShopsView() {
  const { authSession, activeRole, activeMerchantId, isApprovedMerchantOwner, t } = useApp();
  const accessToken = authSession?.access_token ?? '';
  const isSuperAdmin = activeRole === 'super_admin';
  const canWrite = isSuperAdmin || isApprovedMerchantOwner;

  const [adminTab, setAdminTab] = useState<'official' | 'merchants'>('official');
  const [shops, setShops] = useState<ShopRecord[]>([]);
  const [paymentFieldsReady, setPaymentFieldsReady] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ShopRecord | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [phone, setPhone] = useState('');
  const [mtnMomoPhone, setMtnMomoPhone] = useState('');
  const [mtnMomoCode, setMtnMomoCode] = useState('');
  const [airtelMoneyPhone, setAirtelMoneyPhone] = useState('');
  const [airtelMoneyCode, setAirtelMoneyCode] = useState('');
  const [district, setDistrict] = useState('Gasabo');
  const [sector, setSector] = useState('');
  const [cell, setCell] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [category, setCategory] = useState('');
  const [openDays, setOpenDays] = useState<string[]>(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  const [openTime, setOpenTime] = useState('08:00');
  const [closeTime, setCloseTime] = useState('20:00');
  const [isOpen, setIsOpen] = useState(true);
  const [isVisible, setIsVisible] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [isOfficial, setIsOfficial] = useState(false);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ShopRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadShops = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listShops(
      accessToken,
      activeRole === 'super_admin' ? undefined : activeMerchantId
    );
    if (res.error) {
      setError(res.error);
      setShops([]);
    } else {
      const all = res.data?.shops ?? [];
      setShops(isSuperAdmin ? all.filter((s) => !s.is_official) : all);
      setPaymentFieldsReady(res.data?.paymentFieldsReady !== false);
    }
    setLoading(false);
  }, [accessToken, activeRole, activeMerchantId, isSuperAdmin]);

  useEffect(() => {
    void loadShops();
  }, [loadShops]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setPhone('');
    setMtnMomoPhone('');
    setMtnMomoCode('');
    setAirtelMoneyPhone('');
    setAirtelMoneyCode('');
    setDistrict('Gasabo');
    setSector('');
    setCell('');
    setAddressLine('');
    setLatitude('');
    setLongitude('');
    setCategory('');
    setOpenDays(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    setOpenTime('08:00');
    setCloseTime('20:00');
    setIsOpen(true);
    setIsVisible(true);
    setIsActive(true);
    setIsOfficial(false);
    setLogoPath(null);
    setLogoPreview(null);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (shop: ShopRecord) => {
    setEditing(shop);
    setName(shop.name);
    setDescription(shop.description ?? '');
    setPhone(shop.phone ?? '');
    setMtnMomoPhone(shop.mtn_momo_phone ?? '');
    setMtnMomoCode(shop.mtn_momo_code ?? '');
    setAirtelMoneyPhone(shop.airtel_money_phone ?? '');
    setAirtelMoneyCode(shop.airtel_money_code ?? '');
    setDistrict(shop.district);
    setSector(shop.sector ?? '');
    setCell(shop.cell ?? '');
    setAddressLine(shop.address_line ?? '');
    setLatitude(shop.latitude !== null ? String(shop.latitude) : '');
    setLongitude(shop.longitude !== null ? String(shop.longitude) : '');
    setCategory(shop.category ?? '');
    setOpenDays(shop.opening_hours?.days ?? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
    setOpenTime(shop.opening_hours?.open ?? '08:00');
    setCloseTime(shop.opening_hours?.close ?? '20:00');
    setIsOpen(shop.is_open !== false);
    setIsVisible(shop.is_visible !== false);
    setIsActive(shop.is_active);
    setIsOfficial(shop.is_official);
    setLogoPath(shop.logo_path ?? null);
    setLogoPreview(shop.logo_url ?? null);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setUploading(true);
    setFormError(null);
    const res = await uploadAsset(accessToken, {
      target: 'shop_logo',
      file,
      merchantId: activeRole === 'super_admin' && isOfficial ? null : activeMerchantId,
    });
    setUploading(false);
    if (res.error || !res.data) {
      setFormError(res.error ?? 'Failed to upload logo.');
      return;
    }
    setLogoPath(res.data.path);
    setLogoPreview(res.data.publicUrl);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken || !name.trim() || !district.trim()) {
      setFormError('Shop name and district are required.');
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      name: name.trim(),
      description: description.trim(),
      phone: phone.trim() || '',
      mtnMomoPhone: mtnMomoPhone.trim(),
      mtnMomoCode: mtnMomoCode.trim(),
      airtelMoneyPhone: airtelMoneyPhone.trim(),
      airtelMoneyCode: airtelMoneyCode.trim(),
      district: district.trim(),
      sector: sector.trim() || undefined,
      cell: cell.trim(),
      addressLine: addressLine.trim(),
      latitude: latitude.trim() ? Number(latitude) : null,
      longitude: longitude.trim() ? Number(longitude) : null,
      category: category.trim(),
      openingHours: {
        days: openDays,
        open: openTime,
        close: closeTime,
      },
      isOpen,
      isVisible,
      isActive,
      logoPath,
      merchantId: activeRole === 'super_admin' ? undefined : activeMerchantId,
      isOfficial: activeRole === 'super_admin' ? isOfficial : undefined,
    };
    const res = editing
      ? await updateShop(accessToken, editing.id, payload)
      : await createShop(accessToken, payload);
    setSaving(false);

    if (res.error) {
      setFormError(res.error);
      return;
    }
    setDialogOpen(false);
    await loadShops();
  };

  const toggleActive = async (shop: ShopRecord) => {
    if (!accessToken) return;
    const res = await updateShop(accessToken, shop.id, { isActive: !shop.is_active });
    if (res.error) {
      setError(res.error);
      return;
    }
    await loadShops();
  };

  const handleDelete = async () => {
    if (!deleteTarget || !accessToken) return;
    setDeleting(true);
    const res = await deleteShop(accessToken, deleteTarget.id);
    setDeleting(false);
    if (res.error) {
      setError(res.error);
      setDeleteTarget(null);
      return;
    }
    setDeleteTarget(null);
    await loadShops();
  };

  const columns: DataTableColumn<ShopRecord>[] = useMemo(
    () => [
      {
        key: 'name',
        header: t('shops.name'),
        render: (row) => (
          <div className="flex items-center gap-3 py-1">
            {row.logo_url ? (
              <img
                src={row.logo_url}
                alt={row.name}
                className="h-8 w-8 rounded-md border border-[#E5E7EB] object-cover dark:border-[#272A30]"
              />
            ) : (
              <div className="flex h-8 w-8 items-center justify-center rounded-md bg-[#F3F4F6] text-[#9CA3AF] dark:bg-[#1F2226]">
                <MapPin className="h-4 w-4" />
              </div>
            )}
            <div>
              <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">{row.name}</p>
              <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
                {row.is_official ? t('shops.official') : row.phone || '—'}
              </p>
            </div>
          </div>
        ),
      },
      {
        key: 'location',
        header: t('admin.merchants.colLocation'),
        render: (row) => (
          <span className="text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
            {[row.district, row.sector, row.cell].filter(Boolean).join(' · ') || '—'}
          </span>
        ),
      },
      {
        key: 'payments',
        header: 'Payments',
        render: (row) => {
          const hasMtn = Boolean(row.mtn_momo_phone || row.mtn_momo_code);
          const hasAirtel = Boolean(row.airtel_money_phone || row.airtel_money_code);
          if (!hasMtn && !hasAirtel) {
            return (
              <span className="text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">
                No payment details set
              </span>
            );
          }
          return (
            <div className="space-y-0.5 text-xs">
              {hasMtn && (
                <p className="text-[#111827] dark:text-[#F3F4F6]">
                  MoMo: <span className="font-mono">{row.mtn_momo_code || row.mtn_momo_phone}</span>
                </p>
              )}
              {hasAirtel && (
                <p className="text-[#111827] dark:text-[#F3F4F6]">
                  Airtel: <span className="font-mono">{row.airtel_money_code || row.airtel_money_phone}</span>
                </p>
              )}
            </div>
          );
        },
      },
      {
        key: 'status',
        header: t('admin.merchants.colStatus'),
        render: (row) => (
          <div className="space-y-0.5 text-xs">
            <span
              className={`block font-medium ${
                row.is_active
                  ? 'text-[#16A34A] dark:text-[#4ADE80]'
                  : 'text-[#6B7280] dark:text-[#9CA3AF]'
              }`}
            >
              {row.is_active ? t('shops.active') : t('shops.inactive')} ·{' '}
              {row.is_open !== false ? 'Open' : 'Closed'}
            </span>
            <span className="block text-[#6B7280] dark:text-[#8B929E]">
              {row.is_visible !== false ? 'Marketplace visible' : 'Hidden'}
              {row.opening_hours?.open ? ` · ${row.opening_hours.open}–${row.opening_hours.close ?? ''}` : ''}
            </span>
          </div>
        ),
      },
      {
        key: 'actions',
        header: t('admin.merchants.colActions'),
        align: 'right',
        render: (row) =>
          canWrite && !(row.is_official && activeRole !== 'super_admin') ? (
            <div className="inline-flex items-center justify-end gap-1.5">
              <Button variant="ghost" size="sm" onClick={() => void toggleActive(row)}>
                {row.is_active ? 'Disable' : 'Enable'}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => openEdit(row)}>
                {t('common.edit')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setDeleteTarget(row)}>
                {t('common.delete')}
              </Button>
            </div>
          ) : (
            <span className="text-xs text-[#6B7280]">Read only</span>
          ),
      },
    ],
    [activeRole, canWrite, t]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('shops.title')}
        description={
          isSuperAdmin
            ? 'Manage the platform-owned E-Duka Official Store and oversee merchant shops separately.'
            : t('shops.desc')
        }
        actions={
          !isSuperAdmin || adminTab === 'merchants' ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => void loadShops()} disabled={loading}>
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                {t('common.refresh')}
              </Button>
              {canWrite && !isSuperAdmin && (
                <Button variant="primary" size="sm" onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  {t('shops.add')}
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {isSuperAdmin && (
        <div
          role="tablist"
          aria-label="Shop management sections"
          className="inline-flex rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] p-1 dark:border-[#272A30] dark:bg-[#131416]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === 'official'}
            onClick={() => setAdminTab('official')}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              adminTab === 'official'
                ? 'bg-white text-[#0D6E52] shadow-sm dark:bg-[#181A1D] dark:text-[#2CA580]'
                : 'text-[#6B7280] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <BadgeCheck className="h-3.5 w-3.5" />
            Official Store
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={adminTab === 'merchants'}
            onClick={() => setAdminTab('merchants')}
            className={`inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
              adminTab === 'merchants'
                ? 'bg-white text-[#111827] shadow-sm dark:bg-[#181A1D] dark:text-[#F3F4F6]'
                : 'text-[#6B7280] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <Store className="h-3.5 w-3.5" />
            Merchant Shops
          </button>
        </div>
      )}

      {isSuperAdmin && adminTab === 'official' ? (
        <AdminOfficialStoreSection />
      ) : (
        <>
          {!paymentFieldsReady && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E] dark:border-[#78350F] dark:bg-[#2A200D] dark:text-[#FCD34D]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Merchant payment details are currently saved inside shop metadata. Apply{' '}
                <span className="font-mono">20261224000009_merchant_payment_routing.sql</span> in
                Supabase to add dedicated payment columns on <span className="font-mono">shops</span>.
              </span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          <DataTable
            columns={columns}
            rows={shops}
            rowKey={(row) => row.id}
            loading={loading}
            emptyIcon={<MapPin className="h-5 w-5" />}
            emptyTitle={isSuperAdmin ? 'No merchant shops yet' : t('shops.emptyTitle')}
            emptyDescription={
              isSuperAdmin
                ? 'Approved merchant shops will appear here, separate from the E-Duka Official Store.'
                : t('shops.emptyBody')
            }
            emptyActionLabel={canWrite && !isSuperAdmin ? t('shops.add') : undefined}
            onEmptyAction={canWrite && !isSuperAdmin ? openCreate : undefined}
          />
        </>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? t('shops.edit') : t('shops.add')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              type="submit"
              form="shop-form"
              disabled={saving || uploading}
            >
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <form id="shop-form" onSubmit={(e) => void handleSave(e)} className="space-y-4">
          {formError && <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{formError}</p>}

          <div className="flex items-center gap-3">
            {logoPreview ? (
              <img
                src={logoPreview}
                alt="Shop logo"
                className="h-12 w-12 rounded-lg border border-[#E5E7EB] object-cover dark:border-[#272A30]"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] text-[#9CA3AF] dark:border-[#272A30] dark:bg-[#131416]">
                <ImageIcon className="h-5 w-5" />
              </div>
            )}
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]">
              <Upload className="h-3.5 w-3.5" />
              {uploading ? t('common.uploading') : 'Upload logo'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleLogoUpload(e)}
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('shops.name')} *
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('merchant.apply.description')}
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Shop Hotline / Contact Phone
              </label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+250 788 000 000"
                className={INPUT_CLASS}
              />
              <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                Customer inquiries only — NEVER used as a payment number.
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('merchant.apply.district')} *
              </label>
              <input
                required
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('merchant.apply.sector')}
              </label>
              <input value={sector} onChange={(e) => setSector(e.target.value)} className={INPUT_CLASS} />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('merchant.apply.cell')}
              </label>
              <input value={cell} onChange={(e) => setCell(e.target.value)} className={INPUT_CLASS} />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('merchant.apply.address')}
              </label>
              <input
                value={addressLine}
                onChange={(e) => setAddressLine(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Category
              </label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Electronics, Grocery..."
                className={INPUT_CLASS}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Opens
                </label>
                <input
                  type="time"
                  value={openTime}
                  onChange={(e) => setOpenTime(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                  Closes
                </label>
                <input
                  type="time"
                  value={closeTime}
                  onChange={(e) => setCloseTime(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <p className="mb-1.5 text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                Operating days
              </p>
              <div className="flex flex-wrap gap-1.5">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => {
                  const active = openDays.includes(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() =>
                        setOpenDays((prev) =>
                          prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]
                        )
                      }
                      className={`h-8 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#0D6E52] bg-[#0D6E52] text-white dark:border-[#2CA580] dark:bg-[#2CA580] dark:text-[#0F1114]'
                          : 'border-[#E5E7EB] text-[#4B5563] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:text-[#9CA3AF]'
                      }`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('shops.lat')}
              </label>
              <input
                type="number"
                step="any"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('shops.lng')}
              </label>
              <input
                type="number"
                step="any"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="sm:col-span-2 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] p-3.5 dark:border-[#272A30] dark:bg-[#131416]">
              <p className="text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
                Payment Details (Separate from Hotline)
              </p>
              <p className="mt-0.5 mb-3 text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                Shown to customers only when checking out items from this shop. Leave blank if a
                provider is not accepted — E-Duka will never fall back to the shop hotline.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    MTN MoMo Payment Phone Number
                  </label>
                  <input
                    value={mtnMomoPhone}
                    onChange={(e) => setMtnMomoPhone(e.target.value)}
                    placeholder="+250 78X XXX XXX"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    MTN MoMo Merchant / Payment Code
                  </label>
                  <input
                    value={mtnMomoCode}
                    onChange={(e) => setMtnMomoCode(e.target.value)}
                    placeholder="e.g. 123456"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    Airtel Money Payment Phone Number
                  </label>
                  <input
                    value={airtelMoneyPhone}
                    onChange={(e) => setAirtelMoneyPhone(e.target.value)}
                    placeholder="+250 73X XXX XXX"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    Airtel Money Merchant / Payment Code
                  </label>
                  <input
                    value={airtelMoneyCode}
                    onChange={(e) => setAirtelMoneyCode(e.target.value)}
                    placeholder="e.g. 654321"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              {t('shops.active')}
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={isOpen}
                onChange={(e) => setIsOpen(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              Open now
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={isVisible}
                onChange={(e) => setIsVisible(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              Visible on marketplace
            </label>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title={t('shops.delete')}
        description={t('shops.confirmDelete')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeleteTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" size="sm" disabled={deleting} onClick={() => void handleDelete()}>
              {deleting ? t('common.saving') : t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
          {deleteTarget?.name}
        </p>
      </Dialog>
    </div>
  );
}
