-- E-Duka Phase 2A Migration 002: Row Level Security (RLS) Policies
-- Run strictly AFTER 20261220000001_initial_schema.sql.

-- ---------------------------------------------------------------------------
-- 1. Security-Definer Helper Functions (fixed search_path for safety)
-- ---------------------------------------------------------------------------
create or replace function public.has_role(target_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = auth.uid()
      and ur.role = target_role
  );
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_role('super_admin'::public.app_role);
$$;

create or replace function public.is_delivery_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_role('delivery_manager'::public.app_role) or public.is_super_admin();
$$;

create or replace function public.is_merchant_owner(target_merchant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.merchants m
    where m.id = target_merchant_id
      and m.owner_user_id = auth.uid()
  );
$$;

create or replace function public.is_merchant_member(target_merchant_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.merchants m
    where m.id = target_merchant_id
      and m.owner_user_id = auth.uid()
  )
  or exists (
    select 1
    from public.merchant_staff ms
    where ms.merchant_id = target_merchant_id
      and ms.user_id = auth.uid()
      and ms.is_active = true
  );
$$;

create or replace function public.current_driver_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select d.id
  from public.delivery_drivers d
  where d.user_id = auth.uid()
    and d.is_active = true
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- 2. Enable RLS on All 20 Tables
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.merchants enable row level security;
alter table public.merchant_staff enable row level security;
alter table public.shops enable row level security;
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.customers enable row level security;
alter table public.carts enable row level security;
alter table public.cart_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.deliveries enable row level security;
alter table public.delivery_drivers enable row level security;
alter table public.rider_locations enable row level security;
alter table public.customer_debts enable row level security;
alter table public.notifications enable row level security;
alter table public.admin_activity_logs enable row level security;

-- ---------------------------------------------------------------------------
-- 3. profiles
-- ---------------------------------------------------------------------------
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.is_super_admin());

drop policy if exists "profiles_update_own_or_admin" on public.profiles;
create policy "profiles_update_own_or_admin" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_super_admin())
  with check (id = auth.uid() or public.is_super_admin());

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated
  with check (id = auth.uid() or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 4. user_roles (Strict: users can NEVER self-assign privileged roles)
-- ---------------------------------------------------------------------------
drop policy if exists "user_roles_select_own_or_admin" on public.user_roles;
create policy "user_roles_select_own_or_admin" on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "user_roles_manage_admin_only" on public.user_roles;
create policy "user_roles_manage_admin_only" on public.user_roles
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 5. merchants
-- ---------------------------------------------------------------------------
drop policy if exists "merchants_select_scoped" on public.merchants;
create policy "merchants_select_scoped" on public.merchants
  for select to authenticated
  using (
    public.is_super_admin()
    or public.is_merchant_member(id)
    or status = 'approved'
  );

drop policy if exists "merchants_insert_authenticated" on public.merchants;
create policy "merchants_insert_authenticated" on public.merchants
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (owner_user_id = auth.uid() and status = 'pending')
  );

drop policy if exists "merchants_update_owner_or_admin" on public.merchants;
create policy "merchants_update_owner_or_admin" on public.merchants
  for update to authenticated
  using (public.is_super_admin() or owner_user_id = auth.uid())
  with check (
    public.is_super_admin()
    or (
      owner_user_id = auth.uid()
      and status = (select m.status from public.merchants m where m.id = merchants.id)
      and commission_rate = (select m.commission_rate from public.merchants m where m.id = merchants.id)
    )
  );

drop policy if exists "merchants_delete_admin" on public.merchants;
create policy "merchants_delete_admin" on public.merchants
  for delete to authenticated
  using (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 6. merchant_staff
-- ---------------------------------------------------------------------------
drop policy if exists "merchant_staff_select_scoped" on public.merchant_staff;
create policy "merchant_staff_select_scoped" on public.merchant_staff
  for select to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or public.is_merchant_owner(merchant_id)
  );

drop policy if exists "merchant_staff_manage_owner_or_admin" on public.merchant_staff;
create policy "merchant_staff_manage_owner_or_admin" on public.merchant_staff
  for all to authenticated
  using (public.is_super_admin() or public.is_merchant_owner(merchant_id))
  with check (public.is_super_admin() or public.is_merchant_owner(merchant_id));

-- ---------------------------------------------------------------------------
-- 7. shops
-- ---------------------------------------------------------------------------
drop policy if exists "shops_select_public_or_member" on public.shops;
create policy "shops_select_public_or_member" on public.shops
  for select to anon, authenticated
  using (
    (is_active = true and (is_official = true or exists (
      select 1 from public.merchants m where m.id = shops.merchant_id and m.status = 'approved'
    )))
    or public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  );

drop policy if exists "shops_manage_owner_or_admin" on public.shops;
create policy "shops_manage_owner_or_admin" on public.shops
  for all to authenticated
  using (
    public.is_super_admin()
    or (is_official = false and merchant_id is not null and public.is_merchant_owner(merchant_id))
  )
  with check (
    public.is_super_admin()
    or (is_official = false and merchant_id is not null and public.is_merchant_owner(merchant_id))
  );

