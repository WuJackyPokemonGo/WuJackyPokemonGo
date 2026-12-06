-- LINE ID 改選填（Jacky 12/06：官方 LINE 後台看不到客人 ID，ID 只是同名時備用；LINE 名稱與 Email 仍必填）。
-- 正式套用：migration line_id_optional_20261206。canonical 在 supabase/review/self-checkout.sql。
-- customer_accounts.line_id 可為 null（原本的長度檢查遇 null 會通過，保留）；註冊與下單不再要求 LINE ID，空白存 null，
-- 訂單私人聯絡欄顯示「LINE ID: （未填）」。只改檢查與存法，不動既有資料。
alter table public.customer_accounts alter column line_id drop not null;

do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.create_customer_account()'::regprocedure);
 if position($x$length(btrim(coalesce(m->>'line_id','')))>100$x$ in src)=0 then
  if position($a$if length(btrim(coalesce(m->>'line_id',''))) not between 1 and 100 or $a$ in src)=0
   or position($b$values(new.id,btrim(m->>'line_id'),$b$ in src)=0 then raise exception 'create_customer_account anchors not found';end if;
  src:=replace(src,$a$if length(btrim(coalesce(m->>'line_id',''))) not between 1 and 100 or $a$,$a$if length(btrim(coalesce(m->>'line_id','')))>100 or $a$);
  src:=replace(src,$b$values(new.id,btrim(m->>'line_id'),$b$,$b$values(new.id,nullif(btrim(coalesce(m->>'line_id','')),''),$b$);
  src:=replace(src,'LINE ID, LINE name and email are required','LINE name and email are required');
  execute src;
 end if;
 src:=pg_get_functiondef('private.self_checkout(text,jsonb,text)'::regprocedure);
 if position($x$if length(btrim(coalesce(p_payload->>'line_id','')))>100$x$ in src)=0 then
  if position($a$if length(btrim(coalesce(p_payload->>'line_id',''))) not between 1 and 100$a$ in src)=0
   or position($b$'LINE ID: '||btrim(p_payload->>'line_id')||$b$ in src)=0
   or position($c$jsonb_build_object('line_id',btrim(p_payload->>'line_id'),$c$ in src)=0 then raise exception 'self_checkout anchors not found';end if;
  src:=replace(src,$a$if length(btrim(coalesce(p_payload->>'line_id',''))) not between 1 and 100$a$,$a$if length(btrim(coalesce(p_payload->>'line_id','')))>100$a$);
  src:=replace(src,$b$'LINE ID: '||btrim(p_payload->>'line_id')||$b$,$b$'LINE ID: '||coalesce(nullif(btrim(p_payload->>'line_id'),''),'（未填）')||$b$);
  src:=replace(src,$c$jsonb_build_object('line_id',btrim(p_payload->>'line_id'),$c$,$c$jsonb_build_object('line_id',nullif(btrim(coalesce(p_payload->>'line_id','')),''),$c$);
  execute src;
 end if;
end $patch$;
