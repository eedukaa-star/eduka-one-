-- E-Duka Merchant Module RLS Hardening Migration 005 (Additive & Safe)
-- Run in Supabase SQL Editor strictly AFTER 001_initial_schema.sql,
-- 002_rls_policies.sql, 003_merchant_module.sql, and 004_merchant_complete.sql.
-- Does NOT drop tables or delete existing user data.
--
-- Tightens remaining customers, orders, and order_items RLS policies from
-- public.is_merchant_member / public.is_merchant_owner to
-- public.is_approved_merchant_member / public.is_approved_merchant_owner so
-- pending, rejected, and suspended merchants cannot read/insert/update/delete
-- merchant-scoped records directly through PostgREST.

-- ---------------------------------------------------------------------------
-- 1. public.customers
-- ---------------------------------------------------------------------------
drop policy if exists "customers_select_scoped" on public.customers;
create policy "customers_select_scoped" on public.customers
  for select to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

drop policy if exists "customers_insert_scoped" on public.customers;
create policy "customers_insert_scoped" on public.customers
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (merchant_id is null and user_id = auth.uid())
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

drop policy if exists "customers_update_scoped" on public.customers;
create policy "customers_update_scoped" on public.customers
  for update to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  )
  with check (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

drop policy if exists "customers_delete_owner_or_admin" on public.customers;
create policy "customers_delete_owner_or_admin" on public.customers
  for delete to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_approved_merchant_owner(merchant_id))
  );

-- ---------------------------------------------------------------------------
-- 2. public.orders
-- ---------------------------------------------------------------------------
drop policy if exists "orders_select_scoped" on public.orders;
create policy "orders_select_scoped" on public.orders
  for select to authenticated
  using (
    public.is_super_admin()
    or user_id = auth.uid()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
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
      and public.is_approved_merchant_member(merchant_id)
    )
  );

drop policy if exists "orders_update_scoped" on public.orders;
create policy "orders_update_scoped" on public.orders
  for update to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  )
  with check (
    public.is_super_admin()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

-- ---------------------------------------------------------------------------
-- 3. public.order_items
-- ---------------------------------------------------------------------------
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
          or (o.merchant_id is not null and public.is_approved_merchant_member(o.merchant_id))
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
          or (o.source = 'pos' and o.merchant_id is not null and public.is_approved_merchant_member(o.merchant_id))
        )
    )
  );
