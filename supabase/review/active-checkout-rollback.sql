-- 退回 active-checkout.sql（草稿，尚未執行）。只移除它自己加的東西；記錄本來就只有最近 5 分鐘，一起刪除。可重跑。
-- 退回後結帳頁收到「沒有這個功能」就不再回報，結帳不受影響；後台不顯示「正在結帳」。
begin;
set local lock_timeout='5s';
do $cron$begin
 if to_regclass('cron.job') is not null then
  execute $c$select cron.unschedule(jobid) from cron.job where jobname='wj-active-checkout-cleanup'$c$;
 end if;
end $cron$;
drop function if exists public.admin_active_checkout();
drop function if exists private.admin_active_checkout();
drop function if exists public.checkout_presence(text,uuid);
drop function if exists private.checkout_presence(text,uuid);
drop table if exists private.active_checkout;
commit;
