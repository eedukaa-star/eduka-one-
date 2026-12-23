import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertCircle, Briefcase, Plus, RefreshCw } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  addStaff,
  getMerchantActivity,
  listStaff,
  removeStaff,
  updateStaff,
} from '../../lib/api';
import { formatDate } from '../../lib/format';
import {
  ALLOWED_STAFF_PERMISSIONS,
  type MerchantActivityLogRecord,
  type MerchantStaffPermission,
  type MerchantStaffRecord,
} from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { Dialog } from '../ui/Dialog';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#0D6E52] focus:outline-none dark:border-[#272A30] dark:bg-[#131416] dark:text-[#F3F4F6] dark:focus:border-[#2CA580]';

export function MerchantStaffView() {
  const { authSession, activeMerchantId, isApprovedMerchantOwner, t } = useApp();
  const accessToken = authSession?.access_token ?? '';

  const [staff, setStaff] = useState<MerchantStaffRecord[]>([]);
  const [activityLogs, setActivityLogs] = useState<MerchantActivityLogRecord[]>([]);
  const [tab, setTab] = useState<'members' | 'activity'>('members');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<MerchantStaffRecord | null>(null);
  const [email, setEmail] = useState('');
  const [title, setTitle] = useState('Store Clerk');
  const [permissions, setPermissions] = useState<MerchantStaffPermission[]>([
    'products:read',
    'orders:read',
  ]);
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [removeTarget, setRemoveTarget] = useState<MerchantStaffRecord | null>(null);
  const [removing, setRemoving] = useState(false);

  const loadStaff = useCallback(async () => {
    if (!accessToken || !isApprovedMerchantOwner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const [staffRes, actRes] = await Promise.all([
      listStaff(accessToken, activeMerchantId),
      getMerchantActivity(accessToken, activeMerchantId),
    ]);
    if (staffRes.error) {
      setError(staffRes.error);
      setStaff([]);
    } else {
      setStaff(staffRes.data?.staff ?? []);
    }
    setActivityLogs(actRes.data?.logs ?? []);
    setLoading(false);
  }, [accessToken, activeMerchantId, isApprovedMerchantOwner]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const togglePermission = (perm: MerchantStaffPermission) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const openAdd = () => {
    setEditing(null);
    setEmail('');
    setTitle('Store Clerk');
    setPermissions(['products:read', 'orders:read']);
    setIsActive(true);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (member: MerchantStaffRecord) => {
    setEditing(member);
    setEmail(member.profile?.email ?? '');
    setTitle(member.title || 'Staff');
    setPermissions(Array.isArray(member.permissions) ? member.permissions : []);
    setIsActive(member.is_active);
    setFormError(null);
    setDialogOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setFormError(null);

    if (editing) {
      const res = await updateStaff(accessToken, editing.id, {
        title: title.trim() || 'Staff',
        permissions,
        isActive,
      });
      setSaving(false);
      if (res.error) {
        setFormError(res.error);
        return;
      }
    } else {
      if (!email.trim() || !email.includes('@')) {
        setSaving(false);
        setFormError('Enter a valid registered email address.');
        return;
      }
      const res = await addStaff(accessToken, {
        merchantId: activeMerchantId,
        email: email.trim(),
        title: title.trim() || 'Staff',
        permissions,
      });
      setSaving(false);
      if (res.error) {
        setFormError(res.error);
        return;
      }
    }

    setDialogOpen(false);
    await loadStaff();
  };

  const handleRemove = async () => {
    if (!removeTarget || !accessToken) return;
    setRemoving(true);
    const res = await removeStaff(accessToken, removeTarget.id);
    setRemoving(false);
    if (res.error) {
      setError(res.error);
      setRemoveTarget(null);
      return;
    }
    setRemoveTarget(null);
    await loadStaff();
  };

  const columns: DataTableColumn<MerchantStaffRecord>[] = useMemo(
    () => [
      {
        key: 'member',
        header: t('admin.merchants.colOwner'),
        render: (row) => (
          <div className="py-1">
            <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
              {row.profile?.full_name || row.profile?.email || row.user_id}
            </p>
            <p className="text-xs text-[#6B7280] dark:text-[#8B929E]">
              {row.profile?.email || '—'}
            </p>
          </div>
        ),
      },
      {
        key: 'title',
        header: t('staff.roleTitle'),
        render: (row) => <span className="text-[13px]">{row.title}</span>,
      },
      {
        key: 'permissions',
        header: t('staff.permissions'),
        render: (row) => (
          <span className="text-xs text-[#4B5563] dark:text-[#9CA3AF]">
            {row.permissions.length > 0
              ? row.permissions.map((p) => t(`perm.${p}`)).join(' · ')
              : '—'}
          </span>
        ),
      },
      {
        key: 'status',
        header: t('admin.merchants.colStatus'),
        render: (row) => (
          <span
            className={`text-xs font-medium ${
              row.is_active
                ? 'text-[#16A34A] dark:text-[#4ADE80]'
                : 'text-[#6B7280] dark:text-[#9CA3AF]'
            }`}
          >
            {row.is_active ? t('shops.active') : t('shops.inactive')}
          </span>
        ),
      },
      {
        key: 'actions',
        header: t('admin.merchants.colActions'),
        align: 'right',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => openEdit(row)}>
              {t('common.edit')}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setRemoveTarget(row)}>
              {t('staff.remove')}
            </Button>
          </div>
        ),
      },
    ],
    [t]
  );

  if (!isApprovedMerchantOwner) {
    return (
      <Card>
        <p className="text-sm text-[#4B5563] dark:text-[#9CA3AF]">{t('staff.ownerOnly')}</p>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('staff.title')}
        description={t('staff.desc')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => void loadStaff()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('common.refresh')}
            </Button>
            <Button variant="primary" size="sm" onClick={openAdd}>
              <Plus className="h-4 w-4" />
              {t('staff.add')}
            </Button>
          </>
        }
      />

      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-sm text-[#B91C1C] dark:border-[#7F1D1D] dark:bg-[#2A1515] dark:text-[#FCA5A5]">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      <FilterTabs
        ariaLabel="Staff sections"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'members', label: t('staff.tabMembers') },
          { value: 'activity', label: t('staff.tabActivity') },
        ]}
      />

      {tab === 'members' ? (
        <DataTable
          columns={columns}
          rows={staff}
          rowKey={(row) => row.id}
          loading={loading}
          emptyIcon={<Briefcase className="h-5 w-5" />}
          emptyTitle={t('staff.emptyTitle')}
          emptyDescription={t('staff.emptyBody')}
          emptyActionLabel={t('staff.add')}
          onEmptyAction={openAdd}
        />
      ) : (
        <Card padding="none">
          <div className="border-b border-[#E5E7EB] px-5 py-3.5 dark:border-[#272A30]">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {t('staff.tabActivity')}
            </h2>
          </div>
          {activityLogs.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-[#6B7280] dark:text-[#9CA3AF]">
              {t('staff.noActivity')}
            </p>
          ) : (
            <ul className="divide-y divide-[#E5E7EB] dark:divide-[#272A30]">
              {activityLogs.map((log) => (
                <li key={log.id} className="flex flex-col gap-0.5 px-5 py-3.5 text-sm sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-[#111827] dark:text-[#F3F4F6]">{log.summary}</p>
                    <p className="font-mono text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                      {log.action} · {log.entity_type}
                    </p>
                  </div>
                  <span className="text-xs text-[#6B7280] dark:text-[#8B929E]">
                    {formatDate(log.created_at, 'en')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title={editing ? t('staff.edit') : t('staff.add')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDialogOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" type="submit" form="staff-form" disabled={saving}>
              {saving ? t('common.saving') : t('common.save')}
            </Button>
          </>
        }
      >
        <form id="staff-form" onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          {formError && <p className="text-xs text-[#DC2626] dark:text-[#F87171]">{formError}</p>}

          {!editing && (
            <div>
              <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
                {t('staff.email')} *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={INPUT_CLASS}
                placeholder="staff@example.rw"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              {t('staff.roleTitle')} *
            </label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div>
            <p className="mb-2 text-xs font-medium text-[#374151] dark:text-[#D1D5DB]">
              {t('staff.permissions')}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {ALLOWED_STAFF_PERMISSIONS.map((perm) => (
                <label
                  key={perm}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-[#E5E7EB] px-3 py-2 text-xs text-[#374151] dark:border-[#272A30] dark:text-[#D1D5DB]"
                >
                  <input
                    type="checkbox"
                    checked={permissions.includes(perm)}
                    onChange={() => togglePermission(perm)}
                    className="h-3.5 w-3.5 accent-[#0D6E52]"
                  />
                  {t(`perm.${perm}`)}
                </label>
              ))}
            </div>
          </div>

          {editing && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-[#374151] dark:text-[#D1D5DB]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 accent-[#0D6E52]"
              />
              {t('shops.active')}
            </label>
          )}
        </form>
      </Dialog>

      <Dialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        title={t('staff.remove')}
        description={t('staff.confirmRemove')}
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setRemoveTarget(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" size="sm" disabled={removing} onClick={() => void handleRemove()}>
              {removing ? t('common.saving') : t('staff.remove')}
            </Button>
          </>
        }
      >
        <p className="text-sm font-medium text-[#111827] dark:text-[#F3F4F6]">
          {removeTarget?.profile?.full_name || removeTarget?.profile?.email}
        </p>
      </Dialog>
    </div>
  );
}
