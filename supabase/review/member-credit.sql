-- 補償餘額第一階段＋無卡存款存到整百（2026-12-31 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 需要先有 self-checkout.sql（現在的正式版本）和 discounts.sql。可重跑。不用改 Edge Function。
-- 開關：套用後結帳設定會多 credit，網頁才會用餘額、才會請客人存到整百；沒套用時網頁維持現在的行為。
-- 餘額＝流水帳加總，不另存數字，隨時可以重算。流水帳只能新增，不能改、不能刪；更正要再記一筆。
--   grant 發放（整百差額、店主補償、舊折扣轉入）、hold 下單鎖住、use 收款後確定使用（金額 0）、return 歸還、adjust 店主更正。
-- 金額：原價 → 全館或個人折扣中折最多的一種 → S → 扣餘額 → 應付 P。沒有門檻、沒有期限、可分次用，每筆至少付 1 元。海外付款不扣。
--   無卡存款只扣到 P 剛好整百且大於 0，扣不到就不扣；P 有零頭時客人同意後存到整百，差額在確認收款時轉成餘額。
-- 下單：網頁送來客人看到的金額（credit），這裡重算，不同就回 PT409、不成立。舊網頁沒送的，訂單照舊成立、不扣餘額，也不會自動發差額。
-- 鎖：只有會減少餘額的動作（下單、店主扣減）鎖會員；發放和歸還只新增一筆，不用等，所以不會互相卡死。
-- 取消：沒收過款的訂單變成已取消時（客人、店主、逾期自動取消）自動歸還一次。收過款的取消、退款都不自動歸還，也不收回差額，由店主人工處理。
--   先登錄收款、作廢後才取消的，也算收過款，要人工處理。
-- 已取消的訂單目前沒有「恢復」功能。準時入帳但已取消、要照常出貨時（條款第 8 條）由人工處理：餘額已經歸還，店主要用更正扣回；不夠扣會被拒絕，不會變負數。
-- 確認收款：實收填應存金額，且客人回報相符、沒有可疑提醒，才在同一個交易收款並發差額；同一張訂單只發一次。
--   營收和收款紀錄記 P；settlement 另存 received 實際收到、goods 貨款、to_credit 轉餘額，對銀行帳用 received。
-- 權限：手動補償和更正只有店主；確認收款時的差額由系統照規則自動發，記下按確認的人。
-- 退回：member-credit-rollback.sql。舊的 NT$100 會員折扣轉成餘額：member-credit-convert.sql。
begin;
set local lock_timeout='5s';
do $need$ begin
 if to_regclass('private.member_discounts') is null or to_regprocedure('private.checkout_order_due(uuid)') is null then raise exception 'member-credit: apply self-checkout.sql and discounts.sql first';end if;
end $need$;

create table if not exists private.member_credit_entries(
 seq bigint generated always as identity primary key,
 id uuid not null unique default gen_random_uuid(),
 -- 有流水帳的會員不能直接刪除，避免帳不見。
 user_id uuid not null references public.customer_accounts(user_id) on delete restrict,
 kind text not null check(kind in('grant','hold','use','return','adjust')),
 source text not null check(source in('round_up','manual','converted','order')),
 amount integer not null,
 -- 故意不設外鍵：還原備份會重建訂單，不能因此動到流水帳。
 order_id uuid,
 -- 舊折扣轉入時記原折扣編號。
 ref uuid,
 reason text not null default '',
 automatic boolean not null default false,
 created_by uuid,created_at timestamptz not null default clock_timestamp(),
 check(case kind when 'grant' then amount>0 when 'return' then amount>0 when 'hold' then amount<0 when 'use' then amount=0 else amount<>0 end),
 check((kind in('hold','use','return'))=(source='order')),
 check(source not in('order','round_up') or order_id is not null),
 check(source<>'manual' or length(btrim(reason)) between 2 and 200));
