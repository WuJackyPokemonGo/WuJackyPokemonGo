-- 退回 discount-minimum.sql（草稿，尚未執行）。可重跑。
-- 退回後就沒有最低消費：還有「有最低消費、沒用過」的折扣，或全館活動設了最低消費還開著時會中止，請先收回或關閉。
-- 有最低消費的折扣用在還可能走到取消的訂單上，也會中止：那張訂單之後取消，折扣會回到客人手上，卻已經沒有最低消費。
--   包含已退款的訂單：撤回退款後還能再取消。只有完成過的訂單（completed，或從 completed 開始退款）走不到取消，可以退回。
--   這裡只檢查，不改任何折扣的期限或狀態。沒有期限、訂單又是完成前就退款的折扣會讓本檔一直退不了；真的要退，另外寫一份經 Jacky 同意的 SQL 停用那幾張，記下原因。
-- 檢查前先鎖住訂單和折扣，到退回完成才放，檢查到一半訂單不會變。鎖不到就全部放開再試，不會卡住客人；試 5 秒還不行就中止，離峰再跑。
-- 退回後，還開著的舊後台畫面如果送出帶最低消費的發券或全館活動，會被擋下並請店主重新讀取。這個檢查會留在 private.admin_discounts 裡，重新套用 discount-minimum.sql 時自動拿掉。
-- min_spend 欄位和 discount_payable 的四個參數版本會留著：退回那一刻還在排隊的客人訂單是用舊函式算的，拿掉會讓他們下單失敗。留著沒有別的作用，過去的門檻紀錄也不會不見。
begin;
set local lock_timeout='5s';
do $open$
declare n integer:=0;codes text;held boolean:=false;
begin
 if exists(select 1 from information_schema.columns where table_schema='private' and table_name='member_discounts' and column_name='min_spend') then
  for i in 1..50 loop
   begin
    lock table public.orders in share row exclusive mode nowait;
    lock table private.member_discounts,private.site_discount in access exclusive mode nowait;
    held:=true;exit;
   exception when lock_not_available then perform pg_sleep(0.1);
   end;
  end loop;
  if not held then raise exception 'discount-minimum rollback: orders or discounts are busy; nothing changed, try again later';end if;
  execute $q$select count(*) from private.member_discounts d where d.min_spend>1 and private.member_discount_state(d)='unused'$q$ into n;
  if n>0 then raise exception 'discount-minimum rollback: % unused discounts still have a minimum spend; revoke them first',n;end if;
  execute $q$select count(*),string_agg(o.public_code,', ' order by o.public_code) from private.member_discounts d join public.orders o on o.id=d.order_id
   where d.min_spend>1 and d.revoked_at is null and (d.expires_at is null or d.expires_at>clock_timestamp()) and o.status not in('cancelled','completed') and not(o.status in('refund_pending','refunded') and o.refund_resume_status is not distinct from 'completed')$q$ into n,codes;
  if n>0 then raise exception 'discount-minimum rollback: % discounts with a minimum spend are held by orders that can still be cancelled (%); wait for them to finish, or cancel them and revoke the discounts',n,codes;end if;
  if exists(select 1 from private.site_discount where value->'enabled'='true'::jsonb and coalesce((value->>'min_spend')::int,1)>1) then raise exception 'discount-minimum rollback: turn off the storewide discount first';end if;
 end if;
end $open$;
do $patch$
-- retired 在兩份 SQL 要一字不差：退回時加上，重新套用時拿掉。
declare fn text;was text;src text;r record;a text;retired constant text:=$r$-- 最低消費已退回：帶著最低消費的請求來自還沒重新讀取的舊畫面，照做會變成沒有門檻，所以不收。
   if p_payload ? 'min_spend' then raise sqlstate 'PT409' using message='Discount settings changed';end if;
   $r$;
