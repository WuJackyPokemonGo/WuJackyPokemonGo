-- 回復 member-numbers.sql（A／T／M 版，草稿，未執行）。
-- 順序：先回復 member-overview.sql、member-contacts.sql（它們用到 member_kind、is_store_owner），最後才跑本檔。
-- 會刪除：三軌編號、內部身分分類、測試 Email 登記、Jacky 本人登記、owner_members RPC。
-- 編號與 private.owner_audit（Jacky 專用操作紀錄）一旦刪除就無法還原，所以回復前請先由 Jacky 匯出（只讀）：
--   select * from private.owner_audit order by id;
--   select user_id,private.member_code(prefix,member_no),retired_reason from private.member_numbers order by prefix,member_no;
-- 不影響：customer_accounts、admin_profiles（管理權限）、訂單、admin_members、self_checkout、前台。第九階段起本功能不寫 audit_logs（改寫 private.owner_audit，會一起刪除）。
begin;
-- 會鎖到會員相關資料表。等不到鎖就整份退回，不讓會員註冊、改資料一起等；請在人少的時候執行，逾時就稍後再試。
set local lock_timeout='5s';
drop trigger if exists member_number_on_signup on public.customer_accounts;
drop trigger if exists member_identity_on_admin on public.admin_profiles;
drop function if exists public.owner_members(text,jsonb);
drop function if exists private.owner_members(text,jsonb);
drop function if exists private.set_member_kind(uuid,text,text,uuid);
drop function if exists private.mark_test_account(uuid,text,text,uuid);
drop function if exists private.member_numbers_backfill();
drop function if exists private.member_identity_on_admin();
drop function if exists private.member_number_on_signup();
drop function if exists private.member_number_assign(uuid);
drop function if exists private.member_number_eligible(uuid,text);
drop table if exists private.member_numbers;
drop function if exists private.member_numbers_guard();
drop function if exists private.member_code(text,bigint);
drop table if exists private.member_number_state;
drop sequence if exists private.member_no_seq_a;
drop sequence if exists private.member_no_seq_t;
drop sequence if exists private.member_no_seq_m;
drop function if exists private.member_prefix(text);
drop function if exists private.member_kind(uuid);
drop table if exists private.internal_account_emails;
drop table if exists private.member_identity;
drop table if exists private.owner_audit;
drop function if exists private.is_store_owner();
drop table if exists private.store_owner;
commit;
