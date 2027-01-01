-- 促銷折扣的最低消費（2026-12-31 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。先套用 discounts.sql。可重跑。和 member-credit.sql 先後都可以。
-- 商品合計沒到最低消費的折扣不參加比較、不會套用，也不會被用掉。金額仍只由資料庫算。
-- 預設：折固定金額＝折扣金額＋1（折 100 就是滿 101），打折＝沒有最低消費。每張個人折扣、每次全館活動都可以另外設定。
--   固定金額折扣的門檻至少比折扣金額高 1 元（滿 101 折 100 時，最低會付 NT$1）。
-- 已經發出去的折扣維持原本沒有最低消費（min_spend＝1），不溯及；那張 NT$100 補償折扣另外用 member-credit-convert.sql 轉成購物餘額。
-- 順序：網頁先上線，再套用本檔。網頁還沒更新的客人遇到有最低消費的折扣，送單會被擋下並請他重新確認，不會用錯折扣。
-- 另外防重複發券：同一位客人的折扣清單在店主按送出後有變動（別的裝置、分頁剛送過）就擋下；看過再送才是新的一張。
--   還沒更新的舊網頁不會帶清單，只能送給還沒有任何折扣的客人；其他會被擋下並請店主重新載入，所以網頁要先上線。
-- 同一編號重送：比的是換算後的實際門檻，不是請求裡有沒有寫。沒寫就照預設換算（折 30＝滿 31），所以門檻剛好是預設值的那張，少寫門檻重送也算同一張。
--   套用前發的折扣門檻是 1，沒寫門檻的原請求重送也算同一張。門檻不同才算內容不同，會擋下。不管哪一種都不會多發，也不會改到原本的門檻。
-- 退回：discount-minimum-rollback.sql。
begin;
set local lock_timeout='5s';
do $need$ begin if to_regclass('private.member_discounts') is null then raise exception 'discount-minimum: apply discounts.sql first';end if;end $need$;
alter table private.member_discounts add column if not exists min_spend integer not null default 1 check(min_spend between 1 and 1000000);
create or replace function private.discount_payable(p_kind text,p_value integer,p_subtotal bigint,p_min integer) returns bigint language sql immutable set search_path='' as $$
 select case when p_subtotal<coalesce(p_min,1) then p_subtotal else private.discount_payable(p_kind,p_value,p_subtotal) end$$;
revoke all on function private.discount_payable(text,integer,bigint,integer) from public,anon,authenticated;
-- 店主填的最低消費；沒填用預設。不合規定就中止。
create or replace function private.discount_minimum(p_kind text,p_value integer,p_min text) returns integer language plpgsql immutable set search_path='' as $$
declare n integer;
begin
 if nullif(p_min,'') is null then return case when p_kind='fixed' then p_value+1 else 1 end;end if;
 if p_min!~'^[1-9][0-9]{0,6}$' then raise check_violation using message='Check the minimum spend';end if;
 n:=p_min::int;if n>1000000 or p_kind='fixed' and n<=p_value then raise check_violation using message='Check the minimum spend';end if;return n;
end $$;
revoke all on function private.discount_minimum(text,integer,text) from public,anon,authenticated;
do $patch$
-- retired 在兩份 SQL 要一字不差：退回時加上，重新套用時拿掉。
declare fn text;was text;src text;r record;retired constant text:=$r$-- 最低消費已退回：帶著最低消費的請求來自還沒重新讀取的舊畫面，照做會變成沒有門檻，所以不收。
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
  ) t(n,f,a,b) where f=fn order by n loop
   if position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'discount-minimum: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
commit;