create index if not exists member_credit_user on private.member_credit_entries(user_id,seq desc);
-- 每張訂單最多鎖一次；「使用」和「歸還」合起來最多一次；差額最多發一次；每張舊折扣最多轉一次。
create unique index if not exists member_credit_hold_once on private.member_credit_entries(order_id) where kind='hold';
create unique index if not exists member_credit_settle_once on private.member_credit_entries(order_id) where kind in('use','return');
create unique index if not exists member_credit_round_up_once on private.member_credit_entries(order_id) where source='round_up';
create unique index if not exists member_credit_convert_once on private.member_credit_entries(ref) where source='converted' and kind='grant';
revoke all on table private.member_credit_entries from public,anon,authenticated;
create or replace function private.member_credit_locked() returns trigger language plpgsql set search_path='' as $$begin raise exception 'Credit history cannot be changed; add a correction instead' using errcode='check_violation';end$$;
revoke all on function private.member_credit_locked() from public,anon,authenticated;
drop trigger if exists member_credit_locked on private.member_credit_entries;
create trigger member_credit_locked before update or delete on private.member_credit_entries for each row execute function private.member_credit_locked();

create or replace function private.credit_balance(p_user uuid) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum(amount),0)::bigint from private.member_credit_entries where user_id=p_user$$;
revoke all on function private.credit_balance(uuid) from public,anon,authenticated;

-- 結帳頁和會員頁看到的餘額：已逾期、下一次就會被自動取消的訂單，鎖住的部分先算回來（下單時會先真的取消並歸還）。
create or replace function private.credit_available(p_user uuid) returns bigint language sql stable security definer set search_path='' as $$
 select private.credit_balance(p_user)+coalesce((select -sum(h.amount) from private.member_credit_entries h where h.user_id=p_user and h.kind='hold'
  and not exists(select 1 from private.member_credit_entries x where x.order_id=h.order_id and x.kind in('use','return')) and private.checkout_order_due(h.order_id)),0)::bigint$$;
revoke all on function private.credit_available(uuid) from public,anon,authenticated;

-- 記一筆。會減少餘額的先鎖會員再重新加總，不夠就中止。
create or replace function private.credit_post(p_id uuid,p_user uuid,p_kind text,p_source text,p_amount integer,p_order uuid,p_ref uuid,p_reason text,p_automatic boolean) returns void language plpgsql volatile security definer set search_path='' as $$
begin
 if p_amount<0 then
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,43));
  if private.credit_balance(p_user)+p_amount<0 then raise check_violation using message='Not enough credit';end if;
 end if;
 insert into private.member_credit_entries(id,user_id,kind,source,amount,order_id,ref,reason,automatic,created_by) values(coalesce(p_id,gen_random_uuid()),p_user,p_kind,p_source,p_amount,p_order,p_ref,coalesce(p_reason,''),p_automatic,auth.uid());
end $$;
revoke all on function private.credit_post(uuid,uuid,text,text,integer,uuid,uuid,text,boolean) from public,anon,authenticated;

-- 可以扣多少、應付多少、無卡存款要存多少。只有這裡算；網頁的算法要和這裡一樣，只拿來顯示。
create or replace function private.credit_plan(p_method text,p_subtotal bigint,p_balance bigint) returns jsonb language plpgsql immutable set search_path='' as $$
declare used bigint:=0;top bigint;pay bigint;odd bigint:=p_subtotal%100;cash boolean:=p_method in('cardless','cardless2');
begin
 if p_subtotal<1 or p_balance<0 then raise invalid_parameter_value;end if;
 if cash then
  top:=least(p_balance,p_subtotal-100);
  if top>=odd then used:=odd+(top-odd)/100*100;end if;
 elsif not private.checkout_is_overseas(p_method) then used:=least(p_balance,p_subtotal-1);end if;
 pay:=p_subtotal-used;
 return jsonb_build_object('before',p_subtotal,'used',used,'payable',pay)||case when cash and pay%100>0 then jsonb_build_object('deposit',pay+100-pay%100,'extra',100-pay%100) else '{}'::jsonb end;