begin
 foreach fn in array array['private.site_discount_now()','private.checkout_discounts(uuid)','private.checkout_take_discount(uuid,uuid,bigint,jsonb)','private.admin_discounts(text,jsonb)'] loop
  was:=pg_get_functiondef(fn::regprocedure);src:=replace(was,retired,'');
  for r in select * from (values
  (1,'private.site_discount_now()',$a$'ends_at',value->'ends_at',$a$,$b$'ends_at',value->'ends_at','min_spend',coalesce((value->>'min_spend')::int,1),$b$),
  (2,'private.checkout_discounts(uuid)',$a$'value',d.value,$a$,$b$'value',d.value,'min_spend',d.min_spend,$b$),
  (3,'private.checkout_take_discount(uuid,uuid,bigint,jsonb)',$a$(site->>'percent')::int,p_subtotal);end if;$a$,$b$(site->>'percent')::int,p_subtotal,(site->>'min_spend')::int);end if;$b$),
  (4,'private.checkout_take_discount(uuid,uuid,bigint,jsonb)',$a$(d.kind,d.value,p_subtotal),d.expires_at$a$,$b$(d.kind,d.value,p_subtotal,d.min_spend),d.expires_at$b$),
  (5,'private.checkout_take_discount(uuid,uuid,bigint,jsonb)',$a$(best.kind,best.value,p_subtotal);$a$,$b$(best.kind,best.value,p_subtotal,best.min_spend);$b$),
  (6,'private.admin_discounts(text,jsonb)',$a$'value',x.value,'expires_at'$a$,$b$'value',x.value,'min_spend',x.min_spend,'expires_at'$b$),
  (7,'private.admin_discounts(text,jsonb)',$a$insert into private.member_discounts(id,user_id,kind,value,$a$,$b$insert into private.member_discounts(id,user_id,kind,min_spend,value,$b$),
  (8,'private.admin_discounts(text,jsonb)',$a$p_payload->>'kind',(p_payload->>'value')::int,until,btrim(p_payload->>'reason'),auth.uid())$a$,$b$p_payload->>'kind',private.discount_minimum(p_payload->>'kind',(p_payload->>'value')::int,p_payload->>'min_spend'),(p_payload->>'value')::int,until,btrim(p_payload->>'reason'),auth.uid())$b$),
  (9,'private.admin_discounts(text,jsonb)',$a$'value',d.value,'expires_at',d.expires_at));
    return$a$,$b$'value',d.value,'min_spend',d.min_spend,'expires_at',d.expires_at));
    return$b$),
  (10,'private.admin_discounts(text,jsonb)',$a$(d.user_id,d.kind,d.value,d.expires_at,d.reason) is distinct from (uid,$a$,$b$(d.user_id,d.min_spend,d.kind,d.value,d.expires_at,d.reason) is distinct from (uid,case when d.min_spend=1 and nullif(p_payload->>'min_spend','') is null then 1 else private.discount_minimum(p_payload->>'kind',(p_payload->>'value')::int,p_payload->>'min_spend') end,$b$),
  (11,'private.admin_discounts(text,jsonb)',$a$jsonb_build_object('enabled',true,'percent',(p_payload->>'percent')::int,$a$,$b$jsonb_build_object('enabled',true,'min_spend',private.discount_minimum('percent',(p_payload->>'percent')::int,p_payload->>'min_spend'),'percent',(p_payload->>'percent')::int,$b$),
  (12,'private.admin_discounts(text,jsonb)',$a$return jsonb_build_object('owner',private.is_discount_owner(),'site',$a$,$b$return jsonb_build_object('minimum',true,'guard',true,'owner',private.is_discount_owner(),'site',$b$),
  (13,'private.admin_discounts(text,jsonb)',$a$if until<=clock_timestamp() then raise check_violation using message='The end time has passed';end if;$a$,$b$-- 同一位客人一次處理一張。網頁帶來店主看過的清單（seen）：有店主沒看過的折扣就不發，請他看過再決定。
   -- 沒帶 seen（還沒更新的舊網頁）當成什麼都沒看過：這位客人已經有別的折扣就不發，重新載入網頁後再送。
   perform pg_advisory_xact_lock(hashtextextended('discount:'||uid::text,46));
   if exists(select 1 from private.member_discounts x where x.user_id=uid and x.id<>(p_payload->>'id')::uuid and not coalesce(p_payload->'seen','[]'::jsonb) ? x.id::text) then raise sqlstate 'PT409' using message='Discount list changed';end if;
   if until<=clock_timestamp() then raise check_violation using message='The end time has passed';end if;$b$)
  ) t(n,f,b,a) where f=fn order by n loop
   if position(r.a in src)=0 and position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'discount-minimum rollback: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  -- 退回後才從舊畫面送出的發券和全館活動也要擋。同一編號重送已經發過的那張不受影響；沒套用過最低消費的資料庫不加。
  if fn='private.admin_discounts(text,jsonb)' and (position('private.discount_minimum(' in was)>0 or position(retired in was)>0) then
   foreach a in array array['if until<=clock_timestamp() then','select * into s from private.site_discount for update;'] loop
    if (length(src)-length(replace(src,a,'')))/length(a)<>1 then raise exception 'discount-minimum rollback: retired anchor not found: %',a;end if;
    src:=replace(src,a,retired||a);
   end loop;
  end if;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
-- 退回途中還在等鎖的發券和全館活動，會繼續跑舊函式，但要用到這個函式才寫得進去；拿掉後就會失敗，不會留下沒人看門檻的折扣。
drop function if exists private.discount_minimum(text,integer,text);
commit;