-- ---------------------------------------------------------------------------
-- 8. product_categories, products, product_images
-- ---------------------------------------------------------------------------
drop policy if exists "categories_select_public" on public.product_categories;
create policy "categories_select_public" on public.product_categories
  for select to anon, authenticated
  using (is_active = true or public.is_super_admin());

drop policy if exists "categories_manage_admin" on public.product_categories;
create policy "categories_manage_admin" on public.product_categories
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

drop policy if exists "products_select_public_or_member" on public.products;
create policy "products_select_public_or_member" on public.products
  for select to anon, authenticated
  using (
    (is_active = true and (
      owner_type = 'official_store'
      or exists (select 1 from public.merchants m where m.id = products.merchant_id and m.status = 'approved')
    ))
    or public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  );

drop policy if exists "products_insert_scoped" on public.products;
create policy "products_insert_scoped" on public.products
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      owner_type = 'merchant'
      and merchant_id is not null
      and public.is_merchant_member(merchant_id)
    )
  );

drop policy if exists "products_update_scoped" on public.products;
create policy "products_update_scoped" on public.products
  for update to authenticated
  using (
    public.is_super_admin()
    or (owner_type = 'merchant' and merchant_id is not null and public.is_merchant_member(merchant_id))
  )
  with check (
    public.is_super_admin()
    or (owner_type = 'merchant' and merchant_id is not null and public.is_merchant_member(merchant_id))
  );

drop policy if exists "products_delete_owner_or_admin" on public.products;
create policy "products_delete_owner_or_admin" on public.products
  for delete to authenticated
  using (
    public.is_super_admin()
    or (owner_type = 'merchant' and merchant_id is not null and public.is_merchant_owner(merchant_id))
  );

drop policy if exists "product_images_select_visible" on public.product_images;
create policy "product_images_select_visible" on public.product_images
  for select to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_images.product_id
    )
  );

drop policy if exists "product_images_manage_scoped" on public.product_images;
create policy "product_images_manage_scoped" on public.product_images
  for all to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and p.owner_type = 'merchant'
        and p.merchant_id is not null
        and public.is_merchant_member(p.merchant_id)
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and p.owner_type = 'merchant'
        and p.merchant_id is not null
        and public.is_merchant_member(p.merchant_id)
    )
  );

-- ---------------------------------------------------------------------------
-- 9. customers
-- ---------------------------------------------------------------------------
drop policy if exists "customers_select_scoped" on public.customers;
create policy "customers_select_scoped" on public.customers
  for select to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  );

drop policy if exists "customers_insert_scoped" on public.customers;
create policy "customers_insert_scoped" on public.customers
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (merchant_id is null and user_id = auth.uid())
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  );

drop policy if exists "customers_update_scoped" on public.customers;
create policy "customers_update_scoped" on public.customers
  for update to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  )
  with check (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  );

drop policy if exists "customers_delete_owner_or_admin" on public.customers;
create policy "customers_delete_owner_or_admin" on public.customers
  for delete to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_owner(merchant_id))
  );

-- ---------------------------------------------------------------------------
-- 10. carts & cart_items
-- ---------------------------------------------------------------------------
drop policy if exists "carts_own" on public.carts;
create policy "carts_own" on public.carts
  for all to authenticated
  using (user_id = auth.uid() or public.is_super_admin())
  with check (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "cart_items_own" on public.cart_items;
create policy "cart_items_own" on public.cart_items
  for all to authenticated
  using (
    public.is_super_admin()
    or exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  )
  with check (
    public.is_super_admin()
    or exists (select 1 from public.carts c where c.id = cart_items.cart_id and c.user_id = auth.uid())
  );

-- ---------------------------------------------------------------------------
-- 11. orders & order_items
-- ---------------------------------------------------------------------------
drop policy if exists "orders_select_scoped" on public.orders;
create policy "orders_select_scoped" on public.orders
  for select to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
    or public.is_delivery_manager()
  );

drop policy if exists "orders_insert_scoped" on public.orders;
create policy "orders_insert_scoped" on public.orders
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      user_id = auth.uid()
      and status in ('draft'::public.order_status, 'pending_payment'::public.order_status)
    )
    or (
      source = 'pos'
      and merchant_id is not null
      and public.is_merchant_member(merchant_id)
    )
  );

drop policy if exists "orders_update_scoped" on public.orders;
create policy "orders_update_scoped" on public.orders
  for update to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  )
  with check (
    public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  );

drop policy if exists "order_items_select_scoped" on public.order_items;
create policy "order_items_select_scoped" on public.order_items
  for select to authenticated
  using (
    public.is_super_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and (
          o.user_id = auth.uid()
          or (o.merchant_id is not null and public.is_merchant_member(o.merchant_id))
          or public.is_delivery_manager()
        )
    )
  );

drop policy if exists "order_items_insert_scoped" on public.order_items;
create policy "order_items_insert_scoped" on public.order_items
  for insert to authenticated
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and (
          (o.user_id = auth.uid() and o.status in ('draft'::public.order_status, 'pending_payment'::public.order_status))
          or (o.source = 'pos' and o.merchant_id is not null and public.is_merchant_member(o.merchant_id))
        )
    )
  );

