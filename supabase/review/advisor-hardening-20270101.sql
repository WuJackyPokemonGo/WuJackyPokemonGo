-- Supabase advisor 2027-01-01 草稿。尚未在測試或正式環境執行；需 Jacky 授權。不要直接對正式庫執行。
-- 這份只改兩件事：customer_accounts 的兩條 RLS 改成 (select auth.uid())，以及補上 advisor 點名、目前沒有索引的外鍵。
-- 不撤銷下列函式的權限，因為前台或每小時健康檢查本來就用公開金鑰呼叫：
--   public.backup_health()                         scripts/supabase-health.mjs，anon
--   public.storefront_snapshot_version()           snapshot-version.mjs，anon；結果快取 20 秒
--   public.track_store_event(...)                  analytics.mjs，anon；事件白名單、商品檢查、每日／每個工作階段／每分鐘上限
--   public.track_background_event(...)             analytics.mjs，anon；同上
-- 下列管理函式維持 authenticated 可呼叫，函式內已先檢查店主，一般會員會被拒絕：
--   public.admin_analytics_report(date,date)
--   public.admin_crm_import_suggestions(uuid,jsonb)
--   public.admin_crm_import_tasks(jsonb)
--   public.admin_crm_import_threads(uuid,jsonb)
-- pg_net 留在 public。maintenance、catalog snapshot、usage report 都呼叫 net.http_post，搬 schema 可能讓排程和 webhook 失敗。
-- 不刪任何「看起來沒用到」的索引。資料表不存在就跳過該索引，所以還沒套 CRM 或折扣的資料庫也可以跑。
-- 可重跑。退回：advisor-hardening-20270101-rollback.sql。
begin;
set local lock_timeout='5s';

drop policy if exists customer_accounts_own_read on public.customer_accounts;
create policy customer_accounts_own_read on public.customer_accounts
 for select to authenticated
 using (user_id=(select auth.uid()) or (select private.is_store_admin()));
drop policy if exists customer_accounts_own_update on public.customer_accounts;
create policy customer_accounts_own_update on public.customer_accounts
 for update to authenticated
 using (user_id=(select auth.uid()))
 with check (user_id=(select auth.uid()));

do $idx$
begin
 if to_regclass('private.discount_owner') is not null then
  create index if not exists discount_owner_user_idx on private.discount_owner(user_id);
 end if;
 if to_regclass('public.crm_cases') is not null then
  create index if not exists crm_cases_identity_idx on public.crm_cases(identity_id);
  create index if not exists crm_cases_batch_idx on public.crm_cases(batch_id);
 end if;
 if to_regclass('public.crm_deals') is not null then
  create index if not exists crm_deals_identity_idx on public.crm_deals(identity_id);
  create index if not exists crm_deals_batch_idx on public.crm_deals(batch_id);
 end if;
 if to_regclass('public.crm_followups') is not null then
  create index if not exists crm_followups_customer_idx on public.crm_followups(customer_id);
 end if;
 if to_regclass('public.crm_identities') is not null then
  create index if not exists crm_identities_last_batch_idx on public.crm_identities(last_batch);
 end if;
 if to_regclass('public.crm_inquiries') is not null then
  create index if not exists crm_inquiries_identity_idx on public.crm_inquiries(identity_id);
  create index if not exists crm_inquiries_batch_idx on public.crm_inquiries(batch_id);
 end if;
 if to_regclass('public.crm_stock_waits') is not null then
  create index if not exists crm_stock_waits_customer_idx on public.crm_stock_waits(customer_id);
 end if;
 if to_regclass('public.crm_tasks') is not null then
  create index if not exists crm_tasks_customer_idx on public.crm_tasks(customer_id);
 end if;
end
$idx$;
commit;
