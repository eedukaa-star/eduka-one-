import { LogIn, LogOut, PanelLeftClose, PanelLeftOpen, UserPlus, X } from 'lucide-react';
import { getAllowedRoutesForUser, getRoleDefinition, NAV_ITEMS } from '../../config/navigation';
import { useApp } from '../../context/AppContext';
import { getInitials } from '../../lib/format';
import type { NavItem, RouteId } from '../../types/domain';
import { IconByName } from '../ui/IconByName';
import { Logo } from '../ui/Logo';

const GROUPS: NavItem['group'][] = ['overview', 'commerce', 'operations', 'platform'];
const GUEST_ROUTES: RouteId[] = [
  'marketplace',
  'official_store',
  'cart',
  'my_favorites',
  'my_orders',
  'my_addresses',
  'account',
];

export function Sidebar() {
  const {
    activeRole,
    merchantMemberships,
    activeRoute,
    setActiveRoute,
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileMenuOpen,
    setMobileMenuOpen,
    authUser,
    openAuth,
    userProfile,
    signOut,
    supabaseStatus,
    t,
  } = useApp();

  const roleDef = getRoleDefinition(activeRole);
  const allowedRoutes = authUser
    ? getAllowedRoutesForUser(activeRole, merchantMemberships)
    : GUEST_ROUTES;
  const allowedItems = NAV_ITEMS.filter((item) => allowedRoutes.includes(item.id));
  const displayName =
    userProfile?.fullName?.trim() || authUser?.email?.split('@')[0] || 'E-Duka User';
  const userEmail = authUser?.email ?? '';

  const renderNavContent = (collapsed: boolean) => (
    <div className="flex h-full flex-col">
      <div
        className={`flex h-14 shrink-0 items-center border-b border-[#E5E7EB] dark:border-[#272A30] ${
          collapsed ? 'justify-center px-2' : 'justify-between px-4'
        }`}
      >
        <button
          type="button"
          onClick={() => setActiveRoute(authUser ? 'dashboard' : 'marketplace')}
          className="inline-flex items-center cursor-pointer focus-visible:outline-none"
          aria-label={authUser ? 'E-Duka Dashboard' : 'E-Duka Marketplace'}
        >
          <Logo compact={collapsed} />
        </button>

        {!collapsed && (
          <button
            type="button"
            onClick={() => setSidebarCollapsed(true)}
            title={t('header.collapseSidebar')}
            aria-label={t('header.collapseSidebar')}
            className="hidden h-8 w-8 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#E5E7EB]/60 hover:text-[#111827] lg:inline-flex cursor-pointer dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]"
          >
            <PanelLeftClose className="h-[18px] w-[18px]" />
          </button>
        )}

        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          aria-label={t('header.closeMenu')}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#E5E7EB]/60 hover:text-[#111827] lg:hidden cursor-pointer dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {collapsed && (
        <div className="hidden justify-center pt-3 lg:flex">
          <button
            type="button"
            onClick={() => setSidebarCollapsed(false)}
            title={t('header.expandSidebar')}
            aria-label={t('header.expandSidebar')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6B7280] transition-colors hover:bg-[#E5E7EB]/60 hover:text-[#111827] cursor-pointer dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]"
          >
            <PanelLeftOpen className="h-[18px] w-[18px]" />
          </button>
        </div>
      )}

      <nav
        aria-label="Primary navigation"
        className="flex-1 overflow-y-auto px-2.5 py-3 scrollbar-thin"
      >
        {GROUPS.map((group) => {
          const items = allowedItems.filter((item) => item.group === group);
          if (items.length === 0) return null;

          return (
            <div key={group} className="mb-4 last:mb-0">
              {!collapsed && (
                <div className="mb-1.5 px-2.5 text-[11px] font-medium text-[#6B7280] dark:text-[#8B929E]">
                  {t(`nav.group.${group}`)}
                </div>
              )}
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const isActive = activeRoute === item.id;
                  const label = t(item.labelKey);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => setActiveRoute(item.id)}
                        title={collapsed ? label : undefined}
                        aria-current={isActive ? 'page' : undefined}
                        className={`flex w-full items-center gap-2.5 rounded-lg text-[14px] font-medium transition-colors duration-150 cursor-pointer ${
                          collapsed ? 'justify-center px-2 py-2.5' : 'px-2.5 py-2'
                        } ${
                          isActive
                            ? 'bg-white text-[#111827] shadow-xs dark:bg-[#1F2226] dark:text-[#F3F4F6]'
                            : 'text-[#4B5563] hover:bg-[#ECEEF0] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:bg-[#181A1D] dark:hover:text-[#F3F4F6]'
                        }`}
                      >
                        <IconByName
                          name={item.iconName}
                          className={`h-[18px] w-[18px] shrink-0 ${
                            isActive
                              ? 'text-[#0D6E52] dark:text-[#2CA580]'
                              : 'text-[#6B7280] dark:text-[#8B929E]'
                          }`}
                        />
                        {!collapsed && (
                          <span className="truncate whitespace-nowrap">{label}</span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-[#E5E7EB] p-3 dark:border-[#272A30]">
        {!authUser ? (
          !collapsed ? (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => openAuth('login', null)}
                className="flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#111827] transition-colors hover:bg-[#F3F4F6] cursor-pointer dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#F3F4F6] dark:hover:bg-[#1F2226]"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                {t('auth.signInCta')}
              </button>
              <button
                type="button"
                onClick={() => openAuth('register', null)}
                className="flex h-8 w-full items-center justify-center gap-2 rounded-lg bg-[#0D6E52] px-2.5 text-xs font-medium text-white transition-colors hover:bg-[#0B5C44] cursor-pointer dark:bg-[#2CA580] dark:text-[#0E0F11] dark:hover:bg-[#34B890]"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('auth.registerCta')}
              </button>
              <p className="pt-0.5 text-center text-[11px] leading-snug text-[#6B7280] dark:text-[#8B929E]">
                {t('brand.region')}
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuth('login', null)}
              title={t('auth.signInCta')}
              aria-label={t('auth.signInCta')}
              className="flex h-9 w-full items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] cursor-pointer hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#9CA3AF] dark:hover:bg-[#1F2226]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
            </button>
          )
        ) : !collapsed ? (
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0D6E52] text-xs font-semibold text-white dark:bg-[#2CA580] dark:text-[#0E0F11]">
                {getInitials(displayName)}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-medium text-[#111827] dark:text-[#F3F4F6]">
                  {displayName}
                </p>
                <p className="truncate text-[11px] text-[#6B7280] dark:text-[#8B929E]">
                  {t(roleDef.labelKey)}
                  {userEmail ? ` · ${userEmail}` : ''}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void signOut()}
              className="flex h-8 w-full items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-xs font-medium text-[#374151] transition-colors hover:bg-[#F3F4F6] cursor-pointer dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#D1D5DB] dark:hover:bg-[#1F2226]"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              {t('auth.signOut')}
            </button>

            <p className="text-[11px] leading-snug text-[#6B7280] dark:text-[#8B929E]">
              {t('brand.region')} ·{' '}
              {supabaseStatus === 'connected'
                ? `Supabase ${t('common.connected')}`
                : t('common.checking')}
            </p>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => void signOut()}
            title={t('auth.signOut')}
            aria-label={t('auth.signOut')}
            className="flex h-9 w-full items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] cursor-pointer hover:bg-[#F3F4F6] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#9CA3AF] dark:hover:bg-[#1F2226]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside
        className={`hidden shrink-0 border-r border-[#E5E7EB] bg-[#F7F7F8] lg:block dark:border-[#272A30] dark:bg-[#0E0F11] ${
          sidebarCollapsed ? 'w-[68px]' : 'w-[260px]'
        }`}
      >
        {renderNavContent(sidebarCollapsed)}
      </aside>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40 dark:bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 h-full w-[280px] max-w-[85vw] border-r border-[#E5E7EB] bg-[#F7F7F8] dark:border-[#272A30] dark:bg-[#0E0F11]">
            {renderNavContent(false)}
          </aside>
        </div>
      )}
    </>
  );
}
