-- 購物餘額第一階段＋無卡存款存到整百（2026-12-31 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 需要先有 self-checkout.sql（現在的正式版本）和 discounts.sql。可重跑。不用改 Edge Function。
-- 開關：套用後結帳設定會多 credit，網頁才會用餘額、才會請客人存到整百；沒套用時網頁維持現在的行為。
-- 餘額＝流水帳加總，不另存數字，隨時可以重算。流水帳只能新增，不能改、不能刪；更正要再記一筆。
--   grant 發放（整百差額、客人多付、店主補償、舊折扣轉入）、hold 下單鎖住、use 收款後確定使用（金額 0）、return 沒收款就取消時歸還、
--   restore 收過款的訂單退款時歸還、restore_undo 撤回歸還、cash_out 退現金（預留時就扣）、cash_out_cancel 取消預留加回、adjust 店主更正。
-- 兩種來源分開記：每一筆的 cash 是其中屬於「客人多付的現金」的部分，其餘是「店家補償」。客人只看到一個餘額；後台兩個數字都看得到。
--   下單先扣店家補償，再扣客人的現金，客人的錢留到最後；歸還時先還客人的現金。兩種各自不能變負數。
--   退現金只能從「客人多付的現金」扣，店家補償不能換現金。分兩段：先預留（馬上扣住，客人結帳和別的退款都用不到）→ 店主自己用 LINE Pay、街口或轉帳退
--   → 填實際退款時間和交易序號末 5 碼確認；沒退成就取消，加回餘額。
--   預留後要先按「開始退款」（cash_out_start）：同一筆只有第一個按到的頁面會拿到 started_now，才會看到「現在去退錢」；重送、別的頁面只會看到要先查有沒有退過。
--   資料庫能保證不重複扣帳，保證不了外部不重複轉帳，所以每次回應都帶這一筆的最新狀態（request）和退款編號，讓店主付款前核對。
--  同一位會員一次只能有一筆預留。這裡只記錄，不串金流。
--   有填訂單的是「這張單的差額退款」，不能超過這張單多付、還沒退的；沒填的是「會員餘額退款」，只受客人現金總額限制。
-- 金額：原價 → 全館或個人折扣中折最多的一種 → S → 扣餘額 → 應付 P。沒有門檻、沒有期限、可分次用，每筆至少付 1 元。海外付款不扣。
--   無卡存款只扣到 P 剛好整百且大於 0，扣不到就不扣；P 有零頭時客人同意後存到整百，差額在確認收款時轉成餘額。
-- 下單：網頁送來客人看到的金額（credit），這裡重算，不同就回 PT409、不成立。舊網頁沒送的，訂單照舊成立、不扣餘額，也不會自動發差額。
-- 鎖：只有會減少餘額的動作（下單、店主扣減）鎖會員；發放和歸還只新增一筆，不用等，所以不會互相卡死。
-- 取消：沒收過款的訂單變成已取消時（客人、店主、逾期自動取消）自動歸還一次。收過款的由店主按「退款歸還餘額」（restore）：要先記錄實際退款，可分次，合計不能超過這張單用掉的。差額不自動收回。
--   還過餘額的訂單不能撤回退款、恢復交付（checkout_credit_guard 擋住所有路徑）；要恢復，先用 restore_undo 扣回，客人已經花掉、不夠扣就會被拒絕。
--   鎖的順序一律先訂單、再會員，和自動流程相同。
--   先登錄收款、作廢後才取消的，也算收過款，同樣用 restore。
-- 退款規則（Jacky 12/31）：實付的部分退現金，用掉的餘額還成購物餘額。目前全部人工：private.credit_rules.refund_mode＝manual。full 是整筆實收都退完、標成已退款時，自動歸還剩下的；部分退款一律人工。
-- 部分退款拆分（D=B，2027-01-01）：照整張單原本「現金：餘額」比例拆成建議退現金、建議還餘額。現金無條件捨去到整數（和原本 suggest 的小數捨去相同），尾差放餘額。店主可改兩個金額；和建議不同時要再確認一次並寫原因。硬上限：退現金 ≤ 這張單實付現金−已退現金；還餘額 ≤ 這張單用掉的餘額−已還餘額；兩者合計 ≤ 實付現金＋用掉的餘額。應退現金為 0 時，核准後可以只還餘額。
-- 已取消的訂單目前沒有「恢復」功能。準時入帳但已取消、要照常出貨時（條款第 8 條）由人工處理：請客人重新下單，客人已經付過的錢用來對新訂單，不用再付一次；舊單的餘額已經歸還，不要用更正扣客人的餘額。
-- 同意：需要存到整百的訂單，網頁要送客人勾選的文字版本（credit.agreed），否則不成立。訂單記下時間、條款版本、文字版本、付款方式、應付、應存、差額。
-- 確認收款：要有同意紀錄、客人已回報、回報金額等於應存、沒有可疑提醒，而且實收填應存金額，才在同一個交易收款並發差額；同一張訂單只發一次。
--   營收和收款紀錄記 P；settlement 另存 received 實際收到、goods 貨款、to_credit 轉餘額，對銀行帳用 received。
-- 權限：手動補償、更正、退現金、退款歸還只有店主；確認收款時的差額由系統照規則自動發，記下按確認的人。
-- 退回：member-credit-rollback.sql。舊的 NT$100 會員折扣轉成餘額：member-credit-convert.sql。
begin;
set local lock_timeout='5s';
do $need$ begin
 if to_regclass('private.member_discounts') is null or to_regprocedure('private.checkout_order_due(uuid)') is null then raise exception 'member-credit: apply self-checkout.sql and discounts.sql first';end if;
end $need$;

create table if not exists private.member_credit_entries(
 seq bigint generated always as identity primary key,
 id uuid not null unique default gen_random_uuid(),
 -- 有流水帳的會員不能直接刪除，避免帳不見。
 user_id uuid not null references public.customer_accounts(user_id) on delete restrict,
 kind text not null check(kind in('grant','hold','use','return','restore','restore_undo','cash_out','cash_out_cancel','adjust')),
 source text not null check(source in('round_up','overpaid','manual','converted','order')),
 amount integer not null,
 -- amount 裡屬於客人多付現金的部分；其餘是店家補償。
 cash integer not null default 0,
 -- 只有 cash_out 用：退現金的方式。不要記帳號。
 channel text check(channel in('linepay','jkopay','transfer')),
 -- 故意不設外鍵：還原備份會重建訂單，不能因此動到流水帳。
 order_id uuid,
 -- 舊折扣轉入時記原折扣編號。
 ref uuid,
 reason text not null default '',
 automatic boolean not null default false,
 created_by uuid,created_at timestamptz not null default clock_timestamp(),
 check(case when kind in('grant','return','restore','cash_out_cancel') then amount>0 when kind in('hold','cash_out','restore_undo') then amount<0 when kind='use' then amount=0 else amount<>0 end),
 check(cash between least(amount,0) and greatest(amount,0)),
 check(source not in('round_up','overpaid') or cash=amount),
 check(source<>'converted' or cash=0),
 check((kind='cash_out')=(channel is not null)),
 check(kind not in('cash_out','cash_out_cancel') or cash=amount),
 check((kind='cash_out_cancel')=(ref is not null and source<>'converted')),
 check((kind in('hold','use','return','restore','restore_undo'))=(source='order')),
 check(source not in('order','round_up') or order_id is not null),
 check(source not in('manual','overpaid') and kind not in('restore','restore_undo') or length(btrim(reason)) between 2 and 200));
create index if not exists member_credit_user on private.member_credit_entries(user_id,seq desc);
create index if not exists member_credit_order on private.member_credit_entries(order_id) where order_id is not null;
-- 每張訂單最多鎖一次；「使用」和「取消歸還」合起來最多一次；差額最多發一次；每張舊折扣最多轉一次。
create unique index if not exists member_credit_hold_once on private.member_credit_entries(order_id) where kind='hold';
create unique index if not exists member_credit_settle_once on private.member_credit_entries(order_id) where kind in('use','return');
create unique index if not exists member_credit_round_up_once on private.member_credit_entries(order_id) where source='round_up';
create unique index if not exists member_credit_cash_cancel_once on private.member_credit_entries(ref) where kind='cash_out_cancel';
create unique index if not exists member_credit_convert_once on private.member_credit_entries(ref) where source='converted' and kind='grant';
revoke all on table private.member_credit_entries from public,anon,authenticated;
create or replace function private.member_credit_locked() returns trigger language plpgsql set search_path='' as $$begin raise exception 'Credit history cannot be changed; add a correction instead' using errcode='check_violation';end$$;
revoke all on function private.member_credit_locked() from public,anon,authenticated;
drop trigger if exists member_credit_locked on private.member_credit_entries;
create trigger member_credit_locked before update or delete on private.member_credit_entries for each row execute function private.member_credit_locked();

