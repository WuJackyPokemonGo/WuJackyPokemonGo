-- 手動建立的訂單不再要求成本（Jacky 12/05「成本全部拿掉」、12/07 確認）。正式套用：migration no_cost_manual_orders_20261207。
-- private.admin_store_operation 與 private.admin_store_operation_v1 推進到「待付款／已付款待採購」時，原本要求每個品項都有售價「和成本」，
-- 改成只要求售價（待詢價品項仍擋）。成本欄維持可填、未填就是 null；報表不再顯示成本與利潤。canonical：supabase/production/finance.sql、operations-v1.sql。可重跑。
do $patch$
declare f text;src text;
 old_cond text:='sale_unit_price_twd is null or unit_cost_snapshot_twd is null or is_inquiry_price';
 new_cond text:='sale_unit_price_twd is null or is_inquiry_price';
begin
 foreach f in array array['private.admin_store_operation(text,jsonb,uuid)','private.admin_store_operation_v1(text,jsonb,uuid)'] loop
  src:=pg_get_functiondef(f::regprocedure);
  if position(old_cond in src)>0 then
   src:=replace(src,old_cond,new_cond);
   src:=replace(src,'Confirm all selling prices and cost snapshots first','Confirm all selling prices first');
   execute src;
  elsif position(new_cond in src)=0 then raise exception '% anchor not found',f;
  end if;
 end loop;
end $patch$;
