-- =============================================================================
-- Migration 009: Merchant-Owned Dynamic Payment Routing
-- Adds separate Mobile Money payment fields to public.shops (distinct from
-- shops.phone hotline) and immutable payment_snapshot jsonb to public.payments.
-- Idempotent & backwards-compatible. Does not alter or delete existing records.
-- =============================================================================

-- 1. Separate payment destination fields on public.shops (NEVER use shops.phone)
alter table public.shops
  add column if not exists mtn_momo_phone text,
  add column if not exists mtn_momo_code text,
  add column if not exists airtel_money_phone text,
  add column if not exists airtel_money_code text;

comment on column public.shops.phone is 'Shop Hotline / Contact Phone ONLY. Never used as a payment number.';
comment on column public.shops.mtn_momo_phone is 'MTN MoMo payment phone number owned by this shop/store.';
comment on column public.shops.mtn_momo_code is 'MTN MoMo merchant/payment code owned by this shop/store.';
comment on column public.shops.airtel_money_phone is 'Airtel Money payment phone number owned by this shop/store.';
comment on column public.shops.airtel_money_code is 'Airtel Money merchant/payment code owned by this shop/store.';

-- 2. Immutable payment instructions snapshot on public.payments
-- Captures seller identity + payment destination at checkout so future edits
-- to shop settings never alter existing orders or payment records.
alter table public.payments
  add column if not exists payment_snapshot jsonb;

comment on column public.payments.payment_snapshot is 'Immutable snapshot of seller identity and payment destination captured at checkout.';

-- 3. Explicit seller ownership index for auditing
create index if not exists idx_payments_merchant_status on public.payments(merchant_id, status);
