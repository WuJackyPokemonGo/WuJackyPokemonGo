-- 回復 member-contacts.sql（草稿，未執行）。會刪除聯絡管道與核對紀錄；回復前請 Jacky 先匯出（只讀）：
--   select * from private.member_contacts;
-- private.owner_audit 的 member_contact_saved 紀錄保留（回復 member-numbers.sql 時才刪）。不影響會員編號（member-numbers.sql）、客戶備註、訂單。
begin;
drop function if exists public.owner_roster(text,jsonb);
drop function if exists private.owner_roster(text,jsonb);
drop index if exists public.app_settings_checkout_code;
drop table if exists private.member_contacts;
commit;
