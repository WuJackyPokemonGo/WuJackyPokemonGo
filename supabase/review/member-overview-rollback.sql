-- 回復 member-overview.sql（草稿，未執行）。只移除唯讀的總覽／動態函式與索引；沒有資料需要處理。
begin;
set local lock_timeout='5s';
drop function if exists public.owner_overview(text,jsonb);
drop function if exists private.owner_overview(text,jsonb);
drop index if exists public.audit_logs_entity_action_created;
commit;
