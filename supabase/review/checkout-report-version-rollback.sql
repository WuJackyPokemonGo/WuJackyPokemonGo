-- 回復 checkout-report-version.sql（草稿，尚未執行）。拿掉回報時更新版本時間的那一行，其他都不動。
-- 已經更新過的版本時間留著，不影響任何功能。可重跑；沒套用過就什麼都不改。找不到要拿掉的文字就中止。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;
 b text:=$b$  update public.orders set updated_at=clock_timestamp() where id=oid; -- checkout-report-version：回報算一次修改，舊畫面不能直接取消
$b$;
begin
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position('-- checkout-report-version' in src)>0 then
  if position(b in src)=0 then raise exception 'checkout-report-version rollback: text not found in self_checkout';end if;
  execute replace(src,b,'');
 end if;
end $patch$;
commit;