-- 退現金的預留和確認。id 就是流水帳那筆 cash_out 的 id，從預留、確認到取消都是同一個。
create table if not exists private.member_cash_outs(
 id uuid primary key,
 user_id uuid not null references public.customer_accounts(user_id) on delete restrict,
 -- 有值：這張訂單的差額退款；沒有：會員餘額退款。
 order_id uuid,
 amount integer not null check(amount>0),
 channel text not null check(channel in('linepay','jkopay','transfer')),
 state text not null default 'pending' check(state in('pending','done','cancelled')),
 created_by uuid,created_at timestamptz not null default clock_timestamp(),
 -- 錢實際退出去的時間，和登錄時間分開。
 refunded_at timestamptz,
 -- 一律只收交易序號末 5 碼：長度固定，同一筆才會是同一個字串；也放不下完整帳號或金鑰。末碼可能剛好相同，被擋時由店主用時間和金額人工核對。
 reference text check(reference~'^[0-9A-Z]{5}$'),
 -- 第一次按「開始退款」的時間和人。有值就代表錢可能已經退出去了。
 started_by uuid,started_at timestamptz,
 -- 店主說已經退了，但末碼和同一天另一筆相同，還沒結案。有值就不能取消加回。
 claimed_at timestamptz,
 -- 末碼剛好和另一筆真的退款相同：記下是哪一筆，和店主怎麼確認是兩筆。
 same_as uuid references private.member_cash_outs(id),note text check(length(note) between 2 and 200),
 check((same_as is null)=(note is null)),check(same_as is null or state='done'),
 closed_by uuid,closed_at timestamptz,
 check((state='done')=(refunded_at is not null and reference is not null)),
 check(state<>'done' or started_at is not null),
 check((state='pending')=(closed_at is null)));
create unique index if not exists member_cash_out_one_pending on private.member_cash_outs(user_id) where state='pending';
-- 同一天、同一種方式、同一個交易序號末碼只能確認一次，避免同一筆退款記兩次。店主留下說明（same_as）的另一筆真退款除外。
create unique index if not exists member_cash_out_reference on private.member_cash_outs(channel,reference,((refunded_at at time zone 'Asia/Taipei')::date)) where state='done' and same_as is null;
revoke all on table private.member_cash_outs from public,anon,authenticated;

-- 客人勾同意時看到的文字。網頁送來的版本要是目前這一版，否則不成立。改文字就新增一版，舊版原文不能改，日後查得到客人當時同意什麼。
create table if not exists private.credit_consent_texts(
 version text primary key check(version~'^[0-9a-z.-]{1,40}$'),
 current boolean not null default false,
 texts jsonb not null,created_at timestamptz not null default clock_timestamp());
create unique index if not exists credit_consent_one_current on private.credit_consent_texts(current) where current;
revoke all on table private.credit_consent_texts from public,anon,authenticated;
create or replace function private.credit_consent_locked() returns trigger language plpgsql set search_path='' as $$begin
 if tg_op='DELETE' or (new.version,new.texts,new.created_at) is distinct from (old.version,old.texts,old.created_at) then raise exception 'Consent texts cannot be changed; add a new version' using errcode='check_violation';end if;return new;end$$;
revoke all on function private.credit_consent_locked() from public,anon,authenticated;
drop trigger if exists credit_consent_locked on private.credit_consent_texts;
create trigger credit_consent_locked before update or delete on private.credit_consent_texts for each row execute function private.credit_consent_locked();
insert into private.credit_consent_texts(version,current,texts) values('2026-12-31',true,$consent${"zh":{"note":"商品應付 NT${payable}，請在 ATM 存入 NT${deposit}。確認收款後，多存的 NT${extra} 會轉成購物餘額。","agree":"我同意將多存的 NT${extra} 轉成購物餘額。","rule":"購物餘額沒有使用期限和最低消費，可以分次使用，在會員頁看得到。如需退還現金，請透過 LINE 官方帳號 @WuJacky 聯繫。","other":"若不同意，請改用其他付款方式。"},"en":{"note":"Your total is NT${payable}. Please deposit NT${deposit} at the ATM. Once we confirm payment, the extra NT${extra} becomes store credit.","agree":"I agree that the extra NT${extra} becomes store credit.","rule":"Store credit has no expiry or minimum spend and can be used over several orders. You can see it on your member page. If you would like it back in cash, contact us on official LINE @WuJacky.","other":"If you don’t agree, please choose another payment method."},"ja":{"note":"お支払い金額は NT${payable} です。ATMで NT${deposit} を入金してください。入金確認後、差額の NT${extra} はストアクレジットになります。","agree":"差額の NT${extra} をストアクレジットとして受け取ることに同意します。","rule":"ストアクレジットに有効期限や最低購入金額はなく、複数回に分けて利用できます。残高は会員ページで確認できます。現金での返金をご希望の場合は、公式LINE @WuJacky までご連絡ください。","other":"同意されない場合は、別のお支払い方法をお選びください。"}}$consent$::jsonb) on conflict(version) do nothing;

create or replace function private.credit_balance(p_user uuid) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum(amount),0)::bigint from private.member_credit_entries where user_id=p_user$$;
revoke all on function private.credit_balance(uuid) from public,anon,authenticated;

-- 其中屬於客人多付現金的部分。
create or replace function private.credit_cash(p_user uuid) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum(cash),0)::bigint from private.member_credit_entries where user_id=p_user$$;
revoke all on function private.credit_cash(uuid) from public,anon,authenticated;

-- 退款規則的開關。沒有對外的介面，定案後由店主同意再改。
create table if not exists private.credit_rules(
 singleton boolean primary key default true check(singleton),
 refund_mode text not null default 'manual' check(refund_mode in('manual','full')),
 -- 舊欄位保留。D=B 之後，歸還金額和建議不同一律要再確認，不再看這個開關。
 over_suggest text not null default 'allow' check(over_suggest in('allow','confirm')));
revoke all on table private.credit_rules from public,anon,authenticated;
insert into private.credit_rules default values on conflict do nothing;

-- 結帳頁和會員頁看到的餘額：已逾期、下一次就會被自動取消的訂單，鎖住的部分先算回來（下單時會先真的取消並歸還）。
create or replace function private.credit_available(p_user uuid) returns bigint language sql stable security definer set search_path='' as $$
 select private.credit_balance(p_user)+coalesce((select -sum(h.amount) from private.member_credit_entries h where h.user_id=p_user and h.kind='hold'
  and not exists(select 1 from private.member_credit_entries x where x.order_id=h.order_id and x.kind in('use','return')) and private.checkout_order_due(h.order_id)),0)::bigint$$;
revoke all on function private.credit_available(uuid) from public,anon,authenticated;

-- 記一筆。會減少餘額的先鎖會員再重新加總；總額、客人的現金、店家補償任何一個不夠就中止。
create or replace function private.credit_post(p_id uuid,p_user uuid,p_kind text,p_source text,p_amount integer,p_order uuid,p_ref uuid,p_reason text,p_automatic boolean,p_cash integer default 0,p_channel text default null) returns void language plpgsql volatile security definer set search_path='' as $$
begin
 if p_amount<0 then
  perform pg_advisory_xact_lock(hashtextextended(p_user::text,43));
  if private.credit_cash(p_user)+p_cash<0 or private.credit_balance(p_user)-private.credit_cash(p_user)+p_amount-p_cash<0 then raise check_violation using message='Not enough credit';end if;
 end if;
 insert into private.member_credit_entries(id,user_id,kind,source,amount,cash,channel,order_id,ref,reason,automatic,created_by) values(coalesce(p_id,gen_random_uuid()),p_user,p_kind,p_source,p_amount,p_cash,p_channel,p_order,p_ref,coalesce(p_reason,''),p_automatic,auth.uid());
end $$;
revoke all on function private.credit_post(uuid,uuid,text,text,integer,uuid,uuid,text,boolean,integer,text) from public,anon,authenticated;

-- 可以扣多少、應付多少、無卡存款要存多少。只有這裡算；網頁的算法要和這裡一樣，只拿來顯示。
create or replace function private.credit_plan(p_method text,p_subtotal bigint,p_balance bigint) returns jsonb language plpgsql immutable set search_path='' as $$
declare used bigint:=0;top bigint;pay bigint;odd bigint:=p_subtotal%100;cash boolean:=p_method in('cardless','cardless2');
begin
 if p_subtotal<1 or p_balance<0 then raise invalid_parameter_value;end if;
 if cash then
  top:=least(p_balance,p_subtotal-100);
  if top>=odd then used:=odd+(top-odd)/100*100;end if;
 elsif not private.checkout_is_overseas(p_method) then used:=least(p_balance,p_subtotal-1);end if;
 pay:=p_subtotal-used;
 return jsonb_build_object('before',p_subtotal,'used',used,'payable',pay)||case when cash and pay%100>0 then jsonb_build_object('deposit',pay+100-pay%100,'extra',100-pay%100) else '{}'::jsonb end;
end $$;
revoke all on function private.credit_plan(text,bigint,bigint) from public,anon,authenticated;

