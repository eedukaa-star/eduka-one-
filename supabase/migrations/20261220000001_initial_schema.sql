-- E-Duka Phase 2A Migration 001: Core Relational Schema
-- Safe to run in Supabase SQL Editor. Idempotent where possible; does not drop existing tables or data.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Enums
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.app_role as enum (
    'super_admin',
    'merchant',
    'merchant_staff',
    'delivery_manager',
    'delivery_rider',
    'customer'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.product_owner_type as enum ('official_store', 'merchant');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.merchant_status as enum ('pending', 'approved', 'suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.order_status as enum (
    'draft',
    'pending_payment',
    'confirmed',
    'preparing',
    'out_for_delivery',
    'completed',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_method as enum (
    'mtn_momo',
    'airtel_money',
    'manual_cash',
    'manual_bank'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payment_status as enum (
    'pending',
    'awaiting_confirmation',
    'paid',
    'failed',
    'refunded'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.delivery_status as enum (
    'pending_assignment',
    'assigned',
    'picked_up',
    'in_transit',
    'delivered',
    'cancelled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.debt_status as enum ('unpaid', 'partial', 'settled');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. Shared Trigger Function
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Identity & Roles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  phone text,
  preferred_language text not null default 'en' check (preferred_language in ('en', 'rw')),
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.app_role not null,
  assigned_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create index if not exists idx_user_roles_user_id on public.user_roles(user_id);
create index if not exists idx_user_roles_role on public.user_roles(role);

-- ---------------------------------------------------------------------------
-- 4. Merchants, Staff & Shops
-- ---------------------------------------------------------------------------
create table if not exists public.merchants (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id) on delete restrict,
  business_name text not null,
  slug text not null unique,
  phone text,
  email text,
  tin_number text,
  commission_rate numeric(5,2) not null default 5.00 check (commission_rate >= 0 and commission_rate <= 100),
  status public.merchant_status not null default 'pending',
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_merchants_owner on public.merchants(owner_user_id);
create index if not exists idx_merchants_status on public.merchants(status);

create table if not exists public.merchant_staff (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Staff',
  is_active boolean not null default true,
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (merchant_id, user_id)
);

create index if not exists idx_merchant_staff_merchant on public.merchant_staff(merchant_id);
create index if not exists idx_merchant_staff_user on public.merchant_staff(user_id);

create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid references public.merchants(id) on delete cascade,
  is_official boolean not null default false,
  name text not null,
  district text not null,
  sector text,
  address_line text not null default '',
  phone text,
  latitude numeric(10,7),
  longitude numeric(10,7),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_shop_owner check (
    (is_official = true and merchant_id is null) or
    (is_official = false and merchant_id is not null)
  )
);

create index if not exists idx_shops_merchant on public.shops(merchant_id);
create index if not exists idx_shops_district on public.shops(district);

-- ---------------------------------------------------------------------------
-- 5. Catalog (Distinguishes E-Duka Official Store vs Independent Merchants)
-- ---------------------------------------------------------------------------
create table if not exists public.product_categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.product_categories(id) on delete set null,
  name_en text not null,
  name_rw text not null,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_categories_parent on public.product_categories(parent_id);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  owner_type public.product_owner_type not null,
  merchant_id uuid references public.merchants(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete restrict,
  category_id uuid references public.product_categories(id) on delete set null,
  sku text not null unique,
  name text not null,
  slug text not null,
  description text not null default '',
  currency char(3) not null default 'RWF' check (currency = 'RWF'),
  price_rwf numeric(14,2) not null check (price_rwf >= 0),
  compare_at_price_rwf numeric(14,2) check (compare_at_price_rwf is null or compare_at_price_rwf >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  low_stock_threshold integer not null default 5 check (low_stock_threshold >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_product_owner check (
    (owner_type = 'official_store' and merchant_id is null) or
    (owner_type = 'merchant' and merchant_id is not null)
  )
);

create index if not exists idx_products_owner_type on public.products(owner_type);
create index if not exists idx_products_merchant on public.products(merchant_id);
create index if not exists idx_products_shop on public.products(shop_id);
create index if not exists idx_products_category on public.products(category_id);
create index if not exists idx_products_active on public.products(is_active);

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  storage_path text not null,
  alt_text text not null default '',
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_images_product on public.product_images(product_id);

-- ---------------------------------------------------------------------------
-- 6. Customers & Shopping Carts
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  merchant_id uuid references public.merchants(id) on delete cascade,
  full_name text not null,
  phone text,
  email text,
  district text,
  address_line text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customers_user on public.customers(user_id);
create index if not exists idx_customers_merchant on public.customers(merchant_id);
create index if not exists idx_customers_phone on public.customers(phone);

create table if not exists public.carts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  currency char(3) not null default 'RWF' check (currency = 'RWF'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (cart_id, product_id)
);

create index if not exists idx_cart_items_cart on public.cart_items(cart_id);

-- ---------------------------------------------------------------------------
-- 7. Orders & Customer Debts (Adeniwe)
-- ---------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  merchant_id uuid references public.merchants(id) on delete set null,
  owner_type public.product_owner_type not null,
  source text not null default 'online' check (source in ('online', 'pos')),
  currency char(3) not null default 'RWF' check (currency = 'RWF'),
  subtotal_rwf numeric(14,2) not null default 0 check (subtotal_rwf >= 0),
  delivery_fee_rwf numeric(14,2) not null default 0 check (delivery_fee_rwf >= 0),
  discount_rwf numeric(14,2) not null default 0 check (discount_rwf >= 0),
  total_rwf numeric(14,2) not null default 0 check (total_rwf >= 0),
  status public.order_status not null default 'pending_payment',
  delivery_district text,
  delivery_address text,
  contact_phone text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_order_owner check (
    (owner_type = 'official_store' and merchant_id is null) or
    (owner_type = 'merchant' and merchant_id is not null)
  )
);

create index if not exists idx_orders_user on public.orders(user_id);
create index if not exists idx_orders_customer on public.orders(customer_id);
create index if not exists idx_orders_merchant on public.orders(merchant_id);
create index if not exists idx_orders_status on public.orders(status);
create index if not exists idx_orders_created_at on public.orders(created_at desc);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  owner_type public.product_owner_type not null,
  merchant_id uuid references public.merchants(id) on delete set null,
  unit_price_rwf numeric(14,2) not null check (unit_price_rwf >= 0),
  quantity integer not null check (quantity > 0),
  line_total_rwf numeric(14,2) not null check (line_total_rwf >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on public.order_items(order_id);
create index if not exists idx_order_items_merchant on public.order_items(merchant_id);

create table if not exists public.customer_debts (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  merchant_id uuid references public.merchants(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  order_id uuid references public.orders(id) on delete set null,
  currency char(3) not null default 'RWF' check (currency = 'RWF'),
  total_amount_rwf numeric(14,2) not null check (total_amount_rwf >= 0),
  paid_amount_rwf numeric(14,2) not null default 0 check (paid_amount_rwf >= 0),
  outstanding_balance_rwf numeric(14,2) generated always as (greatest(total_amount_rwf - paid_amount_rwf, 0)) stored,
  due_date date,
  status public.debt_status not null default 'unpaid',
  notes text,
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customer_debts_merchant on public.customer_debts(merchant_id);
create index if not exists idx_customer_debts_customer on public.customer_debts(customer_id);
create index if not exists idx_customer_debts_status on public.customer_debts(status);

-- ---------------------------------------------------------------------------
-- 8. Payments (Never treat pending as successful)
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  payment_reference text not null unique,
  order_id uuid references public.orders(id) on delete set null,
  customer_debt_id uuid references public.customer_debts(id) on delete set null,
  user_id uuid references auth.users(id) on delete set null,
  merchant_id uuid references public.merchants(id) on delete set null,
  method public.payment_method not null,
  status public.payment_status not null default 'pending',
  currency char(3) not null default 'RWF' check (currency = 'RWF'),
  amount_rwf numeric(14,2) not null check (amount_rwf > 0),
  provider_transaction_id text,
  payer_phone text,
  raw_status text,
  idempotency_key text not null unique,
  verified_at timestamptz,
  verified_by uuid references auth.users(id) on delete set null,
  failure_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint chk_payment_target check (order_id is not null or customer_debt_id is not null)
);

create index if not exists idx_payments_order on public.payments(order_id);
create index if not exists idx_payments_debt on public.payments(customer_debt_id);
create index if not exists idx_payments_user on public.payments(user_id);
create index if not exists idx_payments_merchant on public.payments(merchant_id);
create index if not exists idx_payments_status on public.payments(status);

-- ---------------------------------------------------------------------------
-- 9. E-Duka Delivery
-- ---------------------------------------------------------------------------
create table if not exists public.delivery_drivers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  vehicle_type text not null default 'motorcycle',
  plate_number text,
  phone text not null,
  is_available boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_delivery_drivers_available on public.delivery_drivers(is_available) where is_active = true;

create table if not exists public.deliveries (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  driver_id uuid references public.delivery_drivers(id) on delete set null,
  pickup_shop_id uuid references public.shops(id) on delete set null,
  pickup_address text not null,
  dropoff_district text not null,
  dropoff_address text not null,
  recipient_phone text not null,
  currency char(3) not null default 'RWF' check (currency = 'RWF'),
  fee_rwf numeric(14,2) not null default 0 check (fee_rwf >= 0),
  status public.delivery_status not null default 'pending_assignment',
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz,
  picked_up_at timestamptz,
  delivered_at timestamptz,
  delivery_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_deliveries_order on public.deliveries(order_id);
create index if not exists idx_deliveries_driver on public.deliveries(driver_id);
create index if not exists idx_deliveries_status on public.deliveries(status);

create table if not exists public.rider_locations (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references public.delivery_drivers(id) on delete cascade,
  delivery_id uuid references public.deliveries(id) on delete set null,
  latitude numeric(10,7) not null,
  longitude numeric(10,7) not null,
  heading numeric(5,2),
  recorded_at timestamptz not null default now()
);

create index if not exists idx_rider_locations_driver_time on public.rider_locations(driver_id, recorded_at desc);
create index if not exists idx_rider_locations_delivery on public.rider_locations(delivery_id);

-- ---------------------------------------------------------------------------
-- 10. Notifications & Admin Activity Logs
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null default 'in_app' check (channel in ('in_app', 'sms', 'email')),
  title text not null,
  body text not null,
  metadata jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  read_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user_unread on public.notifications(user_id, is_read, created_at desc);

create table if not exists public.admin_activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_activity_logs_created on public.admin_activity_logs(created_at desc);
create index if not exists idx_admin_activity_logs_actor on public.admin_activity_logs(actor_user_id);

-- ---------------------------------------------------------------------------
-- 11. Automatic updated_at Triggers
-- ---------------------------------------------------------------------------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles',
    'merchants',
    'merchant_staff',
    'shops',
    'product_categories',
    'products',
    'customers',
    'carts',
    'cart_items',
    'orders',
    'payments',
    'delivery_drivers',
    'deliveries',
    'customer_debts'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', tbl, tbl);
    execute format(
      'create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();',
      tbl, tbl
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 12. Automatic Profile + Least-Privilege Default Role on Signup
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, phone)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    new.raw_user_meta_data ->> 'phone'
  )
  on conflict (id) do nothing;

  -- Always assign least-privilege default role; users cannot self-assign privileged roles.
  insert into public.user_roles (user_id, role)
  values (new.id, 'customer'::public.app_role)
  on conflict (user_id, role) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
