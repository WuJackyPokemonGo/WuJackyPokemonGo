-- 折扣第一段：送給會員的個人折扣、全館折扣（2026-12-28 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 記帳方式：orders.public_subtotal_twd 直接存「折後應付的商品金額」。原價、折扣名稱、比例、金額記在訂單資料（checkout_order:<id> 的 discount）。
--   收款、8591、付款回報比對、通知、報表、會員消費本來就都用 public_subtotal_twd 當應付金額，所以不用另外扣，也不會扣兩次。
--   不用 private_adjustments_twd：那是確認收款時的「折讓」，兩者混用會分不清，也可能重複扣。商品單價維持原價。
-- 規則：個人折扣和全館折扣不疊加，用折最多的；一樣多用全館的，個人折扣留著。折後取整數、小數捨去，最少 NT$1。先折商品金額，再算 8591 手續費。海外付款不自動折。
-- 金額只由這裡算。網頁會送來客人看到的折扣（discount），只拿來比對：不同就回 PT409 請客人重新確認，不會成立訂單。
--   沒送 discount 的舊頁面：照它顯示的原價成立，不用掉個人折扣。
-- 個人折扣用在哪張訂單記在 member_discounts.order_id；那張訂單取消，或已逾期待取消，就自動可以再用，不用另外還。退款不還。
-- 權限：只有店主（private.discount_owner）能送、收回個人折扣和開關全館折扣。套用後要先登錄店主，見檔案最後；沒登錄時誰都不能用。
-- 不用改 Edge Function。需要先有 self-checkout.sql（現在的正式版本）。和第二波各支先後都可以。可重跑。
-- 退回：discounts-rollback.sql。退回前先關閉全館折扣。
begin;
set local lock_timeout='5s';

create table if not exists private.discount_owner(
 singleton boolean primary key default true check(singleton),
 user_id uuid not null references auth.users(id));
revoke all on table private.discount_owner from public,anon,authenticated;
create or replace function private.is_discount_owner() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and private.is_store_admin() and exists(select 1 from private.discount_owner o where o.user_id=auth.uid())$$;
revoke all on function private.is_discount_owner() from public,anon,authenticated;

create table if not exists private.member_discounts(
 id uuid primary key,
 user_id uuid not null references public.customer_accounts(user_id) on delete cascade,
 kind text not null check(kind in('percent','fixed')),
 -- percent：折掉幾 %（5＝95 折）；fixed：折多少元。
 value integer not null check(value between 1 and case when kind='percent' then 90 else 100000 end),
 expires_at timestamptz,
 reason text not null check(length(btrim(reason)) between 2 and 200),
 created_by uuid,created_at timestamptz not null default now(),
 revoked_by uuid,revoked_at timestamptz,
 -- 目前用在哪張訂單。故意不設外鍵：還原備份會重建訂單，不能因此把用過的折扣變回沒用過。
 order_id uuid,used_at timestamptz);
create index if not exists member_discounts_user on private.member_discounts(user_id,created_at desc);
revoke all on table private.member_discounts from public,anon,authenticated;
-- 全館折扣。不放 app_settings：那張表其他管理員也可能直接寫入，會繞過「只有店主」。
create table if not exists private.site_discount(
 singleton boolean primary key default true check(singleton),
 value jsonb not null default '{"enabled":false}',
 updated_by uuid,updated_at timestamptz not null default now());
revoke all on table private.site_discount from public,anon,authenticated;
insert into private.site_discount default values on conflict do nothing;

create or replace function private.discount_payable(p_kind text,p_value integer,p_subtotal bigint) returns bigint language sql immutable set search_path='' as $$
 select greatest(1,case when p_kind='percent' then p_subtotal*(100-p_value)/100 else p_subtotal-p_value end)$$;
revoke all on function private.discount_payable(text,integer,bigint) from public,anon,authenticated;

