-- 無卡存款有零頭時存到整百、差額發折扣（2026-12-31 草稿，尚未在測試或正式環境執行；需 Jacky 授權）。
-- 需要先有 self-checkout.sql（現在的正式版本）和 discounts.sql。可重跑。不用改 Edge Function、不新增表格。條款文字另放 cardless-round-up-terms.sql。
-- 開關：套用後結帳設定會多 cardless_round_up=true，網頁才會出現「存到整百」和同意勾選；沒套用時網頁維持原本的提醒。
-- 下單：會員選無卡存款、折扣後應付不是整百時，網頁送來客人勾同意的金額（round_up）。這裡重算，不同就回 PT409、不成立；相同就把應存金額和同意時間記在訂單上。
--   訪客、整百、其他付款方式送來 round_up 一律拒絕。舊網頁沒送的，訂單照舊成立，但不會自動發折扣。
-- 確認收款：實收填應存金額（例如 150 元的訂單填 200）時，同一個交易裡訂單照原金額收款、標成待交付，並發一張等額、沒有使用期限的個人折扣。任何一步失敗就全部不算。
--   只有「下單時同意過、客人回報的金額剛好是應存金額（或還沒回報）、沒有任何可疑付款提醒」才會自動發；其他情況只能照訂單金額確認，差額由店主人工核對後手動發。
--   填其他超過訂單的金額一律拒絕。
-- 不會重複發：確認收款會鎖住訂單，已收款的直接回目前狀態；折扣編號由訂單編號算出來，同一張訂單永遠是同一個編號。
-- 使用：和其他個人折扣相同，限本人用一次、一張訂單只用折最多的一種、海外付款不自動折。
-- 還沒決定，這裡沒有另外處理：面額大於訂單時的餘額（目前照個人折扣原本的規則）、用掉差額折扣後又產生新零頭。
-- 記帳：收款紀錄只記訂單金額（折扣後應付）。多存的錢記在訂單資料 settlement（received＝實際存入、round_up＝差額和折扣編號）。
--   所以銀行入帳會比收款紀錄多出差額；折扣用掉那次，營收會少算同樣金額。
-- 取消：只有沒收款的訂單能取消，那時還沒發折扣。已收款要整單取消，由人工處理。
-- 退款：商品退款以折扣後應付金額為上限（收款紀錄），差額不重複計入。差額折扣不會自動收回；
--   若把差額也退了現金，或收款確認錯了，店主到會員頁收回那張折扣（現有功能，沒用過才收得回）。
-- 權限：能確認收款的管理員按下確認就會發，金額固定是 1～99 元的差額；自己填金額送折扣仍只有店主可以。
-- 退回：cardless-round-up-rollback.sql。
begin;
set local lock_timeout='5s';
do $need$ begin
 if to_regclass('private.member_discounts') is null or to_regprocedure('private.admin_checkout(text,jsonb)') is null then raise exception 'cardless-round-up: apply self-checkout.sql and discounts.sql first';end if;
end $need$;

