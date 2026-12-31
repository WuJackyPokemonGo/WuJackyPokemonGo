-- 購物餘額和無卡存款存到整百：條款第 8、10、17 條的草稿，中英日（2026-12-31 晚間版）。和程式分開；條款要 Jacky 本人同意才能用。
-- 現在不能執行：最前面會直接中止。同意後拿掉那一行並填上新的版本號；換版本後客人要重新勾選同意條款。
-- 依據：GPT 12/31 14:23 的三語稿，加上 Jacky 15:49（差額預設轉購物餘額、要退現金找官方 LINE）和 15:51（名稱）的決定。
-- 第 8、10 條只在最後面加字；第 17 條整條換掉（舊的「不併用、只套一項」已不適用）。其他條文一個字都不動。要和 member-credit.sql、discount-minimum.sql、網頁同一天上線。
-- 收過款後的退款規則還沒定案，第 17 條只寫「依法應退還的照退、由店家處理」，不承諾細節。
-- 日文：目前只有這三條的日文稿，不是整份條款。整份日文條款備妥後，用 terms_ja 和 terms_ja_version（要等於條款版本）存進設定，結帳頁和購買須知就會顯示；沒有就照舊顯示英文。
--   第 8 条 ご希望の支払方法がカードレス入金の場合は、割引およびストアクレジット充当後の商品代金を基準とします。端数がある場合は、画面で差額を確認し同意のうえ、ちょうど100台湾ドル単位に切り上げて入金してください。差額は原則としてストアクレジットになります。現金での返金をご希望の場合は、公式LINE @WuJacky までご連絡ください。
--   第 10 条 カードレス入金の場合は実際の入金額を報告し、取引明細を保管してください。入金の確認後、同意いただいた差額を会員アカウントのストアクレジットに加算します。金額が一致しない場合は自動で加算せず、店舗が確認します。
--   第 17 条 各注文には、条件を満たす最もお得なキャンペーン割引を一つだけ適用し、その後ストアクレジットを充当します。割引の最低購入金額と期限は各キャンペーンの表示に従います。ストアクレジットに有効期限や最低購入金額はなく、複数回に分けて利用できますが、各注文で最低 NT$1 のお支払いが必要です。カードレス入金ではちょうど100台湾ドル単位になる場合のみ充当し、海外決済には自動適用しません。未入金の注文がキャンセルされた場合は自動で返還します。店舗による補償分は購入時の充当に限り、換金できません。お客様が多くお支払いになった分の現金での返金は、公式LINE @WuJacky までご連絡ください。法令に基づく返金の権利に影響はありません。
begin;
do $draft$
declare c jsonb;zh text;en text;n int;z text;e text;new_version text:='<<新的條款版本>>';
begin
 raise exception 'cardless-round-up-terms: draft only, owner approval is missing';
 select value into c from public.app_settings where key='self_checkout' for update;
 if c->>'terms_version' is distinct from '2026-12-29' then raise exception 'terms changed since this draft: %',c->>'terms_version';end if;
 if new_version like '<<%' then raise exception 'set the new terms version first';end if;
 zh:=c->>'terms_zh';en:=c->>'terms_en';
 -- 第 17 條要整條換掉，先確認它現在真的是折扣那一條。
 if coalesce(substring(zh from '(?:^|\n)17\. ([^\n]*)'),'') not like '%折扣%' then raise exception 'clause 17 is not the discount clause';end if;
 for n,z,e in select * from (values
  (8,'無卡存款以折扣和購物餘額折抵後的商品金額為準。金額有零頭時，請先在結帳頁確認差額並勾選同意，再存到整百元。差額預設轉為購物餘額；如需退還現金，請透過 LINE 官方帳號 @WuJacky 聯繫。不同意請改用其他付款方式。',
   ' For cardless deposits, use the item total after discounts and store credit. If it isn’t a multiple of NT$100, check the difference and agree at checkout, then round your deposit up to the next NT$100. By default the difference becomes store credit; if you would like it back in cash, contact us on official LINE @WuJacky. If you don’t agree, choose another payment method.'),
  (10,'無卡存款請回報實際存入金額並保留明細。確認收款後，您同意的差額會加到會員帳號的購物餘額。金額不符時不會自動轉入，由店家核對。',
   ' For cardless deposits, report the amount you deposited and keep your receipt. Once we confirm payment, the difference you agreed to is added to the store credit on your member account. If the amounts don’t match, nothing is added automatically and we will check it.'),
  (17,'每筆訂單自動套用一項符合條件且折最多的促銷折扣，再用購物餘額折抵；促銷折扣的最低消費和期限以各活動標示為準。購物餘額沒有使用期限和最低消費，可以分次使用，每筆訂單至少付 NT$1；無卡存款只折到剛好整百元，海外付款不自動折抵。還沒收款的訂單取消時，用掉的餘額自動歸還。店家補償的餘額只能購物折抵，不能換現金；您多付款項形成的餘額，如需退還現金，請透過 LINE 官方帳號 @WuJacky 聯繫。依法應退還的款項不受影響。',
   'Each order automatically gets the one eligible promotional discount that saves the most, then store credit is applied. Minimum spend and end dates follow each promotion. Store credit has no expiry or minimum spend and can be used over several orders; at least NT$1 stays payable on each. For cardless deposits it only applies when the total comes to a full NT$100, and it is not applied automatically to overseas payments. If an unpaid order is cancelled, the credit used is returned automatically. Credit given by the shop is for purchases only and cannot be exchanged for cash. For credit from money you overpaid, contact us on official LINE @WuJacky if you would like it back in cash. Refunds required by law are not affected.')) x(n,z,e) loop
  if (select count(*) from regexp_matches(zh,'(^|\n)'||n||'\. [^\n]*','g'))<>1 or (select count(*) from regexp_matches(en,'(^|\n)'||n||'\. [^\n]*','g'))<>1 then raise exception 'clause % not found exactly once',n;end if;
  if n=17 then zh:=regexp_replace(zh,'(^|\n)17\. [^\n]*','\1'||'17. '||z);en:=regexp_replace(en,'(^|\n)17\. [^\n]*','\1'||'17. '||e);
  else zh:=regexp_replace(zh,'((^|\n)'||n||'\. [^\n]*)','\1'||z);en:=regexp_replace(en,'((^|\n)'||n||'\. [^\n]*)','\1'||e);end if;
 end loop;
 if length(zh)>4000 or length(en)>8000 then raise exception 'terms too long: % / %',length(zh),length(en);end if;
 update public.app_settings set value=value||jsonb_build_object('terms_zh',zh,'terms_en',en,'terms_version',new_version),updated_at=now() where key='self_checkout';
end $draft$;
commit;
