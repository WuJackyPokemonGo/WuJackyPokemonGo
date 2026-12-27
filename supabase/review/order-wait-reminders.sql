-- REVIEW ONLY：草稿，尚未在任何資料庫執行。先在測試專案驗收，店主同意後才套用正式庫。
-- 補兩種 Discord 提醒：付款回報太久沒核對、已收款太久沒交付。
-- 8591 待開賣場、海外待聯繫已經有每 12 小時一次的提醒（private.checkout_8591_reminders），這裡不重做。
--
-- 規則
--  付款回報超過 3 小時沒核對、已收款超過 12 小時沒交付才提醒；每張訂單每種提醒一天最多一則。
--  台灣時間 22:00 到隔天 10:00 不送，早上 10 點後第一次檢查再補。
--  內容只有公開訂單編號和已等小時數；沒有客人名稱、LINE、Email、金額、帳號或截圖。
--  沿用「自助下單 Discord 通知」開關，關掉就不送。
--
-- 套用順序：先部署 store-maintenance，讓它認得兩種新訊息（文字見 order-wait-reminders-worker.mjs），再執行這個檔案。
-- 反過來做，新提醒會被當成不明類型，送出「系統提醒」。
-- 整份是一個交易：中途失敗就完全不套用。可以重跑。
-- 退回：執行 order-wait-reminders-rollback.sql（不影響訂單和其他通知，可以重跑）。
begin;
set local lock_timeout='5s';
create or replace function private.checkout_wait_reminders(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer:=0;tw timestamp:=p_now at time zone 'Asia/Taipei';
begin
 if extract(hour from tw)<10 or extract(hour from tw)>=22 then return 0;end if;
 if not coalesce((select (value->>'discord_notify')::boolean from public.app_settings where key='self_checkout'),false) then return 0;end if;
 with waiting as(
  select o.id,o.public_code,'checkout_report_waiting' kind,(s.value->>'reported_at')::timestamptz since,interval '3 hours' lim
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and s.value ? 'payment_report'
   and coalesce((s.value->>'active')::boolean,false)
  union all
  -- 收款時間：一鍵確認收款會記在 settlement.at；手動記錄收款的舊單用 received_at。
  select o.id,o.public_code,'checkout_delivery_waiting',coalesce((s.value#>>'{settlement,at}')::timestamptz,o.received_at,o.updated_at),interval '12 hours'
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where o.status='arrived_for_check'
 )
 insert into private.notification_outbox(dedupe_key,payload)
 select w.kind||':'||w.id::text||':'||to_char(tw,'YYYYMMDD'),
  jsonb_build_object('type',w.kind,'code',w.public_code,'hours',floor(extract(epoch from p_now-w.since)/3600)::int)
 from waiting w where w.since<=p_now-w.lim
 on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count;return n;
end $$;
revoke all on function private.checkout_wait_reminders(timestamptz) from public,anon,authenticated;
-- 每 30 分鐘檢查一次。只讀還沒結束的訂單；沒有要提醒的就不寫任何資料。
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.schedule('wj-order-wait-reminders','*/30 * * * *','select private.checkout_wait_reminders()');
 end if;
end $$;
-- 提交前確認：函式只有資料庫自己能執行；有排程功能時，剛好一個排程。不符就整份不套用。
do $$ declare n integer;begin
 if has_function_privilege('anon','private.checkout_wait_reminders(timestamptz)','execute') or has_function_privilege('authenticated','private.checkout_wait_reminders(timestamptz)','execute') then raise exception 'order-wait-reminders: unexpected execute permission';end if;
 if exists(select 1 from pg_extension where extname='pg_cron') then
  select count(*) into n from cron.job where jobname='wj-order-wait-reminders';
  if n<>1 then raise exception 'order-wait-reminders: expected one schedule, found %',n;end if;
 end if;
end $$;
commit;
