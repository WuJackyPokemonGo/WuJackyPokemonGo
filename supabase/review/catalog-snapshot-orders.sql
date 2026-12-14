-- REVIEW, NOT APPLIED. Production patch (2026-12-12): checkout orders also count as catalogue changes.
-- Why: an unpaid self-checkout order holds stock, which changes the public stock figure and therefore the
-- catalogue fingerprint, but private.catalog_last_change() did not look at orders, so pg_cron never asked
-- GitHub to refresh data/catalog-snapshot.json. Until the hold ended every visitor downloaded the full catalogue
-- from Supabase (12/10 21:01–22:05 Taiwan time: ~230 full-catalogue requests during one pending order).
-- Same text as supabase/review/catalog-snapshot-dispatch.sql (canonical); re-runnable. Apply only with Jacky's consent.
-- Newest change to anything the public catalogue snapshot contains.
create or replace function private.catalog_last_change() returns timestamptz
language sql stable security definer set search_path='' as $$
 select greatest(
  (select max(updated_at) from public.products),
  (select max(updated_at) from public.inventory_balances),
  (select max(created_at) from public.inventory_movements),
  (select max(created_at) from public.product_images),
  (select max(greatest(created_at,updated_at)) from public.product_categories),
  (select max(created_at) from storage.objects where bucket_id='storefront-thumbnails'),
  (select updated_at from public.app_settings where key='background_catalog_overrides'),
  -- 自助結帳的訂單會先保留庫存，公開庫存＝在庫－保留量，所以下單、取消、回報付款、核對也會改變目錄指紋。
  -- 沒算進來時，快照會一直對不上，每位訪客都改向 Supabase 下載完整目錄（2026-12-10 晚上的流量高峰）。
  (select max(greatest(created_at,updated_at)) from public.orders),
  (select max(updated_at) from public.app_settings where key like 'checkout_order:%'))
$$;
revoke all on function private.catalog_last_change() from public,anon,authenticated;
