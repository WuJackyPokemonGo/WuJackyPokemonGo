-- 無卡存款存到整百：條款第 8、10、17 條的增補稿（2026-12-31 草稿）。和程式分開；條款要 Jacky 本人同意才能用。
-- 現在不能執行：最前面會直接中止。同意後拿掉那一行並填上新的版本號；換版本後客人要重新勾選同意條款。
-- 只在第 8、10、17 條的最後面加字，其他條文一個字都不動。要和 member-credit.sql、網頁同一天上線。
-- 注意：規則已改成可分次用的補償餘額，第 17 條這份文字（不能併用、只套一項）已過時，要等重寫的定稿。
begin;
do $draft$
declare c jsonb;zh text;en text;n int;z text;e text;new_version text:='<<新的條款版本>>';
begin
 raise exception 'cardless-round-up-terms: draft only, owner approval is missing';
 select value into c from public.app_settings where key='self_checkout' for update;
 if c->>'terms_version' is distinct from '2026-12-29' then raise exception 'terms changed since this draft: %',c->>'terms_version';end if;
 if new_version like '<<%' then raise exception 'set the new terms version first';end if;
 zh:=c->>'terms_zh';en:=c->>'terms_en';
 for n,z,e in select * from (values
  (8,'兩種無卡存款均以折扣後的商品應付金額為準。若金額不是整百元，請在 ATM 向上存至最近的整百元。多存的差額會轉為等額會員折扣，不退現金。若不同意，請改用其他付款方式。',
   ' For either cardless deposit option, use the item total after discounts. If it isn’t a multiple of NT$100, round it up to the next NT$100 at the ATM. The difference becomes a discount of the same value on your member account and won’t be refunded in cash. If you don’t agree, choose another payment method.'),
  (10,'請回報實際存入金額並保留明細。確認收款後，本筆訂單的整百差額會轉為等額折扣，綁定您的會員帳號，並顯示於會員頁的該筆訂單中。',
   ' Report the amount you deposited and keep your receipt. Once we confirm payment, we’ll add a discount equal to the rounding difference to your member account. You’ll see it in the order details on your member page.'),
  (17,'無卡存款差額折扣限本人會員帳號使用，無使用期限，不受促銷最低消費門檻限制，不能與其他折扣併用，也不兌換現金。下次使用同一帳號結帳時，系統會自動套用最優惠的一項折扣。若套用其他折扣，差額折扣會保留供日後使用。',
   ' The discount for your cardless deposit difference is tied to your member account. It never expires, has no promotional minimum spend and can’t be combined with other discounts or exchanged for cash. At your next checkout with the same account, the best available discount will apply automatically. If another discount applies, this one will remain available for later.')) x(n,z,e) loop
  if (select count(*) from regexp_matches(zh,'(^|\n)'||n||'\. [^\n]*','g'))<>1 or (select count(*) from regexp_matches(en,'(^|\n)'||n||'\. [^\n]*','g'))<>1 then raise exception 'clause % not found exactly once',n;end if;
  zh:=regexp_replace(zh,'((^|\n)'||n||'\. [^\n]*)','\1'||z);en:=regexp_replace(en,'((^|\n)'||n||'\. [^\n]*)','\1'||e);
 end loop;
 if length(zh)>4000 or length(en)>8000 then raise exception 'terms too long: % / %',length(zh),length(en);end if;
 update public.app_settings set value=value||jsonb_build_object('terms_zh',zh,'terms_en',en,'terms_version',new_version),updated_at=now() where key='self_checkout';
end $draft$;
commit;
