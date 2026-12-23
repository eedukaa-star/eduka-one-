-- E-Duka Customer Module Migration 006 (Additive & Idempotent)
-- Run strictly AFTER 001_initial_schema.sql through 005_merchant_rls_hardening.sql.
-- Does NOT drop any tables or delete existing data.

-- ---------------------------------------------------------------------------
-- 1. Delivery Fee Zones (Server-authoritative Rwanda pricing rules)
-- ---------------------------------------------------------------------------
create table if not exists public.delivery_fee_zones (
  id uuid primary key default gen_random_uuid(),
  district text not null unique,
  province text not null default 'Kigali City',
  base_fee_rwf numeric(14,2) not null default 1500 check (base_fee_rwf >= 0),
  free_delivery_threshold_rwf numeric(14,2) check (free_delivery_threshold_rwf is null or free_delivery_threshold_rwf >= 0),
  estimated_hours integer not null default 24 check (estimated_hours > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_delivery_fee_zones_updated_at on public.delivery_fee_zones;
create trigger trg_delivery_fee_zones_updated_at
  before update on public.delivery_fee_zones
  for each row execute function public.set_updated_at();

alter table public.delivery_fee_zones enable row level security;

drop policy if exists "delivery_fee_zones_read_all" on public.delivery_fee_zones;
create policy "delivery_fee_zones_read_all" on public.delivery_fee_zones
  for select to anon, authenticated
  using (is_active = true or public.is_super_admin());

drop policy if exists "delivery_fee_zones_admin_manage" on public.delivery_fee_zones;
create policy "delivery_fee_zones_admin_manage" on public.delivery_fee_zones
  for all to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- Default Rwanda district fee rules (idempotent; admins can edit anytime)
insert into public.delivery_fee_zones (district, province, base_fee_rwf, free_delivery_threshold_rwf, estimated_hours)
values
  ('Gasabo', 'Kigali City', 1500, 100000, 6),
  ('Kicukiro', 'Kigali City', 1500, 100000, 6),
  ('Nyarugenge', 'Kigali City', 1500, 100000, 6),
  ('Bugesera', 'Eastern Province', 3000, 150000, 24),
  ('Rwamagana', 'Eastern Province', 3000, 150000, 24),
  ('Musanze', 'Northern Province', 3500, 200000, 24),
  ('Huye', 'Southern Province', 3500, 200000, 24),
  ('Rubavu', 'Western Province', 4000, 200000, 36),
  ('Default', 'Rwanda', 3500, 200000, 48)
on conflict (district) do nothing;

-- ---------------------------------------------------------------------------
-- 2. Customer Delivery Addresses
-- ---------------------------------------------------------------------------
create table if not exists public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Home',
  recipient_name text not null,
  phone text not null,
  province text not null,
  district text not null,
  sector text not null default '',
  cell text not null default '',
  village text not null default '',
  street_landmark text not null default '',
  directions text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_customer_addresses_user on public.customer_addresses(user_id, created_at desc);
create unique index if not exists idx_customer_addresses_single_default
  on public.customer_addresses(user_id)
  where is_default = true;

drop trigger if exists trg_customer_addresses_updated_at on public.customer_addresses;
create trigger trg_customer_addresses_updated_at
  before update on public.customer_addresses
  for each row execute function public.set_updated_at();

alter table public.customer_addresses enable row level security;

drop policy if exists "customer_addresses_own_all" on public.customer_addresses;
create policy "customer_addresses_own_all" on public.customer_addresses
  for all to authenticated
  using (user_id = auth.uid() or public.is_super_admin())
  with check (user_id = auth.uid() or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 3. Checkout Groups (Multi-merchant checkout parent record)
-- ---------------------------------------------------------------------------
create table if not exists public.checkout_groups (
  id uuid primary key default gen_random_uuid(),
  checkout_reference text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null unique,
  currency char(3) not null default 'RWF' check (currency = 'RWF'),
  subtotal_rwf numeric(14,2) not null default 0 check (subtotal_rwf >= 0),
  delivery_fee_rwf numeric(14,2) not null default 0 check (delivery_fee_rwf >= 0),
  total_rwf numeric(14,2) not null default 0 check (total_rwf >= 0),
  payment_method public.payment_method not null,
  delivery_district text not null,
  delivery_address text not null,
  contact_phone text not null,
  notes text not null default '',
  order_count integer not null default 1 check (order_count >= 1),
  created_at timestamptz not null default now()
);

create index if not exists idx_checkout_groups_user on public.checkout_groups(user_id, created_at desc);

alter table public.checkout_groups enable row level security;

drop policy if exists "checkout_groups_select_own" on public.checkout_groups;
create policy "checkout_groups_select_own" on public.checkout_groups
  for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "checkout_groups_insert_admin_only" on public.checkout_groups;
create policy "checkout_groups_insert_admin_only" on public.checkout_groups
  for insert to authenticated
  with check (public.is_super_admin());

-- Additive FK on existing orders table
alter table public.orders
  add column if not exists checkout_group_id uuid references public.checkout_groups(id) on delete set null;

create index if not exists idx_orders_checkout_group on public.orders(checkout_group_id);

-- Additive column on deliveries for customer delivery receipt confirmation
alter table public.deliveries
  add column if not exists customer_confirmed_at timestamptz;

-- ---------------------------------------------------------------------------
-- 4. Favorites (Products & Shops)
-- ---------------------------------------------------------------------------
create table if not exists public.favorite_products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

create index if not exists idx_favorite_products_user on public.favorite_products(user_id, created_at desc);

alter table public.favorite_products enable row level security;

drop policy if exists "favorite_products_own_all" on public.favorite_products;
create policy "favorite_products_own_all" on public.favorite_products
  for all to authenticated
  using (user_id = auth.uid() or public.is_super_admin())
  with check (user_id = auth.uid() or public.is_super_admin());

create table if not exists public.favorite_shops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  shop_id uuid not null references public.shops(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, shop_id)
);

create index if not exists idx_favorite_shops_user on public.favorite_shops(user_id, created_at desc);

alter table public.favorite_shops enable row level security;

drop policy if exists "favorite_shops_own_all" on public.favorite_shops;
create policy "favorite_shops_own_all" on public.favorite_shops
  for all to authenticated
  using (user_id = auth.uid() or public.is_super_admin())
  with check (user_id = auth.uid() or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 5. Product Reviews & Review Reports (Verified purchases strictly enforced)
-- ---------------------------------------------------------------------------
create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  order_item_id uuid references public.order_items(id) on delete set null,
  rating integer not null check (rating >= 1 and rating <= 5),
  title text not null default '',
  comment text not null default '',
  is_verified_purchase boolean not null default false,
  is_hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, user_id)
);

create index if not exists idx_product_reviews_product on public.product_reviews(product_id, created_at desc);
create index if not exists idx_product_reviews_user on public.product_reviews(user_id);

drop trigger if exists trg_product_reviews_updated_at on public.product_reviews;
create trigger trg_product_reviews_updated_at
  before update on public.product_reviews
  for each row execute function public.set_updated_at();

alter table public.product_reviews enable row level security;

drop policy if exists "product_reviews_read_public" on public.product_reviews;
create policy "product_reviews_read_public" on public.product_reviews
  for select to anon, authenticated
  using (is_hidden = false or user_id = auth.uid() or public.is_super_admin());

-- Direct client inserts cannot spoof is_verified_purchase = true; server API verifies qualifying orders.
drop policy if exists "product_reviews_insert_own" on public.product_reviews;
create policy "product_reviews_insert_own" on public.product_reviews
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      user_id = auth.uid()
      and is_verified_purchase = false
      and is_hidden = false
      and exists (
        select 1
        from public.orders o
        join public.order_items oi on oi.order_id = o.id
        where o.user_id = auth.uid()
          and oi.product_id = product_reviews.product_id
          and o.status = 'completed'::public.order_status
      )
    )
  );