-- 這張單已經逾期、下一次就會被自動取消嗎？條件直接取自 checkout_expire_due 本身，不另外寫一份，兩邊才會一致
-- （已回報付款、已收款、8591 等開賣場、付款寬限都照它的規則）。以後若改了 checkout_expire_due 的條件，要重跑本檔。
do $due$
declare src text;cond text;
begin
 -- 已套用 checkout-notify-isolation.sql 時，原本的內容在 checkout_expire_due_unsafe。
 src:=pg_get_functiondef(coalesce(to_regprocedure('private.checkout_expire_due_unsafe()'),'private.checkout_expire_due()'::regprocedure));
 cond:=substring(src from E'checkout_order:''\\|\\|o\\.id::text\n  where (o\\.status in.*?)\n  order by o\\.id for update of o skip locked loop');
 if cond is null or position('private.checkout_report_until(s.value)<=now()' in cond)=0 then raise exception 'discounts: expiry condition not found in checkout_expire_due';end if;
 execute 'create or replace function private.checkout_order_due(p_order uuid) returns boolean language sql stable security definer set search_path='''' as $f$ select exists(select 1 from public.orders o join public.app_settings s on s.key=''checkout_order:''||o.id::text where o.id=p_order and ('||cond||'))$f$';
end $due$;
revoke all on function private.checkout_order_due(uuid) from public,anon,authenticated;

-- unused／used／expired／revoked。找不到那張訂單時當成用過，不會多給一次。
-- 用在逾期待取消的訂單上也算 unused：下單時會先取消那張單，折扣就能再用，結帳頁和後台要顯示一樣的結果。
create or replace function private.member_discount_state(d private.member_discounts) returns text language sql stable security definer set search_path='' as $$
 select case when d.revoked_at is not null then 'revoked'
  when d.order_id is not null and not exists(select 1 from public.orders o where o.id=d.order_id and o.status='cancelled') and not private.checkout_order_due(d.order_id) then 'used'
  when d.expires_at<=clock_timestamp() then 'expired' else 'unused' end$$;
revoke all on function private.member_discount_state(private.member_discounts) from public,anon,authenticated;

create or replace function private.site_discount_now() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('percent',(value->>'percent')::int,'ends_at',value->'ends_at','text',coalesce(value->>'text','')) from private.site_discount
 where value->'enabled'='true'::jsonb and (value->>'starts_at')::timestamptz<=clock_timestamp() and (value->>'ends_at')::timestamptz>clock_timestamp()$$;
revoke all on function private.site_discount_now() from public,anon,authenticated;

-- 結帳頁顯示用：目前的全館折扣，和這位會員還能用的個人折扣。不含原因。
create or replace function private.checkout_discounts(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('site',private.site_discount_now(),'personal',coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'kind',d.kind,'value',d.value,'expires_at',d.expires_at) order by d.expires_at nulls last,d.created_at,d.id)
  from private.member_discounts d where d.user_id=p_member and private.member_discount_state(d)='unused'),'[]'::jsonb))$$;
revoke all on function private.checkout_discounts(uuid) from public,anon,authenticated;

-- 下單時呼叫：算出折扣、和客人看到的比對、占用個人折扣。沒有折扣回 null。
create or replace function private.checkout_take_discount(p_order uuid,p_member uuid,p_subtotal bigint,p_payload jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare site jsonb;best private.member_discounts;pay bigint:=p_subtotal;own bigint;r jsonb;
begin
 if not (p_payload ? 'discount') then return null;end if;
 if not private.checkout_is_overseas(p_payload->>'payment_method') then
  site:=private.site_discount_now();
  if site is not null then pay:=private.discount_payable('percent',(site->>'percent')::int,p_subtotal);end if;
  if p_member is not null then
   -- 先鎖住再重新讀：兩個裝置同時下單時，後到的會看到折扣已經用掉。
   perform 1 from private.member_discounts where user_id=p_member and revoked_at is null order by id for update;
   select d.* into best from private.member_discounts d where d.user_id=p_member and private.member_discount_state(d)='unused'
    -- 逾期單這時應該已經取消；萬一沒取消成功（例如正被鎖住），折扣還占用著，不能再用一次。
    and (d.order_id is null or exists(select 1 from public.orders o where o.id=d.order_id and o.status='cancelled'))
    order by private.discount_payable(d.kind,d.value,p_subtotal),d.expires_at nulls last,d.created_at,d.id limit 1;
   if best.id is not null then own:=private.discount_payable(best.kind,best.value,p_subtotal);end if;
  end if;
  if own<pay then
   r:=jsonb_build_object('source','personal','id',best.id,'kind',best.kind,'value',best.value,'original',p_subtotal,'amount',p_subtotal-own,'payable',own);
  elsif pay<p_subtotal then
   r:=jsonb_build_object('source','site','kind','percent','value',(site->>'percent')::int,'original',p_subtotal,'amount',p_subtotal-pay,'payable',pay);
  end if;
 end if;
 if coalesce(r->>'source','none') is distinct from p_payload#>>'{discount,source}' or coalesce(r->>'payable',p_subtotal::text) is distinct from p_payload#>>'{discount,payable}'
  or r->>'id' is distinct from p_payload#>>'{discount,id}' then raise sqlstate 'PT409' using message='Discount changed; review the total again';end if;
 if r->>'source'='personal' then update private.member_discounts set order_id=p_order,used_at=clock_timestamp() where id=best.id;end if;
 return r;
end $$;
revoke all on function private.checkout_take_discount(uuid,uuid,bigint,jsonb) from public,anon,authenticated;

-- 報表的商品和分類金額：有折扣的訂單照實付比例算，加總才會等於訂單金額。
create or replace function private.order_item_rate(p_order uuid) returns numeric language sql stable security definer set search_path='' as $$
 select coalesce((select (value#>>'{discount,payable}')::numeric/nullif((value#>>'{discount,original}')::numeric,0) from public.app_settings where key='checkout_order:'||p_order::text),1)$$;
revoke all on function private.order_item_rate(uuid) from public,anon,authenticated;

create or replace function private.admin_discounts(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare d private.member_discounts;s private.site_discount;v jsonb;uid uuid;until timestamptz;was jsonb;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_action='status' then
  select * into s from private.site_discount;
  return jsonb_build_object('owner',private.is_discount_owner(),'site',s.value,'version',s.updated_at,'active',private.site_discount_now() is not null);
 elsif p_action='list' then
  uid:=(p_payload->>'user_id')::uuid;
  return coalesce((select jsonb_agg(jsonb_build_object('id',x.id,'kind',x.kind,'value',x.value,'expires_at',x.expires_at,'reason',x.reason,'created_at',x.created_at,'revoked_at',x.revoked_at,'state',private.member_discount_state(x),
   'order_id',case when private.member_discount_state(x)='used' then x.order_id end,'order_code',case when private.member_discount_state(x)='used' then (select o.public_code from public.orders o where o.id=x.order_id) end,'used_at',case when private.member_discount_state(x)='used' then x.used_at end) order by x.created_at desc,x.id)
   from private.member_discounts x where x.user_id=uid),'[]'::jsonb);
 end if;
 if not private.is_discount_owner() then raise insufficient_privilege using message='Only the owner can change discounts';end if;
 if p_action='issue' then
  uid:=(p_payload->>'user_id')::uuid;until:=(p_payload->>'expires_at')::timestamptz;
  if not exists(select 1 from public.customer_accounts where user_id=uid) then raise no_data_found using message='Member not found';end if;
  if coalesce(p_payload->>'value','')!~'^[0-9]{1,6}$' or p_payload->>'kind' is null or p_payload->>'kind' not in('percent','fixed') or (p_payload->>'value')::int not between 1 and (case when p_payload->>'kind'='percent' then 90 else 100000 end)
   or length(btrim(coalesce(p_payload->>'reason',''))) not between 2 and 200 or not isfinite(coalesce(until,now())) then raise check_violation using message='Check the discount details';end if;
  -- 同一次操作重送（id 相同）只會有一張。
  select * into d from private.member_discounts where id=(p_payload->>'id')::uuid;
  if d.id is null then
   if until<=clock_timestamp() then raise check_violation using message='The end time has passed';end if;
   insert into private.member_discounts(id,user_id,kind,value,expires_at,reason,created_by) values((p_payload->>'id')::uuid,uid,p_payload->>'kind',(p_payload->>'value')::int,until,btrim(p_payload->>'reason'),auth.uid()) on conflict(id) do nothing returning * into d;
   if d.id is not null then
    insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',uid::text,'member_discount_issued',d.reason,jsonb_build_object('id',d.id,'kind',d.kind,'value',d.value,'expires_at',d.expires_at));
    return jsonb_build_object('id',d.id);
   end if;
   select * into d from private.member_discounts where id=(p_payload->>'id')::uuid;
  end if;
  if (d.user_id,d.kind,d.value,d.expires_at,d.reason) is distinct from (uid,p_payload->>'kind',(p_payload->>'value')::int,until,btrim(p_payload->>'reason')) then raise unique_violation using message='Request key conflict';end if;
  return jsonb_build_object('id',d.id);
 elsif p_action='revoke' then
  select * into d from private.member_discounts where id=(p_payload->>'id')::uuid for update;
  if d.id is null then raise no_data_found;end if;
  if d.revoked_at is not null then return jsonb_build_object('id',d.id);end if;
  -- 等到鎖之後重新讀訂單狀態。
  if private.member_discount_state(d)='used' then raise check_violation using message='This discount is already used';end if;
  update private.member_discounts set revoked_at=clock_timestamp(),revoked_by=auth.uid() where id=d.id;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,before_data) values(auth.uid(),'customer_account',d.user_id::text,'member_discount_revoked','Owner revoked an unused discount',jsonb_build_object('id',d.id,'kind',d.kind,'value',d.value,'expires_at',d.expires_at));
  return jsonb_build_object('id',d.id);
 elsif p_action='save_site' then
  select * into s from private.site_discount for update;
  if (p_payload->>'version')::timestamptz is distinct from s.updated_at then raise sqlstate 'PT409' using message='Settings changed';end if;
  if jsonb_typeof(p_payload->'enabled') is distinct from 'boolean' then raise check_violation using message='Check the discount details';end if;
  was:=s.value;
  if (p_payload->>'enabled')::boolean then
   if coalesce(p_payload->>'percent','')!~'^[0-9]{1,2}$' or (p_payload->>'percent')::int not between 1 and 90 or length(coalesce(p_payload->>'text',''))>60
    or (p_payload->>'starts_at')::timestamptz is null or (p_payload->>'ends_at')::timestamptz is null or not isfinite((p_payload->>'starts_at')::timestamptz) or not isfinite((p_payload->>'ends_at')::timestamptz)
    or (p_payload->>'ends_at')::timestamptz<=greatest((p_payload->>'starts_at')::timestamptz,clock_timestamp()) then raise check_violation using message='Check the discount details';end if;
   v:=jsonb_build_object('enabled',true,'percent',(p_payload->>'percent')::int,'starts_at',(p_payload->>'starts_at')::timestamptz,'ends_at',(p_payload->>'ends_at')::timestamptz,'text',btrim(coalesce(p_payload->>'text','')));
  else v:=was||'{"enabled":false}'::jsonb;end if;
  update private.site_discount set value=v,updated_by=auth.uid(),updated_at=clock_timestamp();
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,before_data,after_data) values(auth.uid(),'site_discount','site','site_discount_saved',case when (v->>'enabled')::boolean then 'Owner turned on the site discount' else 'Owner turned off the site discount' end,was,v);
  return private.admin_discounts('status','{}');
 end if;
 raise invalid_parameter_value using message='Unknown discount action';
end $$;
revoke all on function private.admin_discounts(text,jsonb) from public,anon;
grant execute on function private.admin_discounts(text,jsonb) to authenticated;
create or replace function public.admin_discounts(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.admin_discounts(p_action,p_payload);$$;
revoke all on function public.admin_discounts(text,jsonb) from public,anon;
grant execute on function public.admin_discounts(text,jsonb) to authenticated;

-- 既有函式只加這幾處。每個要改的地方都要剛好找到一次，否則中止，什麼都不改。已套用就跳過。
do $patch$
declare fn text;was text;src text;r record;
begin
 -- 同一個函式全部換完才寫回去一次：逐條寫回會出現「變數宣告已經拿掉、後面還在用」的中間狀態，資料庫會拒絕。
 foreach fn in array array['private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)','private.business_report(date,date)','private.category_sales(date,date)'] loop
  -- 測試庫可能沒有報表函式；結帳的兩個一定要有。
  if fn in('private.business_report(date,date)','private.category_sales(date,date)') and to_regprocedure(fn) is null then raise notice 'discounts: % not found, skipped',fn;continue;end if;
  was:=pg_get_functiondef(fn::regprocedure);src:=was;
  for r in select * from (values
  (1,'private.self_checkout(text,jsonb,text)',$a$ pending_count integer;until_at timestamptz;$a$,$b$ disc jsonb;pending_count integer;until_at timestamptz;$b$),
  (2,'private.self_checkout(text,jsonb,text)',$a$return jsonb_build_object('enabled',coalesce((cfg->>'enabled')::boolean,false),$a$,$b$return jsonb_build_object('discounts',private.checkout_discounts(member),'enabled',coalesce((cfg->>'enabled')::boolean,false),$b$),
  (3,'private.self_checkout(text,jsonb,text)',$a$then raise check_violation using message='Order exceeds limit';end if;$a$,$b$then raise check_violation using message='Order exceeds limit';end if;
  -- discounts：從這裡起 subtotal 是折後應付的商品金額。
  disc:=private.checkout_take_discount(request_uuid,member,subtotal,p_payload);subtotal:=coalesce((disc->>'payable')::bigint,subtotal);$b$),
  (4,'private.self_checkout(text,jsonb,text)',$a$'terms_accepted_at',clock_timestamp(),$a$,$b$'terms_accepted_at',clock_timestamp(),'discount',disc,$b$),
  (5,'private.checkout_snapshot(uuid)',$a$'contact',s.value->'contact',$a$,$b$'discount',s.value->'discount','contact',s.value->'contact',$b$),
  (6,'private.business_report(date,date)',$a$sum(i.quantity::numeric*i.sale_unit_price_twd)::text sales_twd$a$,$b$trim_scale(round(sum(i.quantity::numeric*i.sale_unit_price_twd*private.order_item_rate(i.order_id)),2))::text sales_twd$b$),
  (7,'private.category_sales(date,date)',$a$i.quantity::numeric*coalesce(i.sale_unit_price_twd,0) sales$a$,$b$i.quantity::numeric*coalesce(i.sale_unit_price_twd,0)*private.order_item_rate(i.order_id) sales$b$),
  (8,'private.category_sales(date,date)',$a$coalesce(sum(sales),0)::text$a$,$b$trim_scale(round(coalesce(sum(sales),0),2))::text$b$),
  (9,'private.category_sales(date,date)',$a$g.sales::text$a$,$b$trim_scale(round(g.sales,2))::text$b$)) t(n,f,a,b) where f=fn order by n loop
   if position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'discounts: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
commit;
-- 套用後登錄店主（把 <<店主的 UID>> 換成 Supabase Authentication 裡 Jacky 帳號的 UID；不要寫進 repo）：
-- insert into private.discount_owner(user_id) values('<<店主的 UID>>') on conflict(singleton) do update set user_id=excluded.user_id;
