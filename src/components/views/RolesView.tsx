import { NAV_ITEMS, PERMISSION_MATRIX, ROLE_DEFINITIONS } from '../../config/navigation';
import { useApp } from '../../context/AppContext';
import type { PermissionLevel } from '../../types/domain';
import { Card } from '../ui/Card';
import { PageHeader } from '../ui/PageHeader';

const PERM_CLASSES: Record<PermissionLevel, string> = {
  manage: 'font-semibold text-[#0D6E52] dark:text-[#2CA580]',
  write: 'font-medium text-[#111827] dark:text-[#F3F4F6]',
  read: 'text-[#6B7280] dark:text-[#9CA3AF]',
  none: 'text-[#D1D5DB] dark:text-[#374151]',
};

export function RolesView() {
  const { activeRole, verifiedRoles, t } = useApp();

  return (
    <div className="space-y-6">
      <PageHeader title={t('roles.pageTitle')} description={t('roles.pageDesc')} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ROLE_DEFINITIONS.map((role) => {
          const isAssigned = verifiedRoles.includes(role.id);
          const isActive = activeRole === role.id;
          return (
            <Card key={role.id} className="flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[15px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
                    {t(role.labelKey)}
                  </h2>
                  {(isActive || isAssigned) && (
                    <span className="text-xs font-medium text-[#0D6E52] dark:text-[#2CA580]">
                      {t('roles.currentRole')}
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280] dark:text-[#9CA3AF]">
                  {t(role.descriptionKey)}
                </p>
              </div>
              <div className="flex items-center justify-between border-t border-[#E5E7EB] pt-3 text-xs text-[#6B7280] tabular-nums dark:border-[#272A30] dark:text-[#8B929E]">
                <span>{role.allowedRoutes.length} routes</span>
                <span>{isAssigned ? t('common.configured') : 'RLS'}</span>
              </div>
            </Card>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white dark:border-[#272A30] dark:bg-[#181A1D]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#131416]">
                <th
                  scope="col"
                  className="h-11 px-4 text-xs font-medium text-[#6B7280] whitespace-nowrap dark:text-[#9CA3AF]"
                >
                  {t('roles.colModule')}
                </th>
                {ROLE_DEFINITIONS.map((role) => (
                  <th
                    key={role.id}
                    scope="col"
                    className="h-11 px-3 text-xs font-medium text-[#6B7280] whitespace-nowrap dark:text-[#9CA3AF]"
                  >
                    {t(role.labelKey)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {NAV_ITEMS.map((item) => (
                <tr
                  key={item.id}
                  className="border-b border-[#E5E7EB] last:border-b-0 hover:bg-[#F7F7F8] dark:border-[#272A30] dark:hover:bg-[#1F2226]"
                >
                  <td className="h-11 px-4 font-medium text-[#111827] whitespace-nowrap dark:text-[#F3F4F6]">
                    {t(item.labelKey)}
                  </td>
                  {ROLE_DEFINITIONS.map((role) => {
                    const perm = PERMISSION_MATRIX[item.id][role.id];
                    return (
                      <td
                        key={role.id}
                        className={`h-11 px-3 text-[13px] whitespace-nowrap ${PERM_CLASSES[perm]}`}
                      >
                        {t(`roles.perm.${perm}`)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