-- 下單時呼叫：核對客人同意的金額，回傳要記在訂單上的內容；沒送就回 null。p_total 是折扣後應付。
create or replace function private.cardless_round_up_agree(p_member uuid,p_total bigint,p_payload jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare deposit bigint:=p_total+100-p_total%100;
begin
 if not (p_payload ? 'round_up') then return null;end if;
 if p_member is null or p_total%100=0 or p_payload->>'payment_method' not in('cardless','cardless2')
  or p_payload#>>'{round_up,deposit}' is distinct from deposit::text or p_payload#>>'{round_up,credit}' is distinct from (deposit-p_total)::text then raise sqlstate 'PT409' using message='Deposit amount changed; review the total again';end if;
 return jsonb_build_object('deposit',deposit,'credit',deposit-p_total,'agreed_at',clock_timestamp());
end $$;
revoke all on function private.cardless_round_up_agree(uuid,bigint,jsonb) from public,anon,authenticated;

-- 客人同意要存的金額；沒有同意過、或會員帳號已經不在，回 null。
create or replace function private.cardless_deposit(p_order uuid) returns bigint language sql stable security definer set search_path='' as $$
 select (s.value#>>'{round_up_agreed,deposit}')::bigint from public.app_settings s join public.customer_accounts a on a.user_id=(s.value->>'user_id')::uuid where s.key='checkout_order:'||p_order::text$$;
revoke all on function private.cardless_deposit(uuid) from public,anon,authenticated;

-- 還沒收款時給後台確認收款用：{deposit 應存, credit 差額, auto 能不能自動發折扣}。
create or replace function private.cardless_round_up(p_order uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('deposit',private.cardless_deposit(o.id),'credit',private.cardless_deposit(o.id)-o.public_subtotal_twd,
  'auto',coalesce((s.value#>>'{payment_report,amount}')::bigint,private.cardless_deposit(o.id))=private.cardless_deposit(o.id) and jsonb_array_length(private.checkout_payment_checks(o.id))=0)
 from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text
 where o.id=p_order and o.received_amount_twd=0 and o.status in('pending_review','awaiting_payment') and private.cardless_deposit(o.id) is not null$$;
revoke all on function private.cardless_round_up(uuid) from public,anon,authenticated;

-- 只由確認收款呼叫，和收款在同一個交易。
create or replace function private.give_cardless_round_up(p_order uuid,p_up jsonb) returns void language plpgsql volatile security definer set search_path='' as $$
declare gift uuid:=md5('cardless-round-up:'||p_order::text)::uuid;member uuid;code text;d private.member_discounts;
begin
 select (s.value->>'user_id')::uuid,o.public_code into member,code from public.orders o join public.app_settings s on s.key='checkout_order:'||o.id::text where o.id=p_order;
 insert into private.member_discounts(id,user_id,kind,value,expires_at,reason,created_by)
 values(gift,member,'fixed',(p_up->>'credit')::int,null,'無卡存款存整百的差額（'||code||'）',auth.uid()) on conflict(id) do nothing returning * into d;
 if d.id is not null then
  insert into public.audit_logs(actor_user_id,entity_type,entity_id,action,reason,after_data) values(auth.uid(),'customer_account',member::text,'member_discount_issued',d.reason,jsonb_build_object('id',d.id,'kind',d.kind,'value',d.value,'expires_at',null,'order_id',p_order));
 end if;
 update public.app_settings set value=jsonb_set(value,'{settlement}',(value->'settlement')||jsonb_build_object('received',p_up->'deposit','round_up',(p_up-'auto')||jsonb_build_object('discount_id',gift))),updated_at=now() where key='checkout_order:'||p_order::text;
end $$;
revoke all on function private.give_cardless_round_up(uuid,jsonb) from public,anon,authenticated;

-- 既有函式只加這幾處。每個地方都要剛好找到一次，否則整份中止。已套用就跳過。
do $patch$
declare fn text;was text;src text;r record;
begin
 foreach fn in array array['private.admin_checkout(text,jsonb)','private.checkout_payment_checks(uuid)','private.self_checkout(text,jsonb,text)','private.checkout_snapshot(uuid)'] loop
  was:=pg_get_functiondef(fn::regprocedure);src:=was;
  for r in select * from (values
  (1,'private.admin_checkout(text,jsonb)',$a$got bigint;gap bigint;$a$,$b$up jsonb;got bigint;gap bigint;$b$),
  (2,'private.admin_checkout(text,jsonb)',$a$gap:=ord.public_subtotal_twd-got;$a$,$b$
   -- cardless-round-up：實收剛好是往上到整百的金額，訂單照原金額收，差額發折扣。
   up:=private.cardless_round_up(ord.id);if (up->>'auto')::boolean and got=(up->>'deposit')::bigint then got:=ord.public_subtotal_twd;else up:=null;end if;
   gap:=ord.public_subtotal_twd-got;$b$),
  (3,'private.admin_checkout(text,jsonb)',$a$perform private.sync_order_money(ord.id);$a$,$b$if up is not null then perform private.give_cardless_round_up(ord.id,up);end if;perform private.sync_order_money(ord.id);$b$),
  (4,'private.admin_checkout(text,jsonb)',$a$'settlement',s.value->'settlement')$a$,$b$'settlement',s.value->'settlement','round_up',private.cardless_round_up(ord.id))$b$),
  (5,'private.checkout_payment_checks(uuid)',$a$from rep where amount is distinct from total$a$,$b$from rep where amount is distinct from total and amount is distinct from private.cardless_deposit(p_id)$b$),
  (6,'private.self_checkout(text,jsonb,text)',$a$'discounts',private.checkout_discounts(member),$a$,$b$'discounts',private.checkout_discounts(member),'cardless_round_up',true,$b$),
  (7,'private.self_checkout(text,jsonb,text)',$a$'terms_accepted_at',clock_timestamp(),'discount',disc,$a$,$b$'terms_accepted_at',clock_timestamp(),'discount',disc,'round_up_agreed',private.cardless_round_up_agree(member,subtotal,p_payload),$b$),
  (8,'private.checkout_snapshot(uuid)',$a$'discount',s.value->'discount',$a$,$b$'discount',s.value->'discount','round_up',case when jsonb_typeof(s.value->'round_up_agreed')='object' then (s.value->'round_up_agreed')-'agreed_at'||jsonb_build_object('given',s.value#>'{settlement,round_up}' is not null) end,$b$)) t(n,f,a,b) where f=fn order by n loop
   if position(r.b in src)>0 then continue;end if;
   if (length(src)-length(replace(src,r.a,'')))/length(r.a)<>1 then raise exception 'cardless-round-up: anchor % not found in %',r.n,fn;end if;
   src:=replace(src,r.a,r.b);
  end loop;
  if src<>was then execute src;end if;
 end loop;
end $patch$;
commit;
