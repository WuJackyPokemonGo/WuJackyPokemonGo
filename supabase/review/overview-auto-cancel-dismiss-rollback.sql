-- 回復 overview-auto-cancel-dismiss.sql（草稿，尚未執行）。拿掉「知道了」紀錄表和兩個後台動作。
-- 訂單、取消狀態、訂單管理都不動。可重跑；沒套用過就什麼都不改。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;
 a text:=$a$ if p_action='list' then$a$;
 b text:=$b$ -- overview-auto-cancel-dismiss：總覽按「知道了」才拿掉系統自動取消的單。
 if p_action='auto_cancel_dismissals' then
  return jsonb_build_object('ids',coalesce((select jsonb_agg(d.order_id order by d.dismissed_at) from private.admin_auto_cancel_dismissals d),'[]'::jsonb));
 end if;
 if p_action='dismiss_auto_cancel' then
  select * into ord from public.orders where id=(p_payload->>'id')::uuid;
  select * into s from public.app_settings where key='checkout_order:'||ord.id::text;
  if ord.id is null or s.key is null or not coalesce((s.value->>'auto_cancelled')::boolean,false) then raise check_violation using message='Not an auto-cancelled order';end if;
  insert into private.admin_auto_cancel_dismissals(order_id,dismissed_by) values(ord.id,auth.uid()) on conflict (order_id) do nothing;
  if found then insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_auto_cancel_dismissed','Owner dismissed the auto-cancelled order from the overview');end if;
  return jsonb_build_object('id',ord.id,'dismissed',true);
 end if;
 if p_action='list' then$b$;
begin
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position('overview-auto-cancel-dismiss' in src)>0 then
  if (length(src)-length(replace(src,b,'')))/length(b)<>1 then raise exception 'overview-auto-cancel-dismiss rollback: text not found in admin_checkout';end if;
  execute replace(src,b,a);
 end if;
end $patch$;
drop table if exists private.admin_auto_cancel_dismissals;
commit;
