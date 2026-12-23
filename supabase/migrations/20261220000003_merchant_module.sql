-- E-Duka Merchant Management Module Migration 003 (Additive & Safe)
-- Run in Supabase SQL Editor strictly AFTER 001_initial_schema.sql and 002_rls_policies.sql.
-- Does NOT drop any tables or delete existing user data.

-- 1. Extend merchant_status enum with 'rejected'
alter type public.merchant_status add value if not exists 'rejected';

-- 2. Extend merchants table for full merchant applications & review tracking
alter table public.merchants
  add column if not exists business_description text not null default '',
  add column if not exists business_category text not null default '',
  add column if not exists address_line text not null default '',
  add column if not exists district text not null default '',
  add column if not exists sector text not null default '',
  add column if not exists cell text not null default '',
  add column if not exists logo_path text,
  add column if not exists documents jsonb not null default '[]'::jsonb,
  add column if not exists rejection_reason text,
  add column if not exists suspended_reason text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users(id) on delete set null;

-- 3. Extend shops table with description, cell, and logo_path
alter table public.shops
  add column if not exists description text not null default '',
  add column if not exists cell text not null default '',
  add column if not exists logo_path text;

-- 4. Extend merchant_staff table with scoped permission array
alter table public.merchant_staff
  add column if not exists permissions jsonb not null default '["products:read","products:write","orders:read","orders:write","debts:read","debts:write"]'::jsonb;

-- 5. Approved-merchant RLS helper functions (fixed search_path)
create or replace function public.is_approved_merchant_owner(target_merchant_id uuid)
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
      and m.status = 'approved'::public.merchant_status
  );
$$;

create or replace function public.is_approved_merchant_member(target_merchant_id uuid)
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
      and m.status = 'approved'::public.merchant_status
      and (
        m.owner_user_id = auth.uid()
        or exists (
          select 1
          from public.merchant_staff ms
          where ms.merchant_id = m.id
            and ms.user_id = auth.uid()
            and ms.is_active = true
        )
      )
  );
$$;

-- 6. Tighten write RLS policies so pending/rejected/suspended merchants CANNOT manage shops, staff, or products
drop policy if exists "merchant_staff_manage_owner_or_admin" on public.merchant_staff;
create policy "merchant_staff_manage_owner_or_admin" on public.merchant_staff
  for all to authenticated
  using (public.is_super_admin() or public.is_approved_merchant_owner(merchant_id))
  with check (public.is_super_admin() or public.is_approved_merchant_owner(merchant_id));

drop policy if exists "shops_manage_owner_or_admin" on public.shops;
create policy "shops_manage_owner_or_admin" on public.shops
  for all to authenticated
  using (
    public.is_super_admin()
    or (is_official = false and merchant_id is not null and public.is_approved_merchant_owner(merchant_id))
  )
  with check (
    public.is_super_admin()
    or (is_official = false and merchant_id is not null and public.is_approved_merchant_owner(merchant_id))
  );

drop policy if exists "products_insert_scoped" on public.products;
create policy "products_insert_scoped" on public.products
  for insert to authenticated
  with check (
    public.is_super_admin()
    or (
      owner_type = 'merchant'::public.product_owner_type
      and merchant_id is not null
      and public.is_approved_merchant_member(merchant_id)
    )
  );

drop policy if exists "products_update_scoped" on public.products;
create policy "products_update_scoped" on public.products
  for update to authenticated
  using (
    public.is_super_admin()
    or (
      owner_type = 'merchant'::public.product_owner_type
      and merchant_id is not null
      and public.is_approved_merchant_member(merchant_id)
    )
  )
  with check (
    public.is_super_admin()
    or (
      owner_type = 'merchant'::public.product_owner_type
      and merchant_id is not null
      and public.is_approved_merchant_member(merchant_id)
    )
  );

drop policy if exists "products_delete_owner_or_admin" on public.products;
create policy "products_delete_owner_or_admin" on public.products
  for delete to authenticated
  using (
    public.is_super_admin()
    or (
      owner_type = 'merchant'::public.product_owner_type
      and merchant_id is not null
      and public.is_approved_merchant_owner(merchant_id)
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
        and p.owner_type = 'merchant'::public.product_owner_type
        and p.merchant_id is not null
        and public.is_approved_merchant_member(p.merchant_id)
    )
  )
  with check (
    public.is_super_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and p.owner_type = 'merchant'::public.product_owner_type
        and p.merchant_id is not null
        and public.is_approved_merchant_member(p.merchant_id)
    )
  );

drop policy if exists "customer_debts_manage_merchant_or_admin" on public.customer_debts;
create policy "customer_debts_manage_merchant_or_admin" on public.customer_debts
  for all to authenticated
  using (
    public.is_super_admin()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  )
  with check (
    public.is_super_admin()
    or (merchant_id is not null and public.is_approved_merchant_member(merchant_id))
  );

-- 7. Supabase Storage Buckets (logos/product images = public read, merchant docs = PRIVATE)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('eduka-products', 'eduka-products', true, 5242880, array['image/png', 'image/jpeg', 'image/webp']),
  ('eduka-merchant-docs', 'eduka-merchant-docs', false, 5242880, array['application/pdf', 'image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

-- Storage RLS for eduka-products (read public; write scoped to folder prefix = auth.uid() or approved merchant_id)
drop policy if exists "eduka_products_public_read" on storage.objects;
create policy "eduka_products_public_read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'eduka-products');

drop policy if exists "eduka_products_auth_write" on storage.objects;
create policy "eduka_products_auth_write" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'eduka-products'
    and (
      public.is_super_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.merchants m
        where m.id::text = (storage.foldername(name))[1]
          and m.status = 'approved'::public.merchant_status
          and (
            m.owner_user_id = auth.uid()
            or exists (
              select 1 from public.merchant_staff ms
              where ms.merchant_id = m.id
                and ms.user_id = auth.uid()
                and ms.is_active = true
            )
          )
      )
    )
  );

drop policy if exists "eduka_products_auth_delete" on storage.objects;
create policy "eduka_products_auth_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'eduka-products'
    and (
      public.is_super_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.merchants m
        where m.id::text = (storage.foldername(name))[1]
          and m.owner_user_id = auth.uid()
          and m.status = 'approved'::public.merchant_status
      )
    )
  );

-- Storage RLS for private eduka-merchant-docs (only owner or super_admin)
drop policy if exists "eduka_merchant_docs_owner_or_admin_select" on storage.objects;
create policy "eduka_merchant_docs_owner_or_admin_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'eduka-merchant-docs'
    and (
      public.is_super_admin()
      or (storage.foldername(name))[1] = auth.uid()::text
    )
  );

drop policy if exists "eduka_merchant_docs_owner_insert" on storage.objects;
create policy "eduka_merchant_docs_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'eduka-merchant-docs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
