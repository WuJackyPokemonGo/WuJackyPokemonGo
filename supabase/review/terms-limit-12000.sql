-- 條款上限：中文 4000 → 6000、英文 8000 → 12000 字元（Jacky 2026-12-15 授權準備草稿；尚未在正式環境執行）。
-- 原因：12/15 條款修訂後英文約 9,000 字元，超過 8000；之後跨條款決策還會再加字。
-- 只改 admin_checkout 設定驗證這兩個數字；canonical：self-checkout.sql。已套用就跳過（可重跑）；找不到原句就中止，不做任何修改。
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position($n$length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000 or length(coalesce(cfg->>'terms_en','')) not between 1 and 12000$n$ in src)=0 then
  if position($a$length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000 or length(coalesce(cfg->>'terms_en','')) not between 1 and 8000$a$ in src)=0 then raise exception 'terms-limit-12000 anchor not found in admin_checkout';end if;
  src:=replace(src,$a$length(coalesce(cfg->>'terms_zh','')) not between 1 and 4000 or length(coalesce(cfg->>'terms_en','')) not between 1 and 8000$a$,$b$length(coalesce(cfg->>'terms_zh','')) not between 1 and 6000 or length(coalesce(cfg->>'terms_en','')) not between 1 and 12000$b$);
  execute src;
 end if;
end $patch$;
