import { AppShell } from './components/layout/AppShell';
import { AdminMerchantsView } from './components/views/AdminMerchantsView';
import { AuthView } from './components/views/AuthView';
import { ConfigGuideDialog } from './components/views/ConfigGuideDialog';
import { CustomerAccountView } from './components/views/CustomerAccountView';
import { CustomerAddressesView } from './components/views/CustomerAddressesView';
import { CustomerCartView } from './components/views/CustomerCartView';
import { CustomerDebtsView } from './components/views/CustomerDebtsView';
import { CustomerFavoritesView } from './components/views/CustomerFavoritesView';
import { CustomerOrdersView } from './components/views/CustomerOrdersView';
import { CustomerPaymentsView } from './components/views/CustomerPaymentsView';
import { CustomerSupportView } from './components/views/CustomerSupportView';
import { DashboardView } from './components/views/DashboardView';
import { IntegrationsView } from './components/views/IntegrationsView';
import { MarketplaceView } from './components/views/MarketplaceView';
import { MerchantApplyView } from './components/views/MerchantApplyView';
import { MerchantCustomersView } from './components/views/MerchantCustomersView';
import { MerchantDeliveryView } from './components/views/MerchantDeliveryView';
import { MerchantOrdersView } from './components/views/MerchantOrdersView';
import { MerchantPaymentsView } from './components/views/MerchantPaymentsView';
import { MerchantPosDebtsView } from './components/views/MerchantPosDebtsView';
import { MerchantProductsView } from './components/views/MerchantProductsView';
import { MerchantReportsView } from './components/views/MerchantReportsView';
import { MerchantShopsView } from './components/views/MerchantShopsView';
import { MerchantStaffView } from './components/views/MerchantStaffView';
import { ModuleView } from './components/views/ModuleView';
import { NotificationsView } from './components/views/NotificationsView';
import { RolesView } from './components/views/RolesView';
import { SettingsView } from './components/views/SettingsView';
import { Logo } from './components/ui/Logo';
import { isRouteAllowedForRole } from './config/navigation';
import { AppProvider, isPublicRoute, useApp } from './context/AppContext';

function WorkspaceRouter() {
  const { authUser, activeRoute, activeRole, merchantMemberships, hasApprovedMerchantAccess } =
    useApp();

  if (!authUser) {
    if (activeRoute === 'official_store') {
      return <MarketplaceView mode="official_store" />;
    }
    return <MarketplaceView mode="marketplace" />;
  }

  if (!isRouteAllowedForRole(activeRoute, activeRole, merchantMemberships)) {
    return <DashboardView />;
  }

  const canUseMerchantOps = activeRole === 'super_admin' || hasApprovedMerchantAccess;

  switch (activeRoute) {
    case 'dashboard':
      return <DashboardView />;
    case 'merchant_apply':
      return <MerchantApplyView />;
    case 'merchants':
      return activeRole === 'super_admin' ? <AdminMerchantsView /> : <DashboardView />;
    case 'shops':
      return <MerchantShopsView />;
    case 'staff':
      return <MerchantStaffView />;
    case 'products':
      return <MerchantProductsView />;
    case 'orders':
      return canUseMerchantOps ? <MerchantOrdersView /> : <CustomerOrdersView />;
    case 'my_orders':
      return <CustomerOrdersView />;
    case 'cart':
      return <CustomerCartView />;
    case 'my_addresses':
      return <CustomerAddressesView />;
    case 'my_favorites':
      return <CustomerFavoritesView />;
    case 'my_payments':
      return <CustomerPaymentsView />;
    case 'my_debts':
      return <CustomerDebtsView />;
    case 'support':
      return <CustomerSupportView />;
    case 'account':
      return <CustomerAccountView />;
    case 'pos_debts':
      return canUseMerchantOps ? <MerchantPosDebtsView /> : <ModuleView route="pos_debts" />;
    case 'delivery':
      return canUseMerchantOps ? (
        <MerchantDeliveryView />
      ) : (
        <CustomerOrdersView initialTab="deliveries" />
      );
    case 'payments':
      return canUseMerchantOps ? <MerchantPaymentsView /> : <ModuleView route="payments" />;
    case 'customers':
      return canUseMerchantOps ? <MerchantCustomersView /> : <ModuleView route="customers" />;
    case 'reports':
      return canUseMerchantOps ? <MerchantReportsView /> : <ModuleView route="reports" />;
    case 'notifications':
      return <NotificationsView />;
    case 'roles':
      return <RolesView />;
    case 'integrations':
      return <IntegrationsView />;
    case 'settings':
      return <SettingsView />;
    case 'marketplace':
      return <MarketplaceView mode="marketplace" />;
    case 'official_store':
      return <MarketplaceView mode="official_store" />;
    default:
      return isPublicRoute(activeRoute) ? (
        <MarketplaceView mode="marketplace" />
      ) : (
        <DashboardView />
      );
  }
}

function ProtectedApp() {
  const { authLoading, authUser, authViewOpen, passwordRecoveryActive, t } = useApp();

  if (passwordRecoveryActive) {
    return <AuthView />;
  }

  if (authLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-white text-[#111827] dark:bg-[#131416] dark:text-[#F3F4F6]">
        <Logo />
        <p className="text-sm text-[#6B7280] dark:text-[#9CA3AF]">{t('common.checking')}</p>
      </div>
    );
  }

  if (!authUser && authViewOpen) {
    return <AuthView />;
  }

  return (
    <>
      <AppShell>
        <WorkspaceRouter />
      </AppShell>
      {authUser && <ConfigGuideDialog />}
    </>
  );
}

export default function App() {
  return (
    <AppProvider>
      <ProtectedApp />
    </AppProvider>
  );
}
