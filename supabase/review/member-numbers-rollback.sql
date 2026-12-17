-- 回復 member-numbers.sql（草稿，未執行）。
-- 會刪除：會員編號、測試帳號標記、Jacky 本人登記、owner_members RPC。編號一旦刪除就無法用同樣號碼還原，
-- 所以回復前請先由 Jacky 匯出（只讀）：select user_id,private.member_code(member_no),retired_reason from private.member_numbers order by member_no;
-- 不影響：customer_accounts、訂單、admin_members、self_checkout、前台。audit_logs 的 member_marked_test 紀錄保留。
begin;
drop trigger if exists member_number_on_signup on public.customer_accounts;
drop function if exists public.owner_members(text,jsonb);
drop function if exists private.owner_members(text,jsonb);
drop function if exists private.mark_test_account(uuid,text,text,uuid);
drop function if exists private.member_numbers_backfill();
drop function if exists private.member_number_on_signup();
drop function if exists private.member_number_assign(uuid);
drop table if exists private.member_numbers;
drop function if exists private.member_numbers_guard();
drop function if exists private.member_code(bigint);
drop table if exists private.member_number_state;
drop sequence if exists private.member_no_seq;
drop function if exists private.member_kind(uuid);
drop table if exists private.internal_account_emails;
drop table if exists private.internal_accounts;
drop function if exists private.is_store_owner();
drop table if exists private.store_owner;
commit;
