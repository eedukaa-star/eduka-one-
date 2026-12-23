-- E-Duka Phase 2A — Non-Destructive RLS Verification Checklist
-- Run manually in Supabase SQL Editor AFTER applying migrations 001 and 002.
-- Always wrapped in BEGIN ... ROLLBACK so no test records remain in the database.

begin;

-- 1. Confirm all 20 tables exist and have RLS enabled.
select
  t.table_name,
  c.relrowsecurity as rls_enabled
from information_schema.tables t
join pg_class c
  on c.relname = t.table_name
join pg_namespace n
  on n.oid = c.relnamespace
  and n.nspname = t.table_schema
where t.table_schema = 'public'
  and t.table_name in (
    'profiles',
    'user_roles',
    'merchants',
    'merchant_staff',
    'shops',
    'product_categories',
    'products',
    'product_images',
    'customers',
    'carts',
    'cart_items',
    'orders',
    'order_items',
    'payments',
    'deliveries',
    'delivery_drivers',
    'rider_locations',
    'customer_debts',
    'notifications',
    'admin_activity_logs'
  )
order by t.table_name;

-- 2. Inspect policies count per table.
select
  tablename,
  count(*) as policy_count
from pg_policies
where schemaname = 'public'
group by tablename
order by tablename;

-- 3. Manual role-impersonation checks (replace <USER_UUID> with real test auth.users IDs):
-- set local role authenticated;
-- set local request.jwt.claims = '{"sub": "<CUSTOMER_UUID>", "role": "authenticated"}';
--   -- Should FAIL (0 rows / RLS violation):
--   -- insert into public.user_roles (user_id, role) values ('<CUSTOMER_UUID>', 'super_admin');
--   -- select * from public.admin_activity_logs;
--   -- update public.payments set status = 'paid' where user_id = '<CUSTOMER_UUID>';
--
-- set local request.jwt.claims = '{"sub": "<MERCHANT_A_UUID>", "role": "authenticated"}';
--   -- Should return ONLY Merchant A's products, orders, customer_debts, and staff.
--
-- set local request.jwt.claims = '{"sub": "<RIDER_UUID>", "role": "authenticated"}';
--   -- Should return ONLY deliveries assigned to this rider's delivery_drivers.id.

rollback;
