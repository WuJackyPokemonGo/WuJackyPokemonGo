-- 訂單保留下單當時的設定與條款、付款時間判斷（2026-12-22 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 1. 新訂單補記 rules：付款期限、回報寬限、件數與未付款上限、條款版本與內容代碼。用新增時的觸發器，不改下單函式本體。
--    舊訂單不補、不改。條款全文另存一份（app_settings 的 checkout_terms:<代碼>），相同內容只存一次。
-- 2. 付款時間判斷：只看管理員核實的入帳時間。客人自己填的付款時間只列出來參考，不拿來判斷；資料不足就是 unknown。
--    只提供後台查看，不擋回報、不取消、不退款、不改訂單狀態。
-- 3. 公開設定多回傳 max_unpaid_per_buyer（未付款筆數上限），前台才不用寫死。
-- 需要先有 self-checkout.sql 與 payment-grace.sql。可重跑。回復：order-rules-and-timing-rollback.sql。
begin;
set local lock_timeout='5s';

do $check$
begin
 if to_regprocedure('private.self_checkout(text,jsonb,text)') is null or to_regprocedure('private.checkout_report_until(jsonb)') is null or to_regprocedure('private.checkout_is_overseas(text)') is null then
  raise exception 'order-rules: self-checkout.sql and payment-grace.sql are required first';end if;
end $check$;

create or replace function private.checkout_stamp_rules() returns trigger language plpgsql security definer set search_path='' as $$
declare cfg jsonb;hash text;
begin
 -- 還原備份時照備份原樣寫回，不能替舊訂單補上現在的設定。
 if current_setting('wj.restoring',true)='true' or new.value ? 'rules' then return new;end if;
 begin
  select value into cfg from public.app_settings where key='self_checkout';
  if cfg is null then return new;end if;
  hash:=encode(sha256(convert_to(jsonb_build_array(cfg->>'terms_version',cfg->>'terms_zh',cfg->>'terms_en')::text,'UTF8')),'hex');
  if not exists(select 1 from public.app_settings where key='checkout_terms:'||hash) then
   insert into public.app_settings(key,value) values('checkout_terms:'||hash,jsonb_build_object('terms_version',cfg->>'terms_version','terms_zh',cfg->>'terms_zh','terms_en',cfg->>'terms_en','first_used_at',clock_timestamp())) on conflict(key) do nothing;
  end if;
  new.value:=new.value||jsonb_build_object('rules',jsonb_build_object(
   'hold_minutes',cfg->'hold_minutes','report_grace_minutes',cfg->'report_grace_minutes','max_units',cfg->'max_units','max_unpaid_per_buyer',cfg->'max_unpaid_per_buyer',
   'terms_version',cfg->'terms_version','terms_hash',hash,
   -- 客人回報後 hold_until 會往後延，所以原本的付款期限另外留一份。8591、海外單沒有這個期限。
   'pay_until',nullif(new.value->>'hold_until','infinity')));
 exception when others then
  -- 補記失敗不能擋下單；這筆之後會顯示「沒有紀錄／無法判斷」。
  raise warning 'checkout_stamp_rules skipped for %: %',new.key,sqlstate;
 end;
 return new;
end $$;
revoke all on function private.checkout_stamp_rules() from public,anon,authenticated;
drop trigger if exists checkout_stamp_rules on public.app_settings;
create trigger checkout_stamp_rules before insert on public.app_settings for each row when (new.key like 'checkout_order:%') execute function private.checkout_stamp_rules();

