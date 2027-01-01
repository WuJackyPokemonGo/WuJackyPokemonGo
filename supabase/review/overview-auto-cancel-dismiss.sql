-- 總覽留下系統自動取消的訂單，店主按「知道了」才拿掉（草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 問題：今日總覽的 todayQueue 不列 auto_cancelled，逾時取消的單會直接從總覽消失，店主可能沒看到。
-- 做法：
--   新增 private.admin_auto_cancel_dismissals，只記店主按過「知道了」的訂單。訂單本身仍是已取消，訂單管理照常看得到。
--   admin_checkout 新增兩個動作，都要店主登入：
--     auto_cancel_dismissals：回傳已按過的訂單 id。
--     dismiss_auto_cancel：只接受系統自動取消的單，重複按也沒關係。
--   不改取消規則、不改金額、不改客人看得到的資料。
-- 順序：接在現有草稿之後。可重跑。退回：overview-auto-cancel-dismiss-rollback.sql。
begin;
set local lock_timeout='5s';
create table if not exists private.admin_auto_cancel_dismissals(
 order_id uuid primary key references public.orders(id) on delete cascade,
 dismissed_at timestamptz not null default now(),
 dismissed_by uuid);
revoke all on table private.admin_auto_cancel_dismissals from public,anon,authenticated;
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
 if position('overview-auto-cancel-dismiss' in src)=0 then
  if (length(src)-length(replace(src,a,'')))/length(a)<>1 then raise exception 'overview-auto-cancel-dismiss: list anchor not found in admin_checkout';end if;
  src:=replace(src,a,b);
  execute src;
 end if;
end $patch$;
commit;
