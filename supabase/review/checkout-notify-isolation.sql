-- 通知失敗不得卡住取消、下單、付款回報（第九階段 A 組 P0-1，2026-12-17 草稿；尚未在本機、測試或正式環境執行，需 Jacky 授權）。
--
-- 問題（第八階段 41 號文件 R1，這次核對後範圍比原本寫的大）：
--   private.checkout_expire_due() 在同一個交易裡「取消逾時訂單 → 寫紀錄 → 呼叫 checkout_8591_reminders()」。
--   提醒函式（以及 F 檔新增的 checkout_notify_cancelled、checkout_followup_reminders）沒有錯誤保護，
--   一旦寫通知佇列出錯，整筆回滾：逾時訂單取消不了、保留件數不釋放，每次排程都重試、每次都失敗。
--   而且 checkout_expire_due() 不只排程會呼叫，self_checkout 的「建立訂單」「我的訂單」「付款回報／取消」
--   和後台 admin_checkout 的「訂單列表」都會先呼叫它，所以同一個錯誤也會讓客人無法下單、無法回報付款、後台列表打不開。
--   另外 checkout_notify()（新訂單、付款回報通知）也沒有保護：通知出錯時，客人的下單或付款回報會整筆失敗。
--
-- 修法（最小變更，不改任何既有函式的內容）：
--   1. 新增 private.checkout_failures：同一類錯誤一列，記第一次、最後一次、次數、最後錯誤訊息（可追查，不洗版）。
--   2. 既有函式改名成 *_unsafe，原本的名稱換成一層外殼：呼叫 *_unsafe，出錯時只回滾這一層、寫 checkout_failures、不往外丟錯。
--      包的對象：checkout_notify、checkout_8591_reminders、checkout_expire_due，
--      以及 F 檔的 checkout_notify_cancelled、checkout_followup_reminders（存在才包）。
--   3. 呼叫端（self_checkout、admin_checkout、pg_cron）都是用名稱呼叫，不用改。
--   因為不複製函式內容，正式庫的函式內容即使和 repo 有差異，也會原樣保留（只是改名）。
--
-- 防重複：
--   取消：checkout_expire_due 只挑 status 還在 pending_review／awaiting_payment、active=true 的訂單，
--         並 for update skip locked，取消後 active=false，下一輪不會再挑到。這段不變。
--   釋放：庫存保留是即時算的（checkout_held 看訂單狀態），不是加減庫存數字，所以不會重複加回。
--   通知：通知佇列 dedupe_key 唯一（on conflict do nothing），這段不變；外殼只多一層錯誤保護。
--   錯誤紀錄：checkout_failures 以 key 合併，重試一千次也只有一列。
--
-- 代價：通知出錯時那一則通知不會送出（錯誤留在 checkout_failures），要靠每日檢查或後台查看發現。
--   checkout_expire_due 整輪出錯時，該輪不取消任何訂單（和現在一樣），但不再連帶讓客人下單失敗；錯誤會留紀錄。
--
-- 套用順序：可在 F 檔（checkout-safety-f1-f3-f4-f5.sql）之前或之後套用；
--   如果之後才套用 F 檔，F 檔會用 create or replace 蓋掉 F 的兩個外殼，請再跑一次本檔（可重跑，已包過的會跳過）。
-- 回復：checkout-notify-isolation-rollback.sql。
begin;

create table if not exists private.checkout_failures(
 key text primary key,              -- 例如 checkout_notify:checkout_order:<訂單 id>、checkout_expire_due
 fn text not null,                  -- 出錯的函式
 first_at timestamptz not null default now(),
 last_at timestamptz not null default now(),
 count integer not null default 1,
 last_error text not null,          -- sqlstate＋訊息，最多 500 字；不寫 payload、Email、截圖
 resolved_at timestamptz            -- 預留給後台標記已處理
);
revoke all on table private.checkout_failures from public,anon,authenticated;

create or replace function private.checkout_record_failure(p_key text,p_fn text,p_state text,p_message text) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into private.checkout_failures as f(key,fn,last_error) values(left(p_key,200),p_fn,left(coalesce(p_state,'')||' '||coalesce(p_message,''),500))
 on conflict(key) do update set last_at=now(),count=f.count+1,last_error=excluded.last_error,resolved_at=null;
exception when others then
 -- 連錯誤紀錄都寫不進去時，只留資料庫警告，絕不往外丟錯。
 raise warning 'checkout_record_failure failed for %: % %',p_key,sqlstate,sqlerrm;
end $$;
revoke all on function private.checkout_record_failure(text,text,text,text) from public,anon,authenticated;

-- 改名＋外殼。已經包過（*_unsafe 存在）就跳過，可重跑。
do $wrap$
begin
 -- 1. checkout_notify(type, order)：新訂單、付款回報通知。
 if to_regprocedure('private.checkout_notify_unsafe(text,uuid)') is null then
  if to_regprocedure('private.checkout_notify(text,uuid)') is null then raise exception 'checkout-notify-isolation: private.checkout_notify(text,uuid) not found';end if;
  alter function private.checkout_notify(text,uuid) rename to checkout_notify_unsafe;
  revoke all on function private.checkout_notify_unsafe(text,uuid) from public,anon,authenticated;
  execute $f$create function private.checkout_notify(p_type text,p_order uuid) returns void language plpgsql security definer set search_path='' as $b$