drop policy if exists "product_reviews_update_own" on public.product_reviews;
create policy "product_reviews_update_own" on public.product_reviews
  for update to authenticated
  using (user_id = auth.uid() or public.is_super_admin())
  with check (
    public.is_super_admin()
    or (
      user_id = auth.uid()
      and is_verified_purchase = (select pr.is_verified_purchase from public.product_reviews pr where pr.id = product_reviews.id)
      and is_hidden = (select pr.is_hidden from public.product_reviews pr where pr.id = product_reviews.id)
    )
  );

drop policy if exists "product_reviews_delete_own" on public.product_reviews;
create policy "product_reviews_delete_own" on public.product_reviews
  for delete to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

create table if not exists public.review_reports (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null references public.product_reviews(id) on delete cascade,
  reporter_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('spam', 'harassment', 'misleading', 'inappropriate', 'other')),
  details text not null default '',
  status text not null default 'open' check (status in ('open', 'reviewed', 'dismissed', 'action_taken')),
  created_at timestamptz not null default now(),
  unique (review_id, reporter_user_id)
);

alter table public.review_reports enable row level security;

drop policy if exists "review_reports_insert_own" on public.review_reports;
create policy "review_reports_insert_own" on public.review_reports
  for insert to authenticated
  with check (reporter_user_id = auth.uid() and status = 'open');