-- payment：on_time／late／unknown（只看核實的入帳時間）。
-- 入帳時間有精度：second＝明細有寫到秒；minute＝只到分鐘（沒有註明的一律當 minute）。
-- 只到分鐘時，實際入帳可能是那一分鐘裡的任何一秒：整段都在期限內才算準時，整段都在期限後才算晚付，期限剛好落在中間就是 unknown（payment_reason＝precision）。
-- report：in_time＝付款期限內回報；in_grace＝付款期限後、回報期限內；missed＝回報期限過了沒有回報；waiting＝還可以回報；unknown＝沒有原本的期限。
create or replace function private.checkout_payment_timing(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 with m as(select o.created_at,s.value v,s.value ? 'payment_report' reported,(s.value->>'reported_at')::timestamptz reported_at,
   (s.value#>>'{payment_report,paid_at}')::timestamptz claimed,(s.value#>>'{payment_verified,paid_at}')::timestamptz verified,
   case when s.value#>>'{payment_verified,precision}'='second' then 'second' else 'minute' end prec,
   -- 舊訂單沒有 rules：還沒回報的 hold_until 仍是原本的期限；回報過的已經被延後，不能拿來判斷。
   case when s.value#>>'{rules,pay_until}' is not null then (s.value#>>'{rules,pay_until}')::timestamptz
    when not (s.value ? 'payment_report') then nullif(s.value->>'hold_until','infinity')::timestamptz end pay_until
  from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id=p_id),
 t as(select *,pay_until+make_interval(mins=>coalesce((v->>'report_grace_minutes')::int,0)) report_until,
   -- 入帳時間可能的範圍：從 paid_from 起，到 paid_to 之前。
   date_trunc(prec,verified) paid_from,date_trunc(prec,verified)+('1 '||prec)::interval paid_to from m)
 select case when v->>'payment_method'='p8591' or private.checkout_is_overseas(v->>'payment_method') then jsonb_build_object('applies',false)
  else jsonb_build_object('applies',true,'pay_until',pay_until,'report_until',report_until,'reported_at',reported_at,'claimed_paid_at',claimed,'verified_paid_at',verified,'verified_precision',case when verified is not null then prec end,'verified_at',v#>>'{payment_verified,at}',
   'payment',case when verified is null or pay_until is null then 'unknown' when paid_to<=pay_until then 'on_time' when paid_from>pay_until then 'late' else 'unknown' end,
   'payment_reason',case when verified is not null and pay_until is not null and paid_to>pay_until and paid_from<=pay_until then 'precision' end,
   'report',case when pay_until is null then 'unknown' when reported and reported_at<=pay_until then 'in_time' when reported then 'in_grace' when report_until<=now() then 'missed' else 'waiting' end) end
 from t;
$$;
revoke all on function private.checkout_payment_timing(uuid) from public,anon,authenticated;

-- 後台專用：get＝查看；set_paid_at＝登錄或清除「已核實的入帳時間」。只寫這個欄位、它的版本和稽核紀錄。
-- paid_version：每次登錄或清除加 1（清除後也留著）。寫入時要帶讀到的版本，鎖住之後比對；舊畫面送來的收到 PT409，不會蓋掉新值。
-- 要寫的內容和現在完全一樣（例如沒收到回應而重送）就不寫，直接回傳最新內容。
create or replace function private.admin_checkout_timing(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare ord public.orders;s public.app_settings;paid timestamptz;prec text;ver int;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_action is null or p_action not in('get','set_paid_at') then raise invalid_parameter_value using message='Unknown action';end if;
 if p_action='get' then
  select * into ord from public.orders where id=(p_payload->>'id')::uuid;
  select * into s from public.app_settings where key='checkout_order:'||ord.id::text;
 else
  select * into ord from public.orders where id=(p_payload->>'id')::uuid for update;
  select * into s from public.app_settings where key='checkout_order:'||ord.id::text for update;
 end if;
 if ord.id is null or s.key is null then raise no_data_found;end if;
 ver:=coalesce((s.value->>'payment_verified_version')::int,0);
 if p_action='set_paid_at' then
  if s.value->>'payment_method'='p8591' or private.checkout_is_overseas(s.value->>'payment_method') then raise check_violation using message='This order has no site payment deadline';end if;
  if not (p_payload ? 'paid_at') then raise check_violation using message='Payment time is required';end if;
  paid:=(p_payload->>'paid_at')::timestamptz;
  prec:=coalesce(p_payload->>'precision','minute');
  if prec not in('minute','second') then raise check_violation using message='Unknown payment time precision';end if;
  if isfinite(paid) then paid:=date_trunc(prec,paid);end if; -- 沒有的精度不留著，免得看起來比明細準
  if paid is not null and (not isfinite(paid) or paid>clock_timestamp()+interval '5 minutes' or paid<date_trunc(prec,ord.created_at)) then raise check_violation using message='Payment time must be between the order time and now';end if;
  if paid is distinct from (s.value#>>'{payment_verified,paid_at}')::timestamptz
   or (paid is not null and prec<>coalesce(s.value#>>'{payment_verified,precision}','minute')) then
   if (p_payload->>'version')::int is distinct from ver then raise sqlstate 'PT409' using message='Payment time changed on another screen';end if;
   ver:=ver+1;
   insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason) values(auth.uid(),'order',ord.id::text,'checkout_paid_time_recorded',
    'Bank arrival time checked by owner: '||coalesce(s.value#>>'{payment_verified,paid_at}','none')||' -> '||coalesce((to_jsonb(paid)#>>'{}')||' ('||prec||')','none'));
   update public.app_settings set value=case when paid is null then value-'payment_verified' else value||jsonb_build_object('payment_verified',jsonb_build_object('paid_at',paid,'precision',prec,'by',auth.uid(),'at',clock_timestamp())) end||jsonb_build_object('payment_verified_version',ver) where key=s.key;
  end if;
 end if;
 return jsonb_build_object('paid_version',ver,'timing',private.checkout_payment_timing(ord.id),'rules',s.value->'rules',
  'terms',(select t.value from public.app_settings t where t.key='checkout_terms:'||(s.value#>>'{rules,terms_hash}')));
end $$;
revoke all on function private.admin_checkout_timing(text,jsonb) from public,anon;
grant execute on function private.admin_checkout_timing(text,jsonb) to authenticated;
create or replace function public.admin_checkout_timing(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.admin_checkout_timing(p_action,p_payload);$$;
revoke all on function public.admin_checkout_timing(text,jsonb) from public,anon;
grant execute on function public.admin_checkout_timing(text,jsonb) to authenticated;

-- 公開設定多一個欄位。找不到錨點就中止，整份不套用。
do $patch$
declare src text;a text:=$a$'max_units',(cfg->>'max_units')::int,$a$;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position($m$'max_unpaid_per_buyer',(cfg->>$m$ in src)=0 then
  if (length(src)-length(replace(src,a,'')))/length(a)<>1 then raise exception 'order-rules: config anchor not found in self_checkout';end if;
  execute replace(src,a,a||$b$'max_unpaid_per_buyer',(cfg->>'max_unpaid_per_buyer')::int,$b$);
 end if;
end $patch$;
commit;