begin
 -- checkout-notify-isolation：通知出錯只記錄，不讓下單或付款回報失敗。
 perform private.checkout_notify_unsafe(p_type,p_order);
exception when others then
 perform private.checkout_record_failure('checkout_notify:'||coalesce(p_type,'')||':'||coalesce(p_order::text,''),'checkout_notify',sqlstate,sqlerrm);
end $b$$f$;
  revoke all on function private.checkout_notify(text,uuid) from public,anon,authenticated;
 end if;

 -- 2. checkout_8591_reminders()：8591 待開賣場、海外待聯繫提醒。
 if to_regprocedure('private.checkout_8591_reminders_unsafe()') is null then
  if to_regprocedure('private.checkout_8591_reminders()') is null then raise exception 'checkout-notify-isolation: private.checkout_8591_reminders() not found';end if;
  alter function private.checkout_8591_reminders() rename to checkout_8591_reminders_unsafe;
  revoke all on function private.checkout_8591_reminders_unsafe() from public,anon,authenticated;
  execute $f$create function private.checkout_8591_reminders() returns integer language plpgsql security definer set search_path='' as $b$
begin
 -- checkout-notify-isolation：提醒出錯只記錄，不讓逾時取消回滾。
 return private.checkout_8591_reminders_unsafe();
exception when others then
 perform private.checkout_record_failure('checkout_8591_reminders','checkout_8591_reminders',sqlstate,sqlerrm);
 return 0;
end $b$$f$;
  revoke all on function private.checkout_8591_reminders() from public,anon,authenticated;
 end if;

 -- 3. F 檔的兩個函式：存在才包（F 檔未套用時跳過）。
 if to_regprocedure('private.checkout_notify_cancelled(uuid)') is not null and to_regprocedure('private.checkout_notify_cancelled_unsafe(uuid)') is null then
  alter function private.checkout_notify_cancelled(uuid) rename to checkout_notify_cancelled_unsafe;
  revoke all on function private.checkout_notify_cancelled_unsafe(uuid) from public,anon,authenticated;
  execute $f$create function private.checkout_notify_cancelled(p_order uuid) returns void language plpgsql security definer set search_path='' as $b$
begin
 -- checkout-notify-isolation：取消通知出錯只記錄，取消照常完成、庫存照常釋放。
 perform private.checkout_notify_cancelled_unsafe(p_order);
exception when others then
 perform private.checkout_record_failure('checkout_notify_cancelled:'||coalesce(p_order::text,''),'checkout_notify_cancelled',sqlstate,sqlerrm);
end $b$$f$;
  revoke all on function private.checkout_notify_cancelled(uuid) from public,anon,authenticated;
 end if;
 if to_regprocedure('private.checkout_followup_reminders()') is not null and to_regprocedure('private.checkout_followup_reminders_unsafe()') is null then
  alter function private.checkout_followup_reminders() rename to checkout_followup_reminders_unsafe;
  revoke all on function private.checkout_followup_reminders_unsafe() from public,anon,authenticated;
  execute $f$create function private.checkout_followup_reminders() returns integer language plpgsql security definer set search_path='' as $b$
begin
 -- checkout-notify-isolation：提醒出錯只記錄，不讓逾時取消回滾。
 return private.checkout_followup_reminders_unsafe();
exception when others then
 perform private.checkout_record_failure('checkout_followup_reminders','checkout_followup_reminders',sqlstate,sqlerrm);
 return 0;
end $b$$f$;
  revoke all on function private.checkout_followup_reminders() from public,anon,authenticated;
 end if;

 -- 4. checkout_expire_due()：最外層保護。客人下單、回報付款、後台列表都會先呼叫它；
 --    這裡出錯時，該輪不取消（和現在一樣），但不再讓客人或後台的動作跟著失敗。
 if to_regprocedure('private.checkout_expire_due_unsafe()') is null then
  if to_regprocedure('private.checkout_expire_due()') is null then raise exception 'checkout-notify-isolation: private.checkout_expire_due() not found';end if;
  alter function private.checkout_expire_due() rename to checkout_expire_due_unsafe;
  revoke all on function private.checkout_expire_due_unsafe() from public,anon,authenticated,service_role;
  execute $f$create function private.checkout_expire_due() returns integer language plpgsql security definer set search_path='' as $b$
begin
 -- checkout-notify-isolation：整輪出錯只記錄，回傳 0。
 return private.checkout_expire_due_unsafe();
exception when others then
 perform private.checkout_record_failure('checkout_expire_due','checkout_expire_due',sqlstate,sqlerrm);
 return 0;
end $b$$f$;
  revoke all on function private.checkout_expire_due() from public,anon,authenticated;
  grant execute on function private.checkout_expire_due() to service_role;
 end if;
end $wrap$;

commit;
