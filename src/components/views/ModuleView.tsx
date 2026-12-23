import { useState } from 'react';
import { Database, Layers } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { RouteId } from '../../types/domain';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DataTable, type DataTableColumn } from '../ui/DataTable';
import { FilterTabs } from '../ui/FilterTabs';
import { PageHeader } from '../ui/PageHeader';

interface ModuleSpec {
  columns: { key: string; labelEn: string; labelRw: string; align?: 'left' | 'right' }[];
  capabilitiesEn: string[];
  capabilitiesRw: string[];
  schemaTables: string[];
  filterOptions?: { value: string; labelEn: string; labelRw: string }[];
  ruleNoteEn?: string;
  ruleNoteRw?: string;
}

const MODULE_SPECS: Record<string, ModuleSpec> = {
  marketplace: {
    columns: [
      { key: 'sku', labelEn: 'SKU', labelRw: 'SKU' },
      { key: 'product', labelEn: 'Product', labelRw: 'Igicuruzwa' },
      { key: 'owner', labelEn: 'Seller / Owner', labelRw: 'Nyiri igicuruzwa' },
      { key: 'category', labelEn: 'Category', labelRw: 'Icyiciro' },
      { key: 'price', labelEn: 'Price (RWF)', labelRw: 'Igiciro (RWF)', align: 'right' },
    ],
    capabilitiesEn: [
      'Homepage storefront and Super Admin managed banners',
      'Category navigation and multi-vendor search',
      'Product detail views showing exact seller ownership',
      'Shopping cart, checkout flow, order history, and tracking',
    ],
    capabilitiesRw: [
      'Urupapuro rw’itangiriro n’amatangazo acungwa na Super Admin',
      'Gutoranya ibyiciro no gushaka ibicuruzwa by’abacuruzi bose',
      'Ibisobanuro by’igicuruzwa bigaragaza neza nyiracyo',
      'Igitebo cyo guhaha, kwishyura, amateka, no gukurikirana delivery',
    ],
    schemaTables: ['categories', 'products', 'product_media', 'carts', 'cart_items'],
    filterOptions: [
      { value: 'all', labelEn: 'All sellers', labelRw: 'Bose' },
      { value: 'official', labelEn: 'Official Store', labelRw: 'Iduka rya E-Duka' },
      { value: 'merchant', labelEn: 'Merchants', labelRw: 'Abacuruzi' },
    ],
  },
  official_store: {
    columns: [
      { key: 'sku', labelEn: 'SKU', labelRw: 'SKU' },
      { key: 'product', labelEn: 'Product', labelRw: 'Igicuruzwa' },
      { key: 'stock', labelEn: 'Stock', labelRw: 'Stock', align: 'right' },
      { key: 'price', labelEn: 'Price (RWF)', labelRw: 'Igiciro (RWF)', align: 'right' },
      { key: 'status', labelEn: 'Status', labelRw: 'Uko bimeze' },
    ],
    capabilitiesEn: [
      'First-party E-Duka catalog isolated from third-party shops',
      'Every record carries owner_type = official_store',
      'Independent pricing, inventory, and fulfillment reporting',
    ],
    capabilitiesRw: [
      'Ibicuruzwa bya E-Duka bitandukanijwe n’iby’abacuruzi bigenga',
      'Buri gicuruzwa kigira owner_type = official_store',
      'Ibiciro, stock, na raporo zabyo ukwabyo',
    ],
    schemaTables: ['products (owner_type = official_store)', 'stock_movements'],
    ruleNoteEn:
      'Every product across the entire E-Duka platform must explicitly identify whether it belongs to the E-Duka Official Store or an independent merchant.',
    ruleNoteRw:
      'Buri gicuruzwa kuri E-Duka kigomba kugaragaza neza niba ari icy’iduka rya E-Duka cyangwa umucuruzi wigenga.',
  },
  merchants: {
    columns: [
      { key: 'shop', labelEn: 'Shop name', labelRw: 'Izina ry’iduka' },
      { key: 'district', labelEn: 'District', labelRw: 'Akarere' },
      { key: 'products', labelEn: 'Products', labelRw: 'Ibicuruzwa', align: 'right' },
      { key: 'commission', labelEn: 'Commission', labelRw: 'Komisiyo', align: 'right' },
      { key: 'status', labelEn: 'Approval', labelRw: 'Kwemezwa' },
    ],
    capabilitiesEn: [
      'Merchant onboarding and multi-location shop profiles',
      'Super Admin approval and suspension workflow',
      'Per-merchant commission rate configuration',
      'Staff access scoping isolated by merchant_id via RLS',
    ],
    capabilitiesRw: [
      'Kwandika abacuruzi n’amashami y’amaduka yabo',
      'Super Admin yemeza cyangwa ahagarika abacuruzi',
      'Igenamiterere rya komisiyo kuri buri mucuruzi',
      'Uburenganzira bw’abakozi butandukanijwe na merchant_id binyuze muri RLS',
    ],
    schemaTables: ['merchants', 'merchant_locations', 'merchant_staff', 'commission_rules'],
  },
  products: {
    columns: [
      { key: 'sku', labelEn: 'SKU', labelRw: 'SKU' },
      { key: 'name', labelEn: 'Product name', labelRw: 'Izina ry’igicuruzwa' },
      { key: 'owner', labelEn: 'Owner', labelRw: 'Nyiracyo' },
      { key: 'stock', labelEn: 'Quantity', labelRw: 'Umubare', align: 'right' },
      { key: 'price', labelEn: 'Price (RWF)', labelRw: 'Igiciro (RWF)', align: 'right' },
    ],
    capabilitiesEn: [
      'Unified product, category, and pricing structure in RWF',
      'Stock movement ledger for online orders and POS sales',
      'Clear ownership separation between E-Duka and merchants',
    ],
    capabilitiesRw: [
      'Imbonerahamwe imwe y’ibicuruzwa, ibyiciro, n’ibiciro mu RWF',
      'Ikurikirana rya stock ku bitumizwa byo kuri interineti na POS',
      'Itandukaniro rigaragara hagati y’ibya E-Duka n’iby’abacuruzi',
    ],
    schemaTables: ['products', 'categories', 'inventory_levels', 'stock_movements'],
    filterOptions: [
      { value: 'all', labelEn: 'All', labelRw: 'Byose' },
      { value: 'active', labelEn: 'Active', labelRw: 'Bikora' },
      { value: 'low', labelEn: 'Low stock', labelRw: 'Biri gushira' },
    ],
  },
  orders: {
    columns: [
      { key: 'ref', labelEn: 'Order ID', labelRw: 'Nomero' },
      { key: 'customer', labelEn: 'Customer', labelRw: 'Umukiriya' },
      { key: 'payment', labelEn: 'Payment status', labelRw: 'Ubwishyu' },
      { key: 'delivery', labelEn: 'Delivery', labelRw: 'Delivery' },
      { key: 'total', labelEn: 'Total (RWF)', labelRw: 'Igiteranyo (RWF)', align: 'right' },
    ],
    capabilitiesEn: [
      'Multi-vendor order splitting while keeping unified customer tracking',
      'Strict payment-before-fulfillment state transitions',
      'Automatic E-Duka Delivery request generation when ready',
    ],
    capabilitiesRw: [
      'Gutandukanya ibitumizwa by’abacuruzi barenze umwe ku mukiriya umwe',
      'Kugenzura ko ubwishyu bwarangiye mbere yo kohereza',
      'Gukora ubutumwa bwa E-Duka Delivery ako kanya',
    ],
    schemaTables: ['orders', 'order_items', 'order_status_history'],
    filterOptions: [
      { value: 'all', labelEn: 'All', labelRw: 'Byose' },
      { value: 'pending_payment', labelEn: 'Pending payment', labelRw: 'Bitegereje ubwishyu' },
      { value: 'confirmed', labelEn: 'Confirmed', labelRw: 'Byemejwe' },
      { value: 'completed', labelEn: 'Completed', labelRw: 'Byarangiye' },
    ],
  },
  pos_debts: {
    columns: [
      { key: 'ref', labelEn: 'Receipt', labelRw: 'Inyemezabuguzi' },
      { key: 'customer', labelEn: 'Customer', labelRw: 'Umukiriya' },
      { key: 'total', labelEn: 'Sale total', labelRw: 'Igiteranyo', align: 'right' },
      { key: 'paid', labelEn: 'Paid (RWF)', labelRw: 'Ayishyuwe', align: 'right' },
      { key: 'balance', labelEn: 'Adeniwe balance', labelRw: 'Ideni risigaye', align: 'right' },
    ],
    capabilitiesEn: [
      'In-store POS sales logging and printable receipt layout',
      'Customer registry linked to partial or deferred payments',
      'Adeniwe debt ledger showing live outstanding balances per customer',
      'Complete chronological transaction history',
    ],
    capabilitiesRw: [
      'Kwandika ibyagurishijwe mu iduka no gutanga inyemezabuguzi',
      'Kwandika abakiriya bahujwe n’ubwishyu buke buke cyangwa ideni',
      'Imbonerahamwe ya Adeniwe igaragaza umwenda usigaye kuri buri mukiriya',
      'Amateka yuzuye y’ibikorwa byose',
    ],
    schemaTables: ['pos_sales', 'pos_sale_items', 'customer_debts', 'debt_payments', 'receipts'],
    filterOptions: [
      { value: 'all', labelEn: 'All sales', labelRw: 'Byose' },
      { value: 'unpaid', labelEn: 'Open Adeniwe', labelRw: 'Adeniwe itararangira' },
      { value: 'settled', labelEn: 'Settled', labelRw: 'Byarangiye' },
    ],
  },
  delivery: {
    columns: [
      { key: 'job', labelEn: 'Delivery ID', labelRw: 'Nomero' },
      { key: 'pickup', labelEn: 'Pickup', labelRw: 'Aho bafatirwa' },
      { key: 'dropoff', labelEn: 'Drop-off', labelRw: 'Aho bagezwa' },
      { key: 'rider', labelEn: 'Rider', labelRw: 'Umumotari' },
      { key: 'fee', labelEn: 'Fee (RWF)', labelRw: 'Ikiguzi (RWF)', align: 'right' },
    ],
    capabilitiesEn: [
      'E-Duka Delivery dispatch queue created from confirmed orders',
      'Rider directory, shift availability, and assignment tools',
      'Pickup confirmation and customer drop-off verification',
      'Zone-based delivery fees and map provider interface ready for API key',
    ],
    capabilitiesRw: [
      'Urutonde rw’ubutumwa bwa E-Duka Delivery buturuka ku bitumizwa byemejwe',
      'Urutonde rw’abamotari no kubaha ubutumwa',
      'Kwemeza ifatwa n’igezwa ry’ibicuruzwa',
      'Ibiciro bya delivery n’amakarita yiteguye guhuzwa na API key',
    ],
    schemaTables: ['delivery_riders', 'delivery_requests', 'delivery_zones', 'delivery_events'],
    filterOptions: [
      { value: 'all', labelEn: 'All jobs', labelRw: 'Byose' },
      { value: 'pending_assignment', labelEn: 'Unassigned', labelRw: 'Bitarahabwa rider' },
      { value: 'in_transit', labelEn: 'In transit', labelRw: 'Biri mu nzira' },
      { value: 'delivered', labelEn: 'Delivered', labelRw: 'Byagejejweyo' },
    ],
  },
  payments: {
    columns: [
      { key: 'ref', labelEn: 'Transaction ID', labelRw: 'Nomero' },
      { key: 'method', labelEn: 'Method', labelRw: 'Uburyo' },
      { key: 'order', labelEn: 'Order / Debt', labelRw: 'Igitumizwa / Ideni' },
      { key: 'status', labelEn: 'Status', labelRw: 'Uko bimeze' },
      { key: 'amount', labelEn: 'Amount (RWF)', labelRw: 'Amafaranga (RWF)', align: 'right' },
    ],
    capabilitiesEn: [
      'Prepared for MTN Mobile Money and Airtel Money Rwanda',
      'Manual payment confirmation workflow with audit trail',
      'Complete payment transaction history and status management',
    ],
    capabilitiesRw: [
      'Biteguwe kuri MTN Mobile Money na Airtel Money mu Rwanda',
      'Kwemeza ubwishyu mu ntoki mu buryo bubitse amateka',
      'Amateka yuzuye y’ubwishyu n’uko buhagaze',
    ],
    schemaTables: ['payments', 'payment_webhooks', 'manual_payment_reviews'],
    filterOptions: [
      { value: 'all', labelEn: 'All', labelRw: 'Byose' },
      { value: 'pending', labelEn: 'Pending', labelRw: 'Bitegereje' },
      { value: 'paid', labelEn: 'Paid', labelRw: 'Byishyuwe' },
      { value: 'failed', labelEn: 'Failed', labelRw: 'Byanze' },
    ],
    ruleNoteEn:
      'Integrity rule: Pending and awaiting-confirmation payments are never treated as successful until verified server-side or approved by an authorized reviewer.',
    ruleNoteRw:
      'Amahame: Ubwishyu bukiri kuri Pending cyangwa butegereje kwemezwa ntibushobora gufatwa nk’ubwarangiye mbere yo kugenzurwa.',
  },
  customers: {
    columns: [
      { key: 'name', labelEn: 'Customer', labelRw: 'Umukiriya' },
      { key: 'phone', labelEn: 'Phone', labelRw: 'Telefoni' },
      { key: 'orders', labelEn: 'Orders', labelRw: 'Ibitumizwa', align: 'right' },
      { key: 'balance', labelEn: 'Adeniwe (RWF)', labelRw: 'Ideni (RWF)', align: 'right' },
    ],
    capabilitiesEn: [
      'Shared marketplace profile and merchant POS customer records',
      'Saved Rwanda delivery addresses and phone verification ready',
      'Linked order history and outstanding Adeniwe balance summary',
    ],
    capabilitiesRw: [
      'Amakuru y’abakiriya bo ku isoko n’abo muri POS',
      'Aderese za delivery mu Rwanda n’igenzura rya telefoni',
      'Amateka y’ibitumizwa n’incamake y’amadeni ya Adeniwe',
    ],
    schemaTables: ['profiles', 'customer_addresses', 'merchant_customers'],
  },
  reports: {
    columns: [
      { key: 'period', labelEn: 'Period', labelRw: 'Igihe' },
      { key: 'channel', labelEn: 'Channel', labelRw: 'Umuyoboro' },
      { key: 'gross', labelEn: 'Gross (RWF)', labelRw: 'Igiteranyo', align: 'right' },
      { key: 'commission', labelEn: 'Commission', labelRw: 'Komisiyo', align: 'right' },
      { key: 'net', labelEn: 'Net (RWF)', labelRw: 'Asigaye', align: 'right' },
    ],
    capabilitiesEn: [
      'Marketplace vs E-Duka Official Store revenue split',
      'Merchant POS sales and Adeniwe debt collection metrics',
      'E-Duka Delivery completion times and fee reconciliation',
      'Super Admin commission and platform financial statements',
    ],
    capabilitiesRw: [
      'Itandukaniro ry’amafaranga y’isoko n’iry’iduka rya E-Duka',
      'Ibyagurishijwe muri POS n’ishyurwa ry’amadeni ya Adeniwe',
      'Igihe delivery zitwara n’ibiciro byazo',
      'Komisiyo na raporo z’imari za Super Admin',
    ],
    schemaTables: ['sql views / materialized reporting views in Supabase'],
    filterOptions: [
      { value: 'all', labelEn: 'All channels', labelRw: 'Byose' },
      { value: 'online', labelEn: 'Marketplace', labelRw: 'Isoko' },
      { value: 'pos', labelEn: 'POS', labelRw: 'POS' },
      { value: 'delivery', labelEn: 'Delivery', labelRw: 'Delivery' },
    ],
  },
};

