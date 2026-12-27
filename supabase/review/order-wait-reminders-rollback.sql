-- REVIEW ONLY：草稿，尚未在任何資料庫執行。退回 order-wait-reminders.sql。
-- 整份是一個交易；沒套用過、只套用一半、重複執行都不會出錯。
-- 只移除這支的排程和函式，並清掉它自己還沒送出的通知；已送出的紀錄、其他通知、訂單都不動。
-- store-maintenance 認得的文字可以留著，不需要一起退回。
begin;
set local lock_timeout='5s';
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.unschedule(jobid) from cron.job where jobname='wj-order-wait-reminders';
 end if;
end $$;
drop function if exists private.checkout_wait_reminders(timestamptz);
delete from private.notification_outbox where delivered_at is null and payload->>'type' in('checkout_report_waiting','checkout_delivery_waiting')
 and dedupe_key ~ '^(checkout_report_waiting|checkout_delivery_waiting):[0-9a-f-]{36}:[0-9]{8}$';
commit;
