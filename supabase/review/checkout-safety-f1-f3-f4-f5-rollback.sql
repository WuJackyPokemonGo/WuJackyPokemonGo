-- 回復 checkout-safety-f1-f3-f4-f5.sql（草稿，未執行）。順序：先把既有函式改回原句，再刪除新增函式。
-- 訂單 meta 裡的 timeout_excluded／timeout_exclusion_history 保留（舊函式不讀，不影響）；通知佇列已寫入的列保留，照常投遞或 30 天後清除。
-- 注意：回復後，已被排除計次的自動取消訂單會重新計入第 7 條 30 天次數。
begin;
do $rollback$
declare src text;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('private.checkout_timeout_count(' in src)>0 then
  if position($b1$  -- 第 7 條計次排除管理員確認準時付款者（checkout-safety F1）。
  if private.checkout_timeout_count(btrim(p_payload->>'email'),member)>=2$b1$ in src)=0 then raise exception 'rollback anchor 1 not found in self_checkout';end if;
  src:=replace(src,$b1$  -- 第 7 條計次排除管理員確認準時付款者（checkout-safety F1）。
  if private.checkout_timeout_count(btrim(p_payload->>'email'),member)>=2$b1$,
   $a1$  if (select count(*) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where coalesce((s.value->>'auto_cancelled')::boolean,false) and o.created_at>now()-interval '30 days'
   and (lower(s.value#>>'{contact,email}')=lower(btrim(p_payload->>'email')) or (member is not null and s.value->>'user_id'=member::text)))>=2$a1$);
  execute src;
 end if;
 -- 已套用 checkout-notify-isolation.sql 時，原本的內容在 checkout_expire_due_unsafe（外殼只負責錯誤保護），改那一個。
 src:=pg_get_functiondef(coalesce(to_regprocedure('private.checkout_expire_due_unsafe()'),'private.checkout_expire_due()'::regprocedure));
 if position('private.checkout_notify_cancelled(' in src)>0 then
  src:=replace(src,$b2$
  perform private.checkout_notify_cancelled(r.id);$b2$,'');
  src:=replace(src,$b3$
 perform private.checkout_followup_reminders();$b3$,'');
  if position('private.checkout_notify_cancelled(' in src)>0 or position('private.checkout_followup_reminders(' in src)>0 then raise exception 'rollback anchors 2/3 not found in checkout_expire_due';end if;
  execute src;
 end if;
end $rollback$;
drop function if exists public.admin_checkout_followup(text,jsonb);
drop function if exists private.admin_checkout_followup(text,jsonb);
drop function if exists private.checkout_followup_reminders();
drop function if exists private.checkout_notify_cancelled(uuid);
drop function if exists private.checkout_timeout_count(text,uuid);
commit;
