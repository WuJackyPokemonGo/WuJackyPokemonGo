-- 會員消費統計（Jacky 12/10：客人名單只看站內會員）。admin_members('list') 每位會員多回
-- paid_orders、paid_total、last_paid_at（已收款以上；金額＝小計＋調整－退款，同客人名單）。
-- 只改函式、不動資料；已套用就跳過。canonical：self-checkout.sql。
do $patch$
declare src text;
 a text:=$a$   'orders',(select count(*) from public.app_settings s where s.key like 'checkout_order:%' and s.value->>'user_id'=a.user_id::text)) order by a.created_at desc),'[]')
  into r from public.customer_accounts a
$a$;
 b text:=$b$   'orders',(select count(*) from public.app_settings s where s.key like 'checkout_order:%' and s.value->>'user_id'=a.user_id::text),
   'paid_orders',coalesce(st.n,0),'paid_total',coalesce(st.total,0),'last_paid_at',st.last_at) order by a.created_at desc),'[]')
  into r from public.customer_accounts a
  -- 會員消費統計（member-stats.sql，Jacky 12/10）：已收款以上才算，金額＝小計＋調整－退款（同客人名單）。
  left join lateral (select count(*) n,sum(greatest(0,o.public_subtotal_twd+coalesce(o.private_adjustments_twd,0)-coalesce(o.refund_amount_twd,0))) total,max(o.created_at) last_at
   from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
   where s.value->>'user_id'=a.user_id::text and o.status in('paid_awaiting_purchase','ordered_from_supplier','arrived_for_check','completed')) st on true
$b$;
begin
 src:=pg_get_functiondef('private.admin_members(text,jsonb)'::regprocedure);
 if position('paid_total' in src)=0 then
  if position(a in src)=0 then raise exception 'admin_members anchors not found';end if;
  execute replace(src,a,b);
 end if;
end $patch$;