interface EmptyRow {
  id: string;
}

export function ModuleView({ route }: { route: RouteId }) {
  const { language, setConfigGuideOpen, t } = useApp();
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('all');

  const spec = MODULE_SPECS[route];
  if (!spec) return null;

  const columns: DataTableColumn<EmptyRow>[] = spec.columns.map((col) => ({
    key: col.key,
    header: language === 'rw' ? col.labelRw : col.labelEn,
    align: col.align,
    render: () => '—',
  }));

  const capabilities = language === 'rw' ? spec.capabilitiesRw : spec.capabilitiesEn;
  const ruleNote = language === 'rw' ? spec.ruleNoteRw : spec.ruleNoteEn;

  return (
    <div className="space-y-6">
      <PageHeader
        title={t(`modules.${route}.title`)}
        description={t(`modules.${route}.desc`)}
        actions={
          <Button variant="secondary" size="sm" onClick={() => setConfigGuideOpen(true)}>
            {t('header.setupGuide')}
          </Button>
        }
      />

      {ruleNote && (
        <div className="rounded-xl border border-[#E5E7EB] bg-[#F7F7F8] px-5 py-3.5 text-sm leading-relaxed text-[#374151] dark:border-[#272A30] dark:bg-[#181A1D] dark:text-[#D1D5DB]">
          {ruleNote}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(row) => row.id}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={t('common.search')}
        toolbarEnd={
          spec.filterOptions ? (
            <FilterTabs
              options={spec.filterOptions.map((opt) => ({
                value: opt.value,
                label: language === 'rw' ? opt.labelRw : opt.labelEn,
              }))}
              value={activeFilter}
              onChange={setActiveFilter}
              ariaLabel="Filter view"
            />
          ) : undefined
        }
        emptyIcon={<Database className="h-5 w-5" />}
        emptyTitle={t('common.noData')}
        emptyDescription={t('dashboard.table.emptyBody')}
        emptyActionLabel={t('dashboard.notice.cta')}
        onEmptyAction={() => setConfigGuideOpen(true)}
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
            <Layers className="h-4 w-4 text-[#0D6E52] dark:text-[#2CA580]" aria-hidden="true" />
            <span>{language === 'rw' ? 'Ibiteganyijwe muri iki gice' : 'Planned module capabilities'}</span>
          </div>
          <ul className="mt-3 divide-y divide-[#E5E7EB] text-sm text-[#4B5563] dark:divide-[#272A30] dark:text-[#9CA3AF]">
            {capabilities.map((cap) => (
              <li key={cap} className="py-2.5 first:pt-0 last:pb-0">
                {cap}
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <div className="flex items-center gap-2 text-sm font-semibold text-[#111827] dark:text-[#F3F4F6]">
            <Database className="h-4 w-4 text-[#0D6E52] dark:text-[#2CA580]" aria-hidden="true" />
            <span>{language === 'rw' ? 'Imbonerahamwe za Supabase ziteganyijwe' : 'Planned Supabase schema tables'}</span>
          </div>
          <p className="mt-1.5 text-[13px] text-[#6B7280] dark:text-[#9CA3AF]">
            {language === 'rw'
              ? 'Imbonerahamwe zizashyirwaho hamwe na Row Level Security (RLS) mu cyiciro gikurikira.'
              : 'Tables prepared to be provisioned with Row Level Security (RLS) in the backend phase.'}
          </p>
          <ul className="mt-3 divide-y divide-[#E5E7EB] font-mono text-xs text-[#111827] dark:divide-[#272A30] dark:text-[#D1D5DB]">
            {spec.schemaTables.map((table) => (
              <li key={table} className="py-2.5 first:pt-0 last:pb-0">
                {table}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