end $$;
revoke all on function private.credit_plan(text,bigint,bigint) from public,anon,authenticated;

-- 下單時呼叫：重算、和客人看到的比對、鎖住餘額。回傳要記在訂單上的內容；網頁沒送就回 null。
create or replace function private.checkout_take_credit(p_order uuid,p_member uuid,p_subtotal bigint,p_payload jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare r jsonb;k text;
begin
 if not (p_payload ? 'credit') then return null;end if;
 if p_member is null then raise sqlstate 'PT409' using message='Credit changed; review the total again';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_member::text,43));
 r:=private.credit_plan(p_payload->>'payment_method',p_subtotal,private.credit_balance(p_member));
 -- deposit 只有客人勾同意才會送來；需要存到整百卻沒送，也不成立。
 foreach k in array array['used','payable','deposit'] loop
  if p_payload#>>array['credit',k] is distinct from r->>k then raise sqlstate 'PT409' using message='Credit changed; review the total again';end if;
 end loop;
 if (r->>'used')::int>0 then perform private.credit_post(null,p_member,'hold','order',-(r->>'used')::int,p_order,null,'',true);end if;
 return r||case when r ? 'deposit' then jsonb_build_object('agreed_at',clock_timestamp()) else '{}'::jsonb end;
end $$;
revoke all on function private.checkout_take_credit(uuid,uuid,bigint,jsonb) from public,anon,authenticated;

-- 訂單第一次收到款：鎖住的餘額確定使用。沒收過款就取消：歸還。兩者只會發生一個，而且只有一次。
create or replace function private.checkout_credit_settle() returns trigger language plpgsql security definer set search_path='' as $$
declare h private.member_credit_entries;
begin
 if not (new.received_amount_twd>0 and old.received_amount_twd=0 or new.status='cancelled' and old.status<>'cancelled') then return null;end if;
 select * into h from private.member_credit_entries where order_id=new.id and kind='hold';
 if h.id is null or exists(select 1 from private.member_credit_entries where order_id=new.id and kind in('use','return')) then return null;end if;
 if new.received_amount_twd>0 then perform private.credit_post(null,h.user_id,'use','order',0,new.id,null,'',true);
 elsif new.status='cancelled' then perform private.credit_post(null,h.user_id,'return','order',-h.amount,new.id,null,'',true);end if;
 return null;
end $$;
revoke all on function private.checkout_credit_settle() from public,anon,authenticated;
drop trigger if exists checkout_credit_settle on public.orders;
create trigger checkout_credit_settle after update on public.orders for each row execute function private.checkout_credit_settle();

-- 還沒收款的訂單，後台確認收款要用的金額：{deposit 應存, extra 差額, auto 會不會自動發, why 不會的原因}。不用存到整百的回 null。
create or replace function private.checkout_deposit(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.orders;v jsonb;why text;
begin
 select * into o from public.orders where id=p_order;select value into v from public.app_settings where key='checkout_order:'||p_order::text;
 if o.received_amount_twd<>0 or o.status not in('pending_review','awaiting_payment') or v#>>'{credit,deposit}' is null then return null;end if;
 why:=case when v ? 'payment_report' and v#>>'{payment_report,amount}' is distinct from v#>>'{credit,deposit}' then 'report_amount'
  when jsonb_array_length(private.checkout_payment_checks(p_order))>0 then 'warnings'
  when not exists(select 1 from public.customer_accounts where user_id=(v->>'user_id')::uuid) then 'no_member' end;
 return jsonb_build_object('deposit',v#>'{credit,deposit}','extra',v#>'{credit,extra}','auto',why is null,'why',why);
end $$;
revoke all on function private.checkout_deposit(uuid) from public,anon,authenticated;

-- 只由確認收款呼叫，和收款同一個交易：發差額，並記下實際收到、貨款、轉餘額三個數字。
create or replace function private.checkout_give_extra(p_order uuid,p_up jsonb) returns void language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;o public.orders;
begin
 select * into o from public.orders where id=p_order;select value into v from public.app_settings where key='checkout_order:'||p_order::text;
 if not exists(select 1 from private.member_credit_entries where order_id=p_order and source='round_up') then
  perform private.credit_post(null,(v->>'user_id')::uuid,'grant','round_up',(p_up->>'extra')::int,p_order,null,'無卡存款差額，系統自動發放（'||o.public_code||'）',true);
 end if;
 update public.app_settings set value=jsonb_set(value,'{settlement}',(value->'settlement')||jsonb_build_object('received',p_up->'deposit','goods',o.public_subtotal_twd,'to_credit',p_up->'extra')),updated_at=now() where key='checkout_order:'||p_order::text;
end $$;
revoke all on function private.checkout_give_extra(uuid,jsonb) from public,anon,authenticated;

-- 餘額明細，新的在前。客人看不到原因和操作人。
create or replace function private.credit_entries(p_user uuid,p_admin boolean) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'source',e.source,'amount',e.amount,'created_at',e.created_at,'order_id',e.order_id,'order_code',(select o.public_code from public.orders o where o.id=e.order_id))
  ||case when p_admin then jsonb_build_object('reason',e.reason,'automatic',e.automatic,'created_by',(select u.email from auth.users u where u.id=e.created_by),'ref',e.ref) else '{}'::jsonb end order by e.seq desc),'[]'::jsonb)
 from (select * from private.member_credit_entries where user_id=p_user and kind<>'use' order by seq desc limit case when p_admin then 200 else 20 end) e$$;
