-- 回復 checkout-notify-isolation.sql（第 2 版草稿，未在正式或測試環境執行；本機 PGlite 已驗證）。
-- 逾時取消先拿掉「逐筆處理」的兩段，回到套用前的內容。
-- 做法：拆掉外殼，把 *_unsafe 改回原名，權限照外殼的抄回去。除了逾時取消，函式內容沒被改過，所以改回名稱就是原狀。
-- 第 2 版用 private.checkout_isolation_unwrap()；只套過第 1 版（#204）的資料庫沒有這個函式，改走下面第 1 版的做法。
-- private.checkout_failures 保留（只是錯誤紀錄，不影響任何功能）；確定不需要再手動 drop。
-- 可重跑：沒包過的會跳過。
begin;
set local lock_timeout='5s';
do $v2$
begin
 if to_regprocedure('private.checkout_isolation_unwrap()') is not null then perform private.checkout_isolation_unwrap();end if;
end $v2$;
-- 第 1 版的外殼（沒有第 2 版標記）：照第 1 版的回復方式。第 2 版已拆過的，這段都會跳過。
do $unwrap$
begin
 if to_regprocedure('private.checkout_expire_due_unsafe()') is not null then
  drop function if exists private.checkout_expire_due();
  alter function private.checkout_expire_due_unsafe() rename to checkout_expire_due;
  revoke all on function private.checkout_expire_due() from public,anon,authenticated;
  grant execute on function private.checkout_expire_due() to service_role;
 end if;
 if to_regprocedure('private.checkout_followup_reminders_unsafe()') is not null then
  drop function if exists private.checkout_followup_reminders();
  alter function private.checkout_followup_reminders_unsafe() rename to checkout_followup_reminders;
  revoke all on function private.checkout_followup_reminders() from public,anon,authenticated;
 end if;
 if to_regprocedure('private.checkout_notify_cancelled_unsafe(uuid)') is not null then
  drop function if exists private.checkout_notify_cancelled(uuid);
  alter function private.checkout_notify_cancelled_unsafe(uuid) rename to checkout_notify_cancelled;
  revoke all on function private.checkout_notify_cancelled(uuid) from public,anon,authenticated;
 end if;
 if to_regprocedure('private.checkout_8591_reminders_unsafe()') is not null then
  drop function if exists private.checkout_8591_reminders();
  alter function private.checkout_8591_reminders_unsafe() rename to checkout_8591_reminders;
  revoke all on function private.checkout_8591_reminders() from public,anon,authenticated;
 end if;
 if to_regprocedure('private.checkout_notify_unsafe(text,uuid)') is not null then
  drop function if exists private.checkout_notify(text,uuid);
  alter function private.checkout_notify_unsafe(text,uuid) rename to checkout_notify;
  revoke all on function private.checkout_notify(text,uuid) from public,anon,authenticated;
 end if;
end $unwrap$;
do $each$
begin
 if to_regprocedure('private.checkout_expire_each(boolean)') is not null then perform private.checkout_expire_each(false);end if;
end $each$;
drop function if exists private.checkout_expire_each(boolean);
drop function if exists private.checkout_expire_alert(integer);
drop function if exists private.checkout_overdue(jsonb);
drop function if exists private.checkout_isolation_wrap();
drop function if exists private.checkout_isolation_unwrap();
drop function if exists private.checkout_isolation_assert();
drop function if exists private.checkout_isolation_status();
drop function if exists private.checkout_isolation_make_wrapper(text,text,text,text,regprocedure);
drop function if exists private.checkout_isolation_make_wrapper(text,text,text,text);
drop function if exists private.checkout_isolation_lock(regprocedure);
drop function if exists private.checkout_isolation_copy_acl(regprocedure,regprocedure);
drop function if exists private.checkout_isolation_is_wrapper(regprocedure);
drop function if exists private.checkout_isolation_targets();
drop function if exists private.checkout_overdue_active();
drop function if exists private.checkout_record_failure(text,text,text,text,jsonb);
drop function if exists private.checkout_record_failure(text,text,text,text);
commit;
