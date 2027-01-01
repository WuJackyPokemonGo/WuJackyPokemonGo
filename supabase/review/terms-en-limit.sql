-- 英文條款上限 4000 → 8000 字元（Jacky 2026-12-12）：16 條新條款的英文翻譯約 6,300 字元，中文約 2,250 字元。
-- 中文仍是 4000。只改 admin_checkout 設定驗證這一處；canonical：self-checkout.sql。已套用就跳過（可重跑）。
-- 若英文上限已放到 12000，也跳過，避免之後重跑這份舊修補檔時找不到 8000。
do $patch$
declare src text;
begin
 src:=pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure);
 if position($n$length(coalesce(cfg->>'terms_en','')) not between 1 and 8000$n$ in src)=0
    and position($t$length(coalesce(cfg->>'terms_en','')) not between 1 and 12000$t$ in src)=0 then
  if position($a$length(coalesce(cfg->>'terms_en','')) not between 1 and 4000$a$ in src)=0 then raise exception 'terms-en-limit anchor not found in admin_checkout';end if;
  src:=replace(src,$a$length(coalesce(cfg->>'terms_en','')) not between 1 and 4000$a$,$b$length(coalesce(cfg->>'terms_en','')) not between 1 and 8000$b$);
  execute src;
 end if;
end $patch$;
