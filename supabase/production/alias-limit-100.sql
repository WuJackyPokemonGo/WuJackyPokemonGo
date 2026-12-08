-- 搜尋別名上限 30 → 100（Jacky 2026-12-08：套組商品別名多）。
-- 只改 private.admin_save_catalog_product 的別名數量檢查；可重跑：已改過就跳過，找不到原句就報錯。
do $patch$
declare src text; old_t text:=$a$jsonb_array_length(p_values->'aliases')>30 then$a$; new_t text:=$a$jsonb_array_length(p_values->'aliases')>100 then$a$;
begin
 select pg_get_functiondef('private.admin_save_catalog_product(uuid,timestamp with time zone,jsonb,uuid[])'::regprocedure) into src;
 if position(new_t in src)>0 then return; end if;
 if position(old_t in src)=0 then raise exception 'alias limit anchor not found'; end if;
 execute replace(src,old_t,new_t);
end $patch$;