-- ---------------------------------------------------------------------------
-- 12. payments (Strict: clients can NEVER mark payments as paid/verified)
-- ---------------------------------------------------------------------------
drop policy if exists "payments_select_scoped" on public.payments;
create policy "payments_select_scoped" on public.payments
  for select to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_merchant_owner(merchant_id))
  );

drop policy if exists "payments_insert_pending_only" on public.payments;
create policy "payments_insert_pending_only" on public.payments
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      user_id = auth.uid()
      and status in ('pending'::public.payment_status, 'awaiting_confirmation'::public.payment_status)
      and verified_at is null
      and verified_by is null
    )
  );

drop policy if exists "payments_update_admin_only" on public.payments;
create policy "payments_update_admin_only" on public.payments
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 13. delivery_drivers, deliveries, rider_locations
-- ---------------------------------------------------------------------------
drop policy if exists "delivery_drivers_select_scoped" on public.delivery_drivers;
create policy "delivery_drivers_select_scoped" on public.delivery_drivers
  for select to authenticated
  using (
    public.is_delivery_manager()
    or user_id = auth.uid()
  );

drop policy if exists "delivery_drivers_manage_manager" on public.delivery_drivers;
create policy "delivery_drivers_manage_manager" on public.delivery_drivers
  for all to authenticated
  using (public.is_delivery_manager())
  with check (public.is_delivery_manager());

drop policy if exists "delivery_drivers_update_own_availability" on public.delivery_drivers;
create policy "delivery_drivers_update_own_availability" on public.delivery_drivers
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and is_active = (select d.is_active from public.delivery_drivers d where d.id = delivery_drivers.id)
  );

drop policy if exists "deliveries_select_scoped" on public.deliveries;
create policy "deliveries_select_scoped" on public.deliveries
  for select to authenticated
  using (
    public.is_delivery_manager()
    or (driver_id is not null and driver_id = public.current_driver_id())
    or exists (
      select 1 from public.orders o
      where o.id = deliveries.order_id
        and (
          o.user_id = auth.uid()
          or (o.merchant_id is not null and public.is_merchant_owner(o.merchant_id))
        )
    )
  );

drop policy if exists "deliveries_manage_manager" on public.deliveries;
create policy "deliveries_manage_manager" on public.deliveries
  for all to authenticated
  using (public.is_delivery_manager())
  with check (public.is_delivery_manager());

drop policy if exists "deliveries_update_assigned_rider" on public.deliveries;
create policy "deliveries_update_assigned_rider" on public.deliveries
  for update to authenticated
  using (driver_id is not null and driver_id = public.current_driver_id())
  with check (
    driver_id = public.current_driver_id()
    and status in ('picked_up'::public.delivery_status, 'in_transit'::public.delivery_status, 'delivered'::public.delivery_status)
  );

drop policy if exists "rider_locations_select_scoped" on public.rider_locations;
create policy "rider_locations_select_scoped" on public.rider_locations
  for select to authenticated
  using (
    public.is_delivery_manager()
    or driver_id = public.current_driver_id()
  );

drop policy if exists "rider_locations_insert_own" on public.rider_locations;
create policy "rider_locations_insert_own" on public.rider_locations
  for insert to authenticated
  with check (
    public.is_delivery_manager()
    or driver_id = public.current_driver_id()
  );

-- ---------------------------------------------------------------------------
-- 14. customer_debts (Adeniwe)
-- ---------------------------------------------------------------------------
drop policy if exists "customer_debts_select_scoped" on public.customer_debts;
create policy "customer_debts_select_scoped" on public.customer_debts
  for select to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
    or exists (
      select 1 from public.customers c
      where c.id = customer_debts.customer_id
        and c.user_id = auth.uid()
    )
  );

drop policy if exists "customer_debts_manage_merchant_or_admin" on public.customer_debts;
create policy "customer_debts_manage_merchant_or_admin" on public.customer_debts
  for all to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  )
  with check (
    public.is_super_admin()
    or (merchant_id is not null and public.is_merchant_member(merchant_id))
  );

-- ---------------------------------------------------------------------------
-- 15. notifications
-- ---------------------------------------------------------------------------
drop policy if exists "notifications_select_own" on public.notifications;
create policy "notifications_select_own" on public.notifications
  for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "notifications_update_own" on public.notifications;
create policy "notifications_update_own" on public.notifications
  for update to authenticated
  using (user_id = auth.uid() or public.is_super_admin())
  with check (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "notifications_insert_admin" on public.notifications;
create policy "notifications_insert_admin" on public.notifications
  for insert to authenticated
  with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 16. admin_activity_logs (Append-only for Super Admin; server uses service_role)
-- ---------------------------------------------------------------------------
drop policy if exists "admin_logs_select_admin" on public.admin_activity_logs;
create policy "admin_logs_select_admin" on public.admin_activity_logs
  for select to authenticated
  using (public.is_super_admin());

drop policy if exists "admin_logs_insert_admin" on public.admin_activity_logs;
create policy "admin_logs_insert_admin" on public.admin_activity_logs
  for insert to authenticated
  with check (public.is_super_admin());
