-- E-Duka Merchant Module Migration 004: Complete Operational Schema, Audit Logs & Atomic Transactions
-- Additive and idempotent. Does NOT drop tables or delete existing data.
-- Run strictly AFTER 001_initial_schema.sql, 002_rls_policies.sql, and 003_merchant_module.sql.

-- ---------------------------------------------------------------------------
-- 1. Extend existing tables (shops, products, orders, deliveries)
-- ---------------------------------------------------------------------------
alter table public.shops
  add column if not exists category text not null default '',
  add column if not exists opening_hours jsonb not null default '{}'::jsonb,
  add column if not exists is_open boolean not null default true,
  add column if not exists is_visible boolean not null default true;

alter table public.products
  add column if not exists cost_price_rwf numeric(14,2) check (cost_price_rwf is null or cost_price_rwf >= 0),
  add column if not exists specifications jsonb not null default '{}'::jsonb,
  add column if not exists is_archived boolean not null default false;

create index if not exists idx_products_archived on public.products(merchant_id, is_archived);
create index if not exists idx_products_stock on public.products(merchant_id, stock_quantity);

alter table public.orders
  add column if not exists shop_id uuid references public.shops(id) on delete set null,
  add column if not exists rejection_reason text,
  add column if not exists cancellation_reason text,
  add column if not exists idempotency_key text,
  add column if not exists accepted_at timestamptz,
  add column if not exists ready_for_pickup_at timestamptz,
  add column if not exists completed_at timestamptz;

