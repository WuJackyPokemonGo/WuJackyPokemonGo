-- 回復 member-contacts.sql（草稿，未執行）。會刪除聯絡管道與核對紀錄；回復前請 Jacky 先匯出（只讀）：
--   select * from private.member_contacts;
-- private.owner_audit 的 member_contact_saved 紀錄保留（回復 member-numbers.sql 時才刪）。不影響會員編號（member-numbers.sql）、客戶備註、訂單。
begin;
-- 會鎖到會員相關資料表。等不到鎖就整份退回，不讓會員註冊、改資料一起等；請在人少的時候執行，逾時就稍後再試。
set local lock_timeout='5s';
drop function if exists public.owner_roster(text,jsonb);
drop function if exists private.owner_roster(text,jsonb);
drop table if exists private.member_contacts;
commit;
