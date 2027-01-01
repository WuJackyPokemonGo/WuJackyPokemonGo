-- 退回 discounts.sql（草稿，尚未執行）。函式改回原本的寫法。
-- 退回前：先在後台關閉全館折扣、收回沒用過的個人折扣，並請客人重新整理結帳頁；否則開著舊頁面的客人會看到折扣，但訂單以原價成立。
-- 已成立的訂單金額不變（應付仍是折後金額），訂單資料裡的折扣紀錄也留著。退回後，報表的商品和分類金額會改用原價計算，有折扣的單加總會比訂單金額多；總營收不受影響。
-- 店主登錄會移除：重新套用 discounts.sql 後要再登錄一次。
-- 送過個人折扣、或動過全館設定時，資料會保留；從沒用過才整個移除。可重跑。
begin;
set local lock_timeout='5s';
do $patch$
declare fn text;was text;src text;r record;
begin
 -- 同一個函式全部換完才寫回去一次：逐條寫回會出現「變數宣告已經拿掉、後面還在用」的中間狀態，資料庫會拒絕。
 foreach fn in array array['private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)','private.business_report(date,date)','private.category_sales(date,date)'] loop
  -- 測試庫可能沒有報表函式；結帳的兩個一定要有。
  if fn in('private.business_report(date,date)','private.category_sales(date,date)') and to_regprocedure(fn) is null then raise notice 'discounts rollback: % not found, skipped',fn;continue;end if;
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
  (9,'private.category_sales(date,date)',$a$g.sales::text$a$,$b$trim_scale(round(g.sales,2))::text$b$)) t(n,f,b,a) where f=fn order by n loop
   if position(r.a in src)=0 and position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'discounts rollback: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
drop function if exists public.admin_discounts(text,jsonb);
drop function if exists private.admin_discounts(text,jsonb);
drop function if exists private.checkout_take_discount(uuid,uuid,bigint,jsonb);
drop function if exists private.checkout_discounts(uuid);
drop function if exists private.site_discount_now();
drop function if exists private.order_item_rate(uuid);
drop function if exists private.discount_payable(text,integer,bigint,integer); -- discount-minimum-rollback.sql 留下的
drop function if exists private.discount_payable(text,integer,bigint);
drop function if exists private.checkout_order_due(uuid);
drop function if exists private.is_discount_owner();
drop table if exists private.discount_owner;
do $keep$
declare used boolean:=false;
begin
 if to_regclass('private.member_discounts') is not null then
  drop function if exists private.member_discount_state(private.member_discounts);
  execute 'select exists(select 1 from private.member_discounts)' into used;
  if used then raise notice 'member_discounts kept: it holds issued discounts';else drop table private.member_discounts;end if;
 end if;
 if to_regclass('private.site_discount') is not null then
  execute 'select exists(select 1 from private.site_discount where updated_by is not null)' into used;
  if used then update private.site_discount set value=value||'{"enabled":false}'::jsonb;raise notice 'site_discount kept, turned off';else drop table private.site_discount;end if;
 end if;
end $keep$;
commit;
