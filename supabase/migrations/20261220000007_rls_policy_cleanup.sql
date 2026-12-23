-- E-Duka Migration 007: Drop superseded Migration 002 SELECT policies on products & shops
-- Migration 006 introduced stricter "products_select_public_or_scoped" and
-- "shops_select_public_or_scoped" policies (checking is_archived = false,
-- is_visible = true, and is_approved_merchant_member). Because Postgres ORs
-- permissive RLS policies, leaving the older Migration 002 policies in place
-- allowed authenticated customers to directly read archived products and hidden
-- shops from approved merchants via Supabase.

drop policy if exists "products_select_public_or_member" on public.products;
drop policy if exists "shops_select_public_or_member" on public.shops;
