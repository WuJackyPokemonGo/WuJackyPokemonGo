-- 套用 discounts.sql 前的唯讀檢查：只有一句查詢，不會改任何東西。每一列的 ok 都要是 true 才能套用。
-- 看到 false：先不要套用，把整個結果拿回來比對。
with t(n,f,a,b) as (select * from (values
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
  (9,'private.category_sales(date,date)',$a$g.sales::text$a$,$b$trim_scale(round(g.sales,2))::text$b$)) v),
d as (select n,f,a,b,case when to_regprocedure(f) is not null then pg_get_functiondef(to_regprocedure(f)) end src from t)
select '函式錨點 '||n||' '||f as item,
 coalesce(position(b in src)>0 or (length(src)-length(replace(src,a,'')))/length(a)=1,false) as ok,
 case when src is null then '找不到函式' when position(b in src)>0 then '已經套用過' else '出現 '||(length(src)-length(replace(src,a,'')))/length(a)||' 次（要剛好 1 次）' end as detail
from d
union all select '自動取消的逾期條件（要含付款寬限）',coalesce(def ~ E'checkout_order:''\\|\\|o\\.id::text\n  where o\\.status in.*private\\.checkout_report_until\\(s\\.value\\)<=now\\(\\)\n  order by o\\.id ',false),case when def is null then '找不到函式' else '' end
 from (select pg_get_functiondef(coalesce(to_regprocedure('private.checkout_expire_due_unsafe()'),to_regprocedure('private.checkout_expire_due()'))) def) e
union all select '相依函式 '||x,to_regprocedure(x) is not null,'' from unnest(array['private.is_store_admin()','private.checkout_is_overseas(text)']) x
union all select '相依資料表 '||x,to_regclass(x) is not null,'' from unnest(array['public.orders','public.customer_accounts','public.app_settings','public.audit_logs','auth.users']) x
union all select '折扣資料表還不存在（或是退回後保留的）',true,coalesce(string_agg(tablename,'、'),'沒有') from pg_tables where schemaname='private' and tablename in('discount_owner','member_discounts','site_discount')
union all select '沒有超過 1 分鐘還沒結束的交易',count(*)=0,count(*)||' 個' from pg_stat_activity where datname=current_database() and pid<>pg_backend_pid() and state<>'idle' and xact_start<now()-interval '1 minute'
order by 1;
