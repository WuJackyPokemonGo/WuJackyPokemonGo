-- 回復 advisor-hardening-20270101.sql。把 customer_accounts 的兩條 RLS 改回原本寫法，並刪掉這次新增的索引。
-- 不改函式權限，因為套用檔也沒改。資料表或索引不存在就跳過。可重跑。
begin;
set local lock_timeout='5s';

drop policy if exists customer_accounts_own_read on public.customer_accounts;
create policy customer_accounts_own_read on public.customer_accounts for select to authenticated using (user_id=auth.uid() or private.is_store_admin());
drop policy if exists customer_accounts_own_update on public.customer_accounts;
create policy customer_accounts_own_update on public.customer_accounts for update to authenticated using (user_id=auth.uid()) with check (user_id=auth.uid());

drop index if exists private.discount_owner_user_idx;
drop index if exists public.crm_cases_identity_idx;
drop index if exists public.crm_cases_batch_idx;
drop index if exists public.crm_deals_identity_idx;
drop index if exists public.crm_deals_batch_idx;
drop index if exists public.crm_followups_customer_idx;
drop index if exists public.crm_identities_last_batch_idx;
drop index if exists public.crm_inquiries_identity_idx;
drop index if exists public.crm_inquiries_batch_idx;
drop index if exists public.crm_stock_waits_customer_idx;
drop index if exists public.crm_tasks_customer_idx;
commit;
