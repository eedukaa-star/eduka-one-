-- =============================================================================
-- Migration 008: E-Duka Official Store Dedicated Fields & Single-Store Guard
-- Idempotent, backwards-compatible extension of public.shops.
-- Does not drop, recreate, or modify existing merchant records or RLS policies.
-- =============================================================================

-- 1. Add optional banner_path and contact email columns to public.shops
alter table public.shops
  add column if not exists banner_path text,
  add column if not exists email text;

-- 2. Explicit generated store_type column ('official' vs 'merchant')
do $$
begin
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'shops'
      and column_name = 'store_type'
  ) then
    alter table public.shops
      add column store_type text generated always as (
        case when is_official then 'official' else 'merchant' end
      ) stored;
  end if;
end $$;

-- 3. Prevent duplicate E-Duka Official Store records at the database level
create unique index if not exists idx_shops_single_official
  on public.shops (is_official)
  where is_official = true;

-- 4. Keep merchant ownership and official_store integrity documented
comment on column public.shops.banner_path is 'Public storage path (eduka-products bucket) for store banner image.';
comment on column public.shops.email is 'Public store contact email address.';
comment on column public.shops.store_type is 'Derived store type: official (E-Duka owned, merchant_id IS NULL) or merchant.';
