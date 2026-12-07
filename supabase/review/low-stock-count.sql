-- 每日摘要／報表的「低庫存」只算真的還在賣、快賣完的商品（Jacky 12/07 選 A）。
-- 原本：庫存 ≤ 低庫存門檻就算（含庫存 0 的詢問品、已售罄）→ 54 件，大多是假警報。
-- 改為：另外要求 供貨狀態＝可供貨／庫存偏低，且庫存 > 0。單件商品降到門檻的即時提醒（queue_business_notice）不改。
-- 套用：private.business_report、private.prepare_daily_jobs（DO＋replace，已套用就跳過）。canonical：supabase/production/reporting.sql、maintenance.sql。
do $patch$
declare f text;src text;old text;new text;
begin
 foreach f in array array['private.business_report(date,date)','private.prepare_daily_jobs()'] loop
  src:=pg_get_functiondef(f::regprocedure);
  if strpos(src,'b.quantity_on_hand>0 and p.supply_status in(''available'',''low_stock'')')>0 then continue;end if;
  old:=case when f like 'private.business_report%' then 'p.publication_status<>''archived'' and b.quantity_on_hand<=p.low_stock_threshold' else 'p.publication_status<>''archived''and b.quantity_on_hand<=p.low_stock_threshold' end;
  new:=old||' and b.quantity_on_hand>0 and p.supply_status in(''available'',''low_stock'')';
  if strpos(src,old)=0 then raise exception 'low-stock anchor not found in %',f;end if;
  execute replace(src,old,new);
 end loop;
end $patch$;