-- 下單時呼叫：重算、和客人看到的比對、鎖住餘額。回傳要記在訂單上的內容；網頁沒送就回 null。
create or replace function private.checkout_take_credit(p_order uuid,p_member uuid,p_subtotal bigint,p_payload jsonb) returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare r jsonb;k text;used integer;own bigint;
begin
 if not (p_payload ? 'credit') then return null;end if;
 if p_member is null then raise sqlstate 'PT409' using message='Credit changed; review the total again';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_member::text,43));
 r:=private.credit_plan(p_payload->>'payment_method',p_subtotal,private.credit_balance(p_member));
 -- deposit 只有客人勾同意才會送來；需要存到整百卻沒送，也不成立。
 foreach k in array array['used','payable','deposit'] loop
  if p_payload#>>array['credit',k] is distinct from r->>k then raise sqlstate 'PT409' using message='Credit changed; review the total again';end if;
 end loop;
 if r ? 'deposit' and (not exists(select 1 from private.credit_consent_texts where version=p_payload#>>'{credit,agreed}' and current) or coalesce(p_payload#>>'{credit,lang}','') not in('zh','en','ja')) then raise sqlstate 'PT409' using message='Credit changed; review the total again';end if;
 used:=(r->>'used')::int;
 if used>0 then
  -- 先扣店家補償，不夠才扣客人的現金。
  own:=private.credit_balance(p_member)-private.credit_cash(p_member);
  perform private.credit_post(null,p_member,'hold','order',-used,p_order,null,'',true,-greatest(used-own,0)::int);
 end if;
 return r||case when r ? 'deposit' then jsonb_build_object('agreed',jsonb_build_object('at',clock_timestamp(),'terms_version',p_payload->>'terms_version','text_version',p_payload#>>'{credit,agreed}','lang',p_payload#>>'{credit,lang}','method',p_payload->>'payment_method','payable',r->'payable','deposit',r->'deposit','extra',r->'extra')) else '{}'::jsonb end;
end $$;
revoke all on function private.checkout_take_credit(uuid,uuid,bigint,jsonb) from public,anon,authenticated;

-- 部分退款建議拆分。現金＝floor(總額×實付現金／實付合計)，餘額＝總額−現金。整數除法和原本 suggest 的小數捨去相同。
create or replace function private.credit_split(p_cash bigint,p_used bigint,p_total bigint) returns jsonb language plpgsql immutable set search_path='' as $$
declare t bigint:=coalesce(p_cash,0)+coalesce(p_used,0);c bigint;b bigint;
begin
 if p_cash is null or p_used is null or p_total is null or p_cash<0 or p_used<0 or p_total<0 then raise invalid_parameter_value;end if;
 if t<=0 or p_total=0 then return jsonb_build_object('cash',0,'balance',0);end if;
 if p_total>=t then return jsonb_build_object('cash',p_cash,'balance',p_used);end if;
 c:=(p_total*p_cash)/t;b:=p_total-c;
 return jsonb_build_object('cash',c,'balance',b);
end $$;
revoke all on function private.credit_split(bigint,bigint,bigint) from public,anon,authenticated;

create table if not exists private.credit_refund_state(order_id uuid primary key,version integer not null default 0);
create table if not exists private.credit_refund_events(
 id uuid primary key,
 order_id uuid not null,
 refund_total bigint not null,
 suggest_cash bigint not null,
 suggest_balance bigint not null,
 cash_amount bigint not null default 0,
 balance_amount bigint not null default 0,
 agreed_cash bigint,
 agreed_balance bigint,
 cash_done boolean not null default false,
 balance_done boolean not null default false,
 split_ok boolean not null default false,
 reason text not null default '',
 version integer not null,
 payment_id uuid,
 ledger_id uuid,
 request_id uuid,
 created_at timestamptz not null default clock_timestamp());
alter table private.credit_refund_events add column if not exists payment_id uuid;
alter table private.credit_refund_events add column if not exists ledger_id uuid;
alter table private.credit_refund_events add column if not exists request_id uuid;
alter table private.credit_refund_events add column if not exists agreed_cash bigint;
alter table private.credit_refund_events add column if not exists agreed_balance bigint;
revoke all on table private.credit_refund_state,private.credit_refund_events from public,anon,authenticated;

-- 這一次退款總額的建議。不是累計。最後一次把剩下的現金和餘額一次退完，尾差也退回。
create or replace function private.credit_refund_plan(p_order uuid,p_total bigint) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.orders;paid bigint;used bigint;restored bigint;cash_refunded bigint;left_cash bigint;left_bal bigint;remain bigint;split jsonb;cash bigint;bal bigint;
begin
 select * into o from public.orders where id=p_order;
 select coalesce(-sum(amount) filter(where kind='hold'),0),coalesce(sum(amount) filter(where kind in('restore','restore_undo')),0) into used,restored from private.member_credit_entries where order_id=p_order;
 paid:=o.received_amount_twd;cash_refunded:=o.refund_amount_twd;
 left_cash:=greatest(paid-cash_refunded,0);left_bal:=greatest(used-restored,0);remain:=left_cash+left_bal;
 if p_total is null or p_total<=0 or p_total>remain then raise check_violation using message='Refund exceeds the amount paid on this order';end if;
 if p_total=remain then return jsonb_build_object('cash',left_cash,'balance',left_bal,'total',p_total);end if;
 split:=private.credit_split(paid,used,p_total);cash:=least((split->>'cash')::bigint,left_cash);bal:=p_total-cash;
 if bal>left_bal then bal:=left_bal;cash:=least(p_total-bal,left_cash);end if;
 return jsonb_build_object('cash',cash,'balance',bal,'total',p_total);
end $$;
revoke all on function private.credit_refund_plan(uuid,bigint) from public,anon,authenticated;

create or replace function private.credit_refund_version(p_order uuid) returns integer language sql stable security definer set search_path='' as $$
 select coalesce((select version from private.credit_refund_state where order_id=p_order),0)$$;
revoke all on function private.credit_refund_version(uuid) from public,anon,authenticated;

create or replace function private.credit_refund_bump(p_order uuid) returns integer language plpgsql volatile security definer set search_path='' as $$
declare v integer;
begin
 insert into private.credit_refund_state(order_id,version) values(p_order,1) on conflict(order_id) do update set version=private.credit_refund_state.version+1 returning version into v;
 return v;
end $$;
revoke all on function private.credit_refund_bump(uuid) from public,anon,authenticated;

-- 每一條會新增退款紀錄的路徑都先走這裡：核對版本、這一次的建議、改過的金額和確認。
create or replace function private.credit_refund_begin(p_order uuid,p_cash bigint,p_payload jsonb) returns uuid language plpgsql volatile security definer set search_path='' as $$
declare o public.orders;used bigint;ev private.credit_refund_events;total bigint;plan jsonb;eid uuid;seen integer;left_cash bigint;why text:=btrim(coalesce(p_payload->>'reason',''));
begin
 select * into o from public.orders where id=p_order for update;
 select coalesce(-sum(amount) filter(where kind='hold'),0) into used from private.member_credit_entries where order_id=p_order;
 if used<=0 then perform set_config('member_credit.refund_event','none',true);return null;end if;
 if current_setting('member_credit.refund_event',true) ~ '^[0-9a-f-]{36}$' then return current_setting('member_credit.refund_event',true)::uuid;end if;
 seen:=private.credit_refund_version(p_order);
 if not (p_payload ? 'refund_version') or (p_payload->>'refund_version')::int is distinct from seen then raise check_violation using message='Refund changed on another screen';end if;
 if nullif(p_payload->>'refund_event','') is not null then
  select * into ev from private.credit_refund_events where id=(p_payload->>'refund_event')::uuid for update;
  if ev.id is null or ev.order_id is distinct from p_order then raise check_violation using message='Refund event does not belong to this order';end if;
  if ev.cash_done then
   if current_setting('member_credit.refund_event',true)=ev.id::text then return ev.id;end if;
   if ev.cash_amount is distinct from p_cash or ev.refund_total is distinct from coalesce(nullif(p_payload->>'refund_total','')::bigint,ev.refund_total) then raise check_violation using message='Refund event already completed';end if;
   perform set_config('member_credit.refund_event','replay:'||ev.id::text,true);perform set_config('member_credit.skip_payment','1',true);return ev.id;
  end if;
 else select * into ev from private.credit_refund_events where order_id=p_order and (cash_done=false or balance_done=false) order by created_at desc limit 1 for update;end if;
 if ev.id is not null and ev.cash_done and current_setting('member_credit.refund_event',true) is distinct from ev.id::text then raise check_violation using message='Refund changed on another screen';end if;
 if ev.id is not null and ev.cash_done then return ev.id;end if;
 left_cash:=greatest(o.received_amount_twd-o.refund_amount_twd,0);
 if ev.id is not null then
  -- 重開既有事件：只用這個事件存下來的拆分和還沒完成的金額，不看訂單現在剩多少。
  total:=ev.refund_total;plan:=jsonb_build_object('cash',greatest(coalesce(ev.agreed_cash,ev.suggest_cash)-ev.cash_amount,0),'balance',greatest(coalesce(ev.agreed_balance,ev.suggest_balance)-ev.balance_amount,0));
 else
  total:=coalesce(nullif(p_payload->>'refund_total','')::bigint,left_cash+greatest(used-coalesce((select sum(amount) from private.member_credit_entries where order_id=p_order and kind in('restore','restore_undo')),0),0));
  plan:=private.credit_refund_plan(p_order,total);
 end if;
 if p_cash is distinct from (plan->>'cash')::bigint and p_payload->>'split_ok' is distinct from 'true' and p_payload->>'over_ok' is distinct from 'true' then raise check_violation using message='Refund split differs from the suggestion',detail=(plan->>'cash');end if;
 if p_cash<0 or p_cash>left_cash then raise check_violation using message='Cash refund exceeds cash paid on this order';end if;
 eid:=coalesce(ev.id,nullif(p_payload->>'refund_event','')::uuid,gen_random_uuid());
 insert into private.credit_refund_events(id,order_id,refund_total,suggest_cash,suggest_balance,agreed_cash,agreed_balance,cash_amount,cash_done,balance_done,split_ok,reason,version)
 values(eid,p_order,total,coalesce(ev.suggest_cash,(plan->>'cash')::bigint),coalesce(ev.suggest_balance,(plan->>'balance')::bigint),p_cash,coalesce(ev.agreed_balance,ev.suggest_balance,(plan->>'balance')::bigint),p_cash,true,coalesce(ev.balance_done,false) or coalesce(ev.agreed_balance,ev.suggest_balance,(plan->>'balance')::bigint)=0,p_cash is distinct from coalesce(ev.suggest_cash,(plan->>'cash')::bigint),why,seen+1)
 on conflict(id) do update set agreed_cash=excluded.agreed_cash,cash_amount=excluded.cash_amount,cash_done=true,balance_done=private.credit_refund_events.balance_done or excluded.balance_done,split_ok=private.credit_refund_events.split_ok or excluded.split_ok,reason=excluded.reason,version=excluded.version;
 perform private.credit_refund_bump(p_order);
 perform set_config('member_credit.refund_event',eid::text,true);
 if p_cash=0 then perform set_config('member_credit.skip_payment','1',true);end if;
 return eid;
end $$;
revoke all on function private.credit_refund_begin(uuid,bigint,jsonb) from public,anon,authenticated;

-- 已退現金對得上的應退總額：讓建議退現金剛好等於已退現金的最小總額；現金已退完就是整張單。
create or replace function private.credit_split_total(p_cash_paid bigint,p_used bigint,p_cash_refunded bigint) returns bigint language plpgsql immutable set search_path='' as $$
declare t bigint:=coalesce(p_cash_paid,0)+coalesce(p_used,0);
begin
 if p_cash_paid is null or p_used is null or p_cash_refunded is null or p_cash_paid<0 or p_used<0 or p_cash_refunded<0 then raise invalid_parameter_value;end if;
 if t<=0 or p_cash_refunded<=0 then return 0;end if;
 if p_cash_paid<=0 or p_cash_refunded>=p_cash_paid then return t;end if;
 return least(t,(p_cash_refunded*t+p_cash_paid-1)/p_cash_paid);
end $$;
revoke all on function private.credit_split_total(bigint,bigint,bigint) from public,anon,authenticated;

-- 收過款的訂單退款時，把用掉的餘額還給客人（p_amount 正數），或撤回已經還的（負數）。可分次；淨歸還在 0 和這張單用掉的之間。
-- 要先有實際退款紀錄（或訂單已取消）才能還：只是「退款處理中」、錢還沒退，不能先還。
-- 例外：建議退現金是 0，或店主已再確認現金 0 元的拆分時，可以只還餘額。
-- 先鎖訂單、再鎖會員，才算還剩多少：同時按兩次、或同時有人撤回退款，都不會多還。
-- 先還客人的現金，再還店家補償；撤回時反過來。
drop function if exists private.credit_restore(uuid,uuid,integer,text,boolean);
create or replace function private.credit_restore(p_id uuid,p_order uuid,p_amount integer,p_reason text,p_automatic boolean,p_split_ok boolean default false) returns void language plpgsql volatile security definer set search_path='' as $$
declare o public.orders;h private.member_credit_entries;done bigint;done_cash bigint;used bigint;paid bigint;cash_refunded bigint;suggest jsonb;
begin
 select * into o from public.orders where id=p_order for update;
 select * into h from private.member_credit_entries where order_id=p_order and kind='hold';
 if h.id is null then raise check_violation using message='This order used no credit';end if;
 perform pg_advisory_xact_lock(hashtextextended(h.user_id::text,43));
 select coalesce(sum(amount),0),coalesce(sum(cash),0) into done,done_cash from private.member_credit_entries where order_id=p_order and kind in('restore','restore_undo');
 used:=-h.amount;paid:=o.received_amount_twd;cash_refunded:=o.refund_amount_twd;
 if p_amount>0 then
  if o.status not in('refund_pending','refunded','cancelled') or not exists(select 1 from private.member_credit_entries where order_id=p_order and kind='use') then raise check_violation using message='Record the refund first';end if;
  if o.status<>'cancelled' and cash_refunded=0 then
   suggest:=private.credit_split(paid,used,p_amount);
   if (suggest->>'cash')::bigint>0 and not coalesce(p_split_ok,false) then raise check_violation using message='Record the refund first';end if;
  end if;
 end if;
 if p_amount is null or p_amount=0 or done+p_amount>used then raise check_violation using message='More than the credit used on this order';end if;
 if done+p_amount<0 then raise check_violation using message='More than the credit returned on this order';end if;
 if cash_refunded>paid then raise check_violation using message='Cash refund exceeds cash paid on this order';end if;
 if cash_refunded+done+p_amount>paid+used then raise check_violation using message='Refund exceeds the amount paid on this order';end if;
 perform private.credit_post(p_id,h.user_id,case when p_amount>0 then 'restore' else 'restore_undo' end,'order',p_amount,p_order,null,p_reason,p_automatic,(least(done+p_amount,-h.cash)-done_cash)::int);
end $$;
revoke all on function private.credit_restore(uuid,uuid,integer,text,boolean,boolean) from public,anon,authenticated;

-- 記錄退現金時：不能超過這張單實付現金，也不能讓「已退現金＋已還餘額」超過實付合計。
create or replace function private.checkout_credit_refund_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare o public.orders;used bigint;restored bigint;cash_refunded bigint;
begin
 if new.kind='refund' and new.voided_at is not null and (tg_op='UPDATE') then
  update private.credit_refund_events set cash_done=false,cash_amount=greatest(cash_amount-new.amount_twd,0),payment_id=null where payment_id=new.id;
  if found then perform private.credit_refund_bump(new.order_id);end if;
  return new;
 end if;
 if new.kind<>'refund' or new.voided_at is not null then return new;end if;
 select * into o from public.orders where id=new.order_id;
 select coalesce(-sum(amount) filter(where kind='hold'),0),coalesce(sum(amount) filter(where kind in('restore','restore_undo')),0) into used,restored from private.member_credit_entries where order_id=new.order_id;
 if used<=0 then return new;end if;
 select coalesce(sum(amount_twd),0) into cash_refunded from public.order_payments where order_id=new.order_id and kind='refund' and voided_at is null;
 if cash_refunded>o.received_amount_twd then raise check_violation using message='Cash refund exceeds cash paid on this order';end if;
 if cash_refunded+restored>o.received_amount_twd+used then raise check_violation using message='Refund exceeds the amount paid on this order';end if;
 if nullif(current_setting('member_credit.refund_event',true),'') is null then raise check_violation using message='Refund split differs from the suggestion';end if;
 if current_setting('member_credit.refund_event',true) like 'replay:%' or current_setting('member_credit.refund_event',true)='zero' then return new;end if;
 update private.credit_refund_events set payment_id=new.id where id=nullif(current_setting('member_credit.refund_event',true),'')::uuid and order_id=new.order_id;
 return new;
end $$;
revoke all on function private.checkout_credit_refund_guard() from public,anon,authenticated;
drop trigger if exists checkout_credit_refund_guard on public.order_payments;
create trigger checkout_credit_refund_guard after insert or update of amount_twd,voided_at,kind on public.order_payments for each row execute function private.checkout_credit_refund_guard();

-- 還過餘額的訂單，不能離開退款／已取消狀態（撤回退款、恢復交付都算），不管從哪條路徑改。要先撤回歸還。
create or replace function private.checkout_credit_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.status in('refund_pending','refunded','cancelled') and new.status not in('refund_pending','refunded','cancelled')
  and coalesce((select sum(amount) from private.member_credit_entries where order_id=new.id and kind in('restore','restore_undo','return')),0)>0 then
  raise check_violation using message='Credit was returned for this order; take it back first';
 end if;
 return new;
end $$;
revoke all on function private.checkout_credit_guard() from public,anon,authenticated;
drop trigger if exists checkout_credit_guard on public.orders;
create trigger checkout_credit_guard before update of status on public.orders for each row execute function private.checkout_credit_guard();

-- 這張單客人多付、還沒退也沒預留的現金（差額或店主登記的多付）。實際能退的還要看會員的現金總額。
create or replace function private.credit_order_cash(p_order uuid) returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum(cash),0)::bigint from private.member_credit_entries where order_id=p_order and (source in('round_up','overpaid') or kind in('cash_out','cash_out_cancel'))$$;
revoke all on function private.credit_order_cash(uuid) from public,anon,authenticated;

-- 後台訂單要用的退款資訊。suggest／suggest_cash／suggest_balance：照原本現金：餘額比例拆這次應退總額；現金小數捨去，尾差放餘額。最後一次把剩下的現金和餘額補齊。沒用到就 null。
create or replace function private.checkout_credit_refund(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e record;c record;o public.orders;paid bigint;used bigint;restored bigint;cash_refunded bigint;total_paid bigint;want bigint;left_cash bigint;left_bal bigint;ev private.credit_refund_events;cash_s bigint;bal_s bigint;
begin
 select coalesce(-sum(amount) filter(where kind='hold'),0) used,coalesce(sum(amount) filter(where kind in('return','restore','restore_undo')),0) restored,coalesce(sum(amount) filter(where source='round_up'),0) extra,(array_agg(user_id))[1] who,count(*) n into e from private.member_credit_entries where order_id=p_order;
 if e.n=0 then return null;end if;
 select coalesce(sum(amount) filter(where state='done'),0) done,coalesce(sum(amount) filter(where state='pending'),0) pending into c from private.member_cash_outs where order_id=p_order;
 select * into o from public.orders where id=p_order;
 paid:=o.received_amount_twd;used:=e.used;restored:=e.restored;cash_refunded:=o.refund_amount_twd;total_paid:=paid+used;
 left_cash:=greatest(paid-cash_refunded,0);left_bal:=greatest(used-restored,0);
 select * into ev from private.credit_refund_events where order_id=p_order and (cash_done=false or balance_done=false) order by created_at desc limit 1;
 if ev.id is not null then
  want:=ev.refund_total;cash_s:=case when ev.cash_done then 0 else greatest(coalesce(ev.agreed_cash,ev.suggest_cash)-ev.cash_amount,0) end;bal_s:=case when ev.balance_done then 0 else greatest(coalesce(ev.agreed_balance,ev.suggest_balance)-ev.balance_amount,0) end;
 else
  want:=left_cash+left_bal;cash_s:=left_cash;bal_s:=left_bal;
 end if;
 return jsonb_build_object('used',used,'restored',restored,'extra',e.extra,'cashed_out',c.done,'cash_pending',c.pending,'cash_left',greatest(least(private.credit_cash(e.who),private.credit_order_cash(p_order)),0),
  'auto_returned',exists(select 1 from private.member_credit_entries where order_id=p_order and kind='return'),
  'cash_paid',paid,'total_paid',total_paid,'cash_refunded',cash_refunded,'cash_left_refund',left_cash,'balance_left',left_bal,
  'suggest',bal_s,'suggest_cash',cash_s,'suggest_balance',bal_s,'suggest_total',want,
  'refund_version',private.credit_refund_version(p_order),'refund_event',ev.id,'event_total',ev.refund_total,
  'mode',(select refund_mode from private.credit_rules));
end $$;
revoke all on function private.checkout_credit_refund(uuid) from public,anon,authenticated;

-- 訂單第一次收到款：鎖住的餘額確定使用。沒收過款就取消：歸還。兩者只會發生一個，而且只有一次。
create or replace function private.checkout_credit_settle() returns trigger language plpgsql security definer set search_path='' as $$
declare h private.member_credit_entries;rest bigint;
begin
 -- 開關是 full 時：整筆實收都退完並標成已退款，自動歸還剩下的。預設 manual，不會走到這裡。
 if new.status='refunded' and old.status<>'refunded' and new.received_amount_twd>0 and new.refund_amount_twd=new.received_amount_twd and (select refund_mode from private.credit_rules)='full' then
  select * into h from private.member_credit_entries where order_id=new.id and kind='hold';
  if h.id is null then return null;end if;
  -- 先鎖會員再算剩多少：店主同時人工歸還時，才不會多還或讓「已退款」失敗。
  perform pg_advisory_xact_lock(hashtextextended(h.user_id::text,43));
  select -coalesce(sum(amount),0) into rest from private.member_credit_entries where order_id=new.id and kind in('hold','return','restore','restore_undo');
  if rest>0 then perform private.credit_restore(null,new.id,rest::int,'整筆退款，系統自動歸還',true);end if;
  return null;
 end if;
 if not (new.received_amount_twd>0 and old.received_amount_twd=0 or new.status='cancelled' and old.status<>'cancelled') then return null;end if;
 select * into h from private.member_credit_entries where order_id=new.id and kind='hold';
 if h.id is null or exists(select 1 from private.member_credit_entries where order_id=new.id and kind in('use','return')) then return null;end if;
 if new.received_amount_twd>0 then perform private.credit_post(null,h.user_id,'use','order',0,new.id,null,'',true);
 elsif new.status='cancelled' then perform private.credit_post(null,h.user_id,'return','order',-h.amount,new.id,null,'',true,-h.cash);end if;
 return null;
end $$;
revoke all on function private.checkout_credit_settle() from public,anon,authenticated;
drop trigger if exists checkout_credit_settle on public.orders;
create trigger checkout_credit_settle after update on public.orders for each row execute function private.checkout_credit_settle();

-- 還沒收款的訂單，後台確認收款要用的金額：{deposit 應存, extra 差額, auto 會不會自動發, why 不會的原因}。不用存到整百的回 null。
create or replace function private.checkout_deposit(p_order uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare o public.orders;v jsonb;why text;
begin
 select * into o from public.orders where id=p_order;select value into v from public.app_settings where key='checkout_order:'||p_order::text;
 if o.received_amount_twd<>0 or o.status not in('pending_review','awaiting_payment') or v#>>'{credit,deposit}' is null then return null;end if;
 why:=case when jsonb_typeof(v#>'{credit,agreed}') is distinct from 'object' then 'no_consent'
  when jsonb_typeof(v->'payment_report') is distinct from 'object' then 'no_report'
  when v#>>'{payment_report,amount}' is distinct from v#>>'{credit,deposit}' then 'report_amount'
  when jsonb_array_length(private.checkout_payment_checks(p_order))>0 then 'warnings'
  when not exists(select 1 from public.customer_accounts where user_id=(v->>'user_id')::uuid) then 'no_member' end;
 return jsonb_build_object('deposit',v#>'{credit,deposit}','extra',v#>'{credit,extra}','auto',why is null,'why',why);
end $$;
revoke all on function private.checkout_deposit(uuid) from public,anon,authenticated;

-- 只由確認收款呼叫，和收款同一個交易：發差額，並記下實際收到、貨款、轉餘額三個數字。
create or replace function private.checkout_give_extra(p_order uuid,p_up jsonb) returns void language plpgsql volatile security definer set search_path='' as $$
declare v jsonb;o public.orders;
begin
 select * into o from public.orders where id=p_order;select value into v from public.app_settings where key='checkout_order:'||p_order::text;
 if not exists(select 1 from private.member_credit_entries where order_id=p_order and source='round_up') then
  perform private.credit_post(null,(v->>'user_id')::uuid,'grant','round_up',(p_up->>'extra')::int,p_order,null,'無卡存款差額，系統自動發放（'||o.public_code||'）',true,(p_up->>'extra')::int);
 end if;
 update public.app_settings set value=jsonb_set(value,'{settlement}',(value->'settlement')||jsonb_build_object('received',p_up->'deposit','goods',o.public_subtotal_twd,'to_credit',p_up->'extra')),updated_at=now() where key='checkout_order:'||p_order::text;
end $$;
revoke all on function private.checkout_give_extra(uuid,jsonb) from public,anon,authenticated;

-- 餘額明細，新的在前，一次一頁；p_before 是上一頁最後一筆的 id。客人看不到原因、操作人和兩種來源的拆分。
create or replace function private.credit_entries(p_user uuid,p_admin boolean,p_before uuid default null) returns jsonb language sql stable security definer set search_path='' as $$
 with page as(select * from private.member_credit_entries where user_id=p_user and kind<>'use' and (p_before is null or seq<(select b.seq from private.member_credit_entries b where b.id=p_before and b.user_id=p_user)) order by seq desc limit 21),
  shown as(select * from page order by seq desc limit 20)
 select jsonb_build_object('entries',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'kind',e.kind,'source',e.source,'amount',e.amount,'created_at',e.created_at,'order_id',e.order_id,'order_code',(select o.public_code from public.orders o where o.id=e.order_id))||case when c.id is null then '{}'::jsonb else jsonb_build_object('state',c.state) end
  ||case when p_admin then jsonb_build_object('refunded_at',c.refunded_at,'reference',c.reference,'note',c.note,'cash',e.cash,'channel',coalesce(e.channel,(select o.channel from private.member_cash_outs o where e.kind='cash_out_cancel' and o.id=e.ref)),'reason',e.reason,'automatic',e.automatic,'created_by',(select u.email from auth.users u where u.id=e.created_by),'ref',e.ref) else '{}'::jsonb end order by e.seq desc) from shown e left join private.member_cash_outs c on c.id=e.id),'[]'::jsonb),'more',(select count(*)>20 from page))$$;
revoke all on function private.credit_entries(uuid,boolean,uuid) from public,anon,authenticated;

create or replace function private.checkout_credit(p_member uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select case when p_member is not null then jsonb_build_object('balance',private.credit_available(p_member))||private.credit_entries(p_member,false) end$$;
revoke all on function private.checkout_credit(uuid) from public,anon,authenticated;

-- 會員頁看更早的紀錄：只看得到自己的。
create or replace function private.my_credit_entries(p_before uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or p_before is null then raise insufficient_privilege;end if;
 return private.credit_entries(auth.uid(),false,p_before);
end $$;
revoke all on function private.my_credit_entries(uuid) from public,anon;
grant execute on function private.my_credit_entries(uuid) to authenticated;
create or replace function public.my_credit_entries(p_before uuid) returns jsonb language sql stable security invoker set search_path='' as $$select private.my_credit_entries(p_before);$$;
revoke all on function public.my_credit_entries(uuid) from public,anon;
grant execute on function public.my_credit_entries(uuid) to authenticated;

-- 這次操作的那一筆退現金，現在的狀態。started_now 只有真正開始退款的那一次是 true。
create or replace function private.cash_out_request(p_id uuid,p_now boolean) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('request',jsonb_build_object('id',x.id,'code',upper(left(x.id::text,8)),'state',x.state,'amount',x.amount,'started_at',x.started_at,'started_now',p_now)) from private.member_cash_outs x where x.id=p_id$$;
revoke all on function private.cash_out_request(uuid,boolean) from public,anon,authenticated;

-- 後台：list 看餘額和明細。其餘只有店主：grant 店家補償、overpaid 客人多付的現金、adjust 更正（pool：comp 店家補償、cash 客人的現金）、
-- restore 退款歸還這張單用掉的餘額、restore_undo 撤回歸還；cash_out 預留退現金（填正數）、cash_out_start 開始退款、cash_out_done 確認已退、cash_out_cancel 取消預留。id 相同的重送只記一次。
create or replace function private.admin_member_credit(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=(p_payload->>'user_id')::uuid;n integer;cash_part integer;src text;oid uuid;e private.member_credit_entries;c private.member_cash_outs;twin private.member_cash_outs;at timestamptz;tail text;memo text:=nullif(btrim(coalesce(p_payload->>'note','')),'');fresh boolean:=false;advice bigint;key uuid:=(p_payload->>'id')::uuid;why text:=btrim(coalesce(p_payload->>'reason',''));how text:=p_payload->>'channel';code text:=nullif(upper(btrim(coalesce(p_payload->>'order_code',''))),'');ev private.credit_refund_events;total bigint;plan jsonb;eid uuid;
begin
 if auth.uid() is null or not private.is_store_admin() then raise insufficient_privilege;end if;
 if p_action='list' then return jsonb_build_object('owner',private.is_discount_owner(),'balance',private.credit_available(uid),'cash',private.credit_cash(uid),'compensation',private.credit_balance(uid)-private.credit_cash(uid),'refund_mode',(select refund_mode from private.credit_rules),
  'refund_orders',coalesce((select jsonb_agg(jsonb_build_object('order_code',o.public_code,'refund_version',r.refund_version,'refund_event',r.refund_event,'suggest_total',r.suggest_total,'suggest_cash',r.suggest_cash,'suggest_balance',r.suggest_balance,'cash_left_refund',r.cash_left_refund,'balance_left',r.balance_left,'cash_paid',r.cash_paid,'used',r.used,'event_total',r.event_total)) from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text cross join lateral (select private.checkout_credit_refund(o.id) j) x cross join lateral (select (x.j->>'refund_version')::int refund_version,x.j->>'refund_event' refund_event,(x.j->>'suggest_total')::bigint suggest_total,(x.j->>'suggest_cash')::bigint suggest_cash,(x.j->>'suggest_balance')::bigint suggest_balance,(x.j->>'cash_left_refund')::bigint cash_left_refund,(x.j->>'balance_left')::bigint balance_left,(x.j->>'cash_paid')::bigint cash_paid,(x.j->>'used')::bigint used,(x.j->>'event_total')::bigint event_total) r where s.value->>'user_id'=uid::text and (o.status in('refund_pending','refunded') or (o.status='cancelled' and (x.j->>'balance_left')::bigint>0 and exists(select 1 from private.member_credit_entries u where u.order_id=o.id and u.kind='use'))) and x.j is not null),'[]'::jsonb),
  'pending_cash_out',(select jsonb_build_object('id',x.id,'amount',x.amount,'channel',x.channel,'created_at',x.created_at,'code',upper(left(x.id::text,8)),'started_at',x.started_at,'claimed_at',x.claimed_at,'started_by',(select u.email from auth.users u where u.id=x.started_by),'order_code',(select o.public_code from public.orders o where o.id=x.order_id)) from private.member_cash_outs x where x.user_id=uid and x.state='pending'))||private.credit_entries(uid,true,(p_payload->>'before')::uuid);end if;
 if not private.is_discount_owner() then raise insufficient_privilege using message='Only the owner can change credit';end if;
 if p_action is null or p_action not in('grant','overpaid','adjust','cash_out','cash_out_start','cash_out_done','cash_out_cancel','restore','restore_undo') then raise invalid_parameter_value using message='Unknown credit action';end if;
 if not exists(select 1 from public.customer_accounts where user_id=uid) then raise no_data_found using message='Member not found';end if;
 -- 原因是自由文字，只寫為什麼：拿掉日期和格式正確的訂單編號後，還有連續 10 位以上的數字（帳號、卡號、電話）就不收。擋不到的寫法靠畫面提醒。
 if regexp_replace(regexp_replace(concat_ws(' x ',why,memo),'20[0-9]{2}[-/.][0-9]{1,2}[-/.][0-9]{1,2}|\mWJ-(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])-[A-HJ-NP-Z2-9]{4}(?![0-9A-Z])','x','gi'),'[[:space:]-]','','g')~'[0-9]{10}' then raise check_violation using message='Do not put account numbers in the reason';end if;
 -- 預留之後：先開始退款，再是兩種結尾：確認已退，或取消加回。只會有一種。
 if p_action in('cash_out_start','cash_out_done','cash_out_cancel') then
  select * into c from private.member_cash_outs where id=key and user_id=uid for update;
  if c.id is null then raise no_data_found using message='Cash refund not found';end if;
  if p_action='cash_out_start' then
   -- 只有真正把它從「還沒開始」改成「已開始」的這一次才回 started_now。已開始、已結束的都不報錯，回最新狀態讓畫面說清楚。
   if c.state<>'pending' or c.started_at is not null then return private.admin_member_credit('list',jsonb_build_object('user_id',uid))||private.cash_out_request(key,false);end if;
   update private.member_cash_outs set started_at=clock_timestamp(),started_by=auth.uid() where id=key;fresh:=true;
  elsif p_action='cash_out_done' then
   at:=(p_payload->>'refunded_at')::timestamptz;tail:=upper(btrim(coalesce(p_payload->>'reference','')));
   if at is null or not isfinite(at) or at>clock_timestamp()+interval '1 minute' or at<c.created_at-interval '30 days' or tail!~'^[0-9A-Z]{5}$' then raise check_violation using message='Check the refund time and reference';end if;
   if c.state='done' and (c.refunded_at,c.reference) is not distinct from (at,tail) then return private.admin_member_credit('list',jsonb_build_object('user_id',uid))||private.cash_out_request(key,false);end if;
   if c.state<>'pending' then raise check_violation using message='This cash refund is already closed';end if;
   if c.started_at is null then raise check_violation using message='Press start before paying';end if;
   -- 同一天、同方式、同末碼已經有一筆：不當成錯誤，先記下「店主說已經退了」（之後不能取消加回），回那一筆讓店主核對。
   -- 確定是另一筆真的退款，留下說明（note）才結案。
   perform pg_advisory_xact_lock(hashtextextended(c.channel||tail||(at at time zone 'Asia/Taipei')::date,45));
   select * into twin from private.member_cash_outs x where x.state='done' and x.channel=c.channel and x.reference=tail and (x.refunded_at at time zone 'Asia/Taipei')::date=(at at time zone 'Asia/Taipei')::date order by x.closed_at limit 1;
   if twin.id is not null and memo is null then
    update private.member_cash_outs set claimed_at=coalesce(claimed_at,clock_timestamp()) where id=key;
    insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,after_data) values(auth.uid(),'customer_account',uid::text,'member_credit_cash_out_same_reference',jsonb_build_object('id',key,'same_as',twin.id,'refunded_at',at,'reference',tail));
    return private.admin_member_credit('list',jsonb_build_object('user_id',uid))||private.cash_out_request(key,false)||jsonb_build_object('same_reference',jsonb_build_object('code',upper(left(twin.id::text,8)),'amount',twin.amount,'refunded_at',twin.refunded_at));
   end if;
   if length(memo) not between 2 and 200 then raise check_violation using message='Check the credit details';end if;
   if twin.id is null then memo:=null;end if;
   update private.member_cash_outs set state='done',same_as=twin.id,note=memo,refunded_at=at,reference=tail,closed_by=auth.uid(),closed_at=clock_timestamp() where id=key;
  else
   if c.state='cancelled' then return private.admin_member_credit('list',jsonb_build_object('user_id',uid))||private.cash_out_request(key,false);end if;
   if c.state<>'pending' then raise check_violation using message='This cash refund is already closed';end if;
   -- 在鎖內比對：畫面看到的開始時間要和現在一樣，舊畫面不能取消別的頁面已經開始的退款。已開始的，還要店主確認查過付款紀錄、沒有退出去。
   if not p_payload ? 'seen_started_at' or (p_payload->>'seen_started_at')::timestamptz is distinct from c.started_at then raise check_violation using message='This cash refund changed on another screen';end if;
   if c.claimed_at is not null then raise check_violation using message='This cash refund was reported as paid';end if;
   if c.started_at is not null and p_payload->>'unpaid_checked' is distinct from 'true' then raise check_violation using message='Check the payment record first';end if;
   if length(why) not between 2 and 200 then raise check_violation using message='Check the credit details';end if;
   update private.member_cash_outs set state='cancelled',closed_by=auth.uid(),closed_at=clock_timestamp() where id=key;
   perform private.credit_post(null,uid,'cash_out_cancel','manual',c.amount,c.order_id,key,why,false,c.amount);
  end if;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',uid::text,'member_credit_'||p_action,why,jsonb_strip_nulls(jsonb_build_object('id',key,'amount',c.amount,'channel',c.channel,'order_id',c.order_id,'refunded_at',at,'reference',tail,'same_as',twin.id,'note',memo)));
  return private.admin_member_credit('list',jsonb_build_object('user_id',uid))||private.cash_out_request(key,fresh);
 end if;
 if coalesce(p_payload->>'amount','')!~(case when p_action='restore' then '^[0-9][0-9]{0,5}$' else '^-?[1-9][0-9]{0,5}$' end) or key is null or length(why) not between 2 and 200 or (p_payload->>'amount')::int not between (case p_action when 'adjust' then -100000 when 'restore' then 0 else 1 end) and 100000
  or (p_action='adjust')<>(coalesce(p_payload->>'pool','') in('comp','cash')) or (p_action='cash_out')<>(coalesce(how,'') in('linepay','jkopay','transfer')) or p_action in('restore','restore_undo') and code is null then raise check_violation using message='Check the credit details';end if;
 if code is not null then
  select o.id into oid from public.orders o join public.app_settings v on v.key='checkout_order:'||o.id::text where upper(o.public_code)=code and v.value->>'user_id'=uid::text;
  if oid is null then raise no_data_found using message='Order not found for this member';end if;
 end if;
 n:=(p_payload->>'amount')::int;if p_action in('cash_out','restore_undo') then n:=-n;end if;
 src:=case p_action when 'overpaid' then 'overpaid' when 'restore' then 'order' when 'restore_undo' then 'order' else 'manual' end;
 cash_part:=case when p_action in('overpaid','cash_out') or p_payload->>'pool'='cash' then n else 0 end;
 perform pg_advisory_xact_lock(hashtextextended(key::text,44));
 select * into e from private.member_credit_entries where id=key;
 if e.id is not null then
  if (e.user_id,e.kind,e.source,e.amount,e.reason,e.channel,e.order_id) is distinct from (uid,case p_action when 'overpaid' then 'grant' else p_action end,src,n,why,how,oid) or p_action not in('restore','restore_undo') and e.cash<>cash_part then raise unique_violation using message='Request key conflict';end if;
 else
  if p_action='restore' then
   perform 1 from public.orders where id=oid for update;
   if not exists(select 1 from private.member_credit_entries where order_id=oid and kind='hold') then raise check_violation using message='This order used no credit';end if;
   if (select status from public.orders where id=oid) not in('refund_pending','refunded','cancelled') or not exists(select 1 from private.member_credit_entries where order_id=oid and kind='use') then raise check_violation using message='Record the refund first';end if;
   if p_payload->>'refund_version' is null or (p_payload->>'refund_version')::int is distinct from private.credit_refund_version(oid) then raise check_violation using message='Refund changed on another screen';end if;
   if nullif(p_payload->>'refund_event','') is not null then
    select * into ev from private.credit_refund_events where id=(p_payload->>'refund_event')::uuid for update;
    if ev.id is null or ev.order_id is distinct from oid then raise check_violation using message='Refund event does not belong to this order';end if;
    if ev.balance_done then
     if ev.balance_amount is distinct from n or ev.refund_total is distinct from coalesce(nullif(p_payload->>'refund_total','')::bigint,ev.refund_total) then raise check_violation using message='Refund event already completed';end if;
     return private.admin_member_credit('list',jsonb_build_object('user_id',uid));
    end if;
    if not ev.cash_done and coalesce(ev.agreed_cash,ev.suggest_cash)>0 and p_payload->>'split_ok' is distinct from 'true' and p_payload->>'over_ok' is distinct from 'true' then raise check_violation using message='Record the refund first';end if;
    if not ev.cash_done and (p_payload->>'split_ok'='true' or p_payload->>'over_ok'='true') then update private.credit_refund_events set cash_done=true,agreed_cash=0,cash_amount=0 where id=ev.id;ev.cash_done:=true;end if;
   else select * into ev from private.credit_refund_events where order_id=oid and (cash_done=false or balance_done=false) order by created_at desc limit 1 for update;end if;
   if ev.id is not null and ev.balance_done then raise check_violation using message='Refund changed on another screen';end if;
   if ev.id is null then
    total:=coalesce(nullif(p_payload->>'refund_total','')::bigint,(private.checkout_credit_refund(oid)->>'suggest_total')::bigint);
    plan:=private.credit_refund_plan(oid,total);advice:=(plan->>'balance')::bigint;
    if (plan->>'cash')::bigint>0 and p_payload->>'split_ok' is distinct from 'true' and p_payload->>'over_ok' is distinct from 'true' then raise check_violation using message='Record the refund first';end if;
   else advice:=greatest(coalesce(ev.agreed_balance,ev.suggest_balance)-ev.balance_amount,0);total:=ev.refund_total;plan:=jsonb_build_object('cash',coalesce(ev.agreed_cash,ev.suggest_cash),'balance',coalesce(ev.agreed_balance,ev.suggest_balance));end if;
   -- 建議一律用這一次拆分存下來的金額，不用店主填的數字冒充建議。
   if advice is not null and n<=coalesce((private.checkout_credit_refund(oid)->>'balance_left')::bigint,0) and n is distinct from advice and p_payload->>'over_ok' is distinct from 'true' and p_payload->>'split_ok' is distinct from 'true' then raise check_violation using message='Refund split differs from the suggestion',detail=advice::text;end if;
   eid:=coalesce(ev.id,nullif(p_payload->>'refund_event','')::uuid,gen_random_uuid());
   insert into private.credit_refund_events(id,order_id,refund_total,suggest_cash,suggest_balance,agreed_cash,agreed_balance,balance_amount,balance_done,cash_done,split_ok,reason,version)
   values(eid,oid,total,coalesce(ev.suggest_cash,(plan->>'cash')::bigint,0),coalesce(ev.suggest_balance,advice),case when coalesce(ev.cash_done,false) or coalesce((plan->>'cash')::bigint,0)=0 or p_payload->>'split_ok'='true' then coalesce(ev.agreed_cash,0) else coalesce((plan->>'cash')::bigint,0) end,n,coalesce(ev.balance_amount,0)+n,true,coalesce(ev.cash_done,false) or coalesce((plan->>'cash')::bigint,0)=0 or p_payload->>'split_ok'='true',n is distinct from advice,why,private.credit_refund_version(oid)+1)
   on conflict(id) do update set agreed_balance=excluded.agreed_balance,balance_amount=excluded.balance_amount,balance_done=true,cash_done=private.credit_refund_events.cash_done or excluded.cash_done,agreed_cash=case when excluded.cash_done and not private.credit_refund_events.cash_done then 0 else private.credit_refund_events.agreed_cash end,split_ok=private.credit_refund_events.split_ok or excluded.split_ok,reason=excluded.reason,version=excluded.version;
   perform private.credit_refund_bump(oid);
  end if;
  if p_action='restore' and n=0 then null;
  elsif p_action in('restore','restore_undo') then perform private.credit_restore(key,oid,n,why,false,p_action='restore' and (p_payload->>'over_ok'='true' or p_payload->>'split_ok'='true'));
   if p_action='restore' then update private.credit_refund_events set ledger_id=key where id=eid;
   else
    if nullif(p_payload->>'refund_event','') is not null then select * into ev from private.credit_refund_events where id=(p_payload->>'refund_event')::uuid for update;
    else select * into ev from private.credit_refund_events where order_id=oid and balance_amount>=-n order by created_at desc limit 1 for update;end if;
    if ev.id is null or ev.order_id is distinct from oid then raise check_violation using message='Refund event does not belong to this order';end if;
    if -n>ev.balance_amount then raise check_violation using message='More than the credit returned on this order';end if;
    update private.credit_refund_events set balance_amount=balance_amount-(-n),balance_done=false where id=ev.id;
    perform private.credit_refund_bump(oid);
   end if;
  else
   if p_action='cash_out' then
    -- 先鎖會員，再看有沒有另一筆預留、這張單還剩多少可退。
    perform pg_advisory_xact_lock(hashtextextended(uid::text,43));
    if exists(select 1 from private.member_cash_outs where user_id=uid and state='pending') then raise check_violation using message='Another cash refund is waiting';end if;
    if oid is not null and -n>private.credit_order_cash(oid) then raise check_violation using message='More than the extra cash on this order';end if;
    insert into private.member_cash_outs(id,user_id,order_id,amount,channel,created_by) values(key,uid,oid,-n,how,auth.uid());
   end if;
   perform private.credit_post(key,uid,case p_action when 'overpaid' then 'grant' else p_action end,src,n,oid,null,why,false,cash_part,how);end if;
  -- 稽核紀錄的現金部分取自剛寫入的流水帳。
  select cash into cash_part from private.member_credit_entries where id=key;
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',uid::text,'member_credit_'||p_action,why,jsonb_strip_nulls(jsonb_build_object('id',key,'amount',n,'cash',cash_part,'channel',how,'order_id',oid,'refund_event',eid,'refund_total',total,'edited',case when p_action='restore' then n end,'over_suggest',case when p_action='restore' and n is distinct from advice then true end,'suggest',case when p_action='restore' then advice end,'split_ok',case when p_action='restore' and n is distinct from advice then true end)));
 end if;
 -- 預留的重送也回這一筆現在的狀態：可能已經在別的頁面退完或取消了。
 return private.admin_member_credit('list',jsonb_build_object('user_id',uid))||case when p_action='cash_out' then private.cash_out_request(key,false) else '{}'::jsonb end;
end $$;
revoke all on function private.admin_member_credit(text,jsonb) from public,anon;
grant execute on function private.admin_member_credit(text,jsonb) to authenticated;
create or replace function public.admin_member_credit(p_action text,p_payload jsonb) returns jsonb language sql security invoker set search_path='' as $$select private.admin_member_credit(p_action,p_payload);$$;
revoke all on function public.admin_member_credit(text,jsonb) from public,anon;
grant execute on function public.admin_member_credit(text,jsonb) to authenticated;

-- 報表的商品和分類金額：照最後應付的比例算，加總才會等於訂單金額（原本在 discounts.sql，加上餘額）。
create or replace function private.order_item_rate(p_order uuid) returns numeric language sql stable security definer set search_path='' as $$
 select coalesce((select coalesce(value#>>'{credit,payable}',value#>>'{discount,payable}')::numeric/nullif(coalesce(value#>>'{discount,original}',value#>>'{credit,before}')::numeric,0) from public.app_settings where key='checkout_order:'||p_order::text),1)$$;
revoke all on function private.order_item_rate(uuid) from public,anon,authenticated;

-- 既有函式只加這幾處。每個地方都要剛好找到一次，否則整份中止。已套用就跳過。
do $patch$
declare fn text;was text;src text;r record;
begin
 foreach fn in array array['private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)','private.admin_checkout(text,jsonb)','private.checkout_payment_checks(uuid)','private.admin_store_operation(text,jsonb,uuid)'] loop
  was:=pg_get_functiondef(fn::regprocedure);src:=was;
  for r in select * from (values
  (1,'private.self_checkout(text,jsonb,text)',$a$disc jsonb;pending_count integer;$a$,$b$disc jsonb;cred jsonb;pending_count integer;$b$),
  (2,'private.self_checkout(text,jsonb,text)',$a$'discounts',private.checkout_discounts(member),$a$,$b$'discounts',private.checkout_discounts(member),'credit',private.checkout_credit(member),$b$),
  (3,'private.self_checkout(text,jsonb,text)',$a$subtotal:=coalesce((disc->>'payable')::bigint,subtotal);$a$,$b$subtotal:=coalesce((disc->>'payable')::bigint,subtotal);
  -- member-credit：從這裡起 subtotal 是扣掉餘額後的應付金額。
  cred:=private.checkout_take_credit(request_uuid,member,subtotal,p_payload);subtotal:=coalesce((cred->>'payable')::bigint,subtotal);$b$),
  (4,'private.self_checkout(text,jsonb,text)',$a$'terms_accepted_at',clock_timestamp(),'discount',disc,$a$,$b$'terms_accepted_at',clock_timestamp(),'discount',disc,'credit',cred,$b$),
  (5,'private.checkout_snapshot(uuid)',$a$'discount',s.value->'discount',$a$,$b$'discount',s.value->'discount','credit',case when jsonb_typeof(s.value->'credit')='object' then (s.value->'credit')-'agreed'||jsonb_build_object('given',s.value#>'{settlement,to_credit}' is not null) end,$b$),
  (6,'private.admin_checkout(text,jsonb)',$a$got bigint;gap bigint;$a$,$b$up jsonb;got bigint;gap bigint;$b$),
  (7,'private.admin_checkout(text,jsonb)',$a$gap:=ord.public_subtotal_twd-got;$a$,$b$
   -- member-credit：實收剛好是應存的整百金額，訂單照應付金額收，差額轉成餘額。
   up:=private.checkout_deposit(ord.id);if (up->>'auto')::boolean and got=(up->>'deposit')::bigint then got:=ord.public_subtotal_twd;else up:=null;end if;
   gap:=ord.public_subtotal_twd-got;$b$),
  (8,'private.admin_checkout(text,jsonb)',$a$perform private.sync_order_money(ord.id);$a$,$b$if up is not null then perform private.checkout_give_extra(ord.id,up);end if;perform private.sync_order_money(ord.id);$b$),
  (9,'private.admin_checkout(text,jsonb)',$a$'settlement',s.value->'settlement')$a$,$b$'settlement',s.value->'settlement','deposit',private.checkout_deposit(ord.id),'credit_refund',private.checkout_credit_refund(ord.id),'credit_agreed',s.value#>'{credit,agreed}')$b$),
  (10,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$,$b$from rep where amount is distinct from total and amount is distinct from (select (value#>>'{credit,deposit}')::bigint from public.app_settings where key='checkout_order:'||p_id::text)$b$),
  -- 日文條款：版本和目前條款一致才給，避免中文改了、日文還是舊的。
  (11,'private.self_checkout(text,jsonb,text)',$a$'terms_en',cfg->>'terms_en',$a$,$b$'terms_en',cfg->>'terms_en','terms_ja',case when cfg->>'terms_ja_version'=cfg->>'terms_version' then cfg->>'terms_ja' end,$b$),
  -- D=B：退現金和建議不同時，要再確認一次。原因本來就必填，寫進退款紀錄和稽核。
  (12,'private.admin_store_operation(text,jsonb,uuid)',$a$amount numeric;payload jsonb:=p_payload;$a$,$b$amount numeric;info jsonb;want_cash bigint;payload jsonb:=p_payload;$b$),
  (13,'private.admin_store_operation(text,jsonb,uuid)',$a$if amount>receipt.amount_twd-coalesce((select sum(amount_twd) from public.order_payments where receipt_id=receipt.id and kind='refund' and voided_at is null),0) or amount>ord.received_amount_twd-ord.refund_amount_twd then raise check_violation using message='Refund exceeds the remaining actual receipt';end if;$a$,$b$if not (p_payload->>'kind'='refund' and nullif(p_payload->>'refund_event','') is not null and exists(select 1 from private.credit_refund_events where id=(p_payload->>'refund_event')::uuid and order_id=oid and cash_done and cash_amount=amount::bigint)) and (amount>receipt.amount_twd-coalesce((select sum(amount_twd) from public.order_payments where receipt_id=receipt.id and kind='refund' and voided_at is null),0) or amount>ord.received_amount_twd-ord.refund_amount_twd) then raise check_violation using message='Refund exceeds the remaining actual receipt';end if;
   if p_payload->>'kind'='refund' then perform private.credit_refund_begin(oid,amount::bigint,p_payload);end if;$b$),
  (14,'private.admin_store_operation(text,jsonb,uuid)',$a$insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id) values(oid,'refund',amount,(p_payload->>'refund_recorded_at')::timestamptz,p_payload->>'refund_reference_private',reason,receipt.id,ord.fulfilled_at is not null,actor);perform private.sync_order_money(oid);$a$,$b$perform private.credit_refund_begin(oid,amount::bigint,p_payload);if current_setting('member_credit.skip_payment',true)='1' then if current_setting('member_credit.refund_event',true) like 'replay:%' then select * into payment from public.order_payments where id=(select payment_id from private.credit_refund_events where id=substring(current_setting('member_credit.refund_event',true) from 8)::uuid);end if;else insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id) values(oid,'refund',amount,(p_payload->>'refund_recorded_at')::timestamptz,p_payload->>'refund_reference_private',reason,receipt.id,ord.fulfilled_at is not null,actor) returning * into payment;perform private.sync_order_money(oid);end if;$b$),
  (15,'private.admin_store_operation(text,jsonb,uuid)',$a$if amount<=0 or (p_payload->>'occurred_at')::timestamptz is null or nullif(btrim(p_payload->>'reference_private'),'') is null or length(p_payload->>'reference_private')>500 then raise check_violation using message='Actual amount, time and reference required';end if;$a$,$b$if (amount<0 or (amount=0 and (p_payload->>'kind' is distinct from 'refund' or p_payload->>'split_ok' is distinct from 'true'))) or (amount>0 and ((p_payload->>'occurred_at')::timestamptz is null or nullif(btrim(p_payload->>'reference_private'),'') is null or length(p_payload->>'reference_private')>500)) then raise check_violation using message='Actual amount, time and reference required';end if;$b$),
  (16,'private.admin_store_operation(text,jsonb,uuid)',$a$insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id)
  values(oid,p_payload->>'kind',amount,(p_payload->>'occurred_at')::timestamptz,btrim(p_payload->>'reference_private'),reason,case when p_payload->>'kind'='refund' then receipt.id end,case when p_payload->>'kind'='refund' then (p_payload->>'affects_revenue')::boolean end,actor) returning * into payment;
  perform private.sync_order_money(oid);result:=jsonb_build_object('id',oid,'payment_id',payment.id);$a$,$b$if p_payload->>'kind'='refund' and current_setting('member_credit.skip_payment',true)='1' then
   if current_setting('member_credit.refund_event',true) like 'replay:%' then select * into payment from public.order_payments where id=(select payment_id from private.credit_refund_events where id=substring(current_setting('member_credit.refund_event',true) from 8)::uuid);end if;
  else
   insert into public.order_payments(order_id,kind,amount_twd,occurred_at,reference_private,reason,receipt_id,affects_revenue,actor_user_id)
   values(oid,p_payload->>'kind',amount,(p_payload->>'occurred_at')::timestamptz,btrim(p_payload->>'reference_private'),reason,case when p_payload->>'kind'='refund' then receipt.id end,case when p_payload->>'kind'='refund' then (p_payload->>'affects_revenue')::boolean end,actor) returning * into payment;
   perform private.sync_order_money(oid);
  end if;result:=jsonb_build_object('id',oid,'payment_id',payment.id);$b$)) t(n,f,a,b) where f=fn order by n loop
   if position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'member-credit: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
commit;