create unique index if not exists idx_orders_idempotency_key
  on public.orders(idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_orders_shop on public.orders(shop_id);
create index if not exists idx_orders_merchant_status_date on public.orders(merchant_id, status, created_at desc);

alter table public.deliveries
  add column if not exists ready_for_pickup_at timestamptz,
  add column if not exists handover_confirmed_at timestamptz,
  add column if not exists issue_note text,
  add column if not exists failed_reason text;

-- ---------------------------------------------------------------------------
-- 2. Stock Movements (Inventory Audit Trail)
-- ---------------------------------------------------------------------------
create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid references public.merchants(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  shop_id uuid references public.shops(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  actor_user_id uuid references auth.users(id) on delete set null,
  change_type text not null check (change_type in ('manual_adjustment', 'pos_sale', 'online_order', 'order_cancelled', 'order_rejected', 'restock', 'damage', 'initial')),
  quantity_delta integer not null,
  previous_quantity integer not null check (previous_quantity >= 0),
  new_quantity integer not null check (new_quantity >= 0),
  reason text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_stock_movements_product on public.stock_movements(product_id, created_at desc);
create index if not exists idx_stock_movements_merchant on public.stock_movements(merchant_id, created_at desc);

alter table public.stock_movements enable row level security;

drop policy if exists "stock_movements_select_scoped" on public.stock_movements;
create policy "stock_movements_select_scoped" on public.stock_movements
  for select to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

drop policy if exists "stock_movements_insert_scoped" on public.stock_movements;
create policy "stock_movements_insert_scoped" on public.stock_movements
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

-- ---------------------------------------------------------------------------
-- 3. Merchant Activity Logs (Staff & Store Audit Trail)
-- ---------------------------------------------------------------------------
create table if not exists public.merchant_activity_logs (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_merchant_activity_merchant on public.merchant_activity_logs(merchant_id, created_at desc);

alter table public.merchant_activity_logs enable row level security;

drop policy if exists "merchant_activity_select_owner_or_admin" on public.merchant_activity_logs;
create policy "merchant_activity_select_owner_or_admin" on public.merchant_activity_logs
  for select to authenticated
  using (
    public.is_super_admin()
    or public.is_approved_merchant_owner(merchant_id)
  );

drop policy if exists "merchant_activity_insert_member_or_admin" on public.merchant_activity_logs;
create policy "merchant_activity_insert_member_or_admin" on public.merchant_activity_logs
  for insert to authenticated
  with check (
    public.is_super_admin()
    or public.is_approved_merchant_member(merchant_id)
  );

-- ---------------------------------------------------------------------------
-- 4. Debt Payments History (Partial & Full Payments for Adeniwe)
-- ---------------------------------------------------------------------------
create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.customer_debts(id) on delete cascade,
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  payment_id uuid references public.payments(id) on delete set null,
  amount_rwf numeric(14,2) not null check (amount_rwf > 0),
  method public.payment_method not null,
  status public.payment_status not null default 'paid',
  reference_code text not null default '',
  notes text not null default '',
  recorded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_debt_payments_debt on public.debt_payments(debt_id, created_at desc);
create index if not exists idx_debt_payments_merchant on public.debt_payments(merchant_id, created_at desc);

alter table public.debt_payments enable row level security;

drop policy if exists "debt_payments_select_scoped" on public.debt_payments;
create policy "debt_payments_select_scoped" on public.debt_payments
  for select to authenticated
  using (
    public.is_super_admin()
    or public.is_approved_merchant_member(merchant_id)
  );

drop policy if exists "debt_payments_insert_scoped" on public.debt_payments;
create policy "debt_payments_insert_scoped" on public.debt_payments
  for insert to authenticated
  with check (
    public.is_super_admin()
    or public.is_approved_merchant_member(merchant_id)
  );

-- ---------------------------------------------------------------------------
-- 5. Merchant Settings (Notifications & POS Receipt Preferences)
-- ---------------------------------------------------------------------------
create table if not exists public.merchant_settings (
  merchant_id uuid primary key references public.merchants(id) on delete cascade,
  notify_new_orders boolean not null default true,
  notify_low_stock boolean not null default true,
  notify_debts boolean not null default true,
  notify_deliveries boolean not null default true,
  notify_payments boolean not null default true,
  default_pos_receipt_note text not null default 'Murakoze kugura natwe! / Thank you for shopping with us!',
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_merchant_settings_updated_at on public.merchant_settings;
create trigger trg_merchant_settings_updated_at
  before update on public.merchant_settings
  for each row execute function public.set_updated_at();

alter table public.merchant_settings enable row level security;

drop policy if exists "merchant_settings_select_scoped" on public.merchant_settings;
create policy "merchant_settings_select_scoped" on public.merchant_settings
  for select to authenticated
  using (
    public.is_super_admin()
    or public.is_approved_merchant_member(merchant_id)
  );

drop policy if exists "merchant_settings_manage_owner_or_admin" on public.merchant_settings;
create policy "merchant_settings_manage_owner_or_admin" on public.merchant_settings
  for all to authenticated
  using (
    public.is_super_admin()
    or public.is_approved_merchant_owner(merchant_id)
  )
  with check (
    public.is_super_admin()
    or public.is_approved_merchant_owner(merchant_id)
  );

-- ---------------------------------------------------------------------------
-- 6. Atomic Transaction RPC: adjust_product_stock
-- ---------------------------------------------------------------------------
create or replace function public.adjust_product_stock(
  p_product_id uuid,
  p_quantity_delta integer,
  p_change_type text default 'manual_adjustment',
  p_reason text default '',
  p_actor_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prod public.products%rowtype;
  v_new_qty integer;
  v_owner_id uuid;
  v_actor uuid;
  v_is_service boolean;
begin
  v_is_service := coalesce(current_setting('role', true), '') = 'service_role';
  v_actor := coalesce(p_actor_user_id, auth.uid());

  select * into v_prod
  from public.products
  where id = p_product_id
  for update;

  if not found then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  if not v_is_service and not public.is_super_admin() then
    if v_prod.owner_type <> 'merchant'::public.product_owner_type
       or v_prod.merchant_id is null
       or not public.is_approved_merchant_member(v_prod.merchant_id) then
      raise exception 'FORBIDDEN';
    end if;
  end if;

  v_new_qty := v_prod.stock_quantity + p_quantity_delta;
  if v_new_qty < 0 then
    raise exception 'INSUFFICIENT_STOCK';
  end if;

  update public.products
  set stock_quantity = v_new_qty,
      updated_at = now()
  where id = p_product_id;

  insert into public.stock_movements (
    merchant_id, product_id, shop_id, actor_user_id,
    change_type, quantity_delta, previous_quantity, new_quantity, reason
  ) values (
    v_prod.merchant_id, v_prod.id, v_prod.shop_id, v_actor,
    case when p_change_type in ('manual_adjustment', 'restock', 'damage', 'initial') then p_change_type else 'manual_adjustment' end,
    p_quantity_delta, v_prod.stock_quantity, v_new_qty, coalesce(p_reason, '')
  );

  if v_prod.merchant_id is not null then
    select owner_user_id into v_owner_id from public.merchants where id = v_prod.merchant_id;
    if v_owner_id is not null and v_new_qty <= v_prod.low_stock_threshold and v_prod.stock_quantity > v_prod.low_stock_threshold then
      insert into public.notifications (user_id, channel, title, body, metadata)
      values (
        v_owner_id,
        'in_app',
        case when v_new_qty = 0 then 'Out of stock alert' else 'Low stock alert' end,
        format('"%s" now has %s units left in stock.', v_prod.name, v_new_qty),
        jsonb_build_object('type', 'low_stock', 'product_id', v_prod.id, 'merchant_id', v_prod.merchant_id, 'stock', v_new_qty)
      );
    end if;
  end if;

  return jsonb_build_object(
    'product_id', v_prod.id,
    'previous_quantity', v_prod.stock_quantity,
    'new_quantity', v_new_qty
  );
end;
$$;

revoke execute on function public.adjust_product_stock(uuid, integer, text, text, uuid) from public, anon;
grant execute on function public.adjust_product_stock(uuid, integer, text, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. Atomic Transaction RPC: create_pos_sale
--    Single transaction for inventory lock + decrement + order + items + payment + optional debt + alerts.
--    Mobile Money payments are STRICTLY saved as 'awaiting_confirmation' (never 'paid').
-- ---------------------------------------------------------------------------
create or replace function public.create_pos_sale(
  p_merchant_id uuid,
  p_shop_id uuid,
  p_actor_user_id uuid,
  p_items jsonb,
  p_payment_method public.payment_method,
  p_discount_rwf numeric default 0,
  p_idempotency_key text default null,
  p_customer_id uuid default null,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_create_debt boolean default false,
  p_paid_now_rwf numeric default null,
  p_debt_due_date date default null,
  p_payer_phone text default null,
  p_provider_ref text default null,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_service boolean;
  v_existing_order public.orders%rowtype;
  v_merchant public.merchants%rowtype;
  v_shop public.shops%rowtype;
  v_item jsonb;
  v_prod public.products%rowtype;
  v_qty integer;
  v_line_total numeric(14,2);
  v_subtotal numeric(14,2) := 0;
  v_discount numeric(14,2) := greatest(coalesce(p_discount_rwf, 0), 0);
  v_total numeric(14,2);
  v_paid_now numeric(14,2);
  v_order_id uuid;
  v_order_number text;
  v_customer_id uuid := p_customer_id;
  v_debt_id uuid := null;
  v_payment_id uuid := null;
  v_payment_status public.payment_status;
  v_order_status public.order_status;
  v_debt_status public.debt_status;
  v_idem text := nullif(trim(coalesce(p_idempotency_key, '')), '');
  v_verified_at timestamptz := null;
  v_verified_by uuid := null;
begin
  v_is_service := coalesce(current_setting('role', true), '') = 'service_role';

  if not v_is_service and not public.is_super_admin() then
    if not public.is_approved_merchant_member(p_merchant_id) then
      raise exception 'FORBIDDEN';
    end if;
  end if;

  if v_idem is not null then
    select * into v_existing_order from public.orders where idempotency_key = v_idem;
    if found then
      return jsonb_build_object(
        'duplicate', true,
        'order_id', v_existing_order.id,
        'order_number', v_existing_order.order_number,
        'total_rwf', v_existing_order.total_rwf,
        'status', v_existing_order.status
      );
    end if;
  end if;

  select * into v_merchant from public.merchants where id = p_merchant_id;
  if not found or v_merchant.status <> 'approved'::public.merchant_status then
    raise exception 'MERCHANT_NOT_APPROVED';
  end if;

  select * into v_shop from public.shops where id = p_shop_id;
  if not found or v_shop.is_official = true or v_shop.merchant_id <> p_merchant_id then
    raise exception 'INVALID_SHOP';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_ITEMS';
  end if;

  -- First pass: lock products, verify ownership & stock, compute exact server-side subtotal
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::integer;
    if v_qty is null or v_qty <= 0 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select * into v_prod
    from public.products
    where id = (v_item ->> 'productId')::uuid
    for update;

    if not found or v_prod.owner_type <> 'merchant'::public.product_owner_type or v_prod.merchant_id <> p_merchant_id then
      raise exception 'PRODUCT_OWNERSHIP_VIOLATION';
    end if;

    if v_prod.is_archived = true then
      raise exception 'PRODUCT_ARCHIVED';
    end if;

    if v_prod.stock_quantity < v_qty then
      raise exception 'INSUFFICIENT_STOCK:%', v_prod.name;
    end if;

    v_subtotal := v_subtotal + (v_prod.price_rwf * v_qty);
  end loop;

  if v_discount > v_subtotal then
    raise exception 'DISCOUNT_EXCEEDS_SUBTOTAL';
  end if;

  v_total := v_subtotal - v_discount;

  -- Create or verify merchant-scoped customer when supplied
  if v_customer_id is not null then
    perform 1 from public.customers where id = v_customer_id and merchant_id = p_merchant_id;
    if not found then
      raise exception 'INVALID_CUSTOMER';
    end if;
  elsif p_create_debt or nullif(trim(coalesce(p_customer_name, '')), '') is not null then
    if nullif(trim(coalesce(p_customer_name, '')), '') is null then
      raise exception 'CUSTOMER_NAME_REQUIRED';
    end if;
    insert into public.customers (merchant_id, full_name, phone)
    values (p_merchant_id, trim(p_customer_name), nullif(trim(coalesce(p_customer_phone, '')), ''))
    returning id into v_customer_id;
  end if;

  -- Strictly separate verified manual in-person receipt vs unverified mobile money
  if p_payment_method in ('mtn_momo'::public.payment_method, 'airtel_money'::public.payment_method) then
    v_payment_status := 'awaiting_confirmation'::public.payment_status;
    v_order_status := 'pending_payment'::public.order_status;
    v_verified_at := null;
    v_verified_by := null;
  elsif p_create_debt then
    v_paid_now := greatest(least(coalesce(p_paid_now_rwf, 0), v_total), 0);
    if v_paid_now >= v_total then
      v_payment_status := 'paid'::public.payment_status;
      v_order_status := 'completed'::public.order_status;
      v_verified_at := now();
      v_verified_by := p_actor_user_id;
    else
      v_payment_status := 'pending'::public.payment_status;
      v_order_status := 'confirmed'::public.order_status;
      v_verified_at := now();
      v_verified_by := p_actor_user_id;
    end if;
  else
    v_paid_now := v_total;
    v_payment_status := 'paid'::public.payment_status;
    v_order_status := 'completed'::public.order_status;
    v_verified_at := now();
    v_verified_by := p_actor_user_id;
  end if;

  v_order_number := 'POS-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.orders (
    order_number, customer_id, merchant_id, shop_id, owner_type, source,
    currency, subtotal_rwf, delivery_fee_rwf, discount_rwf, total_rwf,
    status, contact_phone, notes, idempotency_key,
    completed_at
  ) values (
    v_order_number, v_customer_id, p_merchant_id, p_shop_id, 'merchant'::public.product_owner_type, 'pos',
    'RWF', v_subtotal, 0, v_discount, v_total,
    v_order_status, nullif(trim(coalesce(p_customer_phone, '')), ''), coalesce(p_notes, ''), v_idem,
    case when v_order_status = 'completed'::public.order_status then now() else null end
  )
  returning id into v_order_id;

  -- Second pass: insert order_items, decrement stock, record stock_movements & low-stock alerts
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item ->> 'quantity')::integer;
    select * into v_prod from public.products where id = (v_item ->> 'productId')::uuid;
    v_line_total := v_prod.price_rwf * v_qty;

    insert into public.order_items (
      order_id, product_id, product_name_snapshot, owner_type, merchant_id,
      unit_price_rwf, quantity, line_total_rwf
    ) values (
      v_order_id, v_prod.id, v_prod.name, 'merchant'::public.product_owner_type, p_merchant_id,
      v_prod.price_rwf, v_qty, v_line_total
    );

    update public.products
    set stock_quantity = stock_quantity - v_qty,
        updated_at = now()
    where id = v_prod.id;

    insert into public.stock_movements (
      merchant_id, product_id, shop_id, order_id, actor_user_id,
      change_type, quantity_delta, previous_quantity, new_quantity, reason
    ) values (
      p_merchant_id, v_prod.id, p_shop_id, v_order_id, p_actor_user_id,
      'pos_sale', -v_qty, v_prod.stock_quantity, v_prod.stock_quantity - v_qty,
      format('POS sale %s', v_order_number)
    );

    if (v_prod.stock_quantity - v_qty) <= v_prod.low_stock_threshold then
      insert into public.notifications (user_id, channel, title, body, metadata)
      values (
        v_merchant.owner_user_id,
        'in_app',
        case when (v_prod.stock_quantity - v_qty) = 0 then 'Out of stock alert' else 'Low stock alert' end,
        format('"%s" reached %s units after POS sale %s.', v_prod.name, v_prod.stock_quantity - v_qty, v_order_number),
        jsonb_build_object('type', 'low_stock', 'product_id', v_prod.id, 'merchant_id', p_merchant_id)
      );
    end if;
  end loop;

  -- Record credit debt (Adeniwe) when requested
  if p_create_debt and v_total > coalesce(v_paid_now, 0) then
    v_debt_status := case
      when coalesce(v_paid_now, 0) <= 0 then 'unpaid'::public.debt_status
      when coalesce(v_paid_now, 0) < v_total then 'partial'::public.debt_status
      else 'settled'::public.debt_status
    end;

    insert into public.customer_debts (
      reference_code, merchant_id, customer_id, order_id, currency,
      total_amount_rwf, paid_amount_rwf, due_date, status, notes, recorded_by
    ) values (
      'ADN-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 5)),
      p_merchant_id, v_customer_id, v_order_id, 'RWF',
      v_total, coalesce(v_paid_now, 0), p_debt_due_date, v_debt_status, coalesce(p_notes, ''), p_actor_user_id
    )
    returning id into v_debt_id;
  end if;

  -- Insert payment row when amount > 0
  if (not p_create_debt and v_total > 0) or (p_create_debt and coalesce(v_paid_now, 0) > 0) then
    insert into public.payments (
      payment_reference, order_id, customer_debt_id, user_id, merchant_id,
      method, status, currency, amount_rwf, provider_transaction_id, payer_phone,
      idempotency_key, verified_at, verified_by
    ) values (
      'PAY-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
      v_order_id, v_debt_id, p_actor_user_id, p_merchant_id,
      p_payment_method,
      case
        when p_payment_method in ('mtn_momo'::public.payment_method, 'airtel_money'::public.payment_method) then 'awaiting_confirmation'::public.payment_status
        else 'paid'::public.payment_status
      end,
      'RWF',
      case when p_create_debt then coalesce(v_paid_now, 0) else v_total end,
      nullif(trim(coalesce(p_provider_ref, '')), ''),
      nullif(trim(coalesce(p_payer_phone, '')), ''),
      coalesce(v_idem, gen_random_uuid()::text) || '-pay',
      v_verified_at,
      v_verified_by
    )
    returning id into v_payment_id;

    if v_debt_id is not null and v_payment_id is not null then
      insert into public.debt_payments (
        debt_id, merchant_id, payment_id, amount_rwf, method, status, reference_code, notes, recorded_by
      ) values (
        v_debt_id, p_merchant_id, v_payment_id, coalesce(v_paid_now, 0), p_payment_method,
        case
          when p_payment_method in ('mtn_momo'::public.payment_method, 'airtel_money'::public.payment_method) then 'awaiting_confirmation'::public.payment_status
          else 'paid'::public.payment_status
        end,
        coalesce(nullif(trim(coalesce(p_provider_ref, '')), ''), 'INITIAL-POS'),
        'Initial payment at POS checkout',
        p_actor_user_id
      );
    end if;
  end if;

  insert into public.merchant_activity_logs (
    merchant_id, actor_user_id, action, entity_type, entity_id, summary, metadata
  ) values (
    p_merchant_id, p_actor_user_id, 'pos.sale_created', 'order', v_order_id::text,
    format('Recorded POS sale %s (%s RWF, %s).', v_order_number, v_total, p_payment_method::text),
    jsonb_build_object('source', 'pos', 'payment_method', p_payment_method::text, 'debt_id', v_debt_id)
  );

  return jsonb_build_object(
    'duplicate', false,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'subtotal_rwf', v_subtotal,
    'discount_rwf', v_discount,
    'total_rwf', v_total,
    'status', v_order_status,
    'payment_id', v_payment_id,
    'payment_status', v_payment_status,
    'debt_id', v_debt_id,
    'customer_id', v_customer_id
  );
end;
$$;

revoke execute on function public.create_pos_sale(uuid, uuid, uuid, jsonb, public.payment_method, numeric, text, uuid, text, text, boolean, numeric, date, text, text, text) from public, anon;
grant execute on function public.create_pos_sale(uuid, uuid, uuid, jsonb, public.payment_method, numeric, text, uuid, text, text, boolean, numeric, date, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Atomic Transaction RPC: transition_merchant_order_status
-- ---------------------------------------------------------------------------
create or replace function public.transition_merchant_order_status(
  p_order_id uuid,
  p_next_status public.order_status,
  p_reason text default null,
  p_actor_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_service boolean;
  v_order public.orders%rowtype;
  v_item record;
  v_prod public.products%rowtype;
  v_allowed boolean := false;
  v_restore_stock boolean := false;
begin
  v_is_service := coalesce(current_setting('role', true), '') = 'service_role';

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'ORDER_NOT_FOUND';
  end if;

  if not v_is_service and not public.is_super_admin() then
    if v_order.owner_type <> 'merchant'::public.product_owner_type
       or v_order.merchant_id is null
       or not public.is_approved_merchant_member(v_order.merchant_id) then
      raise exception 'FORBIDDEN';
    end if;
  end if;

  -- Enforce legal status transitions
  if v_order.status = 'pending_payment'::public.order_status and p_next_status in ('confirmed'::public.order_status, 'cancelled'::public.order_status) then
    v_allowed := true;
  elsif v_order.status = 'confirmed'::public.order_status and p_next_status in ('preparing'::public.order_status, 'cancelled'::public.order_status) then
    v_allowed := true;
  elsif v_order.status = 'preparing'::public.order_status and p_next_status in ('out_for_delivery'::public.order_status, 'completed'::public.order_status, 'cancelled'::public.order_status) then
    v_allowed := true;
  elsif v_order.status = 'out_for_delivery'::public.order_status and p_next_status in ('completed'::public.order_status, 'cancelled'::public.order_status) then
    v_allowed := true;
  end if;

  if not v_allowed then
    raise exception 'INVALID_TRANSITION:%->%', v_order.status, p_next_status;
  end if;

  -- Restore stock automatically when cancelling an order whose stock was decremented (POS or confirmed online)
  if p_next_status = 'cancelled'::public.order_status then
    select exists(
      select 1 from public.stock_movements sm
      where sm.order_id = v_order.id and sm.quantity_delta < 0
    ) into v_restore_stock;

    if v_restore_stock then
      for v_item in select product_id, quantity from public.order_items where order_id = v_order.id and product_id is not null loop
        select * into v_prod from public.products where id = v_item.product_id for update;
        if found then
          update public.products
          set stock_quantity = stock_quantity + v_item.quantity, updated_at = now()
          where id = v_prod.id;

          insert into public.stock_movements (
            merchant_id, product_id, shop_id, order_id, actor_user_id,
            change_type, quantity_delta, previous_quantity, new_quantity, reason
          ) values (
            v_order.merchant_id, v_prod.id, v_order.shop_id, v_order.id, p_actor_user_id,
            'order_cancelled', v_item.quantity, v_prod.stock_quantity, v_prod.stock_quantity + v_item.quantity,
            coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Order cancelled')
          );
        end if;
      end loop;
    end if;
  end if;

  update public.orders
  set status = p_next_status,
      accepted_at = case when p_next_status = 'confirmed'::public.order_status then now() else accepted_at end,
      ready_for_pickup_at = case when p_next_status = 'out_for_delivery'::public.order_status then now() else ready_for_pickup_at end,
      completed_at = case when p_next_status = 'completed'::public.order_status then now() else completed_at end,
      cancellation_reason = case when p_next_status = 'cancelled'::public.order_status then nullif(trim(coalesce(p_reason, '')), '') else cancellation_reason end,
      rejection_reason = case when v_order.status = 'pending_payment'::public.order_status and p_next_status = 'cancelled'::public.order_status then nullif(trim(coalesce(p_reason, '')), '') else rejection_reason end,
      updated_at = now()
  where id = v_order.id;

  if v_order.user_id is not null then
    insert into public.notifications (user_id, channel, title, body, metadata)
    values (
      v_order.user_id,
      'in_app',
      format('Order %s updated', v_order.order_number),
      case
        when p_next_status = 'cancelled'::public.order_status and nullif(trim(coalesce(p_reason, '')), '') is not null
          then format('Order %s was cancelled: %s', v_order.order_number, trim(p_reason))
        else format('Order %s status is now %s.', v_order.order_number, replace(p_next_status::text, '_', ' '))
      end,
      jsonb_build_object('type', 'order_status', 'order_id', v_order.id, 'status', p_next_status::text)
    );
  end if;

  if v_order.merchant_id is not null then
    insert into public.merchant_activity_logs (
      merchant_id, actor_user_id, action, entity_type, entity_id, summary, metadata
    ) values (
      v_order.merchant_id, p_actor_user_id, 'order.status_updated', 'order', v_order.id::text,
      format('Order %s moved from %s to %s.', v_order.order_number, v_order.status::text, p_next_status::text),
      jsonb_build_object('reason', p_reason, 'stock_restored', v_restore_stock)
    );
  end if;

  return jsonb_build_object(
    'order_id', v_order.id,
    'previous_status', v_order.status,
    'status', p_next_status,
    'stock_restored', v_restore_stock
  );
end;
$$;

revoke execute on function public.transition_merchant_order_status(uuid, public.order_status, text, uuid) from public, anon;
grant execute on function public.transition_merchant_order_status(uuid, public.order_status, text, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 9. Atomic Transaction RPC: record_debt_payment
-- ---------------------------------------------------------------------------
create or replace function public.record_debt_payment(
  p_debt_id uuid,
  p_amount_rwf numeric,
  p_method public.payment_method,
  p_reference_code text default '',
  p_notes text default '',
  p_actor_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_service boolean;
  v_debt public.customer_debts%rowtype;
  v_new_paid numeric(14,2);
  v_new_status public.debt_status;
  v_payment_id uuid := null;
  v_debt_payment_id uuid;
  v_pay_status public.payment_status;
  v_owner_id uuid;
begin
  v_is_service := coalesce(current_setting('role', true), '') = 'service_role';

  if p_amount_rwf is null or p_amount_rwf <= 0 then
    raise exception 'INVALID_AMOUNT';
  end if;

  select * into v_debt from public.customer_debts where id = p_debt_id for update;
  if not found then
    raise exception 'DEBT_NOT_FOUND';
  end if;

  if not v_is_service and not public.is_super_admin() then
    if v_debt.merchant_id is null or not public.is_approved_merchant_member(v_debt.merchant_id) then
      raise exception 'FORBIDDEN';
    end if;
  end if;

  if v_debt.status = 'settled'::public.debt_status then
    raise exception 'DEBT_ALREADY_SETTLED';
  end if;

  if p_amount_rwf > (v_debt.total_amount_rwf - v_debt.paid_amount_rwf) then
    raise exception 'EXCEEDS_BALANCE';
  end if;

  -- External mobile money payments stay awaiting_confirmation until verified callback/admin.
  if p_method in ('mtn_momo'::public.payment_method, 'airtel_money'::public.payment_method) then
    v_pay_status := 'awaiting_confirmation'::public.payment_status;
    v_new_paid := v_debt.paid_amount_rwf;
    v_new_status := v_debt.status;
  else
    v_pay_status := 'paid'::public.payment_status;
    v_new_paid := v_debt.paid_amount_rwf + p_amount_rwf;
    v_new_status := case
      when v_new_paid >= v_debt.total_amount_rwf then 'settled'::public.debt_status
      when v_new_paid > 0 then 'partial'::public.debt_status
      else 'unpaid'::public.debt_status
    end;

    update public.customer_debts
    set paid_amount_rwf = v_new_paid,
        status = v_new_status,
        updated_at = now()
    where id = v_debt.id;
  end if;

  insert into public.payments (
    payment_reference, order_id, customer_debt_id, user_id, merchant_id,
    method, status, currency, amount_rwf, provider_transaction_id,
    idempotency_key, verified_at, verified_by
  ) values (
    'DPAY-' || to_char(now(), 'YYMMDD') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6)),
    v_debt.order_id, v_debt.id, p_actor_user_id, v_debt.merchant_id,
    p_method, v_pay_status, 'RWF', p_amount_rwf,
    nullif(trim(coalesce(p_reference_code, '')), ''),
    'dp-' || gen_random_uuid()::text,
    case when v_pay_status = 'paid'::public.payment_status then now() else null end,
    case when v_pay_status = 'paid'::public.payment_status then p_actor_user_id else null end
  )
  returning id into v_payment_id;

  insert into public.debt_payments (
    debt_id, merchant_id, payment_id, amount_rwf, method, status, reference_code, notes, recorded_by
  ) values (
    v_debt.id, v_debt.merchant_id, v_payment_id, p_amount_rwf, p_method, v_pay_status,
    coalesce(p_reference_code, ''), coalesce(p_notes, ''), p_actor_user_id
  )
  returning id into v_debt_payment_id;

  if v_debt.merchant_id is not null then
    select owner_user_id into v_owner_id from public.merchants where id = v_debt.merchant_id;
    if v_owner_id is not null then
      insert into public.notifications (user_id, channel, title, body, metadata)
      values (
        v_owner_id,
        'in_app',
        case when v_pay_status = 'paid'::public.payment_status then 'Debt payment recorded' else 'Debt payment awaiting verification' end,
        format('Payment of %s RWF recorded against %s (%s).', p_amount_rwf, v_debt.reference_code, v_pay_status::text),
        jsonb_build_object('type', 'debt_payment', 'debt_id', v_debt.id, 'merchant_id', v_debt.merchant_id)
      );
    end if;

    insert into public.merchant_activity_logs (
      merchant_id, actor_user_id, action, entity_type, entity_id, summary, metadata
    ) values (
      v_debt.merchant_id, p_actor_user_id, 'debt.payment_recorded', 'customer_debt', v_debt.id::text,
      format('Recorded %s RWF (%s, %s) on debt %s.', p_amount_rwf, p_method::text, v_pay_status::text, v_debt.reference_code),
      jsonb_build_object('payment_id', v_payment_id, 'new_status', v_new_status::text)
    );
  end if;

  return jsonb_build_object(
    'debt_id', v_debt.id,
    'debt_payment_id', v_debt_payment_id,
    'payment_id', v_payment_id,
    'payment_status', v_pay_status,
    'paid_amount_rwf', v_new_paid,
    'outstanding_balance_rwf', greatest(v_debt.total_amount_rwf - v_new_paid, 0),
    'status', v_new_status
  );
end;
$$;

revoke execute on function public.record_debt_payment(uuid, numeric, public.payment_method, text, text, uuid) from public, anon;
grant execute on function public.record_debt_payment(uuid, numeric, public.payment_method, text, text, uuid) to authenticated, service_role;