drop policy if exists "review_reports_select_own_or_admin" on public.review_reports;
create policy "review_reports_select_own_or_admin" on public.review_reports
  for select to authenticated
  using (reporter_user_id = auth.uid() or public.is_super_admin());

drop policy if exists "review_reports_admin_update" on public.review_reports;
create policy "review_reports_admin_update" on public.review_reports
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 6. Customer Notification Preferences (Promotions strictly opt-in)
-- ---------------------------------------------------------------------------
create table if not exists public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  notify_orders boolean not null default true,
  notify_payments boolean not null default true,
  notify_deliveries boolean not null default true,
  notify_debts boolean not null default true,
  notify_promotions boolean not null default false,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_notification_preferences_updated_at on public.notification_preferences;
create trigger trg_notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function public.set_updated_at();

alter table public.notification_preferences enable row level security;

drop policy if exists "notification_preferences_own_all" on public.notification_preferences;
create policy "notification_preferences_own_all" on public.notification_preferences
  for all to authenticated
  using (user_id = auth.uid() or public.is_super_admin())
  with check (user_id = auth.uid() or public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 7. Customer Support Requests
-- ---------------------------------------------------------------------------
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  category text not null default 'general' check (category in ('general', 'order_complaint', 'payment', 'delivery', 'account', 'merchant_report')),
  subject text not null,
  message text not null,
  status text not null default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  admin_response text,
  responded_by uuid references auth.users(id) on delete set null,
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_requests_user on public.support_requests(user_id, created_at desc);
create index if not exists idx_support_requests_status on public.support_requests(status);

drop trigger if exists trg_support_requests_updated_at on public.support_requests;
create trigger trg_support_requests_updated_at
  before update on public.support_requests
  for each row execute function public.set_updated_at();

alter table public.support_requests enable row level security;

drop policy if exists "support_requests_select_own_or_admin" on public.support_requests;
create policy "support_requests_select_own_or_admin" on public.support_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

drop policy if exists "support_requests_insert_own" on public.support_requests;
create policy "support_requests_insert_own" on public.support_requests
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'open'
    and admin_response is null
    and responded_by is null
  );

drop policy if exists "support_requests_update_admin_only" on public.support_requests;
create policy "support_requests_update_admin_only" on public.support_requests
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- ---------------------------------------------------------------------------
-- 8. Additive Customer Read Policies on Existing Tables
-- ---------------------------------------------------------------------------
drop policy if exists "debt_payments_select_scoped" on public.debt_payments;
create policy "debt_payments_select_scoped" on public.debt_payments
  for select to authenticated
  using (
    public.is_super_admin()
    or public.is_approved_merchant_member(merchant_id)
    or exists (
      select 1
      from public.customer_debts cd
      join public.customers c on c.id = cd.customer_id
      where cd.id = debt_payments.debt_id
        and c.user_id = auth.uid()
    )
  );

drop policy if exists "rider_locations_select_scoped" on public.rider_locations;
create policy "rider_locations_select_scoped" on public.rider_locations
  for select to authenticated
  using (
    public.is_delivery_manager()
    or driver_id = public.current_driver_id()
    or (
      delivery_id is not null
      and exists (
        select 1
        from public.deliveries d
        join public.orders o on o.id = d.order_id
        where d.id = rider_locations.delivery_id
          and o.user_id = auth.uid()
          and d.status in ('assigned'::public.delivery_status, 'picked_up'::public.delivery_status, 'in_transit'::public.delivery_status)
      )
    )
  );

