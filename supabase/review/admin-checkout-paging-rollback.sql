-- 回復 admin-checkout-paging.sql（草稿，尚未執行）。把 admin_checkout 的清單段落改回原本的寫法，其他都不動，不影響任何訂單資料。
-- 新後台不用跟著退：沒有下一頁資料時只顯示已列出幾筆。可重跑；沒套用過就什麼都不改。找不到要改的文字就中止。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;flt text;k text;
 h1 text:=$b$,
  hits as(select * from tagged x where $b$;
 h2 text:=$b$), -- admin-checkout-paging：符合條件的全部，再切成每頁 200 筆
  page as(select * from hits x where p_payload->'before' is null or (x.created_at,x.id)<((p_payload#>>'{before,at}')::timestamptz,(p_payload#>>'{before,id}')::uuid)
   order by x.created_at desc,x.id desc limit 201)$b$;
 p text:=$b$from (select * from page x
     order by x.created_at desc,x.id desc limit 200) t),'[]'::jsonb),
   'matched',(select count(*) from hits),
   'next',case when (select count(*) from page)>200 then (select jsonb_build_object('at',y.created_at,'id',y.id) from (select * from page order by created_at desc,id desc limit 200) y order by y.created_at,y.id limit 1) end)$b$;
 o text:=$b$'settlement',t.meta->'settlement') order by t.created_at desc,t.id desc)$b$;
begin
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position('-- admin-checkout-paging' in src)>0 then
  foreach k in array array[h1,h2,p,o] loop
   if (length(src)-length(replace(src,k,'')))/length(k)<>1 then raise exception 'admin-checkout-paging rollback: text not found in admin_checkout';end if;
  end loop;
  flt:=split_part(split_part(src,h1,2),h2,1);
  src:=replace(src,h1||flt||h2,'');
  src:=replace(src,p,$a$from (select * from tagged x where $a$||flt||$a$
     order by x.created_at desc limit 200) t),'[]'::jsonb))$a$);
  src:=replace(src,o,$a$'settlement',t.meta->'settlement') order by t.created_at desc)$a$);
  execute src;
 end if;
end $patch$;
commit;
