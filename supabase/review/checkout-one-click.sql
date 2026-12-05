-- Production patch (2026-12-05): one-click owner actions for self-checkout orders.
-- 1) private.complete_order_before_checkout no longer requires a cost snapshot; unknown costs stay null and
--    the business report already shows profit as unknown for those rows.
-- 2) private.admin_checkout gains confirm_payment / complete / cancel, optional costs in 'ready',
--    and to_deliver / completed / closed list states. The body is identical to supabase/review/self-checkout.sql
--    (tests/checkout-one-click.test.mjs checks this). Grants are unchanged by create or replace.
begin;
-- The shop does not track costs: delivery no longer requires a cost snapshot (unknown costs stay null).
do $patch$
declare def text;fixed text;
begin
 select pg_get_functiondef('private.complete_order_before_checkout(uuid,uuid)'::regprocedure) into def;
 fixed:=regexp_replace(def,'\s+or i\.unit_cost_snapshot_twd is null','');
 if fixed=def then raise exception 'cost check not found in complete_order_before_checkout';end if;
 fixed:=replace(fixed,'unconfirmed price, missing cost snapshot, or unavailable product','unconfirmed price or unavailable product');
 execute fixed;
end $patch$;
create or replace function private.admin_checkout(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare cfg jsonb;s public.app_settings;ord public.orders;i record;cost numeric;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_action in('settings','save_settings') then
  select * into s from public.app_settings where key='self_checkout' for update;
  if p_action='settings' then return jsonb_build_object('config',s.value,'version',s.updated_at);end if;
  if (p_payload->>'version')::timestamptz is distinct from s.updated_at then raise sqlstate 'PT409' using message='Settings changed';end if;
  cfg:=p_payload->'config';
  if jsonb_typeof(cfg) is distinct from 'object' or jsonb_typeof(cfg->'enabled') is distinct from 'boolean' or (cfg->>'hold_minutes')::int not between 10 and 1440 or (cfg->>'report_hold_hours')::int not between 1 and 72 or (cfg->>'max_units')::int not between 1 and 99
   or nullif(cfg->>'hold_minutes','') is null or nullif(cfg->>'report_hold_hours','') is null or nullif(cfg->>'max_units','') is null
   or length(coalesce(cfg->>'terms_version','')) not between 1 and 80 or length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000 or length(coalesce(cfg->>'terms_en','')) not between 1 and 4000
   or jsonb_typeof(cfg->'payment_methods') is distinct from 'object'
   or coalesce((cfg->>'max_unpaid_per_buyer')::int,0) not between 1 and 20
   or jsonb_typeof(cfg#>'{payment_methods,p8591,fee_percent}') is distinct from 'number'
   or (cfg#>>'{payment_methods,p8591,fee_percent}')::numeric<0 or (cfg#>>'{payment_methods,p8591,fee_percent}')::numeric>=30
   or (cfg#>>'{payment_methods,p8591,fee_percent}')::numeric*100<>trunc((cfg#>>'{payment_methods,p8591,fee_percent}')::numeric*100)
   or jsonb_typeof(cfg#>'{payment_methods,p8591,min_fee}') is distinct from 'number'
   or coalesce(cfg#>>'{payment_methods,p8591,min_fee}','')!~'^[0-9]{1,4}$' or (cfg#>>'{payment_methods,p8591,min_fee}')::int>1000
   or jsonb_typeof(cfg->'allow_guest_checkout') is distinct from 'boolean' or jsonb_typeof(cfg->'allow_buyer_cancel_unpaid') is distinct from 'boolean' or jsonb_typeof(cfg->'discord_notify') is distinct from 'boolean' then raise check_violation using message='Invalid checkout settings';end if;
  if (cfg->>'enabled')::boolean and (cardinality(private.checkout_methods(cfg))=0 or length(coalesce(cfg->>'turnstile_site_key','')) not between 10 and 100) then raise check_violation using message='Complete at least one payment method and CAPTCHA settings first';end if;
  update public.app_settings set value=cfg,updated_by=auth.uid(),updated_at=clock_timestamp() where key='self_checkout' returning * into s;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'app_setting','self_checkout','checkout_settings_saved','Owner reviewed checkout settings');
  return jsonb_build_object('config',s.value,'version',s.updated_at);
 end if;
 -- Owner list: filter by state and search by WJ code (any case), LINE name, LINE ID or email.
 if p_action='list' then
  perform private.checkout_expire_due();
  return (with rows as(
   select o.id,o.created_at,o.status,o.received_amount_twd,coalesce(o.cancellation_reason,'') reason,st.value meta,private.checkout_snapshot(o.id) snap
   from public.orders o join public.app_settings st on st.key='checkout_order:'||o.id::text),
  tagged as(select *,case when coalesce((meta->>'auto_cancelled')::boolean,false) then 'auto_cancelled'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and meta->>'payment_method'='p8591' and meta#>>'{p8591,opened_at}' is null then 'awaiting_store'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and meta->>'payment_method'='p8591' then 'store_open'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 and meta ? 'payment_report' then 'reported'
    when status in('pending_review','awaiting_payment') and received_amount_twd=0 then 'awaiting'
    when status='arrived_for_check' then 'to_deliver' when status='completed' then 'completed'
    when status in('cancelled','refunded','refund_pending') then 'closed' else 'other' end state from rows)
  select jsonb_build_object(
   'counts',jsonb_build_object('awaiting_store',count(*) filter(where state='awaiting_store'),'store_open',count(*) filter(where state='store_open'),'awaiting',count(*) filter(where state='awaiting'),'reported',count(*) filter(where state='reported'),'auto_cancelled',count(*) filter(where state='auto_cancelled'),
    'to_deliver',count(*) filter(where state='to_deliver'),'completed',count(*) filter(where state='completed'),'closed',count(*) filter(where state='closed'),'all',count(*)),
   'orders',coalesce((select jsonb_agg(t.snap||jsonb_build_object('state',t.state,'report',t.meta->'payment_report','user_id',t.meta->>'user_id') order by t.created_at desc)
    from (select * from tagged x where (coalesce(p_payload->>'state','all')='all' or x.state=p_payload->>'state')
     and (coalesce(p_payload->>'q','')='' or upper(x.snap->>'code')=upper(btrim(p_payload->>'q')) or x.snap#>>'{contact,line_name}' ilike '%'||btrim(p_payload->>'q')||'%'
      or x.snap#>>'{contact,line_id}' ilike '%'||btrim(p_payload->>'q')||'%' or x.snap#>>'{contact,email}' ilike '%'||btrim(p_payload->>'q')||'%'
      or x.meta#>>'{p8591,member}'=regexp_replace(btrim(p_payload->>'q'),'^[Nn][Oo]\.?\s*',''))
     order by x.created_at desc limit 200) t),'[]'::jsonb))
  from tagged);
 end if;
 select * into ord from public.orders where id=(p_payload->>'id')::uuid for update;
 select * into s from public.app_settings where key='checkout_order:'||ord.id::text;
 if ord.id is null or s.key is null then raise no_data_found;end if;
 if p_action='detail' then return jsonb_build_object('snapshot',private.checkout_snapshot(ord.id),'report',s.value->'payment_report','reported_at',s.value->>'reported_at','user_id',s.value->>'user_id');end if;
 if p_action='open_store' then
  if s.value->>'payment_method' is distinct from 'p8591' then raise check_violation using message='Not an 8591 order';end if;
  if s.value#>>'{p8591,opened_at}' is not null then return private.checkout_snapshot(ord.id);end if;
  if ord.status not in('pending_review','awaiting_payment') or not coalesce((s.value->>'active')::boolean,false) then raise check_violation using message='Order is closed';end if;
  -- One clock reading so the listing deadline and the stock hold end at exactly the same instant.
  update public.app_settings set value=jsonb_set(value,'{p8591}',(value->'p8591')||jsonb_build_object('opened_at',c.t,'store_until',c.t+interval '24 hours'))
   ||jsonb_build_object('hold_until',c.t+interval '24 hours'),updated_at=now() from (select clock_timestamp() t) c where key=s.key;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_8591_store_opened','Owner opened the 8591 listing; 24-hour hold started');
  return private.checkout_snapshot(ord.id);
 end if;
 -- One-click owner actions. Costs are optional: the shop does not track them, and an unknown cost stays null
 -- (reports then show the profit as unknown instead of inventing it).
 if p_action in('confirm_payment','complete','cancel') then
  if p_action='confirm_payment' and ord.status='arrived_for_check' or p_action='complete' and ord.status='completed' or p_action='cancel' and ord.status='cancelled' then return private.checkout_snapshot(ord.id);end if;
  if ord.updated_at is distinct from (p_payload->>'version')::timestamptz then raise sqlstate 'PT409' using message='Order changed';end if;
 end if;
 if p_action='confirm_payment' then
  -- Records the full order total as received now, then marks the order ready for delivery.
  if coalesce((s.value->>'auto_cancelled')::boolean,false) or ord.status not in('pending_review','awaiting_payment','paid_awaiting_purchase') or ord.refund_amount_twd<>0 then raise check_violation using message='Order is closed';end if;
  if ord.received_amount_twd=0 then
   if ord.status='pending_review' then update public.orders set status='awaiting_payment',updated_at=clock_timestamp() where id=ord.id;end if;
   insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason)
   values(ord.id,'receipt',ord.public_subtotal_twd,clock_timestamp(),left(concat_ws(' ','自助下單',ord.public_code,s.value->>'payment_method',nullif(s.value#>>'{payment_report,last_five}','')),500),'後台一鍵確認收款（訂單全額）');
   perform private.sync_order_money(ord.id);
   select * into ord from public.orders where id=ord.id;
  end if;
  if ord.received_amount_twd<>ord.public_subtotal_twd then raise check_violation using message='Received amount differs from the order total';end if;
  update public.orders set status='arrived_for_check',updated_at=clock_timestamp() where id=ord.id;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_payment_confirmed','Owner confirmed the full payment; ready for delivery');
  return private.checkout_snapshot(ord.id);
 end if;
 if p_action='complete' then
  perform private.admin_complete_order_and_deduct_stock(ord.id,gen_random_uuid());
  return private.checkout_snapshot(ord.id);
 end if;
 if p_action='cancel' then
  if ord.status not in('pending_review','awaiting_payment') or ord.received_amount_twd<>0 then raise check_violation using message='Paid orders need the refund workflow';end if;
  if length(btrim(coalesce(p_payload->>'reason',''))) not between 2 and 500 then raise check_violation using message='A cancellation reason is required';end if;
  update public.orders set status='cancelled',cancelled_at=clock_timestamp(),cancellation_reason=btrim(p_payload->>'reason'),updated_at=clock_timestamp() where id=ord.id;
  update public.app_settings set value=value||'{"active":false}'::jsonb,updated_at=now() where key=s.key;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_cancelled_by_owner',btrim(p_payload->>'reason'));
  return private.checkout_snapshot(ord.id);
 end if;
 if p_action<>'ready' then raise invalid_parameter_value;end if;
 if ord.status='arrived_for_check' then return private.checkout_snapshot(ord.id);end if;
 if ord.updated_at is distinct from (p_payload->>'version')::timestamptz then raise sqlstate 'PT409' using message='Order changed';end if;
 if ord.status in('cancelled','completed','refunded','refund_pending') or ord.received_amount_twd<>ord.public_subtotal_twd or ord.refund_amount_twd<>0 then raise check_violation using message='Confirm full actual payment first';end if;
 -- Costs are optional; an unknown cost stays null and is never invented as zero.
 for i in select * from public.order_items where order_id=ord.id order by product_id loop
  cost:=coalesce((p_payload->'costs'->>i.id::text)::numeric,i.unit_cost_snapshot_twd);
  if cost<0 or cost>9999999999.99 or cost<>round(cost,2) then raise check_violation using message='Confirm all actual unit costs';end if;
  update public.order_items set unit_cost_snapshot_twd=cost where id=i.id;
 end loop;
 update public.orders set status='arrived_for_check',updated_at=clock_timestamp() where id=ord.id;
 insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_ready','Actual payment and costs verified; ready for manual delivery');
 return private.checkout_snapshot(ord.id);
end $$;
commit;
