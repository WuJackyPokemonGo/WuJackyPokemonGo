-- 海外幣種直接送單＋確認收款可填實收金額（Jacky 12/07）。正式套用：migration overseas_orders_20261207。canonical 在 supabase/review/self-checkout.sql。
-- 1) 港幣（Alipay 香港／PayMe／FPS）、人民幣（支付寶／微信）、令吉（TNG）、美元（PayPal／Wise／Binance）：後台設定 payment_methods.overseas.enabled=true 後可直接送單。
--    比照 8591：送單後保留庫存、不自動取消；Jacky 12 小時內聯繫客人報價後按「已聯繫」（admin_checkout 'contacted'），開始保留 24 小時，逾時未付款自動取消。
--    客人不用回報付款（self_checkout 'report' 擋下），由 Jacky 確認收款。超過 12 小時未聯繫，Discord 每 12 小時提醒一次。
-- 2) 確認收款（所有付款方式）可帶實收金額 received（預設＝訂單總額）。少收的差額：
--    'fee'＝手續費（記到 orders.fee_twd，收款紀錄照記總額）；'discount'＝折讓（記到 orders.private_adjustments_twd，收款紀錄記實收）。
--    兩種都不會留下尚待收款。算式（例 350-5）與差額寫進收款備註，並存在訂單 settlement 給後台標籤用（客人查詢看不到）。
-- 可重跑：每段用標記判斷是否已套用。
create or replace function private.checkout_overseas_methods() returns text[] language sql immutable set search_path='' as $$
 select array['alipay_hk','payme','fps','alipay_cn','wechat','tng','paypal','wise','binance']::text[];
