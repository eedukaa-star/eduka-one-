import { useEffect, useState } from 'react';
import { Bell, Menu, Moon, ShoppingCart, Sun } from 'lucide-react';
import { getRoleDefinition, isRouteAllowedForRole, NAV_ITEMS } from '../../config/navigation';
import { useApp } from '../../context/AppContext';
import { getUnreadNotificationCount } from '../../lib/api';
import { Button } from '../ui/Button';

export function TopHeader() {
  const {
    theme,
    toggleTheme,
    language,
    setLanguage,
    activeRole,
    merchantMemberships,
    activeRoute,
    setActiveRoute,
    authSession,
    authUser,
    openAuth,
    cartCount,
    setMobileMenuOpen,
    setConfigGuideOpen,
    t,
  } = useApp();

  const [unreadCount, setUnreadCount] = useState(0);
  const accessToken = authSession?.access_token ?? '';

  useEffect(() => {
    if (!accessToken) {
      setUnreadCount(0);
      return;
    }

    let cancelled = false;
    const fetchCount = async () => {
      const res = await getUnreadNotificationCount(accessToken);
      if (!cancelled && res.data && typeof res.data.unreadCount === 'number') {
        setUnreadCount(res.data.unreadCount);
      }
    };

    void fetchCount();
    const timer = window.setInterval(() => {
      void fetchCount();
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [accessToken, activeRoute]);

  const currentNav = NAV_ITEMS.find((item) => item.id === activeRoute);
  const roleDef = getRoleDefinition(activeRole);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[#E5E7EB] bg-white px-4 sm:px-6 dark:border-[#272A30] dark:bg-[#131416]">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label={t('header.openMenu')}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] lg:hidden cursor-pointer dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden text-[#6B7280] whitespace-nowrap shrink-0 sm:inline dark:text-[#8B929E]">
            {authUser ? t(roleDef.labelKey) : 'E-Duka'}
          </span>
          <span
            aria-hidden="true"
            className="hidden text-[#D1D5DB] sm:inline dark:text-[#374151]"
          >
            /
          </span>
          <span className="truncate font-medium text-[#111827] dark:text-[#F3F4F6]">
            {currentNav ? t(currentNav.labelKey) : t('nav.marketplace')}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div
          role="group"
          aria-label={t('header.languageLabel')}
          className="inline-flex items-center rounded-lg bg-[#F3F4F6] p-0.5 dark:bg-[#1F2226]"
        >
          <button
            type="button"
            onClick={() => setLanguage('en')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              language === 'en'
                ? 'bg-white text-[#111827] shadow-xs dark:bg-[#131416] dark:text-[#F3F4F6]'
                : 'text-[#6B7280] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
            }`}
          >
            EN
          </button>
          <button
            type="button"
            onClick={() => setLanguage('rw')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              language === 'rw'
                ? 'bg-white text-[#111827] shadow-xs dark:bg-[#131416] dark:text-[#F3F4F6]'
                : 'text-[#6B7280] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]'
            }`}
          >
            RW
          </button>
        </div>

        {(!authUser || isRouteAllowedForRole('cart', activeRole, merchantMemberships)) && (
          <button
            type="button"
            onClick={() => setActiveRoute('cart')}
            aria-label={t('nav.cart')}
            title={t('nav.cart')}
            className={`relative inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 transition-colors cursor-pointer ${
              activeRoute === 'cart'
                ? 'border-[#0D6E52] bg-[#F0FDF4] text-[#0D6E52] dark:border-[#2CA580] dark:bg-[#0F2A22] dark:text-[#2CA580]'
                : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <ShoppingCart className="h-[17px] w-[17px]" />
            {authUser && cartCount > 0 && (
              <span className="text-xs font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>
        )}

        {accessToken && (
          <button
            type="button"
            onClick={() => setActiveRoute('notifications')}
            aria-label={t('nav.notifications')}
            title={t('nav.notifications')}
            className={`relative inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 transition-colors cursor-pointer ${
              activeRoute === 'notifications'
                ? 'border-[#0D6E52] bg-[#F0FDF4] text-[#0D6E52] dark:border-[#2CA580] dark:bg-[#0F2A22] dark:text-[#2CA580]'
                : 'border-[#E5E7EB] bg-white text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]'
            }`}
          >
            <Bell className="h-[17px] w-[17px]" />
            {unreadCount > 0 && (
              <span className="text-xs font-semibold tabular-nums text-[#0D6E52] dark:text-[#2CA580]">
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === 'light' ? t('header.switchThemeDark') : t('header.switchThemeLight')
          }
          title={
            theme === 'light' ? t('header.switchThemeDark') : t('header.switchThemeLight')
          }
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] cursor-pointer dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#9CA3AF] dark:hover:bg-[#1F2226] dark:hover:text-[#F3F4F6]"
        >
          {theme === 'light' ? (
            <Moon className="h-[17px] w-[17px]" />
          ) : (
            <Sun className="h-[17px] w-[17px]" />
          )}
        </button>

        {authUser ? (
          <Button
            variant="primary"
            size="sm"
            onClick={() => setConfigGuideOpen(true)}
            className="hidden sm:inline-flex"
          >
            {t('header.setupGuide')}
          </Button>
        ) : (
          <div className="flex items-center gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => openAuth('login', null)}
              className="whitespace-nowrap"
            >
              {t('auth.signInCta')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => openAuth('register', null)}
              className="hidden whitespace-nowrap sm:inline-flex"
            >
              {t('auth.registerCta')}
            </Button>
          </div>
        )}
      </div>
    </header>
  );
}
