import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  applyMerchant,
  getMyMerchants,
  updateMyMerchant,
  uploadAsset,
} from '../../lib/api';
import { formatDate } from '../../lib/format';
import type { MerchantDocumentMeta, MerchantRecord, MerchantStatus } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { PageHeader } from '../ui/PageHeader';

const CATEGORIES = [
  'Groceries & Supermarket',
  'Electronics & Phones',
  'Fashion & Apparel',
  'Home & Furniture',
  'Hardware & Construction',
  'Health & Pharmacy',
  'Food & Bakery',
  'Agriculture & Inputs',
  'Beauty & Personal Care',
  'Stationery & Books',
  'Other',
];

const RWANDA_DISTRICTS = [
  'Gasabo',
  'Kicukiro',
  'Nyarugenge',
  'Bugesera',
  'Gatsibo',
  'Kayonza',
  'Kirehe',
  'Ngoma',
  'Nyagatare',
  'Rwamagana',
  'Burera',
  'Gakenke',
  'Gicumbi',
  'Musanze',
  'Rulindo',
  'Gisagara',
  'Huye',
  'Kamonyi',
  'Muhanga',
  'Nyamagabe',
  'Nyanza',
  'Nyaruguru',
  'Ruhango',
  'Karongi',
  'Ngororero',
  'Nyabihu',
  'Nyamasheke',
  'Rubavu',
  'Rusizi',
  'Rutsiro',
];

