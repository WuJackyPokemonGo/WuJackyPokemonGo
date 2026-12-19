-- 回復 checkout-notify-isolation.sql（草稿，未執行）。
-- 做法：刪掉外殼，把 *_unsafe 改回原名、恢復原本的權限。函式內容從頭到尾沒被改過，所以改回名稱就是原狀。
-- private.checkout_failures 保留（只是錯誤紀錄，不影響任何功能）；確定不需要再手動 drop。
-- 可重跑：沒包過的會跳過。
begin;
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
drop function if exists private.checkout_record_failure(text,text,text,text);
commit;