$$;
revoke all on function private.checkout_overseas_methods() from public,anon,authenticated;
create or replace function private.checkout_is_overseas(p_method text) returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_method=any(private.checkout_overseas_methods()),false);
$$;
revoke all on function private.checkout_is_overseas(text) from public,anon,authenticated;
do $patch$
declare src text;
 m1 text:=$g$],null);$g$;
 s1 text:=$g$when p_payload->>'payment_method'='p8591' then 'infinity'::timestamptz$g$;
 s2 text:=$g$   'p8591',case when p_payload->>'payment_method'='p8591' then jsonb_build_object('member'$g$;
 s3 text:=$g$no report needed';end if;$g$;
 n1 text:=$g$end loop;return n;$g$;
 p1 text:=$g$'payment_method',s.value->>'payment_method','payment',s.value->'payment',$g$;
 g1 text:=$g$is distinct from (old.public_subtotal_twd,old.private_adjustments_twd,$g$;
 a0 text:=$g$declare cfg jsonb;s public.app_settings;ord public.orders;i record;cost numeric;$g$;
 a1 text:=$g$    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and meta->>'payment_method'='p8591' and meta#>>'{p8591,opened_at}' is null then 'awaiting_store'$g$;
 a2 text:=$g$'counts',jsonb_build_object($g$;
 a3 text:=$g$'checks',private.checkout_payment_checks(t.id))$g$;
 a4 text:=$g$'checks',private.checkout_payment_checks(ord.id));end if;$g$;
 a5 text:=$g$ if p_action='open_store' then$g$;
 a6 text:=$g$   insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason)
   values(ord.id,'receipt',ord.public_subtotal_twd,clock_timestamp(),left(concat_ws(' ','自助下單',ord.public_code,s.value->>'payment_method',nullif(s.value#>>'{payment_report,last_five}','')),500),'後台一鍵確認收款（訂單全額）');$g$;
 a7 text:=$g$ord.received_amount_twd<>ord.public_subtotal_twd$g$;
begin
 -- 可選的付款方式：後台開了海外付款，就加上 9 種海外方式。
 src:=pg_get_functiondef('private.checkout_methods(jsonb)'::regprocedure);
 if position('overseas' in src)=0 then
  if (length(src)-length(replace(src,m1,'')))/length(m1)<>1 then raise exception 'checkout_methods anchor not found';end if;
  src:=replace(src,m1,$a$],null)||case when coalesce(p_cfg#>>'{payment_methods,overseas,enabled}','')='true' then private.checkout_overseas_methods() else '{}'::text[] end;$a$);
  execute src;
 end if;
 -- 下單：海外單保留到按「已聯繫」為止；不能回報付款。
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('checkout_is_overseas' in src)=0 then
  if position(s1 in src)=0 or position(s2 in src)=0 or position(s3 in src)=0 then raise exception 'self_checkout anchor not found';end if;
  src:=replace(src,s1,$a$when p_payload->>'payment_method'='p8591' or private.checkout_is_overseas(p_payload->>'payment_method') then 'infinity'::timestamptz$a$);
  src:=replace(src,s2,$a$   'overseas',case when private.checkout_is_overseas(p_payload->>'payment_method') then jsonb_build_object('contacted_at',null,'contact_until',null) end,
$a$||s2);
  src:=replace(src,s3,s3||$a$
  if private.checkout_is_overseas(meta->>'payment_method') then raise sqlstate 'PT434' using message='Overseas orders are confirmed by the seller; no report needed';end if;$a$);
  execute src;
 end if;
 -- 未聯繫的海外單：12 小時後提醒，之後每 12 小時最多一次（不自動取消）。
 src:=pg_get_functiondef('private.checkout_8591_reminders()'::regprocedure);
 if position('checkout_contact_waiting' in src)=0 then
  if position(n1 in src)=0 then raise exception 'checkout_8591_reminders anchor not found';end if;
  src:=replace(src,n1,$a$end loop;
 for r in select o.id,o.public_code,s.value#>>'{contact,line_name}' line_name,s.value->>'payment_method' method,floor(extract(epoch from now()-o.created_at)/3600)::int hours
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
  where private.checkout_is_overseas(s.value->>'payment_method') and s.value#>>'{overseas,contacted_at}' is null and coalesce((s.value->>'active')::boolean,false)
  and o.status in('pending_review','awaiting_payment') and o.received_amount_twd=0 and o.created_at<=now()-interval '12 hours' loop
  insert into private.notification_outbox(dedupe_key,payload) values('checkout_contact_waiting:'||r.id::text||':'||(r.hours/12)::text,
   jsonb_build_object('type','checkout_contact_waiting','code',r.public_code,'line_name',r.line_name,'method',r.method,'hours',r.hours)) on conflict(dedupe_key) do nothing;
  if found then n:=n+1;end if;
 end loop;return n;$a$);
  execute src;
 end if;
 -- 訂單快照：海外單帶聯繫期限（下單後 12 小時）與已聯繫時間。
 src:=pg_get_functiondef('private.checkout_snapshot(uuid)'::regprocedure);
 if position('overseas' in src)=0 then
  if position(p1 in src)=0 then raise exception 'checkout_snapshot anchor not found';end if;
  src:=replace(src,p1,p1||$a$
 'overseas',case when private.checkout_is_overseas(s.value->>'payment_method') then coalesce(s.value->'overseas','{}'::jsonb)||jsonb_build_object('due_at',o.created_at+interval '12 hours') end,$a$);
  execute src;
 end if;
 -- 自助單金額不可改，唯一例外：確認收款時把差額記成折讓（只能減少、不超過總額）。
 src:=pg_get_functiondef('private.checkout_order_guard()'::regprocedure);
 if position('wj.checkout_settle' in src)=0 then
  if position(g1 in src)=0 then raise exception 'checkout_order_guard anchor not found';end if;
  src:=replace(src,g1,$a$is distinct from (old.public_subtotal_twd,case when coalesce(current_setting('wj.checkout_settle',true),'')='on' and new.private_adjustments_twd between -old.public_subtotal_twd and 0 then new.private_adjustments_twd else old.private_adjustments_twd end,$a$);
  execute src;
 end if;
 -- 後台：已聯繫、實收金額、列表狀態與標籤資料。
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position('checkout_is_overseas' in src)=0 then
  if position(a0 in src)=0 or position(a1 in src)=0 or position(a2 in src)=0 or position(a3 in src)=0 or position(a4 in src)=0 or position(a5 in src)=0 or position(a6 in src)=0
   or (length(src)-length(replace(src,a7,'')))/length(a7)<>2 then raise exception 'admin_checkout anchor not found';end if;
  src:=replace(src,a7,$a$ord.received_amount_twd<>ord.public_subtotal_twd+ord.private_adjustments_twd$a$);
  src:=replace(src,a0,a0||'got bigint;gap bigint;kind text;expr text;');
  src:=replace(src,a1,$a$    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and private.checkout_is_overseas(meta->>'payment_method') and meta#>>'{overseas,contacted_at}' is null then 'awaiting_contact'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and private.checkout_is_overseas(meta->>'payment_method') then 'contacted'
$a$||a1);
  src:=replace(src,a2,a2||$a$'awaiting_contact',count(*) filter(where state='awaiting_contact'),'contacted',count(*) filter(where state='contacted'),$a$);
  src:=replace(src,a3,$a$'checks',private.checkout_payment_checks(t.id),'settlement',t.meta->'settlement')$a$);
  src:=replace(src,a4,$a$'checks',private.checkout_payment_checks(ord.id),'settlement',s.value->'settlement');end if;$a$);
  src:=replace(src,a5,$a$ -- 海外單：Jacky 聯繫客人報價後按「已聯繫」，開始保留 24 小時（同一個時間點）。
 if p_action='contacted' then
  if not private.checkout_is_overseas(s.value->>'payment_method') then raise check_violation using message='Not an overseas order';end if;
  if s.value#>>'{overseas,contacted_at}' is not null then return private.checkout_snapshot(ord.id);end if;
  if ord.status not in('pending_review','awaiting_payment') or not coalesce((s.value->>'active')::boolean,false) then raise check_violation using message='Order is closed';end if;
  update public.app_settings set value=value||jsonb_build_object('overseas',jsonb_build_object('contacted_at',c.t,'contact_until',c.t+interval '24 hours'),'hold_until',c.t+interval '24 hours'),updated_at=now()
   from (select clock_timestamp() t) c where key=s.key;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_overseas_contacted','Owner contacted the overseas buyer; 24-hour hold started');
  return private.checkout_snapshot(ord.id);
 end if;
$a$||a5);
  src:=replace(src,a6,$a$   -- 實收金額：預設＝訂單總額。少收的差額記手續費（fee_twd，收款照記總額）或折讓（private_adjustments_twd，收款記實收），不留尚待收款。
   got:=coalesce(nullif(p_payload->>'received','')::bigint,ord.public_subtotal_twd);gap:=ord.public_subtotal_twd-got;
   kind:=case when gap>0 then coalesce(nullif(p_payload->>'diff_kind',''),'fee') end;expr:=nullif(btrim(coalesce(p_payload->>'expr','')),'');
   if got<1 or gap<0 or kind not in('fee','discount') or expr!~'^[0-9+ -]{1,40}$' then raise check_violation using message='Received amount must be between 1 and the order total';end if;
   if kind='fee' then update public.orders set fee_twd=fee_twd+gap,updated_at=clock_timestamp() where id=ord.id;end if;
   if kind='discount' then
    perform set_config('wj.checkout_settle','on',true);
    update public.orders set private_adjustments_twd=private_adjustments_twd-gap,updated_at=clock_timestamp() where id=ord.id;
    perform set_config('wj.checkout_settle','',true);
   end if;
   insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason)
   values(ord.id,'receipt',case when kind='discount' then got else ord.public_subtotal_twd end,clock_timestamp(),left(concat_ws(' ','自助下單',ord.public_code,s.value->>'payment_method',nullif(s.value#>>'{payment_report,last_five}',''),
    case when gap>0 then format('實收 %s%s（%s %s）',coalesce(expr||'=',''),got,case kind when 'fee' then '手續費' else '折讓' end,gap) end),500),
    case when gap>0 then format('後台確認收款：實收 NT$%s，%s NT$%s',got,case kind when 'fee' then '手續費' else '折讓' end,gap) else '後台一鍵確認收款（訂單全額）' end);
   update public.app_settings set value=value||jsonb_build_object('settlement',jsonb_build_object('received',got,'gap',gap,'kind',kind,'expr',expr,'at',clock_timestamp())),updated_at=now() where key=s.key;$a$);
  execute src;
 end if;
 -- 交付扣庫存：已收金額要等於調整後總額（折讓後）。
 src:=pg_get_functiondef('private.admin_complete_order_and_deduct_stock(uuid,uuid)'::regprocedure);
 if position('private_adjustments_twd' in src)=0 then
  if (length(src)-length(replace(src,a7,'')))/length(a7)<>1 then raise exception 'admin_complete_order_and_deduct_stock anchor not found';end if;
  src:=replace(src,a7,$a$ord.received_amount_twd<>ord.public_subtotal_twd+ord.private_adjustments_twd$a$);
  execute src;
 end if;
end $patch$;
