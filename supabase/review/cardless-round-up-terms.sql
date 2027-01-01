-- 購物餘額和無卡存款存到整百：條款第 8、10、17 條的草稿，中英日（2026-12-31 晚間版）。和程式分開；條款要 Jacky 本人同意才能用。
-- 現在不能執行：最前面會直接中止。同意後拿掉那一行並填上新的版本號；換版本後客人要重新勾選同意條款。
-- 依據：第 10 條增補，和第 17 條「每筆訂單至少須支付…海外付款不自動折抵」這幾句，照 GPT 12/31 17:11 的三語稿（總管轉達 Jacky 17:21 核准）。第 8 條和第 17 條其他句子是草稿，還要 Jacky 看過；第 17 條保留了正式條款原有的「不可轉讓」「部分退款按比例」。
-- 第 8、10 條只在最後面加字；第 17 條整條換掉（舊的「不併用、只套一項」已不適用）。其他條文一個字都不動。要和 member-credit.sql、discount-minimum.sql、網頁同一天上線。
-- 第 17 條中英文照這份既有草稿整條替換，寫法和第 8、10 條相同：存在 self_checkout 的 terms_zh／terms_en，一行一條。這份仍然不能執行，也不改正式條款。
-- 部分退款程式已照 D=B：依整張單原本現金和餘額比例拆建議金額，店主可改，改了要再確認並留原因。下面第 17 條退款句子仍是先前草稿原文，沒有另寫新的法律文字。
-- 英文上限：先套用 terms-limit-12000.sql（中文 6000、英文 12000），再套用這一份。
-- 日文：下面是第 8、10、17、18 條的日文稿，不是整份條款。第 8、10、17 條照 Dot 12/31 20:49 的修正文；第 17 條退款那兩句還沒定案，照舊。第 18 條（球種）的中英文另外上線，不在這份 SQL，日文照它的中文寫。都還沒給日文母語者看過。
-- 日文怎麼上線：這份 SQL 不寫入日文，不能只放這幾條，會讓日文客人少看其他條文。要等第 1～18 條日文都齊、Jacky 看過，再另寫一份 SQL，把整份存進 terms_ja，並把 terms_ja_version 設成當時的 terms_version（要先套用 member-credit.sql）。
--   兩個版本一致時，結帳頁和購買須知的日文版才會顯示日文條款；沒有或版本不同就顯示英文。之後中英文一改版本，日文會自動退回英文，直到日文也更新。
--   第 8 条 カードレス入金の場合は、割引とストアクレジットを適用した後の商品代金を基準とします。金額が100台湾ドルの倍数でない場合は、決済画面で差額をご確認いただき、同意欄にチェックを入れたうえで、次の100台湾ドルの倍数に切り上げた金額を入金してください。差額は通常、ストアクレジットとして残高に加算されます。現金での返金をご希望の場合は、公式 LINE @WuJacky へお問い合わせください。同意されない場合は、別のお支払い方法をお選びください。
--   第 10 条 カードレス入金では、実際に入金した金額を報告し、取引明細を保管してください。店舗が入金を確認した後、差額の取り扱いに同意済みで、支払報告が完了しており、報告した金額と実際の入金額がいずれも決済画面に表示された入金指定額と一致し、問題が確認されなかった場合に限り、差額を会員アカウントのストアクレジット残高に自動で加算します。それ以外の場合は店舗が確認のうえ対応し、自動加算は行いません。注文履歴とストアクレジットの利用・増減履歴は会員ページで確認できます。
--   第 17 条 割引とストアクレジット｜各注文には、適用条件を満たすキャンペーン割引のうち、割引額が最も大きいものを一つだけ自動で適用し、その後にストアクレジットを充当します。キャンペーン割引の適用に必要な最低購入金額と利用期限は、各キャンペーンの表示に従います。海外決済にはキャンペーン割引を自動適用しません。個人向け割引は付与された本人の会員アカウントで一度のみ使用でき、譲渡や換金はできません。支払前に注文が取り消された場合、または支払期限までに入金がなかった場合、使用したストアクレジットは自動で残高に戻ります。使用した割引も再利用できる状態に戻りますが、利用期限を過ぎた割引は対象外です。ストアクレジットに有効期限や最低購入金額はなく、複数回に分けて利用できます。各注文では最低1台湾ドルのお支払いが必要です。カードレス入金を選択した場合は、利用可能なストアクレジットを自動で最大限充当し、残りのお支払額を、充当可能な範囲内で最も小さい100台湾ドルの正の倍数にします。そのような金額にできない場合は、今回の注文にはストアクレジットを使用しません。未使用のストアクレジットは残高に残り、次回以降に利用できます。海外決済にはストアクレジットを自動で充当しません。店舗から補償として付与されたストアクレジットは購入代金への充当にのみ利用でき、現金には換えられません。お客様が過払いした金額から生じたストアクレジットについて、現金での返金をご希望の場合は、公式 LINE @WuJacky へお問い合わせください。返金対象の商品について、実際に支払った現金分は現金で返金し、使用したストアクレジット分はストアクレジットとして返還します。一部商品の返金の場合は、各商品の割引前価格の割合に応じて両方の金額を按分します。法令に基づき返金を受ける権利は、これらの規定によって制限されません。
--   第 18 条 商品にボールの種類の記載がない場合は、実際にお渡しするボールの種類となります。商品画像はイメージです。商品の仕様が明記されている場合、または取引について別途取り決めがある場合は、その記載および取り決めに従います。
begin;
do $draft$
declare c jsonb;zh text;en text;n int;z text;e text;new_version text:='<<新的條款版本>>';cap int;
begin
 raise exception 'cardless-round-up-terms: draft only, owner approval is missing';
 select value into c from public.app_settings where key='self_checkout' for update;
 if c->>'terms_version' is distinct from '2027-01-01' then raise exception 'terms changed since this draft: %',c->>'terms_version';end if;
 if new_version like '<<%' then raise exception 'set the new terms version first';end if;
 zh:=c->>'terms_zh';en:=c->>'terms_en';
 -- 正式條款已是 19 條。這份只改第 8、10、17 條，第 18、19 條和其他條文不動。
 if (select count(*) from regexp_matches(zh,'(^|\n)[0-9]+\. ','g'))<>19 or (select count(*) from regexp_matches(en,'(^|\n)[0-9]+\. ','g'))<>19 then raise exception 'expected 19 clauses';end if;
 if coalesce(substring(zh from '(?:^|\n)17\. ([^\n]*)'),'') not like '%折扣%' then raise exception 'clause 17 is not the discount clause';end if;
 if (select count(*) from regexp_matches(zh,'(^|\n)18\. [^\n]*','g'))<>1 or (select count(*) from regexp_matches(zh,'(^|\n)19\. [^\n]*','g'))<>1 or (select count(*) from regexp_matches(en,'(^|\n)18\. [^\n]*','g'))<>1 or (select count(*) from regexp_matches(en,'(^|\n)19\. [^\n]*','g'))<>1 then raise exception 'clause 18 or 19 missing';end if;
 for n,z,e in select * from (values
  (8,'無卡存款以折扣和購物餘額折抵後的商品金額為準。金額有零頭時，請先在結帳頁確認差額並勾選同意，再存到整百元。差額預設轉為購物餘額；如需退還現金，請透過 LINE 官方帳號 @WuJacky 聯繫。不同意請改用其他付款方式。',
   ' For cardless deposits, use the item total after discounts and store credit. If it isn’t a multiple of NT$100, check the difference and agree at checkout, then round your deposit up to the next NT$100. By default the difference becomes store credit; if you would like it back in cash, contact us on official LINE @WuJacky. If you don’t agree, choose another payment method.'),
  (10,'無卡存款請回報實際存入金額並保留明細。確認收款後，若已同意差額處理、已完成付款回報、回報與實際收款均等於應存金額，且未發現異常，差額會自動加到會員帳號的購物餘額。其他情況由店家核對及處理，不會自動轉入，可於會員頁查看訂單及餘額紀錄。',
   ' For cardless deposits, report the actual amount deposited and keep your receipt. After payment is confirmed, the difference is automatically added to your member account''s store credit if you agreed to the arrangement, submitted your payment report, both the reported and received amounts match the required deposit, and no issues were flagged. Otherwise, the shop will review and handle it manually. Check your orders and credit activity on your member page.'),
  (17,'折扣與購物餘額｜每筆訂單自動套用一項符合條件且折最多的促銷折扣，再用購物餘額折抵；促銷折扣的最低消費和期限以各活動標示為準，海外付款不自動套用促銷折扣。個人折扣限本人會員帳號使用一次，不可轉讓或兌換現金；訂單在付款前取消或逾期未付款，折扣和用掉的購物餘額會自動歸還，但折扣已過使用期限的除外。購物餘額沒有使用期限和最低消費，可以分次使用。每筆訂單至少須支付 NT$1。使用無卡存款時，在可用購物餘額範圍內，會自動折抵至最低可達且大於零的 NT$100 整數倍；若無法折抵至上述金額，本次不使用餘額，未使用餘額保留至下次。海外付款不自動折抵。店家補償的餘額只能購物折抵，不能換現金；您多付款項形成的餘額，如需退還現金，請透過 LINE 官方帳號 @WuJacky 聯繫。退款時，符合退款條件的品項，其實付現金部分退還現金、所用購物餘額部分歸還為購物餘額；只退部分品項時，兩者均依各品項原價比例分攤計算。依法應退還的款項不受影響。',
   'Discounts and store credit | Each order automatically gets the one eligible promotional discount that saves the most, then store credit is applied. Minimum spend and end dates follow each promotion, and promotional discounts are not applied automatically to overseas payments. A personal discount can be used once, only by the member it was given to, and can''t be transferred or exchanged for cash. If an order is cancelled before payment or expires unpaid, the discount and any store credit used are returned automatically, unless the discount has passed its end date. Store credit has no expiry or minimum spend and can be used over several orders. At least NT$1 must remain payable per order. For cardless deposits, available store credit is applied to the greatest extent possible while leaving the lowest achievable positive multiple of NT$100 payable. If no such amount can be reached, no credit is used on this order. Unused credit stays in your account. Store credit is not automatically applied to overseas payments. Credit given by the shop is for purchases only and cannot be exchanged for cash. For credit from money you overpaid, contact us on official LINE @WuJacky if you would like it back in cash. For eligible refunds, the cash portion paid is refunded in cash and the store credit portion used is returned as store credit. For partial item refunds, both portions are allocated proportionally using the items'' original prices. Refunds required by law are not affected.')) x(n,z,e) loop
  if (select count(*) from regexp_matches(zh,'(^|\n)'||n||'\. [^\n]*','g'))<>1 or (select count(*) from regexp_matches(en,'(^|\n)'||n||'\. [^\n]*','g'))<>1 then raise exception 'clause % not found exactly once',n;end if;
  if n=17 then zh:=regexp_replace(zh,'(^|\n)17\. [^\n]*','\1'||'17. '||z);en:=regexp_replace(en,'(^|\n)17\. [^\n]*','\1'||'17. '||e);
  else zh:=regexp_replace(zh,'((^|\n)'||n||'\. [^\n]*)','\1'||z);en:=regexp_replace(en,'((^|\n)'||n||'\. [^\n]*)','\1'||e);end if;
 end loop;
 -- 英文會超過現在的 8,000 字上限：要先放寬 admin_checkout 的字數限制，不然後台之後存不了設定。
 cap:=substring(pg_get_functiondef('private.admin_checkout(text,jsonb)'::regprocedure) from $r$terms_en',''\)\) not between 1 and (\d+)$r$)::int;
 if length(zh)>(case when cap>=12000 then 6000 else 4000 end) or length(en)>coalesce(cap,8000) then raise exception 'terms too long: % / % (limit %)',length(zh),length(en),cap;end if;
 update public.app_settings set value=value||jsonb_build_object('terms_zh',zh,'terms_en',en,'terms_version',new_version),updated_at=now() where key='self_checkout';
end $draft$;
commit;