revoke all on function private.credit_entries(uuid,boolean) from public,anon,authenticated;

create or replace function private.checkout_credit(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select case when p_member is not null then jsonb_build_object('balance',private.credit_available(p_member),'entries',private.credit_entries(p_member,false)) end$$;
revoke all on function private.checkout_credit(uuid) from public,anon,authenticated;

-- 後台：list 看餘額和明細；grant 補償、adjust 更正只有店主。id 相同的重送只記一次。
create or replace function private.admin_member_credit(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=(p_payload->>'user_id')::uuid;n integer;e private.member_credit_entries;why text:=btrim(coalesce(p_payload->>'reason',''));
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_action='list' then return jsonb_build_object('owner',private.is_discount_owner(),'balance',private.credit_available(uid),'entries',private.credit_entries(uid,true));end if;
 if not private.is_discount_owner() then raise insufficient_privilege using message='Only the owner can change credit';end if;
 if p_action is null or p_action not in('grant','adjust') then raise invalid_parameter_value using message='Unknown credit action';end if;
 if not exists(select 1 from public.customer_accounts where user_id=uid) then raise no_data_found using message='Member not found';end if;
 if coalesce(p_payload->>'amount','')!~'^-?[1-9][0-9]{0,5}$' or p_payload->>'id' is null or length(why) not between 2 and 200 or (p_payload->>'amount')::int not between (case p_action when 'grant' then 1 else -100000 end) and 100000 then raise check_violation using message='Check the credit details';end if;
 n:=(p_payload->>'amount')::int;
 perform pg_advisory_xact_lock(hashtextextended(p_payload->>'id',44));
 select * into e from private.member_credit_entries where id=(p_payload->>'id')::uuid;
 if e.id is not null then
  if (e.user_id,e.kind,e.amount,e.reason) is distinct from (uid,p_action,n,why) then raise unique_violation using message='Request key conflict';end if;
 else
  perform private.credit_post((p_payload->>'id')::uuid,uid,p_action,'manual',n,null,null,why,false);
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',uid::text,'member_credit_'||p_action,why,jsonb_build_object('id',p_payload->>'id','amount',n));
 end if;
 return private.admin_member_credit('list',jsonb_build_object('user_id',uid));
end $$;
revoke all on function private.admin_member_credit(text,jsonb) from public,anon;
grant execute on function private.admin_member_credit(text,jsonb) to authenticated;
create or replace function public.admin_member_credit(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.admin_member_credit(p_action,p_payload);$$;
revoke all on function public.admin_member_credit(text,jsonb) from public,anon;
grant execute on function public.admin_member_credit(text,jsonb) to authenticated;

-- 報表的商品和分類金額：照最後應付的比例算，加總才會等於訂單金額（原本在 discounts.sql，加上餘額）。
create or replace function private.order_item_rate(p_order uuid) returns numeric language sql stable security definer set search_path='' as $$
 select coalesce((select coalesce(value#>>'{credit,payable}',value#>>'{discount,payable}')::numeric/nullif(coalesce(value#>>'{discount,original}',value#>>'{credit,before}')::numeric,0) from public.app_settings where key='checkout_order:'||p_order::text),1)$$;
revoke all on function private.order_item_rate(uuid) from public,anon,authenticated;

-- 既有函式只加這幾處。每個地方都要剛好找到一次，否則整份中止。已套用就跳過。
do $patch$
declare fn text;was text;src text;r record;
begin
 foreach fn in array array['private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)','private.admin_checkout(text,jsonb)','private.checkout_payment_checks(uuid)'] loop
  was:=pg_get_functiondef(fn::regprocedure);src:=was;
  for r in select * from (values
  (1,'private.self_checkout(text,jsonb,text)',$a$disc jsonb;pending_count integer;$a$,$b$disc jsonb;cred jsonb;pending_count integer;$b$),
  (2,'private.self_checkout(text,jsonb,text)',$a$'discounts',private.checkout_discounts(member),$a$,$b$'discounts',private.checkout_discounts(member),'credit',private.checkout_credit(member),$b$),
  (3,'private.self_checkout(text,jsonb,text)',$a$subtotal:=coalesce((disc->>'payable')::bigint,subtotal);$a$,$b$subtotal:=coalesce((disc->>'payable')::bigint,subtotal);
  -- member-credit：從這裡起 subtotal 是扣掉餘額後的應付金額。
  cred:=private.checkout_take_credit(request_uuid,member,subtotal,p_payload);subtotal:=coalesce((cred->>'payable')::bigint,subtotal);$b$),
  (4,'private.self_checkout(text,jsonb,text)',$a$'terms_accepted_at',clock_timestamp(),'discount',disc,$a$,$b$'terms_accepted_at',clock_timestamp(),'discount',disc,'credit',cred,$b$),
  (5,'private.checkout_snapshot(uuid)',$a$'discount',s.value->'discount',$a$,$b$'discount',s.value->'discount','credit',case when jsonb_typeof(s.value->'credit')='object' then (s.value->'credit')-'agreed_at'||jsonb_build_object('given',s.value#>'{settlement,to_credit}' is not null) end,$b$),
  (6,'private.admin_checkout(text,jsonb)',$a$got bigint;gap bigint;$a$,$b$up jsonb;got bigint;gap bigint;$b$),
  (7,'private.admin_checkout(text,jsonb)',$a$gap:=ord.public_subtotal_twd-got;$a$,$b$
   -- member-credit：實收剛好是應存的整百金額，訂單照應付金額收，差額轉成餘額。
   up:=private.checkout_deposit(ord.id);if (up->>'auto')::boolean and got=(up->>'deposit')::bigint then got:=ord.public_subtotal_twd;else up:=null;end if;
   gap:=ord.public_subtotal_twd-got;$b$),
  (8,'private.admin_checkout(text,jsonb)',$a$perform private.sync_order_money(ord.id);$a$,$b$if up is not null then perform private.checkout_give_extra(ord.id,up);end if;perform private.sync_order_money(ord.id);$b$),
  (9,'private.admin_checkout(text,jsonb)',$a$'settlement',s.value->'settlement')$a$,$b$'settlement',s.value->'settlement','deposit',private.checkout_deposit(ord.id))$b$),
  (10,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$,$b$from rep where amount is distinct from total and amount is distinct from (select (value#>>'{credit,deposit}')::bigint from public.app_settings where key='checkout_order:'||p_id::text)$b$)) t(n,f,a,b) where f=fn order by n loop
   if position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'member-credit: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
commit;
