-- 退回 member-credit.sql（草稿，尚未執行）。函式改回原本的寫法。可重跑。要先退本檔，才能退 discounts.sql。
-- 網頁讀不到餘額，會回到原本的行為，不用一起改網頁。
-- 有流水帳時表格和加總函式會保留，客人的餘額不會不見；重新套用後接著用。
-- 退回前先確認沒有「鎖住餘額、還沒收款」的訂單：退回後這些訂單取消時不會自動歸還。有的話會中止。
-- 已用餘額的訂單金額不變；退回後報表的商品和分類金額會改照折扣前後的比例算，有用餘額的單加總會比訂單金額多，總營收不受影響。
begin;
set local lock_timeout='5s';
do $open$
declare n integer:=0;
begin
 if to_regclass('private.member_credit_entries') is not null and to_regprocedure('private.checkout_credit_settle()') is not null then
  -- 擋住新訂單，避免檢查完才有人下單。
  lock table public.orders in share row exclusive mode;
  execute $q$select count(*) from private.member_credit_entries h where h.kind='hold' and not exists(select 1 from private.member_credit_entries x where x.order_id=h.order_id and x.kind in('use','return'))$q$ into n;
  if n>0 then raise exception 'member-credit rollback: % unpaid orders still hold credit; wait for them to be paid or cancelled',n;end if;
  -- 退現金還在預留、或還過餘額但還在退款中的訂單：退回後就沒有人擋，先處理完。
  if to_regclass('private.member_cash_outs') is not null then execute $q$select count(*) from private.member_cash_outs where state='pending'$q$ into n;if n>0 then raise exception 'member-credit rollback: % cash refunds are still waiting',n;end if;end if;
  execute $q$select count(*) from public.orders o where o.status='refund_pending' and (select sum(e.amount) from private.member_credit_entries e where e.order_id=o.id and e.kind in('restore','restore_undo'))>0$q$ into n;
  if n>0 then raise exception 'member-credit rollback: % refunds in progress already returned credit; finish them first',n;end if;
  execute $q$select count(*) from public.orders o where o.refund_amount_twd is distinct from coalesce((select sum(p.amount_twd) from public.order_payments p where p.order_id=o.id and p.kind='refund' and p.voided_at is null),0)$q$ into n;
  if n>0 then raise exception 'member-credit rollback: % orders have a cash refund total that does not match the refund ledger',n;end if;
  execute $q$select count(*) from public.orders o where exists(select 1 from private.member_credit_entries h where h.order_id=o.id and h.kind='hold') and coalesce((select sum(e.amount) from private.member_credit_entries e where e.order_id=o.id and e.kind in('restore','restore_undo')),0) not between 0 and coalesce((select -sum(h.amount) from private.member_credit_entries h where h.order_id=o.id and h.kind='hold'),0)$q$ into n;
  if n>0 then raise exception 'member-credit rollback: % orders have credit restores that do not match the ledger',n;end if;
 end if;
 if to_regclass('private.credit_manual_closes') is not null then execute 'select count(*) from private.credit_manual_closes' into n;if n>0 then raise exception 'member-credit rollback: % manual refund closes are recorded; keep this history',n;end if;end if;
