-- 無卡存款存到整百：條款第 8、10、17 條的增補稿（2026-12-31 草稿）。和程式分開；條款文字要 Jacky 本人同意才能用。
-- 現在不能執行：英文還沒有定稿，最前面會直接中止。定稿後要一起改中文、英文和版本號，客人會需要重新同意條款。
-- 待確認：畫面用字是「折扣」（綁會員、自動套用，沒有輸入碼的欄位），下面原稿寫「折扣碼」，要統一。
-- 第 10 條原稿寫「發送至訂單信箱」，目前沒有寄信功能，先寫成「顯示於會員頁的訂單」。
begin;
do $draft$
declare c jsonb;zh text;n int;t text;
begin
 raise exception 'cardless-round-up-terms: draft only, English text and owner approval are missing';
 select value into c from public.app_settings where key='self_checkout' for update;
 if c->>'terms_version' is distinct from '2026-12-29' then raise exception 'terms changed since this draft: %',c->>'terms_version';end if;
 zh:=c->>'terms_zh';
 for n,t in select * from (values
  (8,'兩種無卡存款均以折扣後的商品應付額為準。若金額不是整百元，請向上存至最近的整百元。多存的差額將發給等額、無使用期限的折扣碼，不另退現金。請先確認商品應付額、ATM 存款額與可取得的折扣金額再選用。若不同意，請改選其他付款方式。'),
  (10,'請回報實際存入金額，並保留明細。確認收款後，依訂單顯示的整百差額發放一組折扣碼，顯示於會員頁的訂單。若金額不符、重複付款或訂單已取消，請勿再付款，請透過官方 LINE 提供單號及明細，由專人核對。'),
  (17,'無卡存款差額折扣碼面額等於本次依指示多存的差額，無使用期限，不兌換現金。商品退款以折後商品實付額計算。整百差額另行核對，不重複計入商品退款。')) x(n,t) loop
  if (select count(*) from regexp_matches(zh,'(^|\n)'||n||'\. [^\n]*','g'))<>1 then raise exception 'clause % not found exactly once',n;end if;
  zh:=regexp_replace(zh,'((^|\n)'||n||'\. [^\n]*)','\1'||t);
 end loop;
 if length(zh)>4000 then raise exception 'terms_zh too long';end if;
 -- 英文定稿後在這裡用同樣方式處理 terms_en，再一次寫回 terms_zh、terms_en、terms_version。
end $draft$;
rollback;
