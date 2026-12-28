-- 後台自助訂單清單可以載入更多（2026-12-28 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 問題：某個分頁或搜尋結果超過 200 筆時，private.admin_checkout('list') 只回最新 200 筆，沒有下一頁。
-- 做法：只改 admin_checkout 的清單段落。
--   可以多帶 before＝{at,id}：只回比這一筆更早的 200 筆。沒帶就和原本一樣，從最新開始。
--   多回 matched（符合目前分頁和搜尋的總筆數）、next（下一頁要帶的 before；沒有更多就是 null）。
--   同一時間成立的訂單加上 id 排序，翻頁不會漏也不會重複。分頁件數、篩選條件、每頁 200 筆、權限都不變。
-- 新舊都能用：舊後台不帶 before、不看多出來的欄位；新後台遇到還沒套用的資料庫，只顯示已列出幾筆、不出現「載入更多」。
-- 順序：和其他草稿先後不影響，可重跑。退回：supabase/review/admin-checkout-paging-rollback.sql。
begin;
set local lock_timeout='5s';
do $patch$
declare src text;flt text;
 a text:=$a$ else 'other' end state from rows)$a$;
 f1 text:=$a$from (select * from tagged x where $a$;
 f2 text:=$a$
     order by x.created_at desc limit 200) t),'[]'::jsonb))$a$;
 o text:=$a$'settlement',t.meta->'settlement') order by t.created_at desc)$a$;
 k text;
begin
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position('-- admin-checkout-paging' in src)=0 then
  foreach k in array array[a,f1,f2,o] loop
   if (length(src)-length(replace(src,k,'')))/length(k)<>1 then raise exception 'admin-checkout-paging: list anchor not found in admin_checkout';end if;
  end loop;
  flt:=split_part(split_part(src,f1,2),f2,1);
  src:=replace(src,f1||flt||f2,$b$from (select * from page x
     order by x.created_at desc,x.id desc limit 200) t),'[]'::jsonb),
   'matched',(select count(*) from hits),
   'next',case when (select count(*) from page)>200 then (select jsonb_build_object('at',y.created_at,'id',y.id) from (select * from page order by created_at desc,id desc limit 200) y order by y.created_at,y.id limit 1) end)$b$);
  src:=replace(src,o,$b$'settlement',t.meta->'settlement') order by t.created_at desc,t.id desc)$b$);
  src:=replace(src,a,a||$b$,
  hits as(select * from tagged x where $b$||flt||$b$), -- admin-checkout-paging：符合條件的全部，再切成每頁 200 筆
  page as(select * from hits x where p_payload->'before' is null or (x.created_at,x.id)<((p_payload#>>'{before,at}')::timestamptz,(p_payload#>>'{before,id}')::uuid)
   order by x.created_at desc,x.id desc limit 201)$b$);
  execute src;
 end if;
end $patch$;
commit;