end $open$;
do $patch$
declare fn text;was text;src text;r record;
begin
 foreach fn in array array['private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)','private.admin_checkout(text,jsonb)','private.checkout_payment_checks(uuid)','private.admin_store_operation(text,jsonb,uuid)'] loop
  was:=pg_get_functiondef(fn::regprocedure);src:=was;
  for r in select * from (values
  (1,'private.self_checkout(text,jsonb,text)',$a$disc jsonb;pending_count integer;$a$,$b$disc jsonb;cred jsonb;pending_count integer;$b$),
  (2,'private.self_checkout(text,jsonb,text)',$a$'discounts',private.checkout_discounts(member),$a$,$b$'discounts',private.checkout_discounts(member),'credit',private.checkout_credit(member),$b$),
  (3,'private.self_checkout(text,jsonb,text)',$a$subtotal:=coalesce((disc->>'payable')::bigint,subtotal);$a$,$b$subtotal:=coalesce((disc->>'payable')::bigint,subtotal);
  -- member-credit：從這裡起 subtotal 是扣掉餘額後的應付金額。
  cred:=private.checkout_take_credit(request_uuid,member,subtotal,p_payload);subtotal:=coalesce((cred->>'payable')::bigint,subtotal);$b$),
  (4,'private.self_checkout(text,jsonb,text)',$a$'terms_accepted_at',clock_timestamp(),'discount',disc,$a$,$b$'terms_accepted_at',clock_timestamp(),'discount',disc,'credit',cred,$b$),
  (5,'private.checkout_snapshot(uuid)',$a$'discount',s.value->'discount',$a$,$b$'discount',s.value->'discount','credit',case when jsonb_typeof(s.value->'credit')='object' then (s.value->'credit')-'agreed'||jsonb_build_object('given',s.value#>'{settlement,to_credit}' is not null) end,$b$),
  (6,'private.admin_checkout(text,jsonb)',$a$got bigint;gap bigint;$a$,$b$up jsonb;got bigint;gap bigint;$b$),
  (7,'private.admin_checkout(text,jsonb)',$a$gap:=ord.public_subtotal_twd-got;$a$,$b$
   -- member-credit：實收剛好是應存的整百金額，訂單照應付金額收，差額轉成餘額。
   up:=private.checkout_deposit(ord.id);if (up->>'auto')::boolean and got=(up->>'deposit')::bigint then got:=ord.public_subtotal_twd;else up:=null;end if;
   gap:=ord.public_subtotal_twd-got;$b$),
  (8,'private.admin_checkout(text,jsonb)',$a$perform private.sync_order_money(ord.id);$a$,$b$if up is not null then perform private.checkout_give_extra(ord.id,up);end if;perform private.sync_order_money(ord.id);$b$),
  (9,'private.admin_checkout(text,jsonb)',$a$'settlement',s.value->'settlement')$a$,$b$'settlement',s.value->'settlement','deposit',private.checkout_deposit(ord.id),'credit_refund',private.checkout_credit_refund(ord.id),'credit_agreed',s.value#>'{credit,agreed}')$b$),
  (10,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$,$b$from rep where amount is distinct from total and amount is distinct from (select (value#>>'{credit,deposit}')::bigint from public.app_settings where key='checkout_order:'||p_id::text)$b$),
  (11,'private.self_checkout(text,jsonb,text)',$a$'terms_en',cfg->>'terms_en',$a$,$b$'terms_en',cfg->>'terms_en','terms_ja',case when cfg->>'terms_ja_version'=cfg->>'terms_version' then cfg->>'terms_ja' end,$b$),
  (12,'private.admin_store_operation(text,jsonb,uuid)',$a$amount numeric;payload jsonb:=p_payload;$a$,$b$amount numeric;info jsonb;want_cash bigint;refund jsonb;payload jsonb:=p_payload;$b$),
  (13,'private.admin_store_operation(text,jsonb,uuid)',$a$if amount>receipt.amount_twd-coalesce((select sum(amount_twd) from public.order_payments where receipt_id=receipt.id and kind='refund' and voided_at is null),0) or amount>ord.received_amount_twd-ord.refund_amount_twd then raise check_violation using message='Refund exceeds the remaining actual receipt';end if;$a$,$b$if p_payload->>'kind'='refund' then refund:=private.credit_refund_begin(oid,amount::bigint,p_payload);end if;
   if refund->>'replay' is null and (amount>receipt.amount_twd-coalesce((select sum(amount_twd) from public.order_payments where receipt_id=receipt.id and kind='refund' and voided_at is null),0) or amount>ord.received_amount_twd-ord.refund_amount_twd) then raise check_violation using message='Refund exceeds the remaining actual receipt';end if;
   if p_payload->>'kind'='refund' and refund->>'replay' is null and not exists(select 1 from private.member_credit_entries where order_id=oid and kind='hold') and p_payload->>'duplicate_ok' is distinct from 'true' and exists(select 1 from public.order_payments where order_id=oid and kind='refund' and voided_at is null and receipt_id=receipt.id and amount_twd=amount and reference_private=btrim(p_payload->>'reference_private') and date_trunc('second',occurred_at)=date_trunc('second',(p_payload->>'occurred_at')::timestamptz)) then raise check_violation using message='possible_duplicate_refund';end if;$b$),
  (14,'private.admin_store_operation(text,jsonb,uuid)',$a$insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id) values(oid,'refund',amount,(p_payload->>'refund_recorded_at')::timestamptz,p_payload->>'refund_reference_private',reason,receipt.id,ord.fulfilled_at is not null,actor);perform private.sync_order_money(oid);$a$,$b$refund:=private.credit_refund_begin(oid,amount::bigint,p_payload);if refund->>'replay' is not null then select * into payment from public.order_payments where id=(refund->>'replay')::uuid;else insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id) values(oid,'refund',amount,(p_payload->>'refund_recorded_at')::timestamptz,p_payload->>'refund_reference_private',reason,receipt.id,ord.fulfilled_at is not null,actor) returning * into payment;perform private.sync_order_money(oid);end if;$b$),
  (16,'private.admin_store_operation(text,jsonb,uuid)',$a$insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id)
  values(oid,p_payload->>'kind',amount,(p_payload->>'occurred_at')::timestamptz,btrim(p_payload->>'reference_private'),reason,case when p_payload->>'kind'='refund' then receipt.id end,case when p_payload->>'kind'='refund' then (p_payload->>'affects_revenue')::boolean end,actor) returning * into payment;
  perform private.sync_order_money(oid);result:=jsonb_build_object('id',oid,'payment_id',payment.id);$a$,$b$if p_payload->>'kind'='refund' and refund->>'replay' is not null then
   select * into payment from public.order_payments where id=(refund->>'replay')::uuid;
  else
   insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id)
   values(oid,p_payload->>'kind',amount,(p_payload->>'occurred_at')::timestamptz,btrim(p_payload->>'reference_private'),reason,case when p_payload->>'kind'='refund' then receipt.id end,case when p_payload->>'kind'='refund' then (p_payload->>'affects_revenue')::boolean end,actor) returning * into payment;
   perform private.sync_order_money(oid);
  end if;result:=jsonb_build_object('id',oid,'payment_id',payment.id);$b$),
  (17,'private.admin_store_operation(text,jsonb,uuid)',$a$if p_action in ('record_payment','void_payment','cancel_refund','set_inventory_cost','edit_purchase','cancel_purchase','create_expense','void_expense','correct_order_costs') and length(reason) not between 3 and 500 then raise check_violation using message='A reason of 3 to 500 characters is required';end if;$a$,$b$if p_action in ('record_payment','void_payment','cancel_refund','close_manual_refund','set_inventory_cost','edit_purchase','cancel_purchase','create_expense','void_expense','correct_order_costs') and length(reason) not between 3 and 500 then raise check_violation using message='A reason of 3 to 500 characters is required';end if;$b$),
  (18,'private.admin_store_operation(text,jsonb,uuid)',$a$if p_action in ('record_payment','void_payment','cancel_refund','correct_order_costs','transition_order','save_order') and nullif(p_payload->>'id','') is not null then$a$,$b$if p_action in ('record_payment','void_payment','cancel_refund','close_manual_refund','correct_order_costs','transition_order','save_order') and nullif(p_payload->>'id','') is not null then$b$),
  (19,'private.admin_store_operation(text,jsonb,uuid)',$a$elsif p_action='cancel_refund' then
  if ord.status<>'refund_pending' or ord.refund_resume_status is null or ord.refund_amount_twd>0 then raise check_violation using message='Only a refund workflow without actual refunds can be withdrawn';end if;$a$,$b$elsif p_action='close_manual_refund' then
  if not private.is_discount_owner() then raise insufficient_privilege using message='Only the owner can change credit';end if;
  if ord.status<>'refund_pending' then raise check_violation using message='Start the refund workflow first';end if;
  if not (ord.received_amount_twd>0 and exists(select 1 from private.member_credit_entries where order_id=oid and kind='hold')) then raise check_violation using message='Only a mixed payment order can be closed this way';end if;
  if exists(select 1 from private.credit_manual_closes where order_id=oid) then raise check_violation using message='Manual mixed refund is already closed';end if;
  if coalesce(p_payload->>'cash_amount','')!~'^[0-9]+$' or coalesce(p_payload->>'credit_amount','')!~'^[0-9]+$' or nullif(btrim(p_payload->>'reference_private'),'') is null then raise check_violation using message='Manual refund note is incomplete';end if;
  if (p_payload->>'cash_amount')::bigint+(p_payload->>'credit_amount')::bigint<=0 then raise check_violation using message='manual_close_amount_required';end if;
  if (p_payload->>'cash_amount')::bigint>greatest(ord.received_amount_twd-ord.refund_amount_twd,0) then raise check_violation using message='manual_close_cash_exceeds';end if;
  if (p_payload->>'credit_amount')::bigint>greatest(coalesce((select -sum(e.amount) from private.member_credit_entries e where e.order_id=oid and e.kind='hold'),0)-coalesce((select sum(e.amount) from private.member_credit_entries e where e.order_id=oid and e.kind in('restore','restore_undo')),0),0) then raise check_violation using message='manual_close_credit_exceeds';end if;
  insert into private.credit_manual_closes(order_id,cash_amount,credit_amount,reference,note,closed_by) values(oid,(p_payload->>'cash_amount')::bigint,(p_payload->>'credit_amount')::bigint,btrim(p_payload->>'reference_private'),reason,actor);
  update public.orders set status='refunded',updated_at=clock_timestamp() where id=oid;
  result:=jsonb_build_object('id',oid,'status','refunded','manual_close',true,'cash_amount',(p_payload->>'cash_amount')::bigint,'credit_amount',(p_payload->>'credit_amount')::bigint,'reference',btrim(p_payload->>'reference_private'),'note',reason,'closed_by',actor);
 elsif p_action='cancel_refund' then
  if exists(select 1 from private.credit_manual_closes where order_id=oid) or (ord.received_amount_twd>0 and exists(select 1 from private.member_credit_entries where order_id=oid and kind='hold')) then raise check_violation using message='manual_mixed';end if;
  if ord.status<>'refund_pending' or ord.refund_resume_status is null or ord.refund_amount_twd>0 then raise check_violation using message='Only a refund workflow without actual refunds can be withdrawn';end if;$b$)) t(n,f,b,a) where f=fn order by n loop
   if position(r.a in src)=0 and position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'member-credit rollback: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
create or replace function private.order_item_rate(p_order uuid) returns numeric language sql stable security definer set search_path='' as $$
 select coalesce((select (value#>>'{discount,payable}')::numeric/nullif((value#>>'{discount,original}')::numeric,0) from public.app_settings where key='checkout_order:'||p_order::text),1)$$;
drop trigger if exists checkout_credit_settle on public.orders;
drop trigger if exists checkout_credit_guard on public.orders;
drop trigger if exists checkout_credit_refund_guard on public.order_payments;
drop function if exists private.checkout_credit_refund_guard();
drop function if exists private.checkout_credit_guard();
drop function if exists private.checkout_credit_settle();
drop function if exists public.admin_member_credit(text,jsonb);
drop function if exists private.admin_member_credit(text,jsonb);
drop function if exists private.checkout_credit(uuid);
drop function if exists public.my_credit_entries(uuid);
drop function if exists private.my_credit_entries(uuid);
drop function if exists private.credit_entries(uuid,boolean,uuid);
drop function if exists private.checkout_give_extra(uuid,jsonb);
drop function if exists private.checkout_deposit(uuid);
drop function if exists private.checkout_credit_refund(uuid);
drop function if exists private.credit_refund_begin(uuid,bigint,jsonb);
drop function if exists private.credit_mixed(uuid);
drop function if exists private.credit_mixed_partial(uuid,bigint,bigint,boolean);
drop function if exists private.credit_refund_plan(uuid,bigint);
drop function if exists private.credit_refund_bump(uuid);
drop function if exists private.credit_refund_version(uuid);
drop table if exists private.credit_manual_closes;
do $events$ declare n integer:=0; begin
 if to_regclass('private.credit_refund_events') is not null then execute 'select count(*) from private.credit_refund_events' into n;end if;
 if n=0 then drop table if exists private.credit_refund_events;drop table if exists private.credit_refund_state;end if;
end $events$;
drop function if exists private.credit_split_total(bigint,bigint,bigint);
drop function if exists private.credit_split(bigint,bigint,bigint);
drop function if exists private.credit_order_cash(uuid);
drop function if exists private.cash_out_request(uuid,boolean);
drop function if exists private.credit_restore(uuid,uuid,integer,text,boolean,boolean);
drop function if exists private.credit_restore(uuid,uuid,integer,text,boolean);
drop function if exists private.checkout_take_credit(uuid,uuid,bigint,jsonb);
drop function if exists private.credit_plan(text,bigint,bigint);
drop function if exists private.credit_available(uuid);
do $keep$
declare used boolean:=false;
begin
 if to_regclass('private.member_credit_entries') is not null then
  execute 'select exists(select 1 from private.member_credit_entries)' into used;
  if used then raise notice 'member_credit_entries kept: it holds member credit';
  else drop table private.member_credit_entries;drop table if exists private.member_cash_outs;drop table if exists private.credit_consent_texts;drop function if exists private.credit_consent_locked();drop function if exists private.credit_post(uuid,uuid,text,text,integer,uuid,uuid,text,boolean,integer,text);drop function if exists private.credit_cash(uuid);drop table if exists private.credit_rules;drop function if exists private.credit_balance(uuid);drop function if exists private.member_credit_locked();end if;
 end if;
end $keep$;
commit;