function getStatusColor(status: MerchantStatus): string {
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

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:placeholder:text-[#6B7280] dark:focus:border-[#2CA580]';

export function MerchantApplyView() {
  const { authSession, refreshAccountContext, setActiveRoute, language, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [existing, setExisting] = useState<MerchantRecord | null>(null);

  const [businessName, setBusinessName] = useState('');
  const [businessDescription, setBusinessDescription] = useState('');
  const [businessCategory, setBusinessCategory] = useState(CATEGORIES[0]);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [tinNumber, setTinNumber] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [district, setDistrict] = useState('Gasabo');
  const [sector, setSector] = useState('');
  const [cell, setCell] = useState('');
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null);
  const [documents, setDocuments] = useState<MerchantDocumentMeta[]>([]);

  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const hydrateFromRecord = useCallback((record: MerchantRecord | null) => {
    setExisting(record);
    if (!record) return;
    setBusinessName(record.business_name ?? '');
    setBusinessDescription(record.business_description ?? '');
    setBusinessCategory(record.business_category || CATEGORIES[0]);
    setPhone(record.phone ?? '');
    setEmail(record.email ?? '');
    setTinNumber(record.tin_number ?? '');
    setAddressLine(record.address_line ?? '');
    setDistrict(record.district || 'Gasabo');
    setSector(record.sector ?? '');
    setCell(record.cell ?? '');
    setLogoPath(record.logo_path ?? null);
    setLogoPreviewUrl(record.logo_url ?? null);
    setDocuments(Array.isArray(record.documents) ? record.documents : []);
  }, []);

  const loadMyMerchant = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setLoadError(null);
    const res = await getMyMerchants(accessToken);
    if (res.error) {
      setLoadError(res.error);
      setLoading(false);
      return;
    }
    const ownedIds = new Set(
      (res.data?.memberships ?? []).filter((m) => m.isOwner).map((m) => m.id)
    );
    const owned = (res.data?.merchants ?? []).find((m) => ownedIds.has(m.id)) ?? null;
    hydrateFromRecord(owned);
    setLoading(false);
  }, [accessToken, hydrateFromRecord]);

  useEffect(() => {
    void loadMyMerchant();
  }, [loadMyMerchant]);

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    setUploadingLogo(true);
    setFeedback(null);
    const res = await uploadAsset(accessToken, { target: 'merchant_logo', file });
    setUploadingLogo(false);
    if (res.error || !res.data) {
      setFeedback({ type: 'error', message: res.error ?? 'Failed to upload logo.' });
      return;
    }
    setLogoPath(res.data.path);
    setLogoPreviewUrl(res.data.publicUrl);
  };

  const handleDocUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !accessToken) return;
    if (documents.length >= 5) {
      setFeedback({ type: 'error', message: 'Maximum of 5 business documents allowed.' });
      return;
    }
    setUploadingDoc(true);
    setFeedback(null);
    const res = await uploadAsset(accessToken, { target: 'merchant_doc', file });
    setUploadingDoc(false);
    if (res.error || !res.data) {
      setFeedback({ type: 'error', message: res.error ?? 'Failed to upload document.' });
      return;
    }
    setDocuments((prev) => [
      ...prev,
      {
        name: res.data!.name,
        path: res.data!.path,
        mimeType: res.data!.mimeType,
        sizeBytes: res.data!.sizeBytes,
      },
    ]);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;

    if (!businessName.trim() || !phone.trim() || !addressLine.trim() || !district.trim()) {
      setFeedback({
        type: 'error',
        message: 'Business name, phone, district, and address are required.',
      });
      return;
    }

    setSubmitting(true);
    setFeedback(null);

    if (existing) {
      const res = await updateMyMerchant(accessToken, existing.id, {
        businessName: businessName.trim(),
        businessDescription: businessDescription.trim(),
        businessCategory,
        phone: phone.trim(),
        email: email.trim() || undefined,
        tinNumber: tinNumber.trim() || undefined,
        addressLine: addressLine.trim(),
        district,
        sector: sector.trim(),
        cell: cell.trim(),
        logoPath,
        resubmit: existing.status === 'rejected',
      });
      setSubmitting(false);
      if (res.error) {
        setFeedback({ type: 'error', message: res.error });
        return;
      }
      setFeedback({
        type: 'success',
        message:
          existing.status === 'rejected'
            ? t('merchant.apply.submittedOk')
            : t('merchant.apply.updatedOk'),
      });
      await loadMyMerchant();
      await refreshAccountContext();
      return;
    }

    const res = await applyMerchant(accessToken, {
      businessName: businessName.trim(),
      businessDescription: businessDescription.trim(),
      businessCategory,
      phone: phone.trim(),
      email: email.trim() || undefined,
      tinNumber: tinNumber.trim() || undefined,
      addressLine: addressLine.trim(),
      district,
      sector: sector.trim(),
      cell: cell.trim(),
      logoPath,
      documents,
    });
    setSubmitting(false);
    if (res.error) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    setFeedback({ type: 'success', message: t('merchant.apply.submittedOk') });
    await loadMyMerchant();
    await refreshAccountContext();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('merchant.apply.title')}
        description={t('merchant.apply.desc')}
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadMyMerchant()}
            disabled={loading}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t('common.refresh')}
          </Button>
        }
      />

      {loadError && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>{loadError}</p>
            <p className="mt-1 text-xs opacity-80">{t('common.migrationNotice')}</p>
          </div>
        </div>
      )}

      {loading ? (
        <Card>
          <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('common.loading')}</p>
        </Card>
      ) : (
        <>
          {existing && (
            <Card>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex items-start gap-3">
                  {existing.status === 'approved' ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#16A34A] dark:text-[#4ADE80]" />
                  ) : existing.status === 'pending' ? (
                    <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#B45309] dark:text-[#FBBF24]" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626] dark:text-[#F87171]" />
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <p className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
                        {existing.business_name}
                      </p>
                      <span className="text-[#D1D5DB] dark:text-[#374151]">·</span>
                      <span className={`text-xs font-medium ${getStatusColor(existing.status)}`}>
                        {t(`merchant.status.${existing.status}`)}
                      </span>
                    </div>
                    <p className="mt-1 text-[13px] text-[#4B5563] dark:text-[#9CA3AF]">
                      {existing.status === 'approved'
                        ? t('merchant.apply.approvedNote')
                        : existing.status === 'pending'
                          ? t('merchant.apply.pendingNote')
                          : existing.status === 'rejected'
                            ? t('merchant.apply.rejectedNote')
                            : t('merchant.apply.suspendedNote')}
                    </p>
                    {existing.status === 'rejected' && existing.rejection_reason && (
                      <p className="mt-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
                        Reason: {existing.rejection_reason}
                      </p>
                    )}
                    {existing.status === 'suspended' && existing.suspended_reason && (
                      <p className="mt-2 text-xs text-[#B91C1C] dark:text-[#FCA5A5]">
                        Reason: {existing.suspended_reason}
                      </p>
                    )}
                    <p className="mt-2 text-xs text-[#6B7280] dark:text-[#8B929E]">
                      Submitted {formatDate(existing.created_at, language)}
                    </p>
                  </div>
                </div>

                {existing.status === 'approved' && (
                  <div className="flex items-center gap-2">
                    <Button variant="primary" size="sm" onClick={() => setActiveRoute('shops')}>
                      {t('nav.shops')}
                    </Button>
                    <Button variant="secondary" size="sm" onClick={() => setActiveRoute('products')}>
                      {t('nav.products')}
                    </Button>
                  </div>
                )}
              </div>
            </Card>
          )}

          <Card padding="lg">
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
              {feedback && (
                <div
                  className={`rounded-lg border px-4 py-3 text-sm ${
                    feedback.type === 'success'
                      ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] dark:border-[#14532D] dark:bg-[#0D2316] dark:text-[#86EFAC]'
                      : 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]'
                  }`}
                >
                  {feedback.message}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.businessName')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                    placeholder="e.g. Kigali Fresh Mart"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.category')} *
                  </label>
                  <select
                    value={businessCategory}
                    onChange={(e) => setBusinessCategory(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.description')}
                  </label>
                  <textarea
                    rows={3}
                    value={businessDescription}
                    onChange={(e) => setBusinessDescription(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:placeholder:text-[#6B7280] dark:focus:border-[#2CA580]"
                    placeholder="Describe the products you sell and your operating hours"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.phone')} *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                    placeholder="+250 788 000 000"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.email')}
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                    placeholder="shop@example.rw"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.tin')}
                  </label>
                  <input
                    type="text"
                    value={tinNumber}
                    onChange={(e) => setTinNumber(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                    placeholder="100000000"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.district')} *
                  </label>
                  <select
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                  >
                    {RWANDA_DISTRICTS.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.sector')}
                  </label>
                  <input
                    type="text"
                    value={sector}
                    onChange={(e) => setSector(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                    placeholder="e.g. Kimironko"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.cell')}
                  </label>
                  <input
                    type="text"
                    value={cell}
                    onChange={(e) => setCell(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                    placeholder="e.g. Bibare"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.address')} *
                  </label>
                  <input
                    type="text"
                    required
                    value={addressLine}
                    onChange={(e) => setAddressLine(e.target.value)}
                    disabled={existing?.status === 'suspended'}
                    className={INPUT_CLASS}
                    placeholder="Street, building, or nearby landmark"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 border-t border-[#E5E7EB] pt-5 md:grid-cols-2 dark:border-[#272A30]">
                <div>
                  <p className="mb-2 text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                    {t('merchant.apply.logo')}
                  </p>
                  <div className="flex items-center gap-3">
                    {logoPreviewUrl ? (
                      <img
                        src={logoPreviewUrl}
                        alt="Business logo"
                        className="h-12 w-12 rounded-lg border border-[#E5E7EB] object-cover dark:border-[#272A30]"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F7F7F8] text-[#9CA3AF] dark:border-[#272A30] dark:bg-[#131416]">
                        <ImageIcon className="h-5 w-5" />
                      </div>
                    )}
                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:hover:bg-[#1F2226]">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingLogo ? t('common.uploading') : 'Upload logo'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingLogo || existing?.status === 'suspended'}
                        onChange={(e) => void handleLogoUpload(e)}
                      />
                    </label>
                  </div>
                </div>

                {!existing && (
                  <div>
                    <p className="mb-2 text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                      {t('merchant.apply.docs')}
                    </p>
                    <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-3 text-xs font-medium text-[#111827] hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:hover:bg-[#1F2226]">
                      <Upload className="h-3.5 w-3.5" />
                      {uploadingDoc ? t('common.uploading') : 'Attach document'}
                      <input
                        type="file"
                        accept="application/pdf,image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={uploadingDoc || documents.length >= 5}
                        onChange={(e) => void handleDocUpload(e)}
                      />
                    </label>
                    {documents.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5">
                        {documents.map((doc, idx) => (
                          <li
                            key={doc.path}
                            className="flex items-center justify-between gap-2 text-xs text-[#4B5563] dark:text-[#9CA3AF]"
                          >
                            <span className="flex min-w-0 items-center gap-1.5 truncate">
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{doc.name}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setDocuments((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="cursor-pointer text-[#DC2626] hover:underline"
                              aria-label="Remove document"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>

              {existing?.status !== 'suspended' && (
                <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] pt-4 dark:border-[#272A30]">
                  <Button type="submit" variant="primary" disabled={submitting || uploadingLogo || uploadingDoc}>
                    {submitting
                      ? t('common.saving')
                      : !existing
                        ? t('merchant.apply.submit')
                        : existing.status === 'rejected'
                          ? t('merchant.apply.resubmit')
                          : t('merchant.apply.saveChanges')}
                  </Button>
                </div>
              )}
            </form>
          </Card>
        </>
      )}
    </div>
  );
}
