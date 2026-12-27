-- 回復 checkout-safety-f1-f3-f4-f5.sql（草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 做法：把 3 處錨點替換換回原文，再移除本檔新增的函式。既有函式的內容和執行權限回到套用前。
-- 不刪資料：訂單上的 timeout_excluded、timeout_exclusion_history、稽核紀錄、通知佇列都保留。
--   注意：回復後 30 天計次不再看 timeout_excluded，之前排除過的買家會重新被計入。回復前先查有哪些：
--   select key,value->'timeout_excluded' from public.app_settings where key like 'checkout_order:%' and value ? 'timeout_excluded';
-- 順序：先執行本檔；佇列裡剩下的通知送完之後，才退回舊的 store-maintenance。
-- 有沒有套用 checkout-notify-isolation.sql 都可以執行：有就先拆外殼，改完再包回並檢查。可重跑；沒套用過就什麼都不改。
-- 找不到要換回的文字就中止，整份不套用。
begin;
set local lock_timeout='5s';
do $iso$ begin if to_regprocedure('private.checkout_isolation_unwrap()') is not null then perform private.checkout_isolation_unwrap();end if;end $iso$;
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('private.checkout_timeout_count(' in src)>0 then
  if position($b1$  -- 第 7 條計次排除管理員確認準時付款者（checkout-safety F1）。
  if private.checkout_timeout_count(btrim(p_payload->>'email'),member)>=2$b1$ in src)=0 then raise exception 'checkout-safety rollback: text 1 not found in self_checkout';end if;
  src:=replace(src,$b1$  -- 第 7 條計次排除管理員確認準時付款者（checkout-safety F1）。
  if private.checkout_timeout_count(btrim(p_payload->>'email'),member)>=2$b1$,
  $a1$  if (select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where coalesce((s.value->>'auto_cancelled')::boolean,false) and o.created_at>now()-interval '30 days'
   and (lower(s.value#>>'{contact,email}')=lower(btrim(p_payload->>'email')) or (member is not null and s.value->>'user_id'=member::text)))>=2$a1$);
  execute src;
 end if;
 src:=pg_get_functiondef('private.checkout_expire_due()'::regprocedure);
 if position('private.checkout_notify_cancelled(' in src)>0 or position('private.checkout_followup_reminders(' in src)>0 then
  if position($b2$
  perform private.checkout_notify_cancelled(r.id);$b2$ in src)=0 then raise exception 'checkout-safety rollback: text 2 not found in checkout_expire_due';end if;
  if position($b3$
 perform private.checkout_followup_reminders();$b3$ in src)=0 then raise exception 'checkout-safety rollback: text 3 not found in checkout_expire_due';end if;
  src:=replace(src,$b2$
  perform private.checkout_notify_cancelled(r.id);$b2$,'');
  src:=replace(src,$b3$
 perform private.checkout_followup_reminders();$b3$,'');
  execute src;
 end if;
end $patch$;
drop function if exists public.admin_checkout_followup(text,jsonb);
drop function if exists private.admin_checkout_followup(text,jsonb);
drop function if exists private.checkout_notify_cancelled(uuid);
drop function if exists private.checkout_followup_reminders();
drop function if exists private.checkout_timeout_count(text,uuid);
do $iso$ begin if to_regprocedure('private.checkout_isolation_wrap()') is not null then perform private.checkout_isolation_wrap();perform private.checkout_isolation_assert();end if;end $iso$;
commit;
