import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  createCustomerAddress,
  deleteCustomerAddress,
  listCustomerAddresses,
  setDefaultCustomerAddress,
  updateCustomerAddress,
} from '../../lib/customerApi';
import type { CustomerAddressRecord } from '../../types/customer';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { Dialog } from '../ui/Dialog';
import { EmptyState } from '../ui/EmptyState';
import { PageHeader } from '../ui/PageHeader';

const PROVINCES = ['Kigali City', 'Northern', 'Southern', 'Eastern', 'Western'];

const EMPTY_FORM = {
  label: 'Home',
  recipientName: '',
  phone: '',
  province: 'Kigali City',
  district: 'Gasabo',
  sector: '',
  cell: '',
  village: '',
  streetLandmark: '',
  directions: '',
  isDefault: false,
};

export function CustomerAddressesView() {
  const { authSession, userProfile, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [addresses, setAddresses] = useState<CustomerAddressRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [saving, setSaving] = useState(false);
  const [deletingAddr, setDeletingAddr] = useState<CustomerAddressRecord | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    const res = await listCustomerAddresses(accessToken);
    if (res.error) setError(res.error);
    setAddresses(res.data?.addresses ?? []);
    setLoading(false);
  }, [accessToken]);

  useEffect(() => {
    void load();
  }, [load]);

  const openAdd = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      recipientName: userProfile?.fullName ?? '',
      phone: userProfile?.phone ?? '',
      isDefault: addresses.length === 0,
    });
    setDialogOpen(true);
  };

  const openEdit = (addr: CustomerAddressRecord) => {
    setEditingId(addr.id);
    setForm({
      label: addr.label,
      recipientName: addr.recipient_name,
      phone: addr.phone,
      province: addr.province,
      district: addr.district,
      sector: addr.sector,
      cell: addr.cell,
      village: addr.village,
      streetLandmark: addr.street_landmark,
      directions: addr.directions,
      isDefault: addr.is_default,
    });
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setError(null);
    const res = editingId
      ? await updateCustomerAddress(accessToken, editingId, form)
      : await createCustomerAddress(accessToken, form);
    setSaving(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setDialogOpen(false);
    setNotice(editingId ? 'Address updated.' : 'Address added.');
    await load();
  };

  const handleSetDefault = async (id: string) => {
    if (!accessToken) return;
    setError(null);
    const res = await setDefaultCustomerAddress(accessToken, id);
    if (res.error) {
      setError(res.error);
      return;
    }
    setNotice('Default address updated.');
    await load();
  };

  const handleDelete = async () => {
    if (!accessToken || !deletingAddr) return;
    const res = await deleteCustomerAddress(accessToken, deletingAddr.id);
    setDeletingAddr(null);
    if (res.error) {
      setError(res.error);
      return;
    }
    setNotice('Address deleted.');
    await load();
  };

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title={t('cust.addresses.title')}
        description={t('cust.addresses.desc')}
        actions={
          <Button variant="primary" size="sm" onClick={openAdd}>
            <Plus className="h-3.5 w-3.5" />
            {t('cust.addresses.add')}
          </Button>
        }
      />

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

      {loading ? (
        <Card>
          <p className="py-12 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
            {t('common.loading')}
          </p>
        </Card>
      ) : addresses.length === 0 ? (
        <Card>
          <EmptyState
            icon={<MapPin className="h-5 w-5" />}
            title={t('cust.addresses.emptyTitle')}
            description={t('cust.addresses.emptyDesc')}
            actionLabel={t('cust.addresses.add')}
            onAction={openAdd}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {addresses.map((addr) => (
            <Card key={addr.id} className="flex flex-col justify-between gap-4">
              <div className="space-y-1 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    {addr.label}
                    {addr.is_default && (
                      <span className="ml-2 text-xs font-medium text-[#0D6E52] dark:text-[#2CA580]">
                        · {t('cust.addresses.default')}
                      </span>
                    )}
                  </p>
                </div>
                <p className="text-[#111827] dark:text-[#F3F4F6]">{addr.recipient_name}</p>
                <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">{addr.phone}</p>
                <p className="text-xs text-[#4B5563] dark:text-[#D1D5DB]">
                  {addr.province} · {addr.district}
                  {addr.sector ? `, ${addr.sector}` : ''}
                  {addr.cell ? `, ${addr.cell}` : ''}
                  {addr.village ? `, ${addr.village}` : ''}
                </p>
                {addr.street_landmark && (
                  <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                    {addr.street_landmark}
                  </p>
                )}
                {addr.directions && (
                  <p className="text-xs italic text-[#6B7280] dark:text-[#8B929E]">
                    {addr.directions}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-3 dark:border-[#272A30]">
                {!addr.is_default && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleSetDefault(addr.id)}
                  >
                    {t('cust.addresses.setDefault')}
                  </Button>
                )}
                <Button variant="secondary" size="sm" onClick={() => openEdit(addr)}>
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setDeletingAddr(addr)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('common.delete')}
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editingId ? 'Edit address' : t('cust.addresses.add')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={saving}
              onClick={(e) => void handleSave(e)}
            >
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="space-y-3 text-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Label
              </label>
              <input
                type="text"
                required
                value={form.label}
                onChange={(e) => setForm({ ...form, label: e.target.value })}
                placeholder="Home / Office"
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Recipient name
              </label>
              <input
                type="text"
                required
                value={form.recipientName}
                onChange={(e) => setForm({ ...form, recipientName: e.target.value })}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Phone number
              </label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+250 78..."
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Province
              </label>
              <select
                value={form.province}
                onChange={(e) => setForm({ ...form, province: e.target.value })}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              >
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                District
              </label>
              <input
                type="text"
                required
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                placeholder="Gasabo, Kicukiro, Nyarugenge..."
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Sector
              </label>
              <input
                type="text"
                value={form.sector}
                onChange={(e) => setForm({ ...form, sector: e.target.value })}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Cell
              </label>
              <input
                type="text"
                value={form.cell}
                onChange={(e) => setForm({ ...form, cell: e.target.value })}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
                Village
              </label>
              <input
                type="text"
                value={form.village}
                onChange={(e) => setForm({ ...form, village: e.target.value })}
                className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
              Street or landmark
            </label>
            <input
              type="text"
              value={form.streetLandmark}
              onChange={(e) => setForm({ ...form, streetLandmark: e.target.value })}
              placeholder="KG 11 Ave, near Kisimenti roundabout"
              className="h-9 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 dark:border-[#272A30] dark:bg-[#131416]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#4B5563] dark:text-[#9CA3AF]">
              Delivery directions (optional)
            </label>
            <textarea
              rows={2}
              value={form.directions}
              onChange={(e) => setForm({ ...form, directions: e.target.value })}
              className="w-full rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 dark:border-[#272A30] dark:bg-[#131416]"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#374151] dark:text-[#D1D5DB]">
            <input
              type="checkbox"
              checked={form.isDefault}
              onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
              className="accent-[#0D6E52]"
            />
            Set as default delivery address
          </label>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deletingAddr)}
        onClose={() => setDeletingAddr(null)}
        title="Delete address"
        description={`Remove "${deletingAddr?.label ?? ''}" from your saved addresses?`}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDeletingAddr(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => void handleDelete()}>
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="text-sm text-[#4B5563] dark:text-[#9CA3AF]">
          Existing orders keep their saved delivery snapshot.
        </p>
      </Dialog>
    </div>
  );
}
