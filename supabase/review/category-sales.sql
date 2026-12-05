-- 分類銷售報表（唯讀）。期間內「已完成交付」（fulfilled_at）訂單的品項，依商品分類加總。
-- 一件商品可以同時在多個分類，所以各分類加總會大於商品總收入；沒有分類或已刪商品歸「未分類」。
-- 套用：建立 private.category_sales，並在 private.admin_business_query 加上 'category_report'。
create or replace function private.category_sales(p_from date,p_to date) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare lo timestamptz;hi timestamptz;cats jsonb;totals jsonb;
begin
 if not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_from is null or p_to is null or p_to<p_from or p_to-p_from>366 then raise invalid_parameter_value using message='Choose a report period of at most 367 days';end if;
 lo:=p_from::timestamp at time zone 'Asia/Taipei';hi:=(p_to+1)::timestamp at time zone 'Asia/Taipei';
 with it as(select i.order_id,i.product_id,i.quantity,i.quantity::numeric*coalesce(i.sale_unit_price_twd,0) sales,i.sale_unit_price_twd is null unpriced from public.order_items i join public.orders o on o.id=i.order_id where o.fulfilled_at>=lo and o.fulfilled_at<hi),
 t as(select c.id,c.name,c.sort_order,it.order_id,it.quantity,it.sales from it join public.category_assignments a on a.product_id=it.product_id join public.product_categories c on c.id=a.category_id
  union all
  select null,'未分類',2147483647,it.order_id,it.quantity,it.sales from it where not exists(select 1 from public.category_assignments a join public.product_categories c on c.id=a.category_id where a.product_id=it.product_id)),
 g as(select t.id,t.name,min(t.sort_order) sort_order,count(distinct t.order_id) orders,sum(t.quantity) quantity,sum(t.sales) sales from t group by t.id,t.name)
 select (select jsonb_build_object('orders',count(distinct order_id),'quantity',coalesce(sum(quantity),0),'sales_twd',coalesce(sum(sales),0)::text,'unpriced_rows',count(*) filter(where unpriced)) from it),
  (select coalesce(jsonb_agg(jsonb_build_object('category_id',g.id,'name',g.name,'orders',g.orders,'quantity',g.quantity,'sales_twd',g.sales::text) order by g.sales desc,g.sort_order,g.name),'[]') from g)
 into totals,cats;
 return jsonb_build_object('from',p_from,'to',p_to,'timezone','Asia/Taipei','totals',totals,'categories',cats);
end $$;
revoke all on function private.category_sales(date,date) from public,anon,authenticated;

do $patch$
declare src text:=pg_get_functiondef('private.admin_business_query(text,jsonb)'::regprocedure);
 head text:='if p_action=''report'' then return private.business_report((p_payload->>''from'')::date,(p_payload->>''to'')::date);';
begin
 if position('category_report' in src)>0 then return;end if;
 if position(head in src)=0 then raise exception 'admin_business_query report branch not found';end if;
 execute replace(src,head,head||E'\n elsif p_action=''category_report'' then return private.category_sales((p_payload->>''from'')::date,(p_payload->>''to'')::date);');
end $patch$;
