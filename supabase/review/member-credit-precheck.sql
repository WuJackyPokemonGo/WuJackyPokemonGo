-- member-credit.sql 套用前檢查。只讀，不改任何東西。每一列的 ok 都要是 true 才能套用。
with src as(select to_regprocedure(f) o,f from unnest(array['private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)','private.admin_checkout(text,jsonb)','private.checkout_payment_checks(uuid)','private.admin_store_operation(text,jsonb,uuid)']) f),
 body as(select f,case when o is not null then pg_get_functiondef(o) end d from src),
 want(n,f,a) as(values
  (1,'private.self_checkout(text,jsonb,text)',$a$disc jsonb;pending_count integer;$a$),
  (2,'private.self_checkout(text,jsonb,text)',$a$'discounts',private.checkout_discounts(member),$a$),
  (3,'private.self_checkout(text,jsonb,text)',$a$subtotal:=coalesce((disc->>'payable')::bigint,subtotal);$a$),
  (4,'private.self_checkout(text,jsonb,text)',$a$'terms_accepted_at',clock_timestamp(),'discount',disc,$a$),
  (5,'private.checkout_snapshot(uuid)',$a$'discount',s.value->'discount',$a$),
  (6,'private.admin_checkout(text,jsonb)',$a$got bigint;gap bigint;$a$),
  (7,'private.admin_checkout(text,jsonb)',$a$gap:=ord.public_subtotal_twd-got;$a$),
  (8,'private.admin_checkout(text,jsonb)',$a$perform private.sync_order_money(ord.id);$a$),
  (9,'private.admin_checkout(text,jsonb)',$a$'settlement',s.value->'settlement')$a$),
  (10,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$),
  (11,'private.self_checkout(text,jsonb,text)',$a$'terms_en',cfg->>'terms_en',$a$),
  (12,'private.admin_store_operation(text,jsonb,uuid)',$a$amount numeric;payload jsonb:=p_payload;$a$),
  (13,'private.admin_store_operation(text,jsonb,uuid)',$a$if amount>receipt.amount_twd-coalesce((select sum(amount_twd) from public.order_payments where receipt_id=receipt.id and kind='refund' and voided_at is null),0) or amount>ord.received_amount_twd-ord.refund_amount_twd then raise check_violation using message='Refund exceeds the remaining actual receipt';end if;$a$),
  (14,'private.admin_store_operation(text,jsonb,uuid)',$a$insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id) values(oid,'refund',amount,(p_payload->>'refund_recorded_at')::timestamptz,p_payload->>'refund_reference_private',reason,receipt.id,ord.fulfilled_at is not null,actor);perform private.sync_order_money(oid);$a$),
  (16,'private.admin_store_operation(text,jsonb,uuid)',$a$insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id)
  values(oid,p_payload->>'kind',amount,(p_payload->>'occurred_at')::timestamptz,btrim(p_payload->>'reference_private'),reason,case when p_payload->>'kind'='refund' then receipt.id end,case when p_payload->>'kind'='refund' then (p_payload->>'affects_revenue')::boolean end,actor) returning * into payment;
  perform private.sync_order_money(oid);result:=jsonb_build_object('id',oid,'payment_id',payment.id);$a$),
  (17,'private.admin_store_operation(text,jsonb,uuid)',$a$if p_action in ('record_payment','void_payment','cancel_refund','set_inventory_cost','edit_purchase','cancel_purchase','create_expense','void_expense','correct_order_costs') and length(reason) not between 3 and 500 then raise check_violation using message='A reason of 3 to 500 characters is required';end if;$a$),
  (18,'private.admin_store_operation(text,jsonb,uuid)',$a$if p_action in ('record_payment','void_payment','cancel_refund','correct_order_costs','transition_order','save_order') and nullif(p_payload->>'id','') is not null then$a$),
  (19,'private.admin_store_operation(text,jsonb,uuid)',$a$elsif p_action='cancel_refund' then
  if ord.status<>'refund_pending' or ord.refund_resume_status is null or ord.refund_amount_twd>0 then raise check_violation using message='Only a refund workflow without actual refunds can be withdrawn';end if;$a$))
select '已套用 discounts.sql' item,to_regclass('private.member_discounts') is not null and to_regprocedure('private.checkout_order_due(uuid)') is not null ok
union all select '已有會員資料表',to_regclass('public.customer_accounts') is not null
union all select '要改的地方 '||n||'（'||w.f||'）剛好找到一次',coalesce((length(d)-length(replace(d,a,'')))/length(a)=1,false) from want w join body b on b.f=w.f
union all select '還沒套用過本檔',to_regprocedure('private.checkout_take_credit(uuid,uuid,bigint,jsonb)') is null
union all select '沒有超過 1 分鐘還沒結束的交易',count(*)=0 from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and state<>'idle' and xact_start<now()-interval '1 minute';
