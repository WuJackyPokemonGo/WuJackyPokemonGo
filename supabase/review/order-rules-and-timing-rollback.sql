-- 回復 order-rules-and-timing.sql（草稿，尚未執行）。
-- 移除觸發器、兩個後台函式和公開設定多出的欄位。已經記在訂單上的 rules、payment_verified（和它的版本）和條款存檔都保留：
-- 其他功能不讀這些欄位，留著才不會遺失紀錄。可重跑。
begin;
set local lock_timeout='5s';
drop trigger if exists checkout_stamp_rules on public.app_settings;
drop function if exists private.checkout_stamp_rules();
drop function if exists public.admin_checkout_timing(text,jsonb);
drop function if exists private.admin_checkout_timing(text,jsonb);
drop function if exists private.checkout_payment_timing(uuid);
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position($b$'max_unpaid_per_buyer',(cfg->>'max_unpaid_per_buyer')::int,$b$ in src)>0 then
  execute replace(src,$b$'max_unpaid_per_buyer',(cfg->>'max_unpaid_per_buyer')::int,$b$,'');
 end if;
end $patch$;
commit;
