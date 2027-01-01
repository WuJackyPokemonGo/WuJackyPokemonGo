-- 英文條款上限 8000 → 12000 字元。中文仍是 4000。
-- 原因：現行英文條款約 7,781 字元；加上第 18、19 條後會超過 8000，後台之後會存不了設定。
-- 只改 admin_checkout 設定驗證這一處；canonical：self-checkout.sql。已套用就跳過（可重跑）。
-- 找不到 8000 或已是 12000 以外的上限就中止，不做任何修改。
-- 本檔只放在 repo，不要在未同意前對正式環境執行。
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position($n$length(coalesce(cfg->>'terms_en','')) not between 1 and 12000$n$ in src)=0 then
  if position($a$length(coalesce(cfg->>'terms_en','')) not between 1 and 8000$a$ in src)=0 then raise exception 'terms-en-limit-12000 anchor not found in admin_checkout';end if;
  src:=replace(src,$a$length(coalesce(cfg->>'terms_en','')) not between 1 and 8000$a$,$b$length(coalesce(cfg->>'terms_en','')) not between 1 and 12000$b$);
  execute src;
 end if;
end $patch$;