-- Ensure customers cannot read/write someone else's favorite or order data;
-- and keep public marketplace visibility restricted to active, non-archived
-- products from Official Store or APPROVED merchants.
drop policy if exists "products_select_public_or_scoped" on public.products;
create policy "products_select_public_or_scoped" on public.products
  for select to anon, authenticated
  using (
    public.is_super_admin()
    or (
      is_active = true
      and coalesce(is_archived, false) = false
      and (
        owner_type = 'official_store'::public.product_owner_type
        or (
          merchant_id is not null
          and exists (
            select 1 from public.merchants m
            where m.id = products.merchant_id
              and m.status = 'approved'::public.merchant_status
          )
        )
      )
    )
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

drop policy if exists "shops_select_public_or_scoped" on public.shops;
create policy "shops_select_public_or_scoped" on public.shops
  for select to anon, authenticated
  using (
    public.is_super_admin()
    or (
      is_active = true
      and coalesce(is_visible, true) = true
      and (
        is_official = true
        or (
          merchant_id is not null
          and exists (
            select 1 from public.merchants m
            where m.id = shops.merchant_id
              and m.status = 'approved'::public.merchant_status
          )
        )
      )
    )
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

-- ---------------------------------------------------------------------------
-- 9. Atomic Multi-Merchant Customer Checkout RPC
-- ---------------------------------------------------------------------------
create or replace function public.place_customer_checkout(
  p_user_id uuid,
  p_payment_method public.payment_method,
  p_idempotency_key text,
  p_delivery_district text,
  p_delivery_address text,
  p_contact_phone text,
  p_payer_phone text default null,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing_group public.checkout_groups%rowtype;
  v_cart_id uuid;
  v_cart_count integer := 0;
  v_group_id uuid;
  v_checkout_ref text;
  v_zone_fee numeric(14,2) := 3500;
  v_zone_threshold numeric(14,2) := 200000;
  v_grand_subtotal numeric(14,2) := 0;
  v_grand_delivery numeric(14,2) := 0;
  v_grand_total numeric(14,2) := 0;
  v_order_count integer := 0;
  v_seller record;
  v_item record;
  v_order_id uuid;
  v_order_num text;
  v_customer_id uuid;
  v_seller_subtotal numeric(14,2);
  v_seller_fee numeric(14,2);
  v_seller_total numeric(14,2);
  v_payment_status public.payment_status;
  v_payment_ref text;
  v_profile record;
  v_existing_orders jsonb;
  v_created_orders jsonb := '[]'::jsonb;
begin
  -- Verify caller identity when invoked by an authenticated user JWT
  if auth.uid() is not null and auth.uid() <> p_user_id and not public.is_super_admin() then
    raise exception 'FORBIDDEN: Cannot place checkout for another user.';
  end if;

  if coalesce(trim(p_idempotency_key), '') = '' then
    raise exception 'IDEMPOTENCY_KEY_REQUIRED';
  end if;

  if coalesce(trim(p_delivery_district), '') = '' or coalesce(trim(p_delivery_address), '') = '' then
    raise exception 'ADDRESS_REQUIRED';
  end if;

  if coalesce(trim(p_contact_phone), '') = '' then
    raise exception 'PHONE_REQUIRED';
  end if;

  -- Idempotency check
  select * into v_existing_group
  from public.checkout_groups
  where idempotency_key = trim(p_idempotency_key)
    and user_id = p_user_id;

  if found then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id,
      'order_number', o.order_number,
      'owner_type', o.owner_type,
      'merchant_id', o.merchant_id,
      'subtotal_rwf', o.subtotal_rwf,
      'delivery_fee_rwf', o.delivery_fee_rwf,
      'total_rwf', o.total_rwf,
      'status', o.status
    ) order by o.created_at), '[]'::jsonb)
    into v_existing_orders
    from public.orders o
    where o.checkout_group_id = v_existing_group.id;

    return jsonb_build_object(
      'duplicate', true,
      'checkout_group_id', v_existing_group.id,
      'checkout_reference', v_existing_group.checkout_reference,
      'subtotal_rwf', v_existing_group.subtotal_rwf,
      'delivery_fee_rwf', v_existing_group.delivery_fee_rwf,
      'total_rwf', v_existing_group.total_rwf,
      'payment_method', v_existing_group.payment_method,
      'orders', v_existing_orders
    );
  end if;

  -- Locate user's cart
  select id into v_cart_id
  from public.carts
  where user_id = p_user_id;

  if v_cart_id is null then
    raise exception 'EMPTY_CART';
  end if;

  select count(*) into v_cart_count
  from public.cart_items
  where cart_id = v_cart_id;

  if v_cart_count = 0 then
    raise exception 'EMPTY_CART';
  end if;

  -- Lookup server-authoritative delivery pricing zone
  select base_fee_rwf, free_delivery_threshold_rwf
    into v_zone_fee, v_zone_threshold
  from public.delivery_fee_zones
  where lower(district) = lower(trim(p_delivery_district))
    and is_active = true
  limit 1;

  if not found then
    select base_fee_rwf, free_delivery_threshold_rwf
      into v_zone_fee, v_zone_threshold
    from public.delivery_fee_zones
    where lower(district) = 'default'
    limit 1;
    v_zone_fee := coalesce(v_zone_fee, 3500);
  end if;

  -- Load profile details for merchant customer directory linkage
  select full_name, email, phone into v_profile
  from public.profiles
  where id = p_user_id;

  -- Lock & validate ALL products in cart first (prevents overselling & stale/suspended sellers)
  for v_item in
    select ci.id as cart_item_id, ci.quantity, p.id as product_id, p.name, p.owner_type,
           p.merchant_id, p.shop_id, p.price_rwf, p.stock_quantity, p.is_active,
           coalesce(p.is_archived, false) as is_archived,
           m.status as merchant_status
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    left join public.merchants m on m.id = p.merchant_id
    where ci.cart_id = v_cart_id
    order by p.id
    for update of p
  loop
    if v_item.is_active is not true or v_item.is_archived is true then
      raise exception 'PRODUCT_UNAVAILABLE: %', v_item.name;
    end if;
    if v_item.owner_type = 'merchant'::public.product_owner_type
       and v_item.merchant_status is distinct from 'approved'::public.merchant_status then
      raise exception 'PRODUCT_UNAVAILABLE: %', v_item.name;
    end if;
    if v_item.stock_quantity < v_item.quantity then
      raise exception 'INSUFFICIENT_STOCK: % (available %, requested %)',
        v_item.name, v_item.stock_quantity, v_item.quantity;
    end if;
  end loop;

  -- Determine payment initial status (NEVER mark mobile money or bank as 'paid'!)
  if p_payment_method = 'manual_cash'::public.payment_method then
    v_payment_status := 'pending'::public.payment_status;
  else
    v_payment_status := 'awaiting_confirmation'::public.payment_status;
  end if;

  -- Create parent checkout group placeholder (totals updated after order loop)
  v_checkout_ref := 'CHK-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.checkout_groups (
    checkout_reference, user_id, idempotency_key, payment_method,
    delivery_district, delivery_address, contact_phone, notes, order_count
  ) values (
    v_checkout_ref, p_user_id, trim(p_idempotency_key), p_payment_method,
    trim(p_delivery_district), trim(p_delivery_address), trim(p_contact_phone),
    coalesce(trim(p_notes), ''), 1
  )
  returning id into v_group_id;

  -- Create one order per seller (Official Store or Merchant ID)
  for v_seller in
    select p.owner_type,
           p.merchant_id,
           min(p.shop_id::text)::uuid as primary_shop_id,
           sum(p.price_rwf * ci.quantity) as subtotal
    from public.cart_items ci
    join public.products p on p.id = ci.product_id
    where ci.cart_id = v_cart_id
    group by p.owner_type, p.merchant_id
    order by p.owner_type, p.merchant_id nulls first
  loop
    v_seller_subtotal := coalesce(v_seller.subtotal, 0);
    if v_zone_threshold is not null and v_seller_subtotal >= v_zone_threshold then
      v_seller_fee := 0;
    else
      v_seller_fee := v_zone_fee;
    end if;
    v_seller_total := v_seller_subtotal + v_seller_fee;
    v_order_count := v_order_count + 1;

    -- Ensure buyer appears in merchant's customer directory for merchant orders
    v_customer_id := null;
    if v_seller.owner_type = 'merchant'::public.product_owner_type and v_seller.merchant_id is not null then
      select id into v_customer_id
      from public.customers
      where merchant_id = v_seller.merchant_id
        and user_id = p_user_id
      limit 1;

      if v_customer_id is null then
        insert into public.customers (user_id, merchant_id, full_name, phone, email, district, address_line)
        values (
          p_user_id,
          v_seller.merchant_id,
          coalesce(nullif(trim(v_profile.full_name), ''), 'E-Duka Customer'),
          trim(p_contact_phone),
          v_profile.email,
          trim(p_delivery_district),
          trim(p_delivery_address)
        )
        returning id into v_customer_id;
      end if;
    end if;

    v_order_num := 'EDK-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    insert into public.orders (
      order_number, user_id, customer_id, merchant_id, shop_id, owner_type,
      source, currency, subtotal_rwf, delivery_fee_rwf, discount_rwf, total_rwf,
      status, delivery_district, delivery_address, contact_phone, notes,
      idempotency_key, checkout_group_id
    ) values (
      v_order_num, p_user_id, v_customer_id, v_seller.merchant_id, v_seller.primary_shop_id,
      v_seller.owner_type, 'online', 'RWF', v_seller_subtotal, v_seller_fee, 0, v_seller_total,
      'pending_payment'::public.order_status, trim(p_delivery_district), trim(p_delivery_address),
      trim(p_contact_phone), coalesce(trim(p_notes), ''),
      trim(p_idempotency_key) || ':' || v_order_count::text,
      v_group_id
    )
    returning id into v_order_id;

    -- Insert line items, decrement stock atomically & record stock_movements
    for v_item in
      select ci.quantity, p.id as product_id, p.name, p.owner_type, p.merchant_id,
             p.shop_id, p.price_rwf, p.stock_quantity
      from public.cart_items ci
      join public.products p on p.id = ci.product_id
      where ci.cart_id = v_cart_id
        and p.owner_type = v_seller.owner_type
        and p.merchant_id is not distinct from v_seller.merchant_id
    loop
      insert into public.order_items (
        order_id, product_id, product_name_snapshot, owner_type, merchant_id,
        unit_price_rwf, quantity, line_total_rwf
      ) values (
        v_order_id, v_item.product_id, v_item.name, v_item.owner_type, v_item.merchant_id,
        v_item.price_rwf, v_item.quantity, v_item.price_rwf * v_item.quantity
      );

      update public.products
      set stock_quantity = stock_quantity - v_item.quantity
      where id = v_item.product_id;

      insert into public.stock_movements (
        merchant_id, product_id, shop_id, order_id, actor_user_id,
        change_type, quantity_delta, previous_quantity, new_quantity, reason
      ) values (
        v_item.merchant_id, v_item.product_id, v_item.shop_id, v_order_id, p_user_id,
        'online_order', -v_item.quantity, v_item.stock_quantity,
        v_item.stock_quantity - v_item.quantity, 'Online order ' || v_order_num
      );
    end loop;

    -- Insert payment record (strictly pending / awaiting_confirmation — NEVER paid)
    v_payment_ref := 'PAY-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    insert into public.payments (
      payment_reference, order_id, user_id, merchant_id, method, status,
      currency, amount_rwf, payer_phone, idempotency_key
    ) values (
      v_payment_ref, v_order_id, p_user_id, v_seller.merchant_id, p_payment_method,
      v_payment_status, 'RWF', v_seller_total,
      coalesce(nullif(trim(p_payer_phone), ''), trim(p_contact_phone)),
      'chkpay:' || trim(p_idempotency_key) || ':' || v_order_count::text
    );

    -- Create initial pending delivery record for order tracking
    insert into public.deliveries (
      order_id, pickup_shop_id, pickup_address, dropoff_district,
      dropoff_address, recipient_phone, fee_rwf, status, delivery_notes
    )
    select
      v_order_id,
      s.id,
      trim(concat_ws(', ', s.name, nullif(s.address_line, ''), s.district)),
      trim(p_delivery_district),
      trim(p_delivery_address),
      trim(p_contact_phone),
      v_seller_fee,
      'pending_assignment'::public.delivery_status,
      coalesce(trim(p_notes), '')
    from public.shops s
    where s.id = v_seller.primary_shop_id;

    -- Notify merchant owner of new online order
    if v_seller.merchant_id is not null then
      insert into public.notifications (user_id, channel, title, body, metadata)
      select m.owner_user_id, 'in_app',
             'New order received',
             'Order ' || v_order_num || ' (' || v_seller_total::bigint::text || ' RWF) was placed by a customer.',
             jsonb_build_object('type', 'order', 'order_id', v_order_id, 'order_number', v_order_num)
      from public.merchants m
      where m.id = v_seller.merchant_id;
    end if;

    v_grand_subtotal := v_grand_subtotal + v_seller_subtotal;
    v_grand_delivery := v_grand_delivery + v_seller_fee;
    v_grand_total := v_grand_total + v_seller_total;

    v_created_orders := v_created_orders || jsonb_build_object(
      'id', v_order_id,
      'order_number', v_order_num,
      'owner_type', v_seller.owner_type,
      'merchant_id', v_seller.merchant_id,
      'subtotal_rwf', v_seller_subtotal,
      'delivery_fee_rwf', v_seller_fee,
      'total_rwf', v_seller_total,
      'status', 'pending_payment',
      'payment_reference', v_payment_ref,
      'payment_status', v_payment_status
    );
  end loop;

  -- Update parent checkout group totals
  update public.checkout_groups
  set subtotal_rwf = v_grand_subtotal,
      delivery_fee_rwf = v_grand_delivery,
      total_rwf = v_grand_total,
      order_count = v_order_count
  where id = v_group_id;

  -- Clear customer cart after successful atomic checkout
  delete from public.cart_items where cart_id = v_cart_id;

  -- Notify customer
  insert into public.notifications (user_id, channel, title, body, metadata)
  values (
    p_user_id,
    'in_app',
    'Order confirmed',
    'Checkout ' || v_checkout_ref || ' created ' || v_order_count::text || ' order(s) totaling ' || v_grand_total::bigint::text || ' RWF. Payment status: ' || v_payment_status::text || '.',
    jsonb_build_object('type', 'order', 'checkout_group_id', v_group_id, 'checkout_reference', v_checkout_ref)
  );

  return jsonb_build_object(
    'duplicate', false,
    'checkout_group_id', v_group_id,
    'checkout_reference', v_checkout_ref,
    'subtotal_rwf', v_grand_subtotal,
    'delivery_fee_rwf', v_grand_delivery,
    'total_rwf', v_grand_total,
    'payment_method', p_payment_method,
    'payment_status', v_payment_status,
    'order_count', v_order_count,
    'orders', v_created_orders
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Atomic Customer Order Cancellation RPC (Restores Stock Safely)
-- ---------------------------------------------------------------------------
create or replace function public.cancel_customer_order(
  p_order_id uuid,
  p_user_id uuid,
  p_reason text default 'Cancelled by customer'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_prod_qty integer;
  v_prod_shop uuid;
  v_prod_merchant uuid;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id and not public.is_super_admin() then
    raise exception 'FORBIDDEN';
  end if;

  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  if v_order.user_id is distinct from p_user_id and not public.is_super_admin() then
    raise exception 'FORBIDDEN';
  end if;

  if v_order.status not in ('draft'::public.order_status, 'pending_payment'::public.order_status, 'confirmed'::public.order_status) then
    raise exception 'INVALID_TRANSITION: Order in status % cannot be cancelled by customer.', v_order.status;
  end if;

  update public.orders
  set status = 'cancelled'::public.order_status,
      cancellation_reason = coalesce(nullif(trim(p_reason), ''), 'Cancelled by customer')
  where id = p_order_id;

  -- Cancel associated pending delivery
  update public.deliveries
  set status = 'cancelled'::public.delivery_status
  where order_id = p_order_id
    and status in ('pending_assignment'::public.delivery_status, 'assigned'::public.delivery_status);

  -- Mark pending/awaiting_confirmation payments failed (never alter paid payments)
  update public.payments
  set status = 'failed'::public.payment_status,
      failure_reason = coalesce(nullif(trim(p_reason), ''), 'Order cancelled by customer')
  where order_id = p_order_id
    and status in ('pending'::public.payment_status, 'awaiting_confirmation'::public.payment_status);

  -- Restore stock atomically (idempotent via stock_movements check)
  if not exists (
    select 1 from public.stock_movements sm
    where sm.order_id = p_order_id
      and sm.change_type = 'order_cancelled'
  ) then
    for v_item in
      select product_id, quantity
      from public.order_items
      where order_id = p_order_id
        and product_id is not null
    loop
      select stock_quantity, shop_id, merchant_id
        into v_prod_qty, v_prod_shop, v_prod_merchant
      from public.products
      where id = v_item.product_id
      for update;

      if found then
        update public.products
        set stock_quantity = stock_quantity + v_item.quantity
        where id = v_item.product_id;

        insert into public.stock_movements (
          merchant_id, product_id, shop_id, order_id, actor_user_id,
          change_type, quantity_delta, previous_quantity, new_quantity, reason
        ) values (
          v_prod_merchant, v_item.product_id, v_prod_shop, p_order_id, p_user_id,
          'order_cancelled', v_item.quantity, v_prod_qty, v_prod_qty + v_item.quantity,
          'Cancelled by customer: ' || v_order.order_number
        );
      end if;
    end loop;
  end if;

  insert into public.notifications (user_id, channel, title, body, metadata)
  values (
    v_order.user_id,
    'in_app',
    'Order cancelled',
    'Your order ' || v_order.order_number || ' has been cancelled.',
    jsonb_build_object('type', 'order_cancelled', 'order_id', p_order_id, 'order_number', v_order.order_number)
  );

  if v_order.merchant_id is not null then
    insert into public.notifications (user_id, channel, title, body, metadata)
    select m.owner_user_id, 'in_app',
           'Order cancelled by customer',
           'Order ' || v_order.order_number || ' was cancelled by the customer.',
           jsonb_build_object('type', 'order_cancelled', 'order_id', p_order_id, 'order_number', v_order.order_number)
    from public.merchants m
    where m.id = v_order.merchant_id;
  end if;

  return jsonb_build_object(
    'order_id', p_order_id,
    'order_number', v_order.order_number,
    'status', 'cancelled'
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 11. Customer Debt Payment Initiation RPC (NEVER marks debt paid directly)
-- ---------------------------------------------------------------------------
create or replace function public.initiate_customer_debt_payment(
  p_debt_id uuid,
  p_user_id uuid,
  p_amount_rwf numeric,
  p_method public.payment_method,
  p_payer_phone text default null,
  p_reference text default '',
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_debt public.customer_debts%rowtype;
  v_customer_user_id uuid;
  v_payment_id uuid;
  v_payment_ref text;
  v_dp_id uuid;
begin
  if auth.uid() is not null and auth.uid() <> p_user_id and not public.is_super_admin() then
    raise exception 'FORBIDDEN';
  end if;

  if p_amount_rwf is null or p_amount_rwf <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select * into v_debt
  from public.customer_debts
  where id = p_debt_id
  for update;

  if not found then
    raise exception 'NOT_FOUND';
  end if;

  select user_id into v_customer_user_id
  from public.customers
  where id = v_debt.customer_id;

  if v_customer_user_id is distinct from p_user_id and not public.is_super_admin() then
    raise exception 'FORBIDDEN';
  end if;

  if v_debt.status = 'settled'::public.debt_status or v_debt.outstanding_balance_rwf <= 0 then
    raise exception 'DEBT_ALREADY_SETTLED';
  end if;

  if p_amount_rwf > v_debt.outstanding_balance_rwf then
    raise exception 'EXCEEDS_BALANCE';
  end if;

  -- Customer-submitted payments ALWAYS enter 'awaiting_confirmation' and never reduce
  -- the debt balance until verified by the merchant or payment provider callback.
  v_payment_ref := 'DPAY-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.payments (
    payment_reference, customer_debt_id, user_id, merchant_id, method, status,
    currency, amount_rwf, payer_phone, provider_transaction_id, idempotency_key
  ) values (
    v_payment_ref, v_debt.id, p_user_id, v_debt.merchant_id, p_method,
    'awaiting_confirmation'::public.payment_status, 'RWF', p_amount_rwf,
    nullif(trim(coalesce(p_payer_phone, '')), ''),
    nullif(trim(coalesce(p_reference, '')), ''),
    'cdpay:' || gen_random_uuid()::text
  )
  returning id into v_payment_id;

  insert into public.debt_payments (
    debt_id, merchant_id, payment_id, amount_rwf, method, status,
    reference_code, notes, recorded_by
  ) values (
    v_debt.id, v_debt.merchant_id, v_payment_id, p_amount_rwf, p_method,
    'awaiting_confirmation'::public.payment_status,
    coalesce(nullif(trim(p_reference), ''), v_payment_ref),
    coalesce(trim(p_notes), ''),
    p_user_id
  )
  returning id into v_dp_id;

  insert into public.notifications (user_id, channel, title, body, metadata)
  values (
    p_user_id, 'in_app',
    'Debt payment submitted',
    'Your payment of ' || p_amount_rwf::bigint::text || ' RWF for debt ' || v_debt.reference_code || ' is awaiting confirmation.',
    jsonb_build_object('type', 'debt_payment', 'debt_id', v_debt.id, 'payment_reference', v_payment_ref)
  );

  if v_debt.merchant_id is not null then
    insert into public.notifications (user_id, channel, title, body, metadata)
    select m.owner_user_id, 'in_app',
           'Customer debt payment awaiting confirmation',
           'A payment of ' || p_amount_rwf::bigint::text || ' RWF was submitted for ' || v_debt.reference_code || '.',
           jsonb_build_object('type', 'debt_payment', 'debt_id', v_debt.id, 'payment_reference', v_payment_ref)
    from public.merchants m
    where m.id = v_debt.merchant_id;
  end if;

  return jsonb_build_object(
    'debt_id', v_debt.id,
    'debt_payment_id', v_dp_id,
    'payment_id', v_payment_id,
    'payment_reference', v_payment_ref,
    'status', 'awaiting_confirmation',
    'outstanding_balance_rwf', v_debt.outstanding_balance_rwf
  );
end;
$$;
