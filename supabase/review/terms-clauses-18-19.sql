-- 購物條款第 18、19 條草稿（中英）。正式條款只存在 public.app_settings 的 self_checkout
-- （terms_version／terms_zh／terms_en），由 self-checkout 的 config 公開讀出。本檔不改第 1～17 條。
-- 現在不能執行：最前面會直接中止。第 18 條用 2026-12-31 核准的中英文；格式改成與現行條款相同的一行一條。
-- 正式設定目前沒有 terms_ja，日文訪客看英文，所以這份不寫入日文。
-- 第 19 條依指定文意改成與現行條款相同的「一行一條」格式。
-- 新版本：2027-01-01（沿用日期版號）。換版本後客人要重新勾選同意條款。
-- 英文會超過現在的 8000 字上限：先套用 terms-en-limit-12000.sql，再套用這一份。
-- 本檔只放在 repo，不要對正式環境執行。
begin;
do $draft$
declare c jsonb;zh text;en text;new_version text:='2027-01-01';
 zh18 text:=$z18$18. 球種｜商品未標示球種者，以實際交付為準；商品圖片僅供示意。若已明確標示商品規格或另有交易約定，仍依該標示及約定為準。$z18$;
 en18 text:=$e18$18. Poké Ball Type | If no Poké Ball type is specified for a product, the type actually delivered applies. Product images are for illustration only. Any expressly stated product specifications or agreed transaction terms still apply.$e18$;
 zh19 text:=$z19$19. 付款後反悔取消｜若您在付款後、交貨前改變心意，且原因與本店無關，本店原則上會照常交貨。若您仍決定取消，未交付品項的實付金額預設退為本站購物餘額；如您要求退回現金，本店將依法退還。已交付的品項，不接受因反悔提出的退款，但法律另有規定者從其規定；保固問題依第 13、14 條處理。屬於本店責任的情況（第 11 條付款確認後超過 48 小時仍未交付、第 14 條保固期內無法修復），仍依該條規定退還現金。本條不影響消費者依法享有的權利。$z19$;
 en19 text:=$e19$19. Change-of-mind cancellations after payment | If you change your mind after payment but before delivery, for reasons unrelated to our store, we will normally proceed with delivery as scheduled. If you still wish to cancel, the amount actually paid for the undelivered items will be refunded as store credit by default. If you request a cash refund, we will refund you in accordance with the law. Items already delivered are not eligible for change-of-mind refunds, except where the law provides otherwise. Warranty issues are handled under items 13 and 14. Where our store is responsible (item 11: not delivered more than 48 hours after payment confirmation; item 14: an issue that cannot be fixed within the warranty period), cash refunds are issued under those items. This article does not affect consumers' statutory rights.$e19$;
 cap int;
begin
 raise exception 'terms-clauses-18-19: draft only, owner approval is missing';
 if zh18 like '%TODO%' or en18 like '%TODO%' then raise exception 'clause 18 approved text is still a TODO placeholder';end if;
 select value into c from public.app_settings where key='self_checkout' for update;
 if c->>'terms_version' is distinct from '2026-12-29' then raise exception 'terms changed since this draft: %',c->>'terms_version';end if;
 zh:=c->>'terms_zh';en:=c->>'terms_en';
 if (select count(*) from regexp_matches(zh,'(^|\n)17\. [^\n]*','g'))<>1 or (select count(*) from regexp_matches(en,'(^|\n)17\. [^\n]*','g'))<>1 then raise exception 'clause 17 not found exactly once';end if;
 if zh ~ '(^|\n)18\. ' or en ~ '(^|\n)18\. ' or zh ~ '(^|\n)19\. ' or en ~ '(^|\n)19\. ' then raise exception 'clause 18 or 19 already present';end if;
 if (select count(*) from regexp_matches(zh,'(^|\n)[0-9]+\. [^\n]*','g'))<>17 or (select count(*) from regexp_matches(en,'(^|\n)[0-9]+\. [^\n]*','g'))<>17 then raise exception 'expected 17 existing clauses';end if;
 zh:=zh||E'\n'||zh18||E'\n'||zh19;
 en:=en||E'\n'||en18||E'\n'||en19;
 cap:=substring(pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure) from $r$terms_en',''\)\) not between 1 and (\d+)$r$)::int;
 if length(zh)>4000 or length(en)>coalesce(cap,8000) then raise exception 'terms too long: % / % (limit %)',length(zh),length(en),cap;end if;
 update public.app_settings set value=value||jsonb_build_object('terms_zh',zh,'terms_en',en,'terms_version',new_version),updated_at=now() where key='self_checkout';
end $draft$;
commit;
